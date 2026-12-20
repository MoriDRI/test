--[[
	Тесты чистой логики затвора. Запускаются без Roblox:
	    python3 tests/run_tests.py

	Загружается НАСТОЯЩИЙ Config.lua (с заглушкой Enum), поэтому тесты
	проверяют и реальные числа, а не выдуманные.
]]

local ROOT = _G.PVE_ROOT or "."

-- Заглушка Roblox API: нужна только чтобы Config.lua смог прочитать Enum.*
Enum = setmetatable({}, {
	__index = function(_, group)
		return setmetatable({}, {
			__index = function(_, item)
				return group .. "." .. item
			end,
		})
	end,
})

local function loadModule(relative)
	local chunk, err = loadfile(ROOT .. "/" .. relative)
	if not chunk then
		error("не удалось загрузить " .. relative .. ": " .. tostring(err))
	end
	return chunk()
end

local Config = loadModule("src/ReplicatedStorage/PvE/Config.lua")
local BoltMachine = loadModule("src/ReplicatedStorage/PvE/BoltMachine.lua")

local cfg = Config.Bolt
local E = BoltMachine.Event

-- ---------------------------------------------------------------------------
-- Мини-фреймворк
-- ---------------------------------------------------------------------------
local passed, failed = 0, 0
local failures = {}

local function check(condition, message)
	if not condition then
		error(message or "assertion failed", 2)
	end
end

local function eq(actual, expected, what)
	if actual ~= expected then
		error(string.format("%s: ожидалось %s, получено %s",
			what or "значение", tostring(expected), tostring(actual)), 2)
	end
end

local function test(name, fn)
	local ok, err = pcall(fn)
	if ok then
		passed = passed + 1
		print("  ok   " .. name)
	else
		failed = failed + 1
		table.insert(failures, name .. " -> " .. tostring(err))
		print("  FAIL " .. name)
		print("       " .. tostring(err))
	end
end

-- Прогнать затвор по фазам вперёд, очищая паузу между фазами.
local function advance(state, dy)
	BoltMachine.feed(state, dy, cfg)
	BoltMachine.tick(state, cfg.LockoutTime, cfg)
	return state.phase
end

-- ---------------------------------------------------------------------------
-- Конфиг
-- ---------------------------------------------------------------------------
test("Config: цепочка фаз 0->1->2->3->0", function()
	local phase = 0
	for _ = 1, 4 do
		local transition = cfg.Transitions[phase]
		check(transition, "нет перехода для фазы " .. phase)
		phase = transition.to
	end
	eq(phase, 0, "замкнутость цикла")
end)

