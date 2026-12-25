#!/usr/bin/env python3
"""zip-symbols.py <build folder> <file.zip>: packs what turns the addresses in a crash dump into functions and lines."""

import pathlib
import sys
import zipfile

build, output = map(pathlib.Path, sys.argv[1:])
files = sorted((build / "breakpad_symbols").rglob("*.sym"))
# Without debug info they only have names of exported functions.
if not any(line.startswith("FILE ") for file in files for line in file.open(encoding="utf-8", errors="replace")):
    raise SystemExit(f"No line numbers in {len(files)} files of {build / 'breakpad_symbols'}")
with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
    for file in files:
        archive.write(file, file.relative_to(build).as_posix())
        print(file.relative_to(build), file.stat().st_size)
