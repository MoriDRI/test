--[[
	Impacts — пул маркеров попадания.

	Пул вместо создания/удаления деталей: на каждое попадание мы переиспользуем
	готовую деталь, поэтому нет ни Instance.new, ни сборки мусора в бою.
	Цвет маркера зависит от материала поверхности — это первая ласточка
	будущей системы «разные эффекты по материалу».
]]

local Impacts = {}
Impacts.__index = Impacts

local COLORS = {
	[Enum.Material.Wood] = Color3.fromRGB(150, 108, 62),
	[Enum.Material.WoodPlanks] = Color3.fromRGB(150, 108, 62),
	[Enum.Material.Concrete] = Color3.fromRGB(150, 150, 150),
	[Enum.Material.Brick] = Color3.fromRGB(168, 104, 88),
	[Enum.Material.Metal] = Color3.fromRGB(210, 214, 220),
	[Enum.Material.SmoothPlastic] = Color3.fromRGB(200, 120, 96),
	[Enum.Material.Plastic] = Color3.fromRGB(180, 180, 180),
}
local DEFAULT_COLOR = Color3.fromRGB(210, 200, 180)

function Impacts.new(count)
	local folder = Instance.new("Folder")
	folder.Name = "PvE_Impacts"
	folder.Parent = workspace

	local self = setmetatable({ entries = {}, index = 0, count = count }, Impacts)

	for i = 1, count do
		local part = Instance.new("Part")
		part.Name = "Impact" .. i
		part.Shape = Enum.PartType.Ball
		part.Size = Vector3.new(0.2, 0.2, 0.2)
		part.Anchored = true
		part.CanCollide = false
		part.CanQuery = false
		part.CanTouch = false
		part.CastShadow = false
		part.Material = Enum.Material.Neon
		part.CFrame = CFrame.new(0, -1000, 0)
		part.Transparency = 1
		part.Parent = folder

		self.entries[i] = { part = part, t = 0, active = false }
	end

	return self
end

function Impacts:spawn(position, normal, material)
	self.index = self.index % self.count + 1
	local entry = self.entries[self.index]

	local part = entry.part
	part.Color = COLORS[material] or DEFAULT_COLOR
	part.Size = Vector3.new(0.18, 0.18, 0.18)
	part.CFrame = CFrame.new(position + normal * 0.06)
	part.Transparency = 0

	entry.t = 0
	entry.active = true
end

function Impacts:update(dt)
	for i = 1, self.count do
		local entry = self.entries[i]
		if entry.active then
			entry.t = entry.t + dt
			local life = 0.45
			if entry.t >= life then
				entry.active = false
				entry.part.Transparency = 1
				entry.part.CFrame = CFrame.new(0, -1000, 0)
			else
				local k = entry.t / life
				entry.part.Transparency = k
				local scale = 0.18 + k * 0.12
				entry.part.Size = Vector3.new(scale, scale, scale)
			end
		end
	end
end

return Impacts
