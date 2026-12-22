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
DEFAULT_ACCOUNT = "SutharWorks"
ACCOUNTS = ("SutharWorks", "EarthlyGlamour")
ARCHIVE_ROOT = kit.WORKSPACE_ROOT / "artworks-archive"
CATALOG_PATH = ARCHIVE_ROOT / DEFAULT_ACCOUNT / "visual-catalog.json"


def _find_pod_assets_root(account: str = DEFAULT_ACCOUNT) -> Path | None:
    """Locate the active asset shard folder for an account under POD/ or sibling folders."""
    candidates = [
        kit.WORKSPACE_ROOT.parent / "POD" / f"{account}_PodAssets_1",
        kit.WORKSPACE_ROOT.parent / f"{account}_PodAssets_1",
    ]
    if account == "SutharWorks":
        candidates.append(kit.WORKSPACE_ROOT.parent / "pod_assets")
    for c in candidates:
        if c.is_dir():
            return c
    return None


def catalog_path_for(account: str = DEFAULT_ACCOUNT) -> Path:
    return ARCHIVE_ROOT / account / "visual-catalog.json"


POD_ASSETS_CATALOG_PATH = (_find_pod_assets_root(DEFAULT_ACCOUNT) or (kit.WORKSPACE_ROOT.parent / "POD" / "SutharWorks_PodAssets_1")) / "visual-catalog.json"
DHASH_THRESHOLD = 6
NS = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
SUPPORTED_TRANSLATIONS = ("de", "fr", "es")
LOCALIZATIONS_FILENAME = "listing-localizations.json"
INVALID_CELL_CHARACTERS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def compute_dhash(path: Path) -> str:
    """Compute a 64-bit perceptual difference hash (16-char hex) using Pillow."""
    with Image.open(path) as img:
        rgba = img.convert("RGBA")
        bg = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
        gray = Image.alpha_composite(bg, rgba).convert("L").resize((9, 8), Image.Resampling.LANCZOS)
        pixels = list(gray.getdata())
    bits = 0
    for row in range(8):
        offset = row * 9
        for col in range(8):
            bits = (bits << 1) | (1 if pixels[offset + col] > pixels[offset + col + 1] else 0)
    return f"{bits:016x}"


def hamming_distance(h1: str, h2: str) -> int:
    return (int(h1, 16) ^ int(h2, 16)).bit_count()


def load_visual_catalog(account: str = DEFAULT_ACCOUNT) -> dict:
    cat = catalog_path_for(account)
    pod_root = _find_pod_assets_root(account)
    pod_cat = (pod_root / "visual-catalog.json") if pod_root else None
    for path in [p for p in (cat, pod_cat) if p is not None]:
        if path.is_file():
            try:
                data = json.loads(path.read_text(encoding="utf-8-sig"))
                if isinstance(data, dict) and isinstance(data.get("items"), list):
                    return data
            except (OSError, json.JSONDecodeError):
                pass
    return {"account": account, "version": 1, "count": 0, "items": []}


def _write_catalog(catalog: dict, account: str = DEFAULT_ACCOUNT) -> None:
    catalog["account"] = account
    catalog["count"] = len(catalog.get("items", []))
    text = json.dumps(catalog, indent=2, ensure_ascii=False) + "\n"
    cat = catalog_path_for(account)
    cat.parent.mkdir(parents=True, exist_ok=True)
    cat.write_text(text, encoding="utf-8")
    pod_root = _find_pod_assets_root(account)
    if pod_root and pod_root.is_dir():
        (pod_root / "visual-catalog.json").write_text(text, encoding="utf-8")


