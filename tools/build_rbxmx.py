#!/usr/bin/env python3
"""Собирает из src/ готовые файлы .rbxmx для Roblox Studio.

Раньше скрипты копировали руками. Здесь то же самое делает машина:
каталог src/<Сервис>/PvE превращается в файл, который в Studio вставляется
через «Insert from File…» прямо в нужный сервис.

    python3 tools/build_rbxmx.py

Результат — три файла в build/:
    1_ReplicatedStorage_PvE.rbxmx
    2_ServerScriptService_PvE.rbxmx
    3_StarterPlayerScripts_PvE.rbxmx
"""

from __future__ import annotations

import os
import sys
from xml.sax.saxutils import escape

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUILD_DIR = os.path.join(ROOT, "build")

# (каталог в src, имя выходного файла, что делать в Studio)
TARGETS = [
    ("src/ReplicatedStorage/PvE", "1_ReplicatedStorage_PvE.rbxmx", "ReplicatedStorage"),
    ("src/ServerScriptService/PvE", "2_ServerScriptService_PvE.rbxmx", "ServerScriptService"),
    (
        "src/StarterPlayer/StarterPlayerScripts/PvE",
        "3_StarterPlayerScripts_PvE.rbxmx",
        "StarterPlayer > StarterPlayerScripts",
    ),
]

HEADER = (
    '<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" '
    'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '
    'xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">'
)


class Referents:
    def __init__(self) -> None:
        self.value = 0

    def next(self) -> str:
        current = self.value
        self.value += 1
        return f"RBX{current}"


def script_class(filename: str) -> tuple[str, str]:
    """Возвращает (класс Roblox, имя объекта в Explorer)."""
    if filename.endswith(".server.lua"):
        return "Script", filename[: -len(".server.lua")]
    if filename.endswith(".client.lua"):
        return "LocalScript", filename[: -len(".client.lua")]
    if filename.endswith(".lua"):
        return "ModuleScript", filename[: -len(".lua")]
    raise ValueError(f"неизвестный тип файла: {filename}")


def read_source(path: str) -> str:
    with open(path, encoding="utf-8") as handle:
        source = handle.read()
    if "]]>" in source:
        # Внутри CDATA такая последовательность обрывает блок и ломает файл.
        raise ValueError(f"в {path} есть ']]>' — перепиши этот фрагмент")
    return source


def build_item(name: str, class_name: str, source: str | None, refs: Referents, children: str) -> str:
    lines = [f'<Item class="{class_name}" referent="{refs.next()}">', "<Properties>"]
    lines.append(f'<string name="Name">{escape(name)}</string>')
    if source is not None:
        lines.append(f'<ProtectedString name="Source"><![CDATA[{source}]]></ProtectedString>')
    lines.append("</Properties>")
    if children:
        lines.append(children)
    lines.append("</Item>")
    return "\n".join(lines)


def build_folder(directory: str, name: str, refs: Referents) -> str:
    children = []

    entries = sorted(os.listdir(directory))
    # Сначала папки, потом модули — так файл проще читать глазами.
    for entry in entries:
        full = os.path.join(directory, entry)
        if os.path.isdir(full):
            children.append(build_folder(full, entry, refs))

    for entry in entries:
        full = os.path.join(directory, entry)
        if not os.path.isfile(full) or not entry.endswith(".lua"):
            continue
        class_name, item_name = script_class(entry)
        children.append(build_item(item_name, class_name, read_source(full), refs, ""))

    return build_item(name, "Folder", None, refs, "\n".join(children))


def main() -> int:
    os.makedirs(BUILD_DIR, exist_ok=True)
    instructions = []

    for directory, filename, service in TARGETS:
        absolute = os.path.join(ROOT, directory)
        if not os.path.isdir(absolute):
            print(f"Нет каталога {directory}", file=sys.stderr)
            return 1

        refs = Referents()
        body = build_folder(absolute, "PvE", refs)
        xml = f"{HEADER}\n{body}\n</roblox>\n"

        output = os.path.join(BUILD_DIR, filename)
        with open(output, "w", encoding="utf-8") as handle:
            handle.write(xml)

        size = os.path.getsize(output)
        print(f"{filename}  ({size / 1024:.1f} КБ)  ->  вставить в {service}")
        instructions.append((filename, service))

    print("\nПорядок вставки в Studio (Explorer -> правая кнопка на сервисе -> Insert from File…):")
    for index, (filename, service) in enumerate(instructions, start=1):
        print(f"  {index}. {service}  <-  build/{filename}")

    return 0


if __name__ == "__main__":
    sys.exit(main())
