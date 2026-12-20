--[[
	ClientMain — единственный цикл на клиенте.

	Схема прототипа:
	  • клиент держит СВОЮ копию состояния (предсказание) — поэтому затвор
	    отзывается мгновенно, без ожидания сервера;
	  • сервер держит настоящую копию и публикует её в атрибутах игрока;
	  • если они расходятся, клиент молча подстраивается под сервер.

	Управление:
	  Q (держать) — взяться за рукоятку затвора. Камера замирает,
	                всё движение мыши идёт в затвор.
	  Движение мыши вверх/вниз — фазы затвора (подсказка внизу экрана).
	  ЛКМ — выстрел (только с закрытым затвором и патроном в стволе).
	  R   — смена магазина.
]]

local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local UserInputService = game:GetService("UserInputService")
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

-- Модули клиента должны лежать в той же папке, что и ClientMain.
local function sibling(name)
	local item = script.Parent:WaitForChild(name, 5)
	if not item then
		error("[PvE] Рядом с ClientMain нет модуля " .. name ..
			". ClientMain, ViewModel, Hud и Impacts должны лежать в одной папке (docs/INSTALL.md, шаг 4).", 0)
	end
	return item
end

local ViewModel = require(sibling("ViewModel"))
local Hud = require(sibling("Hud"))
local Impacts = require(sibling("Impacts"))

local cfg = Config.Bolt

local player = Players.LocalPlayer
local camera = workspace.CurrentCamera

-- Первое лицо: без него игрок видит свою голову и рукоятку в спине.
player.CameraMode = Enum.CameraMode.LockFirstPerson

local state = BoltMachine.new(cfg)
local viewModel = ViewModel.new()
local hud = Hud.new()
local impacts = Impacts.new(10)

local command = Net.command()
local eventRemote = Net.event()

local grabbing = false
local frozenCameraCFrame = nil
local shots = 0
local hits = 0

-- ---------------------------------------------------------------------------
-- Захват рукоятки
-- ---------------------------------------------------------------------------
local function beginGrab()
	if grabbing or state.reloading then
		return
	end
	grabbing = true
	-- Замораживаем камеру: иначе рывок мышью крутит обзор, а не тянет затвор.
	frozenCameraCFrame = camera.CFrame
	camera.CameraType = Enum.CameraType.Scriptable
	UserInputService.MouseBehavior = Enum.MouseBehavior.LockCenter
	hud:setGrabbing(true)
end

local function endGrab()
	if not grabbing then
		return
	end
	grabbing = false
	frozenCameraCFrame = nil
	camera.CameraType = Enum.CameraType.Custom
	UserInputService.MouseBehavior = Enum.MouseBehavior.Default
	hud:setGrabbing(false)
end

-- ---------------------------------------------------------------------------
-- Стрельба и перезарядка
-- ---------------------------------------------------------------------------
local function fire()
	if state.reloading then
		hud:notify("Идёт смена магазина")
		return
	end
	if state.phase ~= 0 then
		hud:notify("Сначала закрой затвор")
		return
	end
	if not state.chambered then
		hud:notify("Патронник пуст — передёрни затвор")
		return
	end
	if state.spent then
		hud:notify("В патроннике гильза — передёрни затвор")
		return
	end

	if not BoltMachine.fire(state, cfg) then
		return
	end

	shots = shots + 1
	viewModel.recoil = 1
	command:FireServer(Net.Command.Fire, camera.CFrame.LookVector)
end

local function reload()
	if BoltMachine.startReload(state, cfg) then
		command:FireServer(Net.Command.Reload)
	end
end

-- ---------------------------------------------------------------------------
-- Ввод
-- ---------------------------------------------------------------------------
UserInputService.InputBegan:Connect(function(input, processed)
	if processed then
		return
	end
	if input.KeyCode == Config.Controls.GrabKey then
		beginGrab()
	elseif input.KeyCode == Config.Controls.ReloadKey then
		reload()
	elseif input.UserInputType == Config.Controls.FireButton then
		fire()
	end
end)

UserInputService.InputEnded:Connect(function(input)
	if input.KeyCode == Config.Controls.GrabKey then
		endGrab()
	end
end)

-- Если игрока убили прямо во время жеста — обязательно вернуть камеру.
local function bindCharacter(character)
	local humanoid = character:WaitForChild("Humanoid", 10)
	if humanoid then
		humanoid.Died:Connect(function()
			endGrab()
			viewModel:setVisible(false)
		end)
	end
end

if player.Character then
	bindCharacter(player.Character)