def update_visual_catalog(date_str: str, folder: Path, entries: list[dict], account: str = DEFAULT_ACCOUNT) -> None:
    """Upsert finalized artwork visual metadata (description + sha256 + dHash) into both catalog locations."""
    catalog = load_visual_catalog(account)
    repo_name = f"{account}_PodAssets_1"
    existing = [item for item in catalog["items"] if item.get("date") != date_str]
    for entry in entries:
        img_path = folder / entry["image"]
        slug = re.sub(r"^\d+-", "", Path(entry["image"]).stem)
        existing.append({
            "date": date_str,
            "slug": slug,
            "title": entry["title"],
            "topic": entry["topic"],
            "visualDescription": entry.get("visualDescription") or entry["description"],
            "inDesignText": entry.get("inDesignText", ""),
            "tags": entry["tags"],
            "image": entry["image"],
            "sha256": kit.sha256_file(img_path),
            "dhash": compute_dhash(img_path),
            "account": account,
            "repo": repo_name,
        })
    catalog["items"] = existing
    _write_catalog(catalog, account)


def sync_catalog_from_batches(batches_root: Path, account: str = DEFAULT_ACCOUNT) -> int:
    """Index all existing dated batches and individual folders under batches_root into visual-catalog.json."""
    items_by_key: dict[tuple[str, str], dict] = {
        (item.get("date", ""), item.get("slug", "")): item
        for item in load_visual_catalog(account).get("items", [])
        if item.get("date") and item.get("slug")
    }
    if not batches_root.is_dir():
        return len(items_by_key)
    for dated_dir in sorted(p for p in batches_root.iterdir() if p.is_dir() and re.fullmatch(r"\d{4}-\d{2}-\d{2}", p.name)):
        date_str = dated_dir.name
        plan_path = batches_root / ".work" / date_str / "plan.json"
        if plan_path.is_file():
            plan = json.loads(plan_path.read_text(encoding="utf-8-sig"))
            for entry in plan.get("entries", []):
                img_path = dated_dir / entry["image"]
                if not img_path.is_file():
                    continue
                slug = re.sub(r"^\d+-", "", Path(entry["image"]).stem)
                items_by_key[(date_str, slug)] = {
                    "date": date_str,
                    "slug": slug,
                    "title": entry["title"],
                    "topic": entry["topic"],
                    "visualDescription": entry.get("visualDescription") or entry["description"],
                    "inDesignText": entry.get("inDesignText", ""),
                    "tags": entry["tags"],
                    "image": entry["image"],
                    "sha256": kit.sha256_file(img_path),
                    "dhash": compute_dhash(img_path),
                }
            continue
        xlsx_files = sorted(p for p in dated_dir.glob("*.xlsx") if not p.name.startswith("~$"))
        if xlsx_files:
            for row in workbook_rows(xlsx_files[0]):
                if len(row) < 6 or not row[5]:
                    continue
                img_name = Path(row[5]).name
                img_path = dated_dir / img_name
                if not img_path.is_file():
                    continue
                slug = re.sub(r"^\d+-", "", Path(img_name).stem)
                items_by_key[(date_str, slug)] = {
                    "date": date_str,
                    "slug": slug,
                    "title": row[2],
                    "topic": row[1],
                    "visualDescription": row[3],
                    "inDesignText": "",
                    "tags": [t.strip() for t in row[4].split(",") if t.strip()],
                    "image": img_name,
                    "sha256": kit.sha256_file(img_path),
                    "dhash": compute_dhash(img_path),
                }
            continue
        for resolved in sorted(dated_dir.glob("*/upload-kit/listing.resolved.json")):
            art_dir = resolved.parent.parent
            data = json.loads(resolved.read_text(encoding="utf-8-sig"))
            img_name = data.get("mainImage") or Path(data.get("uploadFile", "")).name
            img_path = art_dir / img_name
            if not img_path.is_file():
                candidates = sorted(art_dir.glob("*.png"))
                if not candidates:
                    continue
                img_path = candidates[0]
                img_name = img_path.name
            slug = data.get("folderName") or art_dir.name
            items_by_key[(date_str, slug)] = {
                "date": date_str,
                "slug": slug,
                "title": data.get("title", slug),
                "topic": data.get("title", slug),
                "visualDescription": data.get("visualDescription") or data.get("description", ""),
                "inDesignText": data.get("inDesignText", ""),
                "tags": data.get("tags", []),
                "image": img_name,
                "sha256": kit.sha256_file(img_path),
                "dhash": compute_dhash(img_path),
            }
    repo_name = f"{account}_PodAssets_1"
    for item in items_by_key.values():
        item.setdefault("account", account)
        item.setdefault("repo", repo_name)
    catalog = {"account": account, "version": 1, "items": sorted(items_by_key.values(), key=lambda x: (x["date"], x["image"]))}
    _write_catalog(catalog, account)
    return len(catalog["items"])


