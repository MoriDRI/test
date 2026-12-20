--[[
	Net — очень тонкая обёртка над RemoteEvent'ами.

	Специально сделано два ремоута на весь прототип (а не по одному на команду):
	  • PvE_Command: клиент -> сервер (команды игрока)
	  • PvE_Event:   сервер -> клиент (события мира: попадания и т.п.)

	Команда — это первый аргумент (строка), дальше идут её параметры.
	Чем меньше ремоутов и чем короче пакеты, тем дешевле сеть на слабых ПК.

	Состояние затвора НЕ отправляется ремоутами: оно живёт в атрибутах игрока
	(PvE_Phase, PvE_Mag, ...) — Roblox реплицирует атрибуты сам и очень дёшево.
]]

local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local Net = {}

Net.FolderName = "PvE_Net"
Net.CommandName = "PvE_Command"
Net.EventName = "PvE_Event"

Net.Command = {
	Bolt = "bolt", -- аргумент: ожидаемая фаза (число)
	Fire = "fire", -- аргумент: направление прицеливания (Vector3)
	Reload = "reload",
}

Net.Event = {
	Impact = "impact", -- аргументы: позиция (Vector3), нормаль (Vector3), материал
	Shot = "shot", -- аргументы: попал (boolean)
	Correction = "correction", -- аргументы: фаза (number) — «сервер не согласен»
}

local function ensureFolder()
	local folder = ReplicatedStorage:FindFirstChild(Net.FolderName)
	if not folder then
		folder = Instance.new("Folder")
		folder.Name = Net.FolderName
		folder.Parent = ReplicatedStorage
	end
	return folder
end

-- Вызывается один раз на сервере (в самом начале серверного скрипта).
function Net.setup()
	assert(RunService:IsServer(), "Net.setup() можно вызывать только на сервере")

	local folder = ensureFolder()
	for _, name in ipairs({ Net.CommandName, Net.EventName }) do
		if not folder:FindFirstChild(name) then
			local remote = Instance.new("RemoteEvent")
			remote.Name = name
			remote.Parent = folder
		end
	end
end

local function getRemote(name)
	local folder = ReplicatedStorage:WaitForChild(Net.FolderName, 20)
	if not folder then
		error("Не найден " .. Net.FolderName .. ". Серверный скрипт запущен?", 2)
	end
	return folder:WaitForChild(name, 20)
end

function Net.command()
	return getRemote(Net.CommandName)
end

function Net.event()
	return getRemote(Net.EventName)
end

return Net
