--[[
	Hud — подсказки и состояние оружия на экране.

	Всё создаётся кодом, никаких картинок и ассетов. Обновление текста
	ограничено ~20 раз в секунду: чаще читать состояние незачем, а каждый
	SetText — это перестройка текста.
]]

local Players = game:GetService("Players")

local Hud = {}
Hud.__index = Hud

local PANEL_BG = Color3.fromRGB(14, 16, 19)
local TEXT_MAIN = Color3.fromRGB(232, 234, 238)
local TEXT_DIM = Color3.fromRGB(150, 156, 164)
local ACCENT = Color3.fromRGB(228, 176, 66)
local ACCENT_STIFF = Color3.fromRGB(226, 108, 62)
local GOOD = Color3.fromRGB(120, 200, 140)

local function makeLabel(parent, name, size, position, anchor, textSize, color)
	local label = Instance.new("TextLabel")
	label.Name = name
	label.BackgroundTransparency = 1
	label.Size = size
	label.Position = position
	label.AnchorPoint = anchor
	label.Font = Enum.Font.Code
	label.TextSize = textSize
	label.TextColor3 = color or TEXT_MAIN
	label.TextXAlignment = Enum.TextXAlignment.Left
	label.Text = ""
	label.Parent = parent
	return label
end

function Hud.new()
	local player = Players.LocalPlayer
	local playerGui = player:WaitForChild("PlayerGui")

	local gui = Instance.new("ScreenGui")
	gui.Name = "PvE_Hud"
	gui.ResetOnSpawn = false
	gui.IgnoreGuiInset = true
	gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
	gui.Parent = playerGui

	local self = setmetatable({
		gui = gui,
		acc = 0,
		noticeTime = 0,
	}, Hud)

	-- Панель снизу по центру: состояние затвора + подсказка + полоса прогресса.
	local panel = Instance.new("Frame")
	panel.Name = "Panel"
	panel.AnchorPoint = Vector2.new(0.5, 1)
	panel.Position = UDim2.new(0.5, 0, 1, -26)
	panel.Size = UDim2.new(0, 460, 0, 104)
	panel.BackgroundColor3 = PANEL_BG
	panel.BackgroundTransparency = 0.2
	panel.BorderSizePixel = 0
	panel.Parent = gui

	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, 8)
	corner.Parent = panel

	self.stateLabel = makeLabel(panel, "State", UDim2.new(1, -24, 0, 20), UDim2.new(0, 12, 0, 10),
		Vector2.zero, 18, TEXT_MAIN)

	self.hintLabel = makeLabel(panel, "Hint", UDim2.new(1, -24, 0, 30), UDim2.new(0, 12, 0, 34),
		Vector2.zero, 24, ACCENT)

	self.hintLabel.TextXAlignment = Enum.TextXAlignment.Center
	self.stateLabel.TextXAlignment = Enum.TextXAlignment.Center

	local barBg = Instance.new("Frame")
	barBg.Name = "BarBackground"
	barBg.Position = UDim2.new(0, 12, 1, -24)
	barBg.Size = UDim2.new(1, -24, 0, 8)
	barBg.BackgroundColor3 = Color3.fromRGB(54, 58, 64)
	barBg.BorderSizePixel = 0
	barBg.Parent = panel

	local barCorner = Instance.new("UICorner")
	barCorner.CornerRadius = UDim.new(0, 3)
	barCorner.Parent = barBg

	self.barFill = Instance.new("Frame")
	self.barFill.Name = "BarFill"
	self.barFill.Size = UDim2.new(0, 0, 1, 0)
	self.barFill.BackgroundColor3 = ACCENT
	self.barFill.BorderSizePixel = 0
	self.barFill.Parent = barBg

	local fillCorner = Instance.new("UICorner")
	fillCorner.CornerRadius = UDim.new(0, 3)
	fillCorner.Parent = self.barFill

	-- Левый верх: патроны.
	local ammoPanel = Instance.new("Frame")
	ammoPanel.Name = "Ammo"
	ammoPanel.Position = UDim2.new(0, 18, 0, 18)
	ammoPanel.Size = UDim2.new(0, 300, 0, 78)
	ammoPanel.BackgroundColor3 = PANEL_BG
	ammoPanel.BackgroundTransparency = 0.35
	ammoPanel.BorderSizePixel = 0
	ammoPanel.Parent = gui

	local ammoCorner = Instance.new("UICorner")
	ammoCorner.CornerRadius = UDim.new(0, 8)
	ammoCorner.Parent = ammoPanel

	self.ammoLabel = makeLabel(ammoPanel, "AmmoText", UDim2.new(1, -20, 0, 22),
		UDim2.new(0, 10, 0, 8), Vector2.zero, 20, TEXT_MAIN)
	self.chamberLabel = makeLabel(ammoPanel, "Chamber", UDim2.new(1, -20, 0, 18),
		UDim2.new(0, 10, 0, 32), Vector2.zero, 16, TEXT_DIM)
	self.controlsLabel = makeLabel(ammoPanel, "Controls", UDim2.new(1, -20, 0, 18),
		UDim2.new(0, 10, 0, 52), Vector2.zero, 14, TEXT_DIM)
	self.controlsLabel.Text = "Q — взяться · ЛКМ — огонь · R — магазин"

	-- Правый верх: счётчики.
	self.scoreLabel = makeLabel(gui, "Score", UDim2.new(0, 300, 0, 44), UDim2.new(1, -18, 0, 18),
		Vector2.new(1, 0), 18, TEXT_MAIN)
	self.scoreLabel.TextXAlignment = Enum.TextXAlignment.Right

	-- Всплывающее уведомление по центру.
	self.noticeLabel = makeLabel(gui, "Notice", UDim2.new(0, 640, 0, 34), UDim2.new(0.5, 0, 0, 110),
		Vector2.new(0.5, 0), 22, ACCENT_STIFF)
	self.noticeLabel.TextXAlignment = Enum.TextXAlignment.Center
	self.noticeLabel.TextTransparency = 1

	-- Диагностика жеста: видно, считывается ли мышь и каким источником.
	-- Полезна, когда «затвор не реагирует» и надо понять почему.
	self.debugLabel = makeLabel(gui, "Debug", UDim2.new(0, 320, 0, 16), UDim2.new(0, 18, 1, -22),
		Vector2.new(0, 1), 14, TEXT_DIM)
	self.debugLabel.Text = ""

	-- Версия в правом нижнем углу: видно, что в Studio именно свежий код.
	self.versionLabel = makeLabel(gui, "Version", UDim2.new(0, 200, 0, 18), UDim2.new(1, -14, 1, -20),
		Vector2.new(1, 1), 16, ACCENT)
	self.versionLabel.TextXAlignment = Enum.TextXAlignment.Right
	self.versionLabel.Text = ""

	return self