def require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def parse_date(value: str) -> dt.date:
    date = dt.date.fromisoformat(value)
    require(date.isoformat() == value, "Use the local batch date in YYYY-MM-DD form.")
    return date


def _normalize(value: str) -> str:
    return " ".join(str(value or "").split()).casefold()


def _collect_existing_works(current_date: str) -> tuple[set[str], set[str], set[str]]:
    """Collect normalized titles, topics, and image slugs from visual-catalog.json and already created works."""
    titles: set[str] = set()
    topics: set[str] = set()
    slugs: set[str] = set()

    for item in load_visual_catalog().get("items", []):
        if item.get("date") == current_date:
            continue
        if item.get("title"):
            titles.add(_normalize(item["title"]))
        if item.get("topic"):
            topics.add(_normalize(item["topic"]))
        if item.get("slug"):
            slugs.add(str(item["slug"]).casefold())

    ledger_path = kit.WORKSPACE_ROOT / "redbubble-uploads.json"
    if ledger_path.is_file():
        try:
            ledger = json.loads(ledger_path.read_text(encoding="utf-8-sig"))
            for w in ledger.get("works", []):
                if w.get("title"):
                    titles.add(_normalize(w["title"]))
                if w.get("mainImage"):
                    slugs.add(re.sub(r"^\d+-", "", Path(w["mainImage"]).stem).casefold())
        except (OSError, json.JSONDecodeError):
            pass

    artworks_dir = kit.WORKSPACE_ROOT / "ArtWorks"
    if artworks_dir.is_dir():
        for listing_path in artworks_dir.glob("*/listing.json"):
            try:
                data = json.loads(listing_path.read_text(encoding="utf-8-sig"))
                if data.get("title"):
                    titles.add(_normalize(data["title"]))
            except (OSError, json.JSONDecodeError):
                pass
            slugs.add(listing_path.parent.name.casefold())

    batch_roots = [DEFAULT_ROOT]
    pod_assets_batches = kit.WORKSPACE_ROOT.parent / "pod_assets" / "DailyBatches"
    if pod_assets_batches.is_dir() and pod_assets_batches.resolve() != DEFAULT_ROOT.resolve():
        batch_roots.append(pod_assets_batches)

    for root in batch_roots:
        if not root.is_dir():
            continue
        for plan_file in root.glob(".work/*/plan.json"):
            if plan_file.parent.name == current_date:
                continue
            try:
                old_plan = json.loads(plan_file.read_text(encoding="utf-8-sig"))
                for item in old_plan.get("entries", []):
                    if item.get("title"):
                        titles.add(_normalize(item["title"]))
                    if item.get("topic"):
                        topics.add(_normalize(item["topic"]))
                    if item.get("image"):
                        slugs.add(re.sub(r"^\d+-", "", Path(item["image"]).stem).casefold())
            except (OSError, json.JSONDecodeError):
                pass
        for xlsx_file in root.glob("*/redbubble-listings-*.xlsx"):
            if xlsx_file.parent.name == current_date:
                continue
            try:
                for row in workbook_rows(xlsx_file):
                    if len(row) >= 6:
                        if row[1]:
                            topics.add(_normalize(row[1]))
                        if row[2]:
                            titles.add(_normalize(row[2]))
                        if row[5]:
                            slugs.add(re.sub(r"^\d+-", "", Path(row[5]).stem).casefold())
            except (OSError, zipfile.BadZipFile, ET.ParseError):
                pass

    return titles, topics, slugs


