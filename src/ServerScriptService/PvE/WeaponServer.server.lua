--[[
	WeaponServer (сервер) — единственный, кто «по-настоящему» знает состояние
	оружия. Клиент рисует то же самое у себя для отзывчивости, но при расхождении
	побеждает сервер.

	Атрибуты игрока (их Roblox реплицирует сам, бесплатно):
	  PvE_Phase      0..3   — фаза затвора
	  PvE_Mag        число  — патронов в магазине
	  PvE_Chambered  bool   — есть ли патрон в патроннике
	  PvE_Spent      bool   — гильза прострелена (затвор закис)
	  PvE_Reloading  bool   — идёт смена магазина

	Сервер не гоняет циклы по миру: единственный Heartbeat тратит время только
	тогда, когда кому-то реально нужно тикать перезарядку.
]]

local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

-- ---------------------------------------------------------------------------
-- Поиск общего кода. Правильное место — папка PvE в ReplicatedStorage.
-- Если модули вставлены россыпью прямо в ReplicatedStorage, прототип тоже
-- заработает, но в Output придёт предупреждение: структура неправильная.
-- ---------------------------------------------------------------------------
local function findShared()
	local folder = ReplicatedStorage:FindFirstChild("PvE") or ReplicatedStorage:WaitForChild("PvE", 5)
	if folder then
		return folder
	end

	if ReplicatedStorage:FindFirstChild("Config") and ReplicatedStorage:FindFirstChild("BoltMachine") then
		warn("[PvE] Модули лежат в ReplicatedStorage без папки PvE. Работает, но правильно — папка PvE (docs/INSTALL.md, шаг 4).")
		return ReplicatedStorage
	end

	error("[PvE] Общий код не найден: в ReplicatedStorage нет ни папки PvE, ни модулей Config/BoltMachine/Net. Смотри docs/INSTALL.md, шаг 4.", 0)
end

local shared = findShared()
local Config = require(shared:WaitForChild("Config"))
local BoltMachine = require(shared:WaitForChild("BoltMachine"))
local Net = require(shared:WaitForChild("Net"))

local BoltCfg = Config.Bolt

Net.setup()

print("[PvE] сервер v" .. Config.Version .. " запущен")

local command = Net.command()
local eventRemote = Net.event()

-- Состояние по игрокам. Ключ — сам объект Player, при выходе удаляем.
local states = {}
-- Сколько игроков сейчас перезаряжается: если 0, серверный Heartbeat спит.
local reloaders = 0
-- Защита от флуда ремоутами (грубая, но дешёвая).
local lastCommandTime = {}

-- ---------------------------------------------------------------------------
-- Публикация состояния в атрибуты
-- ---------------------------------------------------------------------------
local function publish(player, state)
	player:SetAttribute("PvE_Phase", state.phase)
	player:SetAttribute("PvE_Mag", state.mag)
	player:SetAttribute("PvE_Chambered", state.chambered)
	player:SetAttribute("PvE_Spent", state.spent)
	player:SetAttribute("PvE_Reloading", state.reloading)
end

-- Перезарядка: счётчик reloaders включает/выключает серверный Heartbeat.
local function startReload(player, state)
	if not BoltMachine.startReload(state, BoltCfg) then
		return
	end
	reloaders = reloaders + 1
	publish(player, state)
end

-- ---------------------------------------------------------------------------
-- Урон по мишени
-- ---------------------------------------------------------------------------
local function damageDummy(model, amount)
	if model:GetAttribute("IsDummy") ~= true then
		return
	end

	local hp = (model:GetAttribute("HP") or 0) - amount
	if hp > 0 then
		model:SetAttribute("HP", hp)
		return
	end

	-- Мишень «упала»: прячем и поднимаем через несколько секунд.
	model:SetAttribute("HP", 0)
	for _, item in ipairs(model:GetDescendants()) do
		if item:IsA("BasePart") then
			item.CanQuery = false
			item.Transparency = 1
		end
	end

	task.delay(Config.World.DummyRespawnTime, function()
		if not model.Parent then
			return
		end
		model:SetAttribute("HP", model:GetAttribute("MaxHP"))
		for _, item in ipairs(model:GetDescendants()) do
			if item:IsA("BasePart") then
				item.CanQuery = true
				item.Transparency = 0
			end
		end
	end)
end

