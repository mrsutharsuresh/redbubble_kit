#!/usr/bin/env python3
"""Validate one 30-work batch and publish its files to a local dated folder."""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

import redbubble_kit as kit
from PIL import Image

COUNT = 30
SIDE = 5000
DEFAULT_ROOT = kit.WORKSPACE_ROOT / "DailyBatches"
NS = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


def require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def parse_date(value: str) -> dt.date:
    date = dt.date.fromisoformat(value)
    require(date.isoformat() == value, "Use the local batch date in YYYY-MM-DD form.")
    return date


def load_plan(path: Path, date: str) -> list[dict]:
    plan = json.loads(path.read_text(encoding="utf-8-sig"))
    require(isinstance(plan, dict) and plan.get("date") == date, "Plan date does not match its folder.")
    entries = plan.get("entries")
    require(isinstance(entries, list) and len(entries) == COUNT, f"Plan must contain exactly {COUNT} entries.")
    config = kit.load_config()
    profile = kit.load_profile(kit.DEFAULT_PROFILE)
    used: dict[str, set[str]] = {key: set() for key in ("topic", "title", "description", "image", "prompt")}
    for index, entry in enumerate(entries, 1):
        require(isinstance(entry, dict), f"Entry {index} must be an object.")
        for key, seen in used.items():
            value = entry.get(key)
            require(isinstance(value, str) and value.strip() == value and bool(value),
                    f"Entry {index} requires a nonblank {key}.")
            normal = " ".join(value.split()).casefold()
            require(normal not in seen, f"Entry {index} duplicates another {key}.")
            seen.add(normal)
        require(re.fullmatch(rf"{index:02d}-[a-z0-9]+(?:-[a-z0-9]+)*\.png", entry["image"]) is not None
                and len(entry["image"]) <= 78, f"Entry {index} needs a numbered, plain PNG filename.")
        require(len(entry["title"]) <= 100 and len(entry["description"]) <= 250,
                f"Entry {index} title or description is too long.")
        tags = entry.get("tags")
        require(isinstance(tags, list) and 1 <= len(tags) <= 15
                and all(isinstance(tag, str) and tag.strip() == tag and 1 <= len(tag) <= 50 and "," not in tag
                        for tag in tags), f"Entry {index} needs 1–15 tags, up to 50 characters each.")
        require(len({tag.casefold() for tag in tags}) == len(tags), f"Entry {index} has duplicate tags.")
        screen = kit.screen_listing(entry, config, profile, kit.Report())
        hits = ", ".join(f"{hit['term']} ({hit['category']})" for hit in screen["matches"])
        require(not hits, f"Entry {index} has local screening hits: {hits}")
    return entries