def load_plan(path: Path, date: str) -> list[dict]:
    plan = json.loads(path.read_text(encoding="utf-8-sig"))
    require(isinstance(plan, dict) and plan.get("date") == date, "Plan date does not match its folder.")
    entries = plan.get("entries")
    require(isinstance(entries, list) and len(entries) == COUNT, f"Plan must contain exactly {COUNT} entries.")
    config = kit.load_config()
    profile = kit.load_profile(kit.DEFAULT_PROFILE)
    prior_titles, prior_topics, prior_slugs = _collect_existing_works(date)
    used: dict[str, set[str]] = {key: set() for key in ("topic", "title", "description", "image", "prompt")}
    for index, entry in enumerate(entries, 1):
        require(isinstance(entry, dict), f"Entry {index} must be an object.")
        for key, seen in used.items():
            value = entry.get(key)
            require(isinstance(value, str) and value.strip() == value and bool(value),
                    f"Entry {index} requires a nonblank {key}.")
            normal = _normalize(value)
            require(normal not in seen, f"Entry {index} duplicates another {key}.")
            seen.add(normal)
        require(re.fullmatch(rf"{index:02d}-[a-z0-9]+(?:-[a-z0-9]+)*\.png", entry["image"]) is not None
                and len(entry["image"]) <= 78, f"Entry {index} needs a numbered, plain PNG filename.")
        entry_slug = re.sub(r"^\d+-", "", Path(entry["image"]).stem).casefold()
        require(_normalize(entry["title"]) not in prior_titles,
                f"Entry {index} title duplicates an already created work.")
        require(_normalize(entry["topic"]) not in prior_topics,
                f"Entry {index} topic duplicates an already created work.")
        require(entry_slug not in prior_slugs,
                f"Entry {index} image slug '{entry_slug}' duplicates an already created work.")
        require(len(entry["title"]) <= 100 and len(entry["description"]) <= 250,
                f"Entry {index} title or description is too long.")
        tags = entry.get("tags")
        require(isinstance(tags, list) and 1 <= len(tags) <= 15
                and all(isinstance(tag, str) and tag.strip() == tag and 1 <= len(tag) <= 50 and "," not in tag
                        for tag in tags), f"Entry {index} needs 1–15 tags, up to 50 characters each.")
        require(len({tag.casefold() for tag in tags}) == len(tags), f"Entry {index} has duplicate tags.")

        fan_art = entry.get("fanArt")
        if fan_art is not None:
            require(isinstance(fan_art, dict) and fan_art.get("confirmed") is True,
                    f"Entry {index} fanArt must set confirmed: true after verifying the live POD Fan Art Program.")
            platform = str(fan_art.get("platform", "redbubble")).strip().casefold()
            require(platform in {"redbubble", "teepublic"},
                    f"Entry {index} fanArt.platform must be 'redbubble' or 'teepublic' (other PODs do not allow open fan art).")
            partner = fan_art.get("partner")
            require(isinstance(partner, str) and bool(partner.strip()),
                    f"Entry {index} fanArt requires a nonblank partner name.")
            verified_date = fan_art.get("verifiedDate")
            require(isinstance(verified_date, str) and bool(verified_date.strip()),
                    f"Entry {index} fanArt requires verifiedDate (YYYY-MM-DD) confirming the program is live.")
            parse_date(verified_date.strip())
            req_tags = fan_art.get("requiredTags", [])
            require(isinstance(req_tags, list) and all(isinstance(t, str) and t.strip() for t in req_tags),
                    f"Entry {index} fanArt.requiredTags must be a list of nonblank strings.")
            tag_set = {t.casefold() for t in tags}
            missing_req = [t for t in req_tags if t.strip().casefold() not in tag_set]
            require(not missing_req,
                    f"Entry {index} fanArt is missing required partner tag(s): {', '.join(missing_req)}")
            legal_line = fan_art.get("legalLine")
            if isinstance(legal_line, str) and legal_line.strip():
                in_design = str(entry.get("inDesignText", ""))
                require(legal_line.strip().casefold() in in_design.casefold(),
                        f"Entry {index} fanArt requires legalLine in inDesignText.")

        screen_payload = {
            "title": entry["title"],
            "description": " ".join(filter(None, [
                entry["description"],
                entry.get("visualDescription", ""),
                entry.get("topic", ""),
                entry.get("prompt", ""),
                entry.get("inDesignText", ""),
            ])),
            "tags": tags,
        }
        screen = kit.screen_listing(screen_payload, config, profile, kit.Report())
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


