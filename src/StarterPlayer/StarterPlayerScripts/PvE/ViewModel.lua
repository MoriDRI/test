--[[
	ViewModel — винтовка «в руках», собранная из простых деталей кодом.

	Ключевые решения по производительности:
	  • детали создаются ОДИН раз на клиенте (и существуют только у этого
	    игрока: клиентские Instance не уходят на сервер и не реплицируются);
	  • никакой физики: все детали Anchored, CanCollide = false, CanQuery = false;
	  • каждый кадр выполняется ровно N присвоений CFrame, без Instance.new,
	    без парсинга и без создания новых таблиц;
	  • гильзы — пул из 4 готовых деталей, они не создаются и не удаляются.

	Затвор двигается «по-настоящему»: положение рукоятки вычисляется из фазы
	и прогресса жеста, поэтому игрок видит, что мышь реально тянет железо.
]]

local ReplicatedStorage = game:GetService("ReplicatedStorage")
local BoltMachine = require(ReplicatedStorage:WaitForChild("PvE"):WaitForChild("BoltMachine"))

local ViewModel = {}
ViewModel.__index = ViewModel

-- Смещение винтовки относительно камеры (studs): вправо, вниз, вперёд.
local BASE_OFFSET = CFrame.new(0.38, -0.42, -0.95)
	* CFrame.Angles(math.rad(-1.5), math.rad(2.5), 0)

-- Ось затвора в системе координат винтовки.
local BOLT_PIVOT = CFrame.new(0, 0.055, 0.03)

local CASING_COUNT = 4

local function createPart(parent, name, size, offset, color, material, shape)
	local part = Instance.new("Part")
	part.Name = name
	part.Size = size
	part.Color = color
	part.Material = material
	part.Anchored = true
	part.CanCollide = false
	part.CanQuery = false
	part.CanTouch = false
	part.CastShadow = false
	part.TopSurface = Enum.SurfaceType.Smooth
	part.BottomSurface = Enum.SurfaceType.Smooth
	if shape then
		part.Shape = shape
	end
	part.CFrame = offset
	part.Parent = parent
	return part
end

function ViewModel.new()
	local folder = Instance.new("Folder")
	folder.Name = "PvE_ViewModel"
	folder.Parent = workspace

	local self = setmetatable({
		folder = folder,
		static = {}, -- { part = Part, offset = CFrame }
		casings = {},
		casingData = {},
		recoil = 0,
		handBlend = 0, -- 0 = рука на рукоятке, 1 = рука «взялась» за затвор
	}, ViewModel)

	local metal = Color3.fromRGB(58, 60, 66)
	local darkMetal = Color3.fromRGB(38, 40, 44)
	local wood = Color3.fromRGB(96, 66, 44)

	local function add(name, size, offset, color, material, shape, rotation)
		local cf = offset
		if rotation then
			cf = offset * rotation
		end
		local part = createPart(folder, name, size, cf, color, material, shape)
		table.insert(self.static, { part = part, offset = cf })
		return part
	end

	-- Основа: ствольная коробка, ствол, приклад, рукоять, магазин, оптика.
	add("Receiver", Vector3.new(0.12, 0.14, 0.50), CFrame.new(0, 0, 0), metal, Enum.Material.Metal)
	add("Barrel", Vector3.new(0.05, 0.05, 0.55), CFrame.new(0, 0.02, -0.50), darkMetal, Enum.Material.Metal)
	add("Muzzle", Vector3.new(0.06, 0.06, 0.06), CFrame.new(0, 0.02, -0.78), darkMetal, Enum.Material.Metal)
	add("Stock", Vector3.new(0.08, 0.12, 0.34), CFrame.new(0, -0.03, 0.40), wood, Enum.Material.Wood,
		nil, CFrame.Angles(math.rad(-5), 0, 0))
	add("Grip", Vector3.new(0.06, 0.16, 0.08), CFrame.new(0, -0.13, 0.17), wood, Enum.Material.Wood,
		nil, CFrame.Angles(math.rad(18), 0, 0))
	add("Magazine", Vector3.new(0.06, 0.13, 0.07), CFrame.new(0, -0.11, -0.05), darkMetal, Enum.Material.Metal,
		nil, CFrame.Angles(math.rad(-8), 0, 0))
	add("Scope", Vector3.new(0.30, 0.05, 0.05), CFrame.new(0, 0.11, -0.06), darkMetal, Enum.Material.Metal,
		Enum.PartType.Cylinder, CFrame.Angles(0, math.rad(90), math.rad(90)))
	add("FrontSight", Vector3.new(0.02, 0.06, 0.02), CFrame.new(0, 0.075, -0.72), darkMetal, Enum.Material.Metal)

	-- Затвор: тело (цилиндр вдоль Z), рукоятка и набалдашник.
	-- Эти три детали двигаются как одно целое.
	local boltBody = createPart(folder, "BoltBody", Vector3.new(0.26, 0.038, 0.038), CFrame.new(),
		Color3.fromRGB(120, 122, 128), Enum.Material.Metal, Enum.PartType.Cylinder)
	boltBody.CFrame = CFrame.Angles(0, math.rad(90), 0)

	local handle = createPart(folder, "BoltHandle", Vector3.new(0.09, 0.026, 0.026), CFrame.new(),
		Color3.fromRGB(140, 142, 148), Enum.Material.Metal)
	local knob = createPart(folder, "BoltKnob", Vector3.new(0.045, 0.045, 0.045), CFrame.new(),
		Color3.fromRGB(150, 152, 158), Enum.Material.Metal, Enum.PartType.Ball)

	self.boltParts = {
		{ part = boltBody, offset = CFrame.Angles(0, math.rad(90), 0) }, -- тело по оси
		{ part = handle, offset = CFrame.new(0.045, 0, 0) },
		{ part = knob, offset = CFrame.new(0.095, 0, 0) },
	}

	-- Правая рука: на рукоятке затвора, пока игрок держит клавишу захвата.
	self.hand = createPart(folder, "Hand", Vector3.new(0.075, 0.11, 0.075), CFrame.new(),
		Color3.fromRGB(196, 150, 118), Enum.Material.SmoothPlastic)
	self.handOffset = CFrame.new(0.115, -0.01, 0)

	-- Пул гильз (латунь).
	for i = 1, CASING_COUNT do
		local casing = createPart(folder, "Casing" .. i, Vector3.new(0.02, 0.02, 0.07), CFrame.new(),
			Color3.fromRGB(190, 150, 60), Enum.Material.Metal, Enum.PartType.Cylinder)
		casing.CFrame = CFrame.new(0, -1000, 0)
		casing.Transparency = 1
		self.casings[i] = casing
		self.casingData[i] = { t = 0, active = false, pos = Vector3.zero, vel = Vector3.zero }
	end
	self.casingIndex = 0

	return self