def validate_png(path: Path) -> str:
    require(path.is_file() and not path.is_symlink(), f"Missing regular PNG: {path.name}")
    require(path.stat().st_size <= kit.MAX_FILE_BYTES, f"{path.name} exceeds the upload file-size limit.")
    with Image.open(path) as png:
        require(png.format == "PNG" and png.mode == "RGBA" and png.size == (SIDE, SIDE),
                f"{path.name} must be a {SIDE} × {SIDE} RGBA PNG.")
        alpha = png.getchannel("A")
        low, high = alpha.getextrema()
        bounds = alpha.getbbox()
        require(low == 0 and high >= 245 and bounds is not None, f"{path.name} needs visible art and alpha.")
        gap = min(bounds[0], bounds[1], SIDE - bounds[2], SIDE - bounds[3])
        require(gap >= SIDE // 20, f"{path.name} has visible pixels inside its 5% safety margin.")
    return kit.sha256_file(path)


def validate_images(folder: Path, entries: list[dict], workbook_name: str) -> None:
    names = {entry["image"] for entry in entries}
    actual = {item.name for item in folder.iterdir()}
    require(not (names - actual), f"Missing images: {', '.join(sorted(names - actual))}")
    extras = actual - names - {workbook_name}
    require(not extras, f"Unexpected items in delivery: {', '.join(sorted(extras))}")
    hashes: set[str] = set()
    for entry in entries:
        image = entry["image"]
        digest = validate_png(folder / image)
        require(digest not in hashes, f"Duplicate PNG content: {image}")
        hashes.add(digest)


def workbook_rows(workbook: Path) -> list[list[str]]:
    with zipfile.ZipFile(workbook) as package:
        shared = []
        if "xl/sharedStrings.xml" in package.namelist():
            strings = ET.fromstring(package.read("xl/sharedStrings.xml"))
            shared = ["".join(text.text or "" for text in item.findall(".//s:t", NS)) for item in strings]
        sheet = ET.fromstring(package.read("xl/worksheets/sheet1.xml"))
    rows = []
    for row in sheet.findall("./s:sheetData/s:row", NS):
        if int(row.get("r", "0")) < 5:
            continue
        cells = {}
        for cell in row.findall("./s:c", NS):
            address = cell.attrib["r"]
            col = address.rstrip("0123456789")
            value = cell.findtext("./s:v", default="", namespaces=NS)
            kind = cell.get("t")
            if kind == "s":
                value = shared[int(value)]
            elif kind == "inlineStr":
                value = "".join(part.text or "" for part in cell.findall(".//s:t", NS))
            cells[col] = value
        if any(cells.values()):
            rows.append([cells.get(col, "") for col in "ABCDEFG"])
    return rows


def validate_workbook(workbook: Path, final: Path, date: dt.date, entries: list[dict]) -> None:
    serial = (date - dt.date(1899, 12, 30)).days
    expected = [[str(serial), entry["topic"], entry["title"], entry["description"],
                 ", ".join(entry["tags"]), entry["image"], str(final / entry["image"])] for entry in entries]
    require(workbook_rows(workbook) == expected, "Excel rows do not exactly match the 30 approved image records.")


def write_workbook(args, state: Path, final: Path, date: str, entries: list[dict], output: Path) -> None:
    require(args.node is not None and args.node.is_file(),
            "Use load_workspace_dependencies and pass the bundled Node executable with --node.")
    require(args.node_modules is not None and (args.node_modules / "@oai" / "artifact-tool").is_dir(),
            "Pass the bundled node_modules directory with --node-modules.")
    with tempfile.TemporaryDirectory(prefix="xlsx-", dir=state) as temporary:
        runtime = Path(temporary)
        modules = runtime / "node_modules"
        if os.name == "nt":
            env = dict(os.environ, RB_XLSX_LINK=str(modules), RB_XLSX_MODULES=str(args.node_modules.resolve()))
            subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
                            "$ErrorActionPreference='Stop'; New-Item -ItemType Junction "
                            "-Path $env:RB_XLSX_LINK -Target $env:RB_XLSX_MODULES | Out-Null"],
                           env=env, check=True)
        else:
            modules.symlink_to(args.node_modules.resolve(), target_is_directory=True)
        try:
            builder = runtime / "daily_workbook.mjs"
            shutil.copyfile(kit.KIT_DIR / builder.name, builder)
            payload = {"date": date, "entries": [dict(entry, imagePath=str(final / entry["image"])) for entry in entries]}
            input_path = runtime / "listings.json"
            input_path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
            exported = runtime / output.name
            subprocess.run([str(args.node.resolve()), str(builder), str(input_path), str(exported),
                            str(state / "workbook-preview.png")], check=True)
            validate_workbook(exported, final, parse_date(date), entries)
            exported.replace(output)
        finally:
            if os.name == "nt":
                os.rmdir(modules)  # Remove the junction itself, never its target.
            else:
                modules.unlink()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("date")
    parser.add_argument("--root", type=Path, default=DEFAULT_ROOT)
    parser.add_argument("--check-plan", action="store_true")
    parser.add_argument("--node", type=Path)
    parser.add_argument("--node-modules", type=Path)
    args = parser.parse_args()
    try:
        date = parse_date(args.date)
        root = args.root.resolve()
        final = root / args.date
        state = root / ".work" / args.date
        staging = state / "delivery"
        entries = load_plan(state / "plan.json", args.date)
        workbook_name = f"redbubble-listings-{args.date}.xlsx"
        if args.check_plan:
            folder = final if final.exists() else staging
            missing = [entry["image"] for entry in entries if not (folder / entry["image"]).is_file()]
            print(json.dumps({"date": args.date, "planned": COUNT, "missing": missing,
                              "folder": str(folder), "completeFolderExists": final.exists()}, ensure_ascii=False))
            return 0
        if final.exists():
            validate_images(final, entries, workbook_name)
            validate_workbook(final / workbook_name, final, date, entries)
        else:
            validate_images(staging, entries, workbook_name)
            write_workbook(args, state, final, args.date, entries, staging / workbook_name)
            require(not final.exists(), f"Batch folder appeared during preparation: {final}")
            staging.rename(final)
        print(json.dumps({"date": args.date, "pngs": COUNT, "rows": COUNT, "folder": str(final),
                          "workbook": str(final / workbook_name)}, ensure_ascii=False))
        return 0
    except (OSError, ValueError, TypeError, KeyError, zipfile.BadZipFile, ET.ParseError,
            subprocess.CalledProcessError) as error:
        parser.exit(1, f"Daily batch remains incomplete: {error}\n")


if __name__ == "__main__":
    raise SystemExit(main())