def validate_images(folder: Path, entries: list[dict], workbook_name: str, current_date: str = "") -> None:
    names = {entry["image"] for entry in entries}
    actual = {item.name for item in folder.iterdir()}
    require(not (names - actual), f"Missing images: {', '.join(sorted(names - actual))}")
    extras = actual - names - {workbook_name}
    require(not extras, f"Unexpected items in delivery: {', '.join(sorted(extras))}")
    catalog_items = [item for item in load_visual_catalog().get("items", [])
                     if item.get("date") != current_date and item.get("dhash")]
    hashes: set[str] = set()
    batch_dhashes: list[tuple[str, str]] = []
    for entry in entries:
        image = entry["image"]
        img_path = folder / image
        digest = validate_png(img_path)
        require(digest not in hashes, f"Duplicate PNG content: {image}")
        hashes.add(digest)
        dhash = compute_dhash(img_path)
        for prev_img, prev_hash in batch_dhashes:
            require(hamming_distance(dhash, prev_hash) > DHASH_THRESHOLD,
                    f"Near-duplicate visual in batch: {image} is too similar to {prev_img}")
        for item in catalog_items:
            require(hamming_distance(dhash, item["dhash"]) > DHASH_THRESHOLD,
                    f"Near-duplicate visual in visual-catalog.json: {image} matches {item.get('date')}/{item.get('image')}")
        batch_dhashes.append((image, dhash))


def localized_metadata(value: dict, label: str) -> None:
    require(isinstance(value, dict) and {"title", "description", "tags"} <= value.keys(),
            f"{label} needs a title, description, and tags.")
    for field, limit in (("title", 100), ("description", 250)):
        text = value[field]
        require(isinstance(text, str) and text == text.strip() and 1 <= len(text) <= limit
                and not INVALID_CELL_CHARACTERS.search(text),
                f"{label} needs a nonblank {field} of up to {limit} characters.")
    tags = value["tags"]
    require(isinstance(tags, list) and 1 <= len(tags) <= 15
            and all(isinstance(tag, str) and tag == tag.strip() and 1 <= len(tag) <= 50 and "," not in tag
                    and not INVALID_CELL_CHARACTERS.search(tag)
                    for tag in tags), f"{label} needs 1–15 tags of up to 50 characters without commas.")
    require(len({tag.casefold() for tag in tags}) == len(tags), f"{label} has duplicate tags.")


