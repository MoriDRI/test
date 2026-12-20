--[[
	WorldSetup (сервер) — строит тестовую площадку и мишени кодом.

	Зачем кодом, а не моделью: прототип не тащит за собой .rbxm-ассеты,
	всё лежит в Git текстом, и площадку видно целиком в одном файле.

	Скрипт безопасно запускать повторно: если папка PvE_World уже есть,
	он ничего не пересоздаёт.
]]

local Workspace = game:GetService("Workspace")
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

local WORLD_NAME = "PvE_World"

if Workspace:FindFirstChild(WORLD_NAME) then
	return
end

local world = Instance.new("Folder")
world.Name = WORLD_NAME
world.Parent = Workspace

-- ---------------------------------------------------------------------------
-- Площадка
-- ---------------------------------------------------------------------------
local size = Config.World.ArenaSize

local floor = Instance.new("Part")
floor.Name = "Floor"
floor.Size = Vector3.new(size, 2, size)
floor.Position = Vector3.new(0, -1, 0)
floor.Anchored = true
floor.Material = Enum.Material.Concrete
floor.Color = Color3.fromRGB(104, 106, 110)
floor.TopSurface = Enum.SurfaceType.Smooth
floor.BottomSurface = Enum.SurfaceType.Smooth
floor.Parent = world

local spawn = Instance.new("SpawnLocation")
spawn.Name = "PvESpawn"
spawn.Size = Vector3.new(12, 1, 12)
spawn.Position = Vector3.new(0, 0.5, 30)
spawn.Anchored = true
spawn.Duration = 0
spawn.Neutral = true
spawn.Material = Enum.Material.Metal
spawn.Color = Color3.fromRGB(70, 74, 80)
spawn.Parent = world

-- Линия на полу, откуда открывается огонь (визуальный ориентир).
local linePart = Instance.new("Part")
linePart.Name = "FiringLine"
linePart.Size = Vector3.new(size * 0.8, 2.05, 1)
linePart.Position = Vector3.new(0, -1, 20)
linePart.Anchored = true
linePart.CanCollide = false
linePart.Material = Enum.Material.Neon
linePart.Color = Color3.fromRGB(228, 176, 66)
linePart.Parent = world

-- ---------------------------------------------------------------------------
-- Мишени
-- ---------------------------------------------------------------------------
local function makeDummy(index)
	local model = Instance.new("Model")
	model.Name = "Dummy" .. index
	model:SetAttribute("HP", Config.World.DummyHealth)
	model:SetAttribute("MaxHP", Config.World.DummyHealth)
	model:SetAttribute("IsDummy", true)

	local x = (index - 1) * 22 - ((Config.World.DummyCount - 1) * 22) / 2
	local baseZ = -Config.World.DummyDistance

	local torso = Instance.new("Part")
	torso.Name = "Torso"
	torso.Size = Vector3.new(4, 5, 2)
	torso.Position = Vector3.new(x, 3.5, baseZ)
	torso.Anchored = true
	torso.Material = Enum.Material.SmoothPlastic
	torso.Color = Color3.fromRGB(178, 96, 72)
	torso.Parent = model

	local head = Instance.new("Part")
	head.Name = "Head"
	head.Shape = Enum.PartType.Ball
	head.Size = Vector3.new(2, 2, 2)
	head.Position = Vector3.new(x, 7, baseZ)
	head.Anchored = true
	head.Material = Enum.Material.SmoothPlastic
	head.Color = Color3.fromRGB(196, 128, 96)
	head.Parent = model

	local legs = Instance.new("Part")
	legs.Name = "Legs"
	legs.Size = Vector3.new(3, 3, 1.5)
	legs.Position = Vector3.new(x, 0, baseZ)
	legs.Anchored = true
	legs.Material = Enum.Material.SmoothPlastic
	legs.Color = Color3.fromRGB(70, 74, 84)
	legs.Parent = model

	model.PrimaryPart = torso
	model.Parent = world
	return model
end

for i = 1, Config.World.DummyCount do
	makeDummy(i)
end

-- Дальняя стенка — чтобы пули не улетали в пустоту и было видно попадания.
local backstop = Instance.new("Part")
backstop.Name = "Backstop"
backstop.Size = Vector3.new(size, 30, 4)
backstop.Position = Vector3.new(0, 15, -Config.World.DummyDistance - 40)
backstop.Anchored = true
backstop.Material = Enum.Material.Brick
backstop.Color = Color3.fromRGB(88, 92, 96)
backstop.Parent = world