end

-- ---------------------------------------------------------------------------
-- Положение затвора из фазы и прогресса жеста.
--   phase 0: рукоятка опущена, игрок её поднимает
--   phase 1: рукоятка поднята, игрок тянет затвор назад
--   phase 2: затвор сзади, игрок толкает вперёд
--   phase 3: затвор впереди, игрок опускает рукоятку
-- ---------------------------------------------------------------------------
local function boltPose(state, cfg, slideDistance)
	local phase = state.phase
	local p = BoltMachine.progress(state, cfg)

	if phase == 0 then
		return 90 * p, 0
	elseif phase == 1 then
		return 90, slideDistance * p
	elseif phase == 2 then
		return 90, slideDistance * (1 - p)
	end
	return 90 * (1 - p), 0 -- phase 3
end

-- ---------------------------------------------------------------------------
-- Гильза вылетает из окна.
-- ---------------------------------------------------------------------------
function ViewModel:ejectCasing(camera, cfg)
	self.casingIndex = self.casingIndex % CASING_COUNT + 1
	local index = self.casingIndex
	local casing = self.casings[index]
	local data = self.casingData[index]

	local origin = camera.CFrame * BASE_OFFSET * BOLT_PIVOT * CFrame.new(0.06, 0.02, 0.05)
	data.pos = origin.Position
	data.vel = camera.CFrame.RightVector * 3.2 + Vector3.new(0, 2.6, 0)
	data.t = 0
	data.active = true
	casing.Transparency = 0
	casing.CFrame = origin
end

function ViewModel:updateCasings(dt)
	for i = 1, CASING_COUNT do
		local data = self.casingData[i]
		if data.active then
			data.t = data.t + dt
			if data.t > 0.9 then
				data.active = false
				self.casings[i].Transparency = 1
				self.casings[i].CFrame = CFrame.new(0, -1000, 0)
			else
				data.vel = data.vel + Vector3.new(0, -22 * dt, 0)
				data.pos = data.pos + data.vel * dt
				self.casings[i].CFrame = CFrame.new(data.pos)
					* CFrame.Angles(data.t * 9, data.t * 5, 0)
			end
		end
	end
end

-- ---------------------------------------------------------------------------
-- Главный кадр. Все CFrame считаются здесь, один раз за RenderStepped.
-- ---------------------------------------------------------------------------
function ViewModel:update(camera, state, cfg, dt, grabbing)
	-- Отдача: быстро вверх-назад, плавно возвращается.
	if self.recoil > 0 then
		self.recoil = math.max(0, self.recoil - dt * 6.5)
	end

	-- Рука плавно «перехватывает» затвор при захвате.
	local handTarget = grabbing and 1 or 0
	self.handBlend = self.handBlend + (handTarget - self.handBlend) * math.min(1, dt * 16)

	local base = camera.CFrame * BASE_OFFSET

	local kick = self.recoil * self.recoil
	if kick > 0 then
		base = base * CFrame.new(0, 0.02 * kick, 0.10 * kick)
			* CFrame.Angles(math.rad(7) * kick, 0, 0)
	end

	-- Статичные детали винтовки.
	for i = 1, #self.static do
		local entry = self.static[i]
		entry.part.CFrame = base * entry.offset
	end

	-- Затвор.
	local angleDeg, slide = boltPose(state, cfg, cfg.BoltSlide)
	local boltCF = base * BOLT_PIVOT
		* CFrame.new(0, 0, slide)
		* CFrame.Angles(0, 0, math.rad(angleDeg))

	for i = 1, #self.boltParts do
		local entry = self.boltParts[i]
		entry.part.CFrame = boltCF * entry.offset
	end

	-- Рука: между прикладом и рукояткой затвора.
	local restHand = base * CFrame.new(0, -0.19, 0.19) * CFrame.Angles(math.rad(18), 0, 0)
	local grabHand = boltCF * self.handOffset
	self.hand.CFrame = restHand:Lerp(grabHand, self.handBlend)

	self:updateCasings(dt)
end

function ViewModel:setVisible(visible)
	local transparency = visible and 0 or 1
	for i = 1, #self.static do
		self.static[i].part.Transparency = transparency
	end
	for i = 1, #self.boltParts do
		self.boltParts[i].part.Transparency = transparency
	end
	self.hand.Transparency = transparency
	if not visible then
		for i = 1, CASING_COUNT do
			self.casings[i].Transparency = 1
			self.casingData[i].active = false
		end
	end
end

return ViewModel