def load_listing_copy(path: Path, date: str, entries: list[dict]) -> tuple[list[dict], list[list[str]]]:
    payload = json.loads(path.read_text(encoding="utf-8-sig"))
    require(isinstance(payload, dict) and payload.get("date") == date,
            "Listing localizations date does not match its folder.")
    records = payload.get("entries")
    require(isinstance(records, list) and len(records) == len(entries),
            f"{LOCALIZATIONS_FILENAME} must contain one record per artwork.")
    by_image = {}
    for record in records:
        require(isinstance(record, dict) and isinstance(record.get("image"), str),
                "Each localization needs its corresponding PNG filename.")
        image = record["image"]
        require(image not in by_image, f"Duplicate localization for {image}.")
        by_image[image] = record
    require(by_image.keys() == {entry["image"] for entry in entries},
            "Localization filenames do not match the plan.")

    config = kit.load_config()
    profile = kit.load_profile(kit.DEFAULT_PROFILE)
    listings, translations = [], []
    for entry in entries:
        image = entry["image"]
        record = by_image[image]
        artwork_languages = record.get("artworkLanguages", [])
        require(isinstance(artwork_languages, list) and all(
            isinstance(code, str) and re.fullmatch(r"[a-z]{2,3}", code)
            and code != "en" for code in artwork_languages
        ), f"{image}: artworkLanguages needs non-English language codes such as zh or ja.")
        require(len(set(artwork_languages)) == len(artwork_languages),
                f"{image}: artworkLanguages repeats a language.")
        languages = tuple(dict.fromkeys((*SUPPORTED_TRANSLATIONS, *artwork_languages)))
        require(set(record) - {"image", "artworkLanguages"} == set(languages),
                f"{image}: provide copy for {', '.join(languages)} and list any additional languages in artworkLanguages.")
        for code in languages:
            copy = record[code]
            localized_metadata(copy, f"{image} ({code})")
            hits = kit.screen_listing(copy, config, profile, kit.Report())["matches"]
            require(not hits, f"{image} ({code}) has local screening hits: "
                    f"{', '.join(hit['term'] for hit in hits)}")
            translations.append([image, code, copy["title"], copy["description"], ", ".join(copy["tags"])])

        listing = dict(entry)
        listing["title"] = " | ".join([entry["title"], *(record[code]["title"] for code in artwork_languages)])
        listing["description"] = " ".join([
            entry["description"], *(record[code]["description"] for code in artwork_languages)
        ])
        listing["tags"] = list(dict.fromkeys([*entry["tags"], *(
            tag for code in artwork_languages for tag in record[code]["tags"]
        )]))
        localized_metadata(listing, f"{image} (default listing)")
        listings.append(listing)
    return listings, translations


def workbook_rows(workbook: Path, sheet_part: str = "sheet1", columns: str = "ABCDEFG") -> list[list[str]]:
    with zipfile.ZipFile(workbook) as package:
        shared = []
        if "xl/sharedStrings.xml" in package.namelist():
            strings = ET.fromstring(package.read("xl/sharedStrings.xml"))
            shared = ["".join(text.text or "" for text in item.findall(".//s:t", NS)) for item in strings]
        sheet = ET.fromstring(package.read(f"xl/worksheets/{sheet_part}.xml"))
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
            rows.append([cells.get(col, "") for col in columns])
    return rows


def validate_workbook(workbook: Path, final: Path, date: dt.date, entries: list[dict],
                      translations: list[list[str]] | None = None) -> None:
    serial = (date - dt.date(1899, 12, 30)).days
    expected = [[str(serial), entry["topic"], entry["title"], entry["description"],
                 ", ".join(entry["tags"]), entry["image"], str(final / entry["image"])] for entry in entries]
    require(workbook_rows(workbook) == expected, "Excel rows do not exactly match the 30 approved image records.")
    if translations:
        require(workbook_rows(workbook, "sheet2", "ABCDE") == translations,
                "Excel Translations rows do not match the approved localized copy and filenames.")


