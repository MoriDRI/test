--[[
	BoltMachine — чистая логика затвора. Никакого Roblox API.

	Почему отдельный модуль:
	  • его можно прогнать тестами без Studio (см. tests/);
	  • одна и та же логика работает на клиенте (предсказание) и на сервере
	    (проверка), поэтому рассинхрона «по определению» быть не может;
	  • внутри нет ни одного Instance.new и ни одного цикла по миру — это дёшево.

	Состояние (обычная таблица):
	  phase       — текущая фаза (0..3)
	  travel      — сколько пикселей мыши уже набрано в текущей фазе
	  lockout     — пауза после фазы, во время неё жесты игнорируются
	  chambered   — есть ли патрон/гильза в патроннике
	  spent       — гильза в патроннике уже прострелена (затвор «закис»)
	  mag         — патронов в магазине
	  reloading   — идёт ли смена магазина
	  reloadT     — сколько осталось до конца смены
	  lastFire    — время последнего выстрела (для серверного ограничителя)
]]

local BoltMachine = {}

-- События, которые возвращает feed/advance. Клиент по ним проигрывает звук
-- и анимацию, сервер — меняет атрибуты.
BoltMachine.Event = {
	Unlock = "unlock", -- рукоятка поднята
	Eject = "eject", -- затвор отведён, гильза вылетела
	Extract = "extract", -- затвор отведён, но патронника не было (пусто)
	Chamber = "chamber", -- дослан патрон из магазина
	DryChamber = "drychamber", -- дослали вхолостую: магазин пуст
	Lock = "lock", -- рукоятка опущена, можно стрелять
	Reloaded = "reloaded", -- магазин сменён
}

local PHASE_LOCKED = 0

-- ---------------------------------------------------------------------------
-- Создание состояния
-- ---------------------------------------------------------------------------
function BoltMachine.new(cfg)
	return {
		phase = PHASE_LOCKED,
		travel = 0,
		lockout = 0,
		-- На старте: один патрон в стволе, остальные в магазине.
		chambered = true,
		spent = false,
		mag = math.max(0, cfg.MagSize - 1),
		reloading = false,
		reloadT = 0,
		lastFire = 0,
	}
end

-- ---------------------------------------------------------------------------
-- Сколько мыши нужно для текущей фазы
-- ---------------------------------------------------------------------------
function BoltMachine.requiredTravel(state, cfg)
	local base = cfg.PhaseTravel
	if state.phase == PHASE_LOCKED and state.spent then
		return base * cfg.StiffMultiplier
	end
	return base
end

-- Прогресс текущей фазы: 0..1. Нужен только для HUD и вида затвора.
function BoltMachine.progress(state, cfg)
	local need = BoltMachine.requiredTravel(state, cfg)
	if need <= 0 then
		return 0
	end
	local p = state.travel / need
	if p < 0 then
		return 0
	elseif p > 1 then
		return 1
	end
	return p
end

-- ---------------------------------------------------------------------------
-- Переход фазы (без учёта жеста). Используется и клиентом, и сервером.
-- ---------------------------------------------------------------------------
function BoltMachine.advance(state, cfg)
	local transition = cfg.Transitions[state.phase]
	if not transition then
		return nil
	end

	state.phase = transition.to
	state.travel = 0

	local to = transition.to
	if to == 2 then
		-- Затвор полностью сзади: гильза (или патрон) выходит из патронника.
		if state.chambered then
			state.chambered = false
			state.spent = false
			return BoltMachine.Event.Eject
		end
		return BoltMachine.Event.Extract
	elseif to == 3 then
		-- Затвор пошёл вперёд: если в магазине есть патрон — он в патроннике.
		if state.mag > 0 then
			state.mag = state.mag - 1
			state.chambered = true
			state.spent = false
			return BoltMachine.Event.Chamber
		end
		state.chambered = false
		return BoltMachine.Event.DryChamber
	elseif to == PHASE_LOCKED then
		return BoltMachine.Event.Lock
	end
	return BoltMachine.Event.Unlock
end

-- ---------------------------------------------------------------------------
-- Жест мышью.
--   dy — смещение мыши по вертикали в пикселях за кадр (вниз = плюс).
-- Возвращает событие (см. BoltMachine.Event) или nil.
-- ---------------------------------------------------------------------------
function BoltMachine.feed(state, dy, cfg)
	-- Защита от ошибки вызывающего кода: сюда обязано приходить число
	-- (смещение мыши по вертикали в пикселях). Лучше пропустить кадр, чем упасть.
	if type(dy) ~= "number" then
		return nil
	end

	if state.reloading or state.lockout > 0 then
		return nil
	end

	local transition = cfg.Transitions[state.phase]
	if not transition then
		return nil
	end

	-- dir = 1 -> нужен рывок вверх (dy < 0), dir = -1 -> вниз (dy > 0)
	local delta = -dy * transition.dir
	if delta == 0 then
		return nil
	end

	local needed = BoltMachine.requiredTravel(state, cfg)
	local travel = state.travel + delta

	if travel >= needed then
		-- Фаза достигла нужного положения — срабатывает сразу, как в жизни.
		state.lockout = cfg.LockoutTime
		return BoltMachine.advance(state, cfg)
	end

	-- Игрок передумал и повёл мышь обратно: прогресс откатывается, но не в минус.
	if travel < 0 then
		travel = 0
	end
	state.travel = travel
	return nil
end

-- ---------------------------------------------------------------------------
-- Таймеры: пауза между фазами и смена магазина.
-- Вызывать каждый кадр на клиенте и в серверном цикле (если идёт перезарядка).
-- ---------------------------------------------------------------------------
function BoltMachine.tick(state, dt, cfg)
	if state.lockout > 0 then
		state.lockout = state.lockout - dt
		if state.lockout < 0 then
			state.lockout = 0
		end
	end

	if state.reloading then
		state.reloadT = state.reloadT - dt
		if state.reloadT <= 0 then
			state.reloading = false
			state.reloadT = 0
			state.mag = cfg.MagSize
			state.travel = 0
			return BoltMachine.Event.Reloaded
		end
	end

	return nil
end

-- ---------------------------------------------------------------------------
-- Выстрел. now — os.clock() на сервере, на клиенте можно не передавать.
-- ---------------------------------------------------------------------------
function BoltMachine.fire(state, cfg, now)
	if state.reloading then
		return false
	end
	if state.phase ~= PHASE_LOCKED then
		return false
	end
	if not state.chambered or state.spent then
		return false
	end
	if now and (now - state.lastFire) < cfg.FireMinInterval then
		return false
	end

	state.spent = true
	if now then
		state.lastFire = now
	end
	return true
end

-- ---------------------------------------------------------------------------
-- Начало смены магазина.
-- ---------------------------------------------------------------------------
function BoltMachine.startReload(state, cfg)
	if state.reloading then
		return false
	end
	if state.mag >= cfg.MagSize then
		return false
	end
	state.reloading = true
	state.reloadT = cfg.ReloadTime
	state.travel = 0
	return true
end

-- ---------------------------------------------------------------------------
-- Мягкая синхронизация клиента с сервером: берём только «факты» (фаза, патроны),
-- прогресс жеста остаётся клиентским.
-- ---------------------------------------------------------------------------
function BoltMachine.applyServerState(state, serverPhase, serverMag, serverChambered, serverSpent, serverReloading)
	state.phase = serverPhase
	state.mag = serverMag
	state.chambered = serverChambered
	state.spent = serverSpent
	state.reloading = serverReloading
	state.travel = 0
end

return BoltMachine