end

function Hud:setVersion(version)
	self.versionLabel.Text = "PvE prototype v" .. tostring(version)
end

function Hud:setGrabbing(grabbing)
	self.grabbing = grabbing
end

function Hud:notify(text)
	self.noticeLabel.Text = text
	self.noticeLabel.TextTransparency = 0
	self.noticeTime = 1.8
end

-- Сколько патронов показывать: в магазине + патрон в патроннике.
function Hud:update(state, cfg, grabbing, shots, hits, dt, debugDY, debugSource)
	-- Затухание уведомления — каждый кадр, это дешёвая операция над одним объектом.
	if self.noticeTime > 0 then
		self.noticeTime = self.noticeTime - dt
		if self.noticeTime <= 0 then
			self.noticeLabel.TextTransparency = 1
		elseif self.noticeTime < 0.5 then
			self.noticeLabel.TextTransparency = 1 - self.noticeTime / 0.5
		end
	end

	-- Текст обновляем не чаще 20 раз в секунду.
	self.acc = self.acc + dt
	if self.acc < 0.05 then
		return
	end
	self.acc = 0

	local boltReady = state.phase == 0 and state.chambered and not state.spent
	local stiff = state.phase == 0 and state.spent

	if state.reloading then
		self.stateLabel.Text = "СМЕНА МАГАЗИНА"
		self.hintLabel.Text = string.format("%.1f с", math.max(0, state.reloadT))
		self.barFill.BackgroundColor3 = GOOD
		self.barFill.Size = UDim2.new(math.clamp(1 - state.reloadT / math.max(0.01, cfg.ReloadTime), 0, 1), 0, 1, 0)
	else
		local transition = cfg.Transitions[state.phase]
		self.stateLabel.Text = cfg.PhaseNames[state.phase] or "?"

		if grabbing and transition then
			self.hintLabel.Text = transition.hint
		elseif boltReady then
			self.hintLabel.Text = "готов к выстрелу"
		elseif transition then
			self.hintLabel.Text = "зажми Q и " .. transition.hint
		else
			self.hintLabel.Text = ""
		end

		local needed = state.phase == 0 and state.spent
			and (cfg.PhaseTravel * cfg.StiffMultiplier) or cfg.PhaseTravel
		local progress = math.clamp(state.travel / math.max(1, needed), 0, 1)
		self.barFill.Size = UDim2.new(progress, 0, 1, 0)
		self.barFill.BackgroundColor3 = stiff and ACCENT_STIFF or ACCENT
	end

	local chamberText
	if state.chambered then
		chamberText = state.spent and "в патроннике: СТРЕЛЯНАЯ ГИЛЬЗА" or "в патроннике: ПАТРОН"
	else
		chamberText = "в патроннике: ПУСТО"
	end

	self.ammoLabel.Text = string.format("МАГАЗИН  %d / %d", state.mag, cfg.MagSize)
	self.chamberLabel.Text = chamberText
	self.chamberLabel.TextColor3 = state.chambered and TEXT_DIM or ACCENT_STIFF
	self.scoreLabel.Text = string.format("ВЫСТРЕЛОВ %d   ПОПАДАНИЙ %d", shots, hits)

	local progressPercent = math.floor(math.clamp(state.travel / math.max(1, state.phase == 0 and state.spent
		and (cfg.PhaseTravel * cfg.StiffMultiplier) or cfg.PhaseTravel), 0, 1) * 100)
	self.debugLabel.Text = string.format("мышь %+.1f px (%s) · жест %d%%",
		debugDY or 0, debugSource or "-", progressPercent)
end

return Hud