def write_workbook(args, state: Path, final: Path, date: str, entries: list[dict],
                   translations: list[list[str]], output: Path) -> None:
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
            payload = {
                "date": date,
                "entries": [dict(entry, imagePath=str(final / entry["image"])) for entry in entries],
                "translations": translations,
            }
            input_path = runtime / "listings.json"
            input_path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
            exported = runtime / output.name
            subprocess.run([str(args.node.resolve()), str(builder), str(input_path), str(exported),
                            str(state / "workbook-preview.png")], check=True)
            validate_workbook(exported, final, parse_date(date), entries, translations)
            exported.replace(output)
        finally:
            if os.name == "nt":
                os.rmdir(modules)  # Remove the junction itself, never its target.
            else:
                modules.unlink()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("date", nargs="?")
    parser.add_argument("--root", type=Path, default=DEFAULT_ROOT)
    parser.add_argument("--check-plan", action="store_true")
    parser.add_argument("--check-localizations", action="store_true",
                        help="Validate default and localized listing copy for the date.")
    parser.add_argument("--refresh-listings", action="store_true",
                        help="Replace the workbook in an existing dated batch using the approved copy.")
    parser.add_argument("--sync-catalog", action="store_true")
    parser.add_argument("--account", choices=ACCOUNTS, default=DEFAULT_ACCOUNT,
                        help="POD account archive to update (SutharWorks or EarthlyGlamour).")
    parser.add_argument("--node", type=Path)
    parser.add_argument("--node-modules", type=Path)
    args = parser.parse_args()
    try:
        if args.sync_catalog:
            batches_root = args.root.resolve()
            if not batches_root.is_dir():
                pod_root = _find_pod_assets_root(args.account)
                if pod_root and (pod_root / "DailyBatches").is_dir():
                    batches_root = (pod_root / "DailyBatches").resolve()
            count = sync_catalog_from_batches(batches_root, account=args.account)
            pod_root = _find_pod_assets_root(args.account)
            print(json.dumps({
                "account": args.account,
                "synced": count,
                "catalog": str(catalog_path_for(args.account)),
                "podAssetsCatalog": str((pod_root / "visual-catalog.json") if pod_root else ""),
            }, ensure_ascii=False))
            return 0
        require(bool(args.date), "Pass a batch date (YYYY-MM-DD) or --sync-catalog.")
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
        localizations = state / LOCALIZATIONS_FILENAME
        if localizations.is_file():
            listings, translations = load_listing_copy(localizations, args.date, entries)
        else:
            require(final.is_dir() and not (args.refresh_listings or args.check_localizations),
                    f"Prepare {LOCALIZATIONS_FILENAME} in {state} before building the workbook.")
            listings, translations = entries, []
        if args.check_localizations:
            print(json.dumps({"date": args.date, "listings": len(listings), "translations": len(translations)}))
            return 0
        if args.refresh_listings:
            require(final.is_dir(), "Refresh listings only after the dated batch is complete.")
            require({entry["image"] for entry in entries} == {file.name for file in final.glob("*.png")
                                                            if file.is_file()},
                    "The PNG filenames in the completed folder do not match the plan.")
            write_workbook(args, state, final, args.date, listings, translations, final / workbook_name)
            print(json.dumps({"date": args.date, "rows": len(listings), "translations": len(translations),
                              "workbook": str(final / workbook_name)}, ensure_ascii=False))
            return 0
        if final.exists():
            validate_images(final, entries, workbook_name, args.date)
            validate_workbook(final / workbook_name, final, date, listings, translations)
            update_visual_catalog(args.date, final, entries, account=args.account)
        else:
            validate_images(staging, entries, workbook_name, args.date)
            write_workbook(args, state, final, args.date, listings, translations, staging / workbook_name)
            require(not final.exists(), f"Batch folder appeared during preparation: {final}")
            staging.rename(final)
            update_visual_catalog(args.date, final, entries, account=args.account)
        print(json.dumps({"date": args.date, "pngs": COUNT, "rows": COUNT, "folder": str(final),
                          "workbook": str(final / workbook_name)}, ensure_ascii=False))
        return 0
    except (OSError, ValueError, TypeError, KeyError, zipfile.BadZipFile, ET.ParseError,
            subprocess.CalledProcessError) as error:
        parser.exit(1, f"Daily batch remains incomplete: {error}\n")


if __name__ == "__main__":
    raise SystemExit(main())