end
player.CharacterAdded:Connect(function(character)
	bindCharacter(character)
	viewModel:setVisible(true)
	player.CameraMode = Enum.CameraMode.LockFirstPerson
end)

-- ---------------------------------------------------------------------------
-- Синхронизация с сервером (атрибуты реплицируются сами, бесплатно)
-- ---------------------------------------------------------------------------
local ATTRS = { "PvE_Phase", "PvE_Mag", "PvE_Chambered", "PvE_Spent", "PvE_Reloading" }

local function syncFromServer()
	local phase = player:GetAttribute("PvE_Phase")
	local mag = player:GetAttribute("PvE_Mag")
	local chambered = player:GetAttribute("PvE_Chambered")
	local spent = player:GetAttribute("PvE_Spent")
	local reloading = player:GetAttribute("PvE_Reloading")

	if phase == nil or mag == nil or chambered == nil or spent == nil or reloading == nil then
		return
	end

	if phase ~= state.phase then
		-- Сервер и клиент разошлись: принимаем серверную версию целиком.
		BoltMachine.applyServerState(state, phase, mag, chambered, spent, reloading)
		if reloading and state.reloadT <= 0 then
			state.reloadT = cfg.ReloadTime
		end
	else
		-- Фаза совпадает: забираем только «факты», прогресс жеста не трогаем.
		state.mag = mag
		state.chambered = chambered
		state.spent = spent
		state.reloading = reloading
	end
end

for _, attrName in ipairs(ATTRS) do
	player:GetAttributeChangedSignal(attrName):Connect(syncFromServer)
end
syncFromServer()

-- ---------------------------------------------------------------------------
-- События от сервера
-- ---------------------------------------------------------------------------
eventRemote.OnClientEvent:Connect(function(kind, a, b, c)
	if kind == Net.Event.Impact then
		-- a — позиция, b — нормаль, c — материал поверхности
		impacts:spawn(a, b, c)
	elseif kind == Net.Event.Shot then
		if a == true then
			hits = hits + 1
		end
	elseif kind == Net.Event.Correction then
		syncFromServer()
	end
end)

-- ---------------------------------------------------------------------------
-- Событие завершения фазы затвора
-- ---------------------------------------------------------------------------
local function onPhaseAdvanced(event)
	if event == BoltMachine.Event.Eject then
		viewModel:ejectCasing(camera, cfg)
	elseif event == BoltMachine.Event.DryChamber then
		hud:notify("Магазин пуст — нажми R")
	elseif event == BoltMachine.Event.Lock and not state.chambered then
		hud:notify("Затвор закрыт, но патронник пуст")
	end

	-- Просим сервер подтвердить фазу.
	command:FireServer(Net.Command.Bolt, state.phase)
end

-- ---------------------------------------------------------------------------
-- Единственный RenderStepped
-- ---------------------------------------------------------------------------
local frameErrors = 0

local function updateFrame(dt)
	camera = workspace.CurrentCamera
	if not camera then
		return
	end

	-- Таймеры (пауза между фазами, смена магазина).
	local timerEvent = BoltMachine.tick(state, dt, cfg)
	if timerEvent == BoltMachine.Event.Reloaded then
		hud:notify("Магазин сменён")
	end

	if state.reloading and grabbing then
		endGrab()
	end

	-- Жест мышью: читаем смещение и «тянем» затвор.
	if grabbing then
		camera.CFrame = frozenCameraCFrame
		local _, dy = UserInputService:GetMouseDelta()
		local event = BoltMachine.feed(state, dy, cfg)
		if event then
			onPhaseAdvanced(event)
		end
	end

	viewModel:update(camera, state, cfg, dt, grabbing)
	impacts:update(dt)
	hud:update(state, cfg, grabbing, shots, hits, dt)
end

-- Предохранитель: если во время жеста что-то упадёт, камера не должна
-- остаться замороженной навсегда. Отпускаем захват и сообщаем об ошибке.
local frameConnection

frameConnection = RunService.RenderStepped:Connect(function(dt)
	local ok, err = pcall(updateFrame, dt)
	if ok then
		return
	end

	frameErrors = frameErrors + 1
	if grabbing then
		endGrab()
	end
	if frameErrors == 1 then
		warn("[PvE] Ошибка в клиентском цикле: " .. tostring(err))
		hud:notify("Ошибка клиента — подробности в Output")
	end
	if frameErrors >= 5 then
		frameConnection:Disconnect()
		hud:notify("Клиентский цикл остановлен: смотри Output (F9)")
	end
end)