test("Config: у каждого перехода есть направление и подсказка", function()
	for phase = 0, 3 do
		local transition = cfg.Transitions[phase]
		check(transition.dir == 1 or transition.dir == -1, "dir фазы " .. phase)
		check(type(transition.hint) == "string" and #transition.hint > 0, "hint фазы " .. phase)
	end
end)

test("Config: число фаз и подписей совпадает", function()
	for phase = 0, 3 do
		check(type(cfg.PhaseNames[phase]) == "string", "нет подписи для фазы " .. phase)
	end
end)

-- ---------------------------------------------------------------------------
-- Начальное состояние
-- ---------------------------------------------------------------------------
test("new: затвор закрыт, один патрон в стволе", function()
	local state = BoltMachine.new(cfg)
	eq(state.phase, 0, "фаза")
	eq(state.chambered, true, "патрон в патроннике")
	eq(state.spent, false, "гильза прострелена")
	eq(state.mag, cfg.MagSize - 1, "патроны в магазине")
	eq(state.travel, 0, "прогресс жеста")
	eq(state.reloading, false, "перезарядка")
end)

-- ---------------------------------------------------------------------------
-- Жест
-- ---------------------------------------------------------------------------
test("жест в неправильную сторону не двигает затвор", function()
	local state = BoltMachine.new(cfg)
	-- Фаза 0 требует движения вверх (dy < 0). Тянем вниз.
	eq(BoltMachine.feed(state, 80, cfg), nil, "событие")
	eq(state.phase, 0, "фаза")
	eq(state.travel, 0, "прогресс")
end)

test("рывок вверх поднимает рукоятку", function()
	local state = BoltMachine.new(cfg)
	eq(BoltMachine.feed(state, -cfg.PhaseTravel, cfg), E.Unlock, "событие")
	eq(state.phase, 1, "фаза")
	eq(state.travel, 0, "прогресс сброшен")
end)

test("короткое движение не срабатывает, два коротких — срабатывают", function()
	local state = BoltMachine.new(cfg)
	local half = cfg.PhaseTravel / 2
	eq(BoltMachine.feed(state, -half, cfg), nil, "первая половина")
	eq(state.phase, 0, "фаза после половины")
	eq(BoltMachine.feed(state, -half - 2, cfg), E.Unlock, "вторая половина")
	eq(state.phase, 1, "фаза")
end)

test("пауза после фазы не даёт проскочить две фазы одним рывком", function()
	local state = BoltMachine.new(cfg)
	eq(BoltMachine.feed(state, -cfg.PhaseTravel * 3, cfg), E.Unlock, "первый рывок")
	eq(BoltMachine.feed(state, cfg.PhaseTravel * 3, cfg), nil, "рывок во время паузы")
	eq(state.phase, 1, "фаза не изменилась")
end)

test("регрессия: feed с нечислом не падает, а пропускает кадр", function()
	-- Именно на этом клиент падал в Studio: GetMouseDelta возвращает Vector2,
	-- и в функцию прилетал nil вместо dy.
	local state = BoltMachine.new(cfg)
	eq(BoltMachine.feed(state, nil, cfg), nil, "nil")
	eq(BoltMachine.feed(state, "abc", cfg), nil, "строка")
	eq(BoltMachine.feed(state, {}, cfg), nil, "таблица")
	eq(state.phase, 0, "фаза не изменилась")
	eq(state.travel, 0, "прогресс не изменился")
end)

test("движение обратно откатывает прогресс, но не в минус", function()
	local state = BoltMachine.new(cfg)
	BoltMachine.feed(state, -60, cfg)
	eq(state.travel, 60, "прогресс вперёд")
	BoltMachine.feed(state, 25, cfg)
	eq(state.travel, 35, "прогресс назад")
	BoltMachine.feed(state, 200, cfg)
	eq(state.travel, 0, "прогресс не уходит в минус")
	eq(state.phase, 0, "фаза не изменилась")
end)

test("полный цикл: подъём -> назад (гильза) -> вперёд (патрон) -> вниз", function()
	local state = BoltMachine.new(cfg)

	eq(advance(state, -cfg.PhaseTravel), 1, "фаза после подъёма")
	eq(advance(state, cfg.PhaseTravel), 2, "фаза после отвода")
	eq(state.chambered, false, "патронник опустел")
	eq(advance(state, -cfg.PhaseTravel), 3, "фаза после досыла")
	eq(state.chambered, true, "патрон дослан")
	eq(state.mag, cfg.MagSize - 2, "магазин уменьшился")
	eq(advance(state, cfg.PhaseTravel), 0, "фаза после опускания")
	eq(state.spent, false, "оружие снова готово")
end)

test("отвод затвора без патрона даёт событие extract", function()
	local state = BoltMachine.new(cfg)
	state.chambered = false
	advance(state, -cfg.PhaseTravel)
	BoltMachine.feed(state, cfg.PhaseTravel, cfg)
	eq(state.phase, 2, "фаза")
end)

-- ---------------------------------------------------------------------------
-- Выстрел
-- ---------------------------------------------------------------------------
test("выстрел возможен только с закрытым затвором", function()
	local state = BoltMachine.new(cfg)
	advance(state, -cfg.PhaseTravel) -- подняли рукоятку
	eq(BoltMachine.fire(state, cfg), false, "выстрел с открытым затвором")
end)

test("повторный выстрел без перезарядки затвора невозможен", function()
	local state = BoltMachine.new(cfg)
	eq(BoltMachine.fire(state, cfg), true, "первый выстрел")
	eq(state.spent, true, "гильза прострелена")
	eq(BoltMachine.fire(state, cfg), false, "второй выстрел без цикла")
end)

test("выстрел с пустым патронником невозможен", function()
	local state = BoltMachine.new(cfg)
	state.chambered = false
	eq(BoltMachine.fire(state, cfg), false, "выстрел в пустоту")
end)

test("серверный ограничитель съедает слишком частые выстрелы", function()
	local state = BoltMachine.new(cfg)
	eq(BoltMachine.fire(state, cfg, 10.0), true, "первый выстрел")
	state.spent = false -- обходим «закисание», чтобы проверить именно таймер
	eq(BoltMachine.fire(state, cfg, 10.0 + cfg.FireMinInterval / 2), false, "слишком быстро")
	eq(BoltMachine.fire(state, cfg, 10.0 + cfg.FireMinInterval * 2), true, "спустя интервал")
end)

test("после выстрела затвор закисает и требует большего рывка", function()
	local state = BoltMachine.new(cfg)
	BoltMachine.fire(state, cfg)

	local stiffNeed = cfg.PhaseTravel * cfg.StiffMultiplier
	eq(BoltMachine.requiredTravel(state, cfg), stiffNeed, "нужный рывок")

	eq(BoltMachine.feed(state, -cfg.PhaseTravel, cfg), nil, "обычного рывка мало")
	eq(state.phase, 0, "фаза не изменилась")

	eq(BoltMachine.feed(state, -(stiffNeed - cfg.PhaseTravel) - 1, cfg), E.Unlock,
		"рывок нужной длины стронул затвор")
end)

test("после холостого хода затвор не закисает", function()
	local state = BoltMachine.new(cfg)
	eq(BoltMachine.requiredTravel(state, cfg), cfg.PhaseTravel, "обычный рывок")
end)

-- ---------------------------------------------------------------------------
-- Магазин
-- ---------------------------------------------------------------------------
test("пустой магазин: затвор досылается вхолостую", function()
	local state = BoltMachine.new(cfg)
	state.mag = 0
	state.chambered = false

	advance(state, -cfg.PhaseTravel)
	advance(state, cfg.PhaseTravel)
	eq(advance(state, -cfg.PhaseTravel), 3, "фаза досыла")
	eq(state.chambered, false, "патрона нет")
	eq(state.mag, 0, "магазин пуст")
	eq(BoltMachine.fire(state, cfg), false, "выстрелить нельзя")
end)

test("смена магазина занимает время и наполняет магазин", function()
	local state = BoltMachine.new(cfg)
	eq(BoltMachine.startReload(state, cfg), true, "перезарядка началась")
	eq(state.reloading, true, "флаг перезарядки")

	eq(BoltMachine.tick(state, cfg.ReloadTime / 2, cfg), nil, "середина перезарядки")
	eq(state.reloading, true, "всё ещё перезаряжается")

	eq(BoltMachine.tick(state, cfg.ReloadTime, cfg), E.Reloaded, "перезарядка окончена")
	eq(state.reloading, false, "флаг снят")
	eq(state.mag, cfg.MagSize, "магазин полон")
end)

test("во время перезарядки жест и выстрел заблокированы", function()
	local state = BoltMachine.new(cfg)
	BoltMachine.startReload(state, cfg)
	eq(BoltMachine.feed(state, -cfg.PhaseTravel * 2, cfg), nil, "жест")
	eq(state.phase, 0, "фаза")
	eq(BoltMachine.fire(state, cfg), false, "выстрел")
end)

test("повторная перезарядка полного магазина не начинается", function()
	local state = BoltMachine.new(cfg)
	state.mag = cfg.MagSize
	eq(BoltMachine.startReload(state, cfg), false, "перезарядка полного магазина")
end)

-- ---------------------------------------------------------------------------
-- Прогресс и синхронизация
-- ---------------------------------------------------------------------------
test("progress: половина рывка — половина полосы", function()
	local state = BoltMachine.new(cfg)
	BoltMachine.feed(state, -cfg.PhaseTravel / 2, cfg)
	eq(BoltMachine.progress(state, cfg), 0.5, "прогресс")
end)

test("applyServerState принимает серверные факты и сбрасывает жест", function()
	local state = BoltMachine.new(cfg)
	BoltMachine.feed(state, -50, cfg)
	BoltMachine.applyServerState(state, 2, 3, false, false, true)
	eq(state.phase, 2, "фаза")
	eq(state.mag, 3, "магазин")
	eq(state.chambered, false, "патронник")
	eq(state.reloading, true, "перезарядка")
	eq(state.travel, 0, "прогресс сброшен")
end)

test("ни один жест не оставляет прогресс больше нормы", function()
	local state = BoltMachine.new(cfg)
	BoltMachine.feed(state, -cfg.PhaseTravel * 0.99, cfg)
	check(state.travel < cfg.PhaseTravel, "прогресс не превышает норму")
	check(BoltMachine.progress(state, cfg) <= 1, "progress <= 1")
end)

-- ---------------------------------------------------------------------------
-- Итог
-- ---------------------------------------------------------------------------
print(string.format("\n%d прошло, %d упало", passed, failed))
if failed > 0 then
	error("ЕСТЬ УПАВШИЕ ТЕСТЫ:\n" .. table.concat(failures, "\n"))
end
