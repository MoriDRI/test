#!/usr/bin/env python3
"""Запуск тестов логики затвора без Roblox.

Нужен только Python + lupa (Lua внутри Python):
    pip install --break-system-packages lupa
    python3 tests/run_tests.py
"""

import os
import sys

try:
    from lupa import LuaRuntime
except ImportError:  # pragma: no cover
    sys.exit(
        "Нет модуля lupa. Установи: pip install --break-system-packages lupa"
    )

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPEC = os.path.join(ROOT, "tests", "bolt_machine_spec.lua")

lua = LuaRuntime(unpack_returned_tuples=True)
lua.globals().PVE_ROOT = ROOT

with open(SPEC, encoding="utf-8") as handle:
    source = handle.read()

try:
    lua.execute(source)
except Exception as error:  # noqa: BLE001
    print("\nТЕСТЫ УПАЛИ")
    print(error)
    sys.exit(1)