-- ---------------------------------------------------------------------------
-- Выстрел
-- ---------------------------------------------------------------------------
local function handleFire(player, state, direction)
	if typeof(direction) ~= "Vector3" then
		return
	end
	if direction.Magnitude < 0.5 then
		return
	end
	direction = direction.Unit

	local now = os.clock()
	if not BoltMachine.fire(state, BoltCfg, now) then
		-- Клиент попробовал выстрелить, когда нельзя: молча поправляем его.
		publish(player, state)
		return
	end

	publish(player, state)

	local character = player.Character
	if not character then
		return
	end
	local head = character:FindFirstChild("Head")
	if not head then
		return
	end

	local origin = head.Position
	local params = RaycastParams.new()
	params.FilterType = Enum.RaycastFilterType.Exclude
	params.FilterDescendantsInstances = { character }
	params.IgnoreWater = true

	local result = workspace:Raycast(origin, direction * BoltCfg.Range, params)

	if not result then
		eventRemote:FireClient(player, Net.Event.Shot, false)
		return
	end

	local hitModel = result.Instance:FindFirstAncestorOfClass("Model")
	if hitModel then
		damageDummy(hitModel, BoltCfg.Damage)
	end

	eventRemote:FireClient(player, Net.Event.Shot, true)
	eventRemote:FireAllClients(Net.Event.Impact, result.Position, result.Normal, result.Material)
end

-- ---------------------------------------------------------------------------
-- Обработчик команд клиента
-- ---------------------------------------------------------------------------
local function onCommand(player, kind, a)
	local state = states[player]
	if not state then
		return
	end

	local character = player.Character
	local humanoid = character and character:FindFirstChildOfClass("Humanoid")
	if not humanoid or humanoid.Health <= 0 then
		return
	end

	-- Не больше 60 команд в секунду с игрока (клиент шлёт ~4-5 в бою).
	local now = os.clock()
	local last = lastCommandTime[player] or 0
	if now - last < 1 / 60 then
		return
	end
	lastCommandTime[player] = now

	if kind == Net.Command.Bolt then
		-- Клиент просит перейти в фазу a. Засчитываем только если это
		-- действительно следующая фаза и прошёл минимальный интервал.
		local transition = BoltCfg.Transitions[state.phase]
		if not transition or transition.to ~= a then
			eventRemote:FireClient(player, Net.Event.Correction, state.phase)
			return
		end
		if now - (state.lastPhaseTime or 0) < BoltCfg.PhaseMinInterval then
			return
		end
		state.lastPhaseTime = now

		BoltMachine.advance(state, BoltCfg)
		publish(player, state)
	elseif kind == Net.Command.Fire then
		handleFire(player, state, a)
	elseif kind == Net.Command.Reload then
		startReload(player, state)
	end
end

command.OnServerEvent:Connect(onCommand)

-- ---------------------------------------------------------------------------
-- Жизненный цикл игрока
-- ---------------------------------------------------------------------------
local function onPlayerAdded(player)
	local state = BoltMachine.new(BoltCfg)
	states[player] = state
	lastCommandTime[player] = 0
	publish(player, state)

	player.CharacterAdded:Connect(function()
		local previous = states[player]
		if previous and previous.reloading then
			reloaders = math.max(0, reloaders - 1)
		end
		local fresh = BoltMachine.new(BoltCfg)
		states[player] = fresh
		publish(player, fresh)
	end)
end

Players.PlayerAdded:Connect(onPlayerAdded)
for _, player in ipairs(Players:GetPlayers()) do
	onPlayerAdded(player)
end

Players.PlayerRemoving:Connect(function(player)
	local state = states[player]
	if state and state.reloading then
		reloaders = math.max(0, reloaders - 1)
	end
	states[player] = nil
	lastCommandTime[player] = nil
end)

-- ---------------------------------------------------------------------------
-- Тик перезарядки: работает только если кто-то перезаряжается.
-- ---------------------------------------------------------------------------
RunService.Heartbeat:Connect(function(dt)
	if reloaders <= 0 then
		return
	end

	for player, state in pairs(states) do
		if state.reloading then
			local result = BoltMachine.tick(state, dt, BoltCfg)
			if result == BoltMachine.Event.Reloaded then
				reloaders = math.max(0, reloaders - 1)
				publish(player, state)
			end
		end
	end
end)
