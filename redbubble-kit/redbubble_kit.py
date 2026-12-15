#!/usr/bin/env python3
"""Prepare Redbubble uploads: listing checks, image cleanup, previews, and a manual upload sheet.

Redbubble's Community and Content Guidelines prohibit uploading, listing, or managing works with
bots, scripts, or other automated tools. This kit never contacts Redbubble. It automates the work
around an upload and writes an HTML sheet that you follow in the Redbubble uploader by hand.

Commands:
  inspect <folder> [--preview]      Output compact JSON of images, sizes, ledger hits, and seller defaults
  rework <image> [options]          Lossless full-resolution PNG rework (clean, center, margin, size, DPI)
  prepare <folder>... | --all       Resolve the listing, screen copy, clean images, write upload-kit/
  record <folder> --work <url|id>   Record a published work so it isn't uploaded twice
  status [--json] [--stats]         Show recorded works, upload queue, missing listings, and tag stats
  export-csv [--out <file>]         Export workspace catalog and status to an Excel-friendly CSV
  import-csv <file> [--overwrite]   Create schema-valid listing.json files in bulk from a CSV
"""
from __future__ import annotations

import argparse
import collections
import csv
import datetime as dt
import hashlib
import html
import json
import math
import os
import re
import struct
import sys
import urllib.parse
import webbrowser
from pathlib import Path

try:
    from PIL import Image, ImageChops, ImageFilter, PngImagePlugin
except ImportError:  # pragma: no cover
    sys.exit("Pillow is required: python -m pip install Pillow")

KIT_VERSION = "1.3.1"
KIT_DIR = Path(__file__).resolve().parent
WORKSPACE_ROOT = KIT_DIR.parent
DEFAULT_ROOT = WORKSPACE_ROOT / "ArtWorks"
DEFAULT_LEDGER = WORKSPACE_ROOT / "redbubble-uploads.json"
DEFAULT_PROFILE = KIT_DIR / "seller-profile.json"
CONFIG_PATH = KIT_DIR / "config.json"
TEMPLATE_PATH = KIT_DIR / "upload-sheet.template.html"
OUT_DIRNAME = "upload-kit"
IMAGE_EXTS = (".png", ".jpg", ".jpeg")
MAX_FILE_BYTES = 300 * 1024 * 1024
MAX_SIDE_PX = 13500
GENERATED_PATTERNS = ("preview-*.png", "ai-preview-*.png", "cut-*.png", "*-clean.png",
                      "listing.resolved.json", "qa-report.json", "upload-sheet.html")
SKIP_DIRS = {"redbubble-kit", OUT_DIRNAME}

Image.MAX_IMAGE_PIXELS = MAX_SIDE_PX * MAX_SIDE_PX + 1

for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(errors="replace")
    except (AttributeError, ValueError):
        pass


class Report:
    def __init__(self) -> None:
        self.errors: list[str] = []
        self.warnings: list[str] = []
        self.notes: list[str] = []

    def error(self, msg: str) -> None:
        self.errors.append(msg)

    def warn(self, msg: str) -> None:
        self.warnings.append(msg)

    def note(self, msg: str) -> None:
        self.notes.append(msg)


def load_config() -> dict:
    return json.loads(CONFIG_PATH.read_text(encoding="utf-8"))


def load_profile(path: Path | None) -> dict:
    if path and path.is_file():
        try:
            data = json.loads(path.read_text(encoding="utf-8-sig"))
        except json.JSONDecodeError as exc:
            print(f"Warning: {path} isn't valid JSON ({exc}); ignoring profile.", file=sys.stderr)
            return {}
        if isinstance(data, dict):
            return data
    return {}


def esc(value) -> str:
    return html.escape(str(value), quote=True)


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-") or "item"


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def fmt_bytes(n: float) -> str:
    for unit in ("B", "KB", "MB", "GB"):
        if n < 1024 or unit == "GB":
            return f"{n:.0f} {unit}" if unit == "B" else f"{n:.1f} {unit}"
        n /= 1024
    return f"{n:.1f} GB"


def now_iso() -> str:
    return dt.datetime.now().astimezone().isoformat(timespec="seconds")


def same_path(a, b) -> bool:
    try:
        return os.path.normcase(str(Path(a).resolve())) == os.path.normcase(str(Path(b).resolve()))
    except (OSError, TypeError):
        return False


# ---------------------------------------------------------------- markdown listing

HEADING_RE = re.compile(r"^(#{1,6})\s+(.+?)\s*#*\s*$")
FENCE_RE = re.compile(r"^\s*(```|~~~)")
BOLD_RE = re.compile(r"\*\*(.+?)\*\*")
LINK_RE = re.compile(r"\[([^\]]+)\]\(([^)\s]+)\)")
FILE_RE = re.compile(r"[\w.\-]+\.(?:png|jpe?g)\b", re.I)
SEP_RE = re.compile(r"^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$")
OFF_RE = re.compile(r"\b(?:leave|keep|turn|switch)\b[^.;]{0,40}?\boff\b(?!-)"
                    r"|\b(?:do not|don't)\s+(?:enable|offer|sell)\b|^\W*disable\b", re.I)
OPTIONAL_RE = re.compile(r"^\W*optional\b|\(optional\)", re.I)
WORK_ID_RE = re.compile(r"(?:^|/)(\d{6,12})(?=$|[/?#])")


def split_sections(text: str) -> list[list]:
    """Return [level, title, lines] per H1/H2 heading; deeper headings stay in their section."""
    sections: list[list] = [[0, "", []]]
    in_fence = False
    for line in text.splitlines():
        if FENCE_RE.match(line):
            in_fence = not in_fence
        match = None if in_fence else HEADING_RE.match(line)
        if match and len(match.group(1)) <= 2:
            sections.append([len(match.group(1)), match.group(2).strip(), []])
        else:
            sections[-1][2].append(line)
    return sections


def section_body(sections: list[list], predicate) -> str:
    return "\n".join("\n".join(s[2]) for s in sections if s[0] >= 1 and predicate(s[1].strip().lower()))


def paragraphs(text: str) -> list[str]:
    paras, current = [], []
    for line in text.splitlines():
        if line.strip():
            current.append(line.strip())
        elif current:
            paras.append(" ".join(current))
            current = []
    if current:
        paras.append(" ".join(current))
    return paras


def strip_md(text: str) -> str:
    text = LINK_RE.sub(lambda m: m.group(1), text)
    return re.sub(r"(\*\*|__|`)", "", text).strip()


def parse_tags(text: str) -> list[str]:
    tags = []
    for line in text.splitlines():
        line = re.sub(r"^\s*(?:[-*+]|\d+[.)])\s+", "", line.strip())
        for part in line.split(","):
            tag = re.sub(r"\s+", " ", strip_md(part).strip().strip("\"'").lstrip("#").strip())
            if tag:
                tags.append(tag)
    return tags


def split_row(line: str) -> list[str]:
    s = line.strip()
    if s.startswith("|"):
        s = s[1:]
    if s.endswith("|") and not s.endswith("\\|"):
        s = s[:-1]
    return [cell.strip().replace("\\|", "|") for cell in re.split(r"(?<!\\)\|", s)]


def find_tables(lines: list[str]) -> list[tuple[list[str], list[list[str]]]]:
    tables, i = [], 0
    while i < len(lines) - 1:
        if lines[i].lstrip().startswith("|") and SEP_RE.match(lines[i + 1]):
            header, rows, i = split_row(lines[i]), [], i + 2
            while i < len(lines) and lines[i].lstrip().startswith("|"):
                rows.append(split_row(lines[i]))
                i += 1
            tables.append((header, rows))
        else:
            i += 1
    return tables


def match_group(product_cell: str, row_text: str, groups: list[dict]) -> str | None:
    lowered = product_cell.lower()
    for group in groups:
        if group["name"].lower() in lowered:
            return group["name"]
    for group in groups:
        if re.search(re.escape(group["name"]) + r"\s*(?:→|->|>)\s*edit", row_text, re.I):
            return group["name"]
    for text in (product_cell, row_text):
        best, best_len = None, 0
        for group in groups:
            for keyword in group["keywords"]:
                if len(keyword) > best_len and re.search(r"\b" + re.escape(keyword), text, re.I):
                    best, best_len = group["name"], len(keyword)
            for keyword in group.get("exactKeywords") or []:
                if len(keyword) > best_len and _term_pattern(keyword).search(text):
                    best, best_len = group["name"], len(keyword)
        if best:
            return best
    return None


def row_status(product_cell: str, instructions: str) -> str:
    if OPTIONAL_RE.search(strip_md(instructions)) or OPTIONAL_RE.search(product_cell):
        return "optional"
    first = re.split(r"(?<=[.!?])\s+", strip_md(instructions), maxsplit=1)[0] if instructions.strip() else ""
    if OFF_RE.search(first) or OFF_RE.search(product_cell):
        return "off"
    return "on"


def canonical(value, options: list[str]):
    if not isinstance(value, str):
        return value
    lookup = {o.lower(): o for o in options}
    return lookup.get(value.strip().lower(), value.strip())


def detect_settings(text: str, cfg: dict) -> dict:
    lcfg, rcfg = cfg["listing"], cfg["redbubble"]
    bolds = [strip_md(b) for b in BOLD_RE.findall(text)]
    media: list[str] = []
    for b in bolds:
        c = canonical(b, lcfg["mediaOptions"])
        if c in lcfg["mediaOptions"] and c not in media:
            media.append(c)
    visibility = next((canonical(b, lcfg["visibilityOptions"]) for b in bolds
                       if canonical(b, lcfg["visibilityOptions"]) in lcfg["visibilityOptions"]), None)
    mature = (re.search(r"\*\*(yes|no)\*\*[^.\n]{0,40}?\bmature\b", text, re.I)
              or re.search(r"\bmature(?:\s+content)?\b[^.\n]{0,30}?\*\*(yes|no)\*\*", text, re.I))
    collection = (re.search(r"\*\*([^*]+?)\*\*\s+collection\b", text, re.I)
                  or re.search(r"\bcollection\s*[:\-–]\s*\*\*([^*]+?)\*\*", text, re.I))
    default = None
    for sentence in re.split(r"(?<=[.!?])\s+|\n+", text):
        if "default" in sentence.lower():
            for b in BOLD_RE.findall(sentence):
                c = canonical(strip_md(b), rcfg["defaultProductOptions"])
                if c in rcfg["defaultProductOptions"]:
                    default = c
                    break
        if default:
            break
    return {
        "defaultProduct": default,
        "media": media,
        "collection": strip_md(collection.group(1)) if collection else None,
        "visibility": visibility,
        "matureContent": mature.group(1).capitalize() if mature else None,
    }


FILENAME_DIMS_RE = re.compile(r"(?:^|[^0-9])(\d{3,5})\s*[x×]\s*(\d{3,5})(?=$|[^0-9])", re.I)
PREVIEW_PREFIXES = ("preview-", "ai-preview-", "cut-")


def is_preview_artifact(path: Path) -> bool:
    stem = path.stem.lower()
    if stem.startswith(PREVIEW_PREFIXES):
        return True
    return any(part.lower() == OUT_DIRNAME for part in path.parts)


def filename_declared_dims(name: str) -> tuple[int, int] | None:
    match = FILENAME_DIMS_RE.search(Path(name).stem)
    if not match:
        return None
    w, h = int(match.group(1)), int(match.group(2))
    # Ignore small physical inch specs like 4x6 or 5x7 in filenames
    if 300 <= w <= 20000 and 300 <= h <= 20000:
        return (w, h)
    return None


def resolve_image_name(name: str, folder: Path) -> str | None:
    name = urllib.parse.unquote(name.strip())
    if re.match(r"[a-z]+://", name, re.I) or not name.lower().endswith(IMAGE_EXTS):
        return None
    path = (folder / name).resolve()
    root = folder.resolve()
    if path.is_file() and (path.parent == root or root in path.parents):
        return path.relative_to(root).as_posix()
    return None


def folder_images(folder: Path) -> list[str]:
    return [p.name for p in sorted(folder.iterdir())
            if p.is_file() and p.suffix.lower() in IMAGE_EXTS
            and not p.stem.lower().endswith("-clean")
            and not p.stem.lower().startswith(PREVIEW_PREFIXES)]


def parse_markdown_listing(path: Path, folder: Path, cfg: dict, report: Report) -> dict:
    text = path.read_text(encoding="utf-8-sig")
    sections = split_sections(text)
    groups = cfg["redbubble"]["productGroups"]

    title_paras = paragraphs(section_body(sections, lambda t: t == "title"))
    title = strip_md(title_paras[0]) if title_paras else ""
    if not title:
        title = strip_md(next((s[1] for s in sections if s[0] == 1), ""))
        if title:
            report.warn("The listing has no '## Title' section, so the H1 heading is used as the title.")
    description = "\n\n".join(strip_md(p) for p in paragraphs(section_body(sections, lambda t: t == "description")))
    tags = parse_tags(section_body(sections, lambda t: t in ("tags", "keywords")))

    products = []
    for header, rows in find_tables(text.splitlines()):
        lowered = [h.lower() for h in header]
        if not any("product" in h for h in lowered):
            continue
        pc = next(i for i, h in enumerate(lowered) if "product" in h)
        sc = next((i for i, h in enumerate(lowered) if "size" in h), None)
        ic = next((i for i, h in enumerate(lowered)
                   if any(k in h for k in ("placement", "availability", "instruction", "setup", "note"))),
                  len(lowered) - 1)
        for row in rows:
            cells = row + [""] * (len(lowered) - len(row))
            product = strip_md(cells[pc])
            if not product:
                continue
            sizes = cells[sc] if sc is not None and sc != ic else ""
            instructions = cells[ic] if ic != pc else ""
            row_text = " ".join(cells)
            image = next((n for n in (resolve_image_name(f, folder) for f in FILE_RE.findall(row_text)) if n), None)
            group = match_group(product, row_text, groups)
            if group is None:
                report.warn(f"The product row '{product}' doesn't match a Redbubble product group. Set it up by hand.")
            products.append({"group": group, "status": row_status(product, instructions), "product": product,
                             "sizes": sizes, "instructions": instructions, "image": image})
        break

    names = []
    for s in sections:
        if s[0] >= 1 and re.fullmatch(r"(artworks?|artwork files?|files|images?|design files?)", s[1].strip().lower()):
            body = "\n".join(s[2])
            names += [m.group(2) for m in LINK_RE.finditer(body)] + FILE_RE.findall(body)
    if not names:
        names = [m.group(2) for m in LINK_RE.finditer(text)] + FILE_RE.findall(text)
    candidates: list[str] = []
    for name in names:
        resolved = resolve_image_name(name, folder)
        if resolved and resolved not in candidates:
            candidates.append(resolved)
    replacements = {p["image"] for p in products if p["image"]}
    listed = [c for c in candidates if c not in replacements]
    others = [n for n in folder_images(folder) if n not in replacements and n not in candidates]
    main = listed[0] if listed else others[0] if others else (candidates or [None])[0]
    if not listed and len(others) > 1:
        report.warn(f"The listing doesn't name the main image, so {main} is used. "
                    f"Name it in an '## Artwork' section to choose another.")
    for p in products:
        if p["image"] == main:
            p["image"] = None

    notes = "\n\n".join(f"### {s[1]}\n" + "\n".join(s[2]).strip()
                        for s in sections if s[0] >= 1 and "note" in s[1].lower())
    steps = "\n".join(line for line in section_body(sections, lambda t: "upload" in t).splitlines()
                      if not line.lstrip().startswith("|"))
    references = [{"label": strip_md(m.group(1)), "url": m.group(2)}
                  for m in LINK_RE.finditer(section_body(sections, lambda t: "reference" in t))
                  if m.group(2).startswith(("http://", "https://"))]

    return {
        "title": title,
        "description": description,
        "tags": tags,
        "mainImage": main,
        "template": None,
        "translations": {},
        "products": products,
        "settings": detect_settings(text, cfg),
        "notes": notes,
        "steps": steps.strip(),
        "references": references,
    }


def load_json_listing(path: Path, folder: Path, cfg: dict, report: Report) -> dict | None:
    try:
        data = json.loads(path.read_text(encoding="utf-8-sig"))
    except json.JSONDecodeError as exc:
        report.error(f"listing.json isn't valid JSON: {exc}")
        return None
    if not isinstance(data, dict):
        report.error("listing.json must contain a JSON object.")
        return None
    known = {"$schema", "schemaVersion", "title", "description", "tags", "mainImage", "template",
             "translations", "products", "settings", "notes", "references"}
    unknown = sorted(set(data) - known)
    if unknown:
        report.warn(f"listing.json has unknown fields that are ignored: {', '.join(unknown)}.")
    lcfg, rcfg = cfg["listing"], cfg["redbubble"]
    group_names = [g["name"] for g in rcfg["productGroups"]]

    tags = data.get("tags", [])
    tags = parse_tags(tags) if isinstance(tags, str) else [str(t).strip() for t in tags if str(t).strip()]

    products = []
    for i, raw in enumerate(data.get("products") or [], 1):
        if not isinstance(raw, dict):
            report.error(f"products[{i}] must be an object.")
            continue
        group = canonical(raw.get("group", ""), group_names)
        if group not in group_names:
            report.error(f"products[{i}].group '{raw.get('group')}' isn't a Redbubble product group "
                         f"(see redbubble-kit/listing.schema.json).")
            group = None
        status = str(raw.get("status", "on")).lower()
        if status not in ("on", "optional", "off"):
            report.error(f"products[{i}].status must be on, optional, or off.")
            status = "on"
        image = None
        if raw.get("image"):
            image = resolve_image_name(str(raw["image"]), folder)
            if image is None:
                report.error(f"products[{i}].image '{raw['image']}' isn't an image file in the artwork folder.")
        products.append({"group": group, "status": status, "product": str(raw.get("product") or group or ""),
                         "sizes": str(raw.get("sizes", "")), "instructions": str(raw.get("instructions", "")),
                         "image": image})

    settings_raw = data.get("settings") or {}
    media = settings_raw.get("media") or []
    if isinstance(media, str):
        media = [media]
    settings = {
        "defaultProduct": canonical(settings_raw.get("defaultProduct"), rcfg["defaultProductOptions"]),
        "media": [canonical(m, lcfg["mediaOptions"]) for m in media],
        "collection": settings_raw.get("collection") or None,
        "visibility": canonical(settings_raw.get("visibility"), lcfg["visibilityOptions"]),
        "matureContent": canonical(settings_raw.get("matureContent"), lcfg["matureOptions"]),
    }

    main = data.get("mainImage")
    main_resolved = resolve_image_name(str(main), folder) if main else None
    if main and not main_resolved:
        report.error(f"mainImage '{main}' isn't an image file in the artwork folder.")
    if not main:
        images = folder_images(folder)
        main_resolved = images[0] if images else None
        if main_resolved:
            report.warn(f"listing.json has no mainImage, so {main_resolved} is used.")

    allowed_langs = set(lcfg.get("translationLanguages", ["de", "fr", "es"]))
    translations: dict[str, dict] = {}
    raw_trans = data.get("translations")
    if raw_trans is not None:
        if not isinstance(raw_trans, dict):
            report.error("translations must be an object keyed by language code (de, fr, es).")
        else:
            for lang, entry in raw_trans.items():
                code = str(lang).strip().lower()
                if code not in allowed_langs:
                    report.warn(f"translations.{lang} isn't a supported Redbubble language "
                                f"({', '.join(sorted(allowed_langs))}) and is ignored.")
                    continue
                if not isinstance(entry, dict):
                    report.error(f"translations.{code} must be an object.")
                    continue
                t_tags = entry.get("tags", [])
                t_tags = (parse_tags(t_tags) if isinstance(t_tags, str)
                          else [str(t).strip() for t in t_tags if str(t).strip()])
                translations[code] = {
                    "title": str(entry.get("title") or "").strip(),
                    "description": str(entry.get("description") or "").strip(),
                    "tags": t_tags,
                }

    references = [{"label": str(r.get("label") or r.get("url")), "url": str(r.get("url"))}
                  for r in data.get("references") or []
                  if isinstance(r, dict) and str(r.get("url", "")).startswith(("http://", "https://"))]
    template_ref = str(data["template"]).strip() if data.get("template") else None
    return {
        "title": str(data.get("title") or "").strip(),
        "description": str(data.get("description") or "").strip(),
        "tags": tags,
        "mainImage": main_resolved,
        "template": template_ref,
        "translations": translations,
        "products": products,
        "settings": settings,
        "notes": str(data.get("notes") or ""),
        "steps": "",
        "references": references,
    }


def find_listing_source(folder: Path) -> Path | None:
    candidate = folder / "listing.json"
    if candidate.is_file():
        return candidate
    mds = sorted(folder.glob("*-redbubble-listing.md")) or sorted(
        p for p in folder.glob("*.md") if "listing" in p.name.lower())
    return mds[0] if mds else None


def resolve_listing(folder: Path, cfg: dict, report: Report) -> dict | None:
    source = find_listing_source(folder)
    if source is None:
        report.error("No listing found. Add a *-redbubble-listing.md file, or create listing.json with "
                     ".github/prompts/redbubble-listing.prompt.md.")
        return None
    if source.suffix.lower() == ".json":
        listing = load_json_listing(source, folder, cfg, report)
    else:
        listing = parse_markdown_listing(source, folder, cfg, report)
    if listing is not None:
        listing["source"] = source.name
        listing["sourceType"] = "json" if source.suffix.lower() == ".json" else "markdown"
    return listing


def validate_listing(listing: dict, cfg: dict, report: Report, profile: dict | None = None) -> None:
    lcfg, rcfg = cfg["listing"], cfg["redbubble"]
    title = listing["title"]
    if not title:
        report.error("The listing has no title.")
    else:
        words = len(title.split())
        if not lcfg["titleWordsMin"] <= words <= lcfg["titleWordsMax"]:
            report.warn(f"The title has {words} words. Redbubble suggests "
                        f"{lcfg['titleWordsMin']}-{lcfg['titleWordsMax']}.")
    if not listing["description"]:
        report.warn("The listing has no description.")
    else:
        desc_max = lcfg.get("descriptionWarnChars")
        if desc_max and len(listing["description"]) > desc_max:
            report.warn(f"The description is {len(listing['description'])} characters. "
                        f"Redbubble's Uploading Work guide suggests up to {desc_max} characters.")

    seen, unique = set(), []
    for tag in listing["tags"]:
        if tag.lower() in seen:
            report.warn(f"Removed the duplicate tag '{tag}'.")
            continue
        seen.add(tag.lower())
        unique.append(tag)
    listing["tags"] = unique
    if not unique:
        report.error("The listing has no tags.")
    if len(unique) > lcfg["maxTags"]:
        report.error(f"The listing has {len(unique)} tags. Redbubble allows {lcfg['maxTags']}.")
    for tag in unique:
        if len(tag) > lcfg["maxTagLength"]:
            report.error(f"The tag '{tag}' is longer than {lcfg['maxTagLength']} characters.")

    for lang, entry in (listing.get("translations") or {}).items():
        t_seen, t_unique = set(), []
        for tag in entry.get("tags") or []:
            if tag.lower() in t_seen:
                report.warn(f"Removed duplicate {lang.upper()} tag '{tag}'.")
                continue
            t_seen.add(tag.lower())
            t_unique.append(tag)
        entry["tags"] = t_unique
        if len(t_unique) > lcfg["maxTags"]:
            report.error(f"translations.{lang} has {len(t_unique)} tags. Redbubble allows {lcfg['maxTags']}.")
        for tag in t_unique:
            if len(tag) > lcfg["maxTagLength"]:
                report.error(f"translations.{lang} tag '{tag}' is longer than {lcfg['maxTagLength']} characters.")

    if not listing["mainImage"]:
        report.error("No artwork image was found for the upload.")
    elif is_preview_artifact(Path(listing["mainImage"])):
        report.error(f"mainImage '{listing['mainImage']}' is a downscaled preview thumbnail inside {OUT_DIRNAME}/, "
                     f"not full-resolution artwork. Point mainImage at your original source PNG instead.")
    for p in listing.get("products") or []:
        if p.get("image") and is_preview_artifact(Path(p["image"])):
            report.error(f"Product '{p.get('product')}' uses '{p['image']}', which is a downscaled preview thumbnail. "
                         f"Point it at a full-resolution source PNG instead.")

    settings = listing["settings"]
    labels = {"defaultProduct": "Default product", "collection": "Collection", "visibility": "Visibility",
              "matureContent": "Mature content"}
    for key, label in labels.items():
        if not settings.get(key):
            report.warn(f"{label} isn't in the listing. Choose it in the uploader.")
    if not settings.get("media"):
        report.warn("Media isn't in the listing. Choose it in the uploader.")
    if settings.get("defaultProduct") and settings["defaultProduct"] not in rcfg["defaultProductOptions"]:
        report.error(f"Default product '{settings['defaultProduct']}' isn't a Redbubble product option.")
    for medium in settings.get("media") or []:
        if medium not in lcfg["mediaOptions"]:
            report.error(f"Media '{medium}' isn't a Redbubble option ({', '.join(lcfg['mediaOptions'])}).")
    if len(settings.get("media") or []) > lcfg["maxMedia"]:
        report.error(f"Redbubble allows {lcfg['maxMedia']} media choices; the listing has {len(settings['media'])}.")
    if settings.get("visibility") and settings["visibility"] not in lcfg["visibilityOptions"]:
        report.error(f"Visibility '{settings['visibility']}' isn't a Redbubble option.")
    if settings.get("matureContent") and settings["matureContent"] not in lcfg["matureOptions"]:
        report.error("Mature content must be Yes or No.")
    known_collections = [str(c) for c in (profile or {}).get("collections") or [] if str(c).strip()]
    col = settings.get("collection")
    if col and known_collections and col not in known_collections:
        ci = {c.lower(): c for c in known_collections}
        if col.lower() in ci:
            report.warn(f"Collection '{col}' differs in casing from '{ci[col.lower()]}' in seller-profile.json.")
        else:
            report.warn(f"Collection '{col}' isn't in seller-profile.json ({', '.join(known_collections)}). "
                        f"Check the spelling or add it to your Redbubble account and seller-profile.json.")
    if not listing["products"]:
        report.warn("The listing doesn't say which products to offer, so check every group in the uploader.")


# ---------------------------------------------------------------- screening & templates

LANG_LABELS = {"de": "Deutsch (DE)", "fr": "Français (FR)", "es": "Español (ES)"}


def _term_pattern(term: str) -> re.Pattern:
    return re.compile(r"(?<!\w)" + re.escape(term) + r"(?!\w)", re.I)


def screen_listing(listing: dict, cfg: dict, profile: dict | None, report: Report) -> dict:
    """Local pre-screen for trademarked brands, custom blacklist, print claims, tag spam, and mature hints.

    This is a fast local screening aid, not legal advice; always verify anchor phrases on tmsearch.uspto.gov.
    """
    scfg = cfg.get("screening") or {}
    pscreen = (profile or {}).get("screening") or {}
    whitelist = {str(w).strip().lower() for w in pscreen.get("whitelist") or [] if str(w).strip()}
    blacklist = [str(w).strip().lower() for w in pscreen.get("blacklist") or [] if str(w).strip()]

    text_fields: list[tuple[str, str]] = [
        ("title", listing.get("title") or ""),
        ("description", listing.get("description") or ""),
    ]
    for tag in listing.get("tags") or []:
        text_fields.append(("tag", tag))
    for lang, entry in (listing.get("translations") or {}).items():
        if entry.get("title"):
            text_fields.append((f"title ({lang})", entry["title"]))
        if entry.get("description"):
            text_fields.append((f"description ({lang})", entry["description"]))
        for tag in entry.get("tags") or []:
            text_fields.append((f"tag ({lang})", tag))

    matches: list[dict] = []
    seen_hits: set[tuple[str, str, str]] = set()

    def scan(terms: list[str], category: str, risk: str, fields: list[tuple[str, str]], reason: str) -> None:
        for raw_term in terms:
            term = str(raw_term).strip().lower()
            if not term or term in whitelist:
                continue
            pat = _term_pattern(term)
            for fname, fval in fields:
                if fval and pat.search(fval):
                    key = (category, term, fname)
                    if key in seen_hits:
                        continue
                    seen_hits.add(key)
                    matches.append({"term": term, "category": category, "risk": risk,
                                    "field": fname, "reason": reason})

    scan(blacklist, "blacklist", "high", text_fields,
         "Matches your seller-profile.json blacklist.")
    scan(scfg.get("trademarkBrands") or [], "trademark", "high", text_fields,
         "Protected brand or franchise name — high IP takedown risk.")
    if (listing.get("settings") or {}).get("matureContent") != "Yes":
        scan(scfg.get("matureHints") or [], "mature", "high", text_fields,
             "May require Mature Content = Yes under Redbubble's guidelines.")
    scan(scfg.get("materialClaimWords") or [], "material-claim", "medium", text_fields,
         "Implies a physical material/finish that standard prints don't actually have.")
    tag_fields = [(f, v) for f, v in text_fields if f.startswith("tag")]
    scan(scfg.get("productSpamWords") or [], "product-spam", "low", tag_fields,
         "Redbubble appends product types automatically; remove product/promo words from tags.")

    rank = {"clean": 0, "low": 1, "medium": 2, "high": 3}
    overall = "clean"
    for m in matches:
        if rank[m["risk"]] > rank[overall]:
            overall = m["risk"]

    by_cat: dict[str, list[dict]] = collections.defaultdict(list)
    for m in matches:
        by_cat[m["category"]].append(m)
    for cat, items in by_cat.items():
        terms = ", ".join(dict.fromkeys(i["term"] for i in items))
        risk_tag = items[0]["risk"].upper()
        report.warn(f"[Screen {risk_tag}] {cat}: found {terms}. {items[0]['reason']}")

    anchor_count = int(scfg.get("anchorTagCount", 4))
    anchor_tags = list((listing.get("tags") or [])[:anchor_count])
    return {
        "risk": overall,
        "matches": matches,
        "anchorTags": anchor_tags,
        "usptoUrl": cfg["redbubble"].get("usptoSearchUrl", "https://tmsearch.uspto.gov/"),
        "niceClasses": scfg.get("niceClasses") or [],
    }


def _template_copy_url(tpl: dict, cfg: dict) -> str | None:
    if tpl.get("copyUrl") and str(tpl["copyUrl"]).startswith(("http://", "https://")):
        return str(tpl["copyUrl"]).strip()
    wid = parse_work_id(str(tpl.get("workId") or ""))
    if wid:
        pattern = cfg["redbubble"].get("copyWorkUrlTemplate",
                                       "https://www.redbubble.com/portfolio/images/{workId}/duplicate")
        return pattern.format(workId=wid)
    return None


def resolve_template(listing: dict, plan: list[dict], cfg: dict, profile: dict | None,
                     report: Report) -> dict | None:
    templates = [t for t in ((profile or {}).get("templates") or []) if isinstance(t, dict)]
    ref = listing.get("template")
    chosen = None
    auto_matched = False

    if ref:
        ref_low = ref.lower()
        if ref_low in ("none", "blank"):
            return None
        for t in templates:
            if ref_low in (str(t.get("id", "")).lower(), str(t.get("name", "")).lower(),
                           str(t.get("workId", "")).lower()):
                chosen = dict(t)
                break
        if chosen is None:
            if ref.startswith(("http://", "https://")):
                wid = parse_work_id(ref)
                chosen = {"id": "custom", "name": f"Work {wid}" if wid else "Custom template",
                          "workId": wid, "copyUrl": ref, "groups": [], "notes": ""}
            elif parse_work_id(ref):
                wid = parse_work_id(ref)
                chosen = {"id": f"work-{wid}", "name": f"Work {wid}", "workId": wid, "groups": [], "notes": ""}
            else:
                report.warn(f"Template '{ref}' wasn't found in seller-profile.json.")
                return None
    elif templates:
        on_set = {g["name"] for g in plan if g["target"] == "on"}
        if on_set:
            best_score, best_tpl = 0.0, None
            for t in templates:
                t_groups = set(t.get("groups") or [])
                if not t_groups:
                    continue
                inter = len(on_set & t_groups)
                if inter == 0:
                    continue
                score = inter / len(on_set | t_groups)
                if score > best_score:
                    best_score, best_tpl = score, t
            if best_tpl is not None:
                chosen = dict(best_tpl)
                auto_matched = True

    if chosen is None:
        return None
    copy_url = _template_copy_url(chosen, cfg)
    if not copy_url:
        return None
    on_list = [g["name"] for g in plan if g["target"] == "on"]
    opt_list = [g["name"] for g in plan if g["target"] == "optional"]
    t_groups = list(chosen.get("groups") or [])
    t_set = set(t_groups)
    want_set = set(on_list) | set(opt_list)
    return {
        "id": chosen.get("id") or "template",
        "name": chosen.get("name") or f"Work {chosen.get('workId', '')}",
        "workId": chosen.get("workId"),
        "copyUrl": copy_url,
        "notes": chosen.get("notes") or "",
        "autoMatched": auto_matched,
        "templateGroups": t_groups,
        "alreadyInTemplate": [g for g in on_list if g in t_set],
        "turnOnExtra": [g for g in on_list if g not in t_set],
        "turnOffFromTemplate": [g for g in t_groups if g not in want_set],
    }


# ---------------------------------------------------------------- images

PRESERVED_PNG_CHUNKS = {b"sRGB", b"gAMA", b"cHRM", b"iCCP", b"eXIf", b"tEXt", b"zTXt", b"iTXt"}


def extract_png_chunks(path: Path | None) -> list[tuple[bytes, bytes]]:
    """Read ancillary color/metadata chunks verbatim from a source PNG so Pillow never drops them."""
    if not path or not path.is_file():
        return []
    chunks: list[tuple[bytes, bytes]] = []
    try:
        with open(path, "rb") as fh:
            if fh.read(8) != b"\x89PNG\r\n\x1a\n":
                return []
            while True:
                hdr = fh.read(8)
                if len(hdr) < 8:
                    break
                length, ctype = struct.unpack(">I4s", hdr)
                data = fh.read(length)
                if len(data) < length:
                    break
                fh.read(4)  # CRC
                if ctype in PRESERVED_PNG_CHUNKS:
                    chunks.append((ctype, data))
    except OSError:
        return []
    return chunks


def resolve_output_dpi(src_dpi, cfg: dict, requested_dpi: int | float | None = None) -> tuple[float, float]:
    """Never lose or downgrade print DPI; default upgrades missing/screen DPI (<minOutputDpi) to 300 DPI."""
    if requested_dpi is not None:
        d = float(requested_dpi)
        return (d, d)
    min_dpi = float(cfg["image"].get("minOutputDpi", 300))
    if src_dpi and len(src_dpi) >= 2:
        try:
            dx, dy = float(src_dpi[0]), float(src_dpi[1])
            if dx > 0 and dy > 0:
                return (max(dx, min_dpi), max(dy, min_dpi))
        except (TypeError, ValueError):
            pass
    return (min_dpi, min_dpi)


def save_png_lossless(img: Image.Image, out_path: Path, src_path: Path | None, dpi: tuple[float, float],
                      fallback_icc: bytes | None = None, fallback_exif: bytes | None = None) -> dict:
    """Save full 32-bit lossless RGBA PNG while preserving source color/text chunks and print DPI."""
    rgba = img if img.mode == "RGBA" else img.convert("RGBA")
    pnginfo = PngImagePlugin.PngInfo()
    preserved: list[str] = []
    has_iccp = False
    has_exif = False
    for ctype, data in extract_png_chunks(src_path):
        if ctype == b"iCCP":
            has_iccp = True
        elif ctype == b"eXIf":
            has_exif = True
        pnginfo.add(ctype, data)
        name = ctype.decode("ascii", "replace")
        if name not in preserved:
            preserved.append(name)

    kw: dict = {"format": "PNG", "pnginfo": pnginfo, "dpi": dpi}
    if fallback_icc and not has_iccp:
        kw["icc_profile"] = fallback_icc
        preserved.append("iCCP")
    if fallback_exif and not has_exif:
        kw["exif"] = fallback_exif
        preserved.append("eXIf")

    tmp = out_path.with_name(f".{out_path.name}.tmp")
    rgba.save(tmp, **kw)
    try:
        with Image.open(tmp) as chk:
            chk_size = chk.size
            chk_mode = chk.mode
            chk_dpi = chk.info.get("dpi")
        if chk_size != rgba.size:
            raise RuntimeError(f"Output resolution mismatch: expected {rgba.size}, got {chk_size}.")
        if chk_mode != "RGBA":
            raise RuntimeError(f"Output color mode mismatch: expected RGBA, got {chk_mode}.")
        if not chk_dpi or round(float(chk_dpi[0])) < round(dpi[0]) - 1:
            raise RuntimeError(f"Output DPI metadata lost: expected ~{round(dpi[0])}, got {chk_dpi}.")
    except Exception:
        if tmp.exists():
            tmp.unlink()
        raise
    os.replace(tmp, out_path)
    return {
        "size": list(chk_size),
        "mode": chk_mode,
        "dpi": [round(float(d)) for d in chk_dpi] if chk_dpi else [round(dpi[0]), round(dpi[1])],
        "bytes": out_path.stat().st_size,
        "preservedChunks": preserved,
    }


def clean_stray_alpha(rgba: Image.Image, cfg: dict) -> tuple[Image.Image, dict]:
    """Zero only faint stray pixels outside keepDistancePx of solid artwork; 0 visible pixels altered."""
    icfg = cfg["image"]
    alpha = rgba.getchannel("A")
    strong = alpha.point(lut(lambda v: v >= icfg["strongAlphaMin"]))
    if strong.getbbox() is None:
        return rgba, {"removedPixels": 0, "maxRemovedAlpha": 0, "keptFarPixels": 0,
                      "keepDistancePx": icfg["keepDistancePx"], "strayAlphaMax": icfg["strayAlphaMax"]}
    stray_max = icfg["strayAlphaMax"]
    outside = ImageChops.invert(dilate(strong, icfg["keepDistancePx"]))
    removable = ImageChops.multiply(alpha.point(lut(lambda v: 0 < v <= stray_max)), outside)
    removed = removable.histogram()[255]
    stats = {
        "removedPixels": removed,
        "maxRemovedAlpha": ImageChops.multiply(alpha, removable).getextrema()[1] if removed else 0,
        "keptFarPixels": ImageChops.multiply(alpha.point(lut(lambda v: v > stray_max)), outside).histogram()[255],
        "keepDistancePx": icfg["keepDistancePx"],
        "strayAlphaMax": stray_max,
    }
    if removed:
        cleaned = rgba.copy()
        cleaned.paste((0, 0, 0, 0), mask=ImageChops.multiply(alpha.point(lut(lambda v: v <= stray_max)), outside))
        return cleaned, stats
    return rgba, stats


def lut(predicate) -> list[int]:
    return [255 if predicate(v) else 0 for v in range(256)]


def dilate(mask: Image.Image, radius: int) -> Image.Image:
    """Square (Chebyshev) dilation of a 0/255 mask; separable box blurs keep it linear-time."""
    out, remaining = mask, radius
    while remaining > 0:
        step = min(remaining, 100)
        out = out.filter(ImageFilter.BoxBlur((step, 0))).point(lut(lambda v: v > 0))
        out = out.filter(ImageFilter.BoxBlur((0, step))).point(lut(lambda v: v > 0))
        remaining -= step
    return out


def count_pieces(alpha: Image.Image, max_side: int, border_fraction: float) -> int:
    scale = min(1.0, max_side / max(alpha.size))
    size = (max(1, round(alpha.width * scale)), max(1, round(alpha.height * scale)))
    small = alpha.point(lut(lambda v: v > 0)).resize(size, Image.BOX).point(lut(lambda v: v > 0))
    radius = max(1, round(border_fraction * max(size)))
    shape = Image.new("L", (size[0] + 2 * radius + 2, size[1] + 2 * radius + 2), 0)
    shape.paste(small, (radius + 1, radius + 1))
    shape = dilate(shape, radius)
    width = shape.width
    pixels = shape.tobytes()
    seen = bytearray(len(pixels))
    pieces = 0
    for start in range(len(pixels)):
        if not pixels[start] or seen[start]:
            continue
        pieces += 1
        seen[start] = 1
        stack = [start]
        while stack:
            j = stack.pop()
            x = j % width
            for k, ok in ((j - 1, x > 0), (j + 1, x < width - 1), (j - width, j >= width),
                          (j + width, j + width < len(pixels))):
                if ok and pixels[k] and not seen[k]:
                    seen[k] = 1
                    stack.append(k)
    return pieces


def scaled(rgba: Image.Image, max_side: int) -> Image.Image:
    scale = min(1.0, max_side / max(rgba.size))
    if scale >= 1.0:
        return rgba.copy()
    return rgba.resize((max(1, round(rgba.width * scale)), max(1, round(rgba.height * scale))), Image.LANCZOS)


def round_dilate(mask: Image.Image, radius: int) -> Image.Image:
    """Octagonal dilation (alternating square and plus steps) for rounder preview borders."""
    out = mask
    for step in range(radius):
        if step % 2 == 0:
            out = out.filter(ImageFilter.MaxFilter(3))
        else:
            out = ImageChops.lighter(
                ImageChops.lighter(out, ImageChops.lighter(ImageChops.offset(out, 1, 0), ImageChops.offset(out, -1, 0))),
                ImageChops.lighter(ImageChops.offset(out, 0, 1), ImageChops.offset(out, 0, -1)))
    return out


def cut_preview(alpha: Image.Image, small: Image.Image, border_fraction: float) -> Image.Image:
    """Approximate Redbubble's die-cut: any non-transparent pixel gets a white border."""
    mask = alpha.point(lut(lambda v: v > 0)).resize(small.size, Image.BOX).point(lut(lambda v: v > 0))
    radius = max(2, round(border_fraction * max(small.size)))
    pad = radius + 8
    shape = Image.new("L", (small.width + 2 * pad, small.height + 2 * pad), 0)
    shape.paste(mask, (pad, pad))
    border = round_dilate(shape, radius)
    ring = ImageChops.subtract(border.filter(ImageFilter.MaxFilter(5)), border)
    canvas = Image.new("RGBA", shape.size, (201, 206, 216, 255))
    canvas.paste((255, 255, 255, 255), mask=border)
    canvas.paste((93, 100, 117, 255), mask=ring)
    canvas.alpha_composite(small, (pad, pad))
    return canvas


def analyze_image(path: Path, label: str, key: str, out_dir: Path, cfg: dict, report: Report,
                  sticker: bool, prev_dims: tuple[int, int] | None = None) -> dict | None:
    icfg = cfg["image"]
    try:
        file_bytes = path.stat().st_size
        file_sha = sha256_file(path)
    except OSError as exc:
        report.error(f"{label}: {path.name} can't be read ({exc}).")
        return None
    info: dict = {"label": label, "key": key, "source": str(path), "sourceName": path.name,
                  "bytes": file_bytes, "sha256": file_sha, "upload": str(path), "cleanedFile": None}
    if is_preview_artifact(path):
        report.error(f"{label}: {path.name} is a downscaled preview thumbnail inside upload-kit/, not full-resolution "
                     f"artwork. Point the listing at your original source PNG instead.")
    try:
        with Image.open(path) as im:
            im.load()
            width, height = im.size
            dpi = im.info.get("dpi")
            im_mode, im_format = im.mode, im.format
            has_alpha = im_mode in ("RGBA", "LA", "PA") or (im_mode == "P" and "transparency" in im.info)
            fallback_icc = im.info.get("icc_profile")
            fallback_exif = im.info.get("exif")
            rgba = im.copy() if im_mode == "RGBA" else im.convert("RGBA")
    except Exception as exc:  # noqa: BLE001 - report any decoder failure
        report.error(f"{label}: {path.name} can't be opened as an image ({exc}).")
        return None
    dpi_list = [round(float(d)) for d in dpi] if dpi else None
    info.update(width=width, height=height, mode=im_mode, format=im_format,
                dpi=dpi_list, uploadDpi=dpi_list, uploadBytes=file_bytes, hasAlpha=has_alpha)
    if info["bytes"] > MAX_FILE_BYTES or max(width, height) > MAX_SIDE_PX:
        report.error(f"{label}: Redbubble rejects files over 300 MB or {MAX_SIDE_PX} px "
                     f"({path.name} is {width} x {height} px, {fmt_bytes(info['bytes'])}).")
    declared = filename_declared_dims(path.name)
    if declared and (width < declared[0] or height < declared[1]):
        report.error(f"{label}: Resolution loss detected — {path.name} declares {declared[0]} × {declared[1]} px "
                     f"in its filename, but the file is only {width} × {height} px. Re-export from the full-resolution source.")
    if prev_dims and (width < prev_dims[0] or height < prev_dims[1]):
        report.error(f"{label}: Resolution dropped after rework — {path.name} shrank from "
                     f"{prev_dims[0]} × {prev_dims[1]} px to {width} × {height} px. Restore the full-resolution source.")
    if sticker and im_format != "PNG":
        report.warn(f"{label}: stickers need a PNG to keep transparency; {path.name} is {im_format}.")
    if not has_alpha:
        report.warn(f"{label}: {path.name} has no transparency, so its background prints on every product.")

    alpha = rgba.getchannel("A")
    hist = alpha.histogram()
    total = width * height
    strong = alpha.point(lut(lambda v: v >= icfg["strongAlphaMin"]))
    bbox = strong.getbbox()
    if bbox is None:
        report.error(f"{label}: {path.name} has no solid artwork (it's fully or almost fully transparent).")
        return info

    cleaned_path = None
    upload_rgba = rgba
    if has_alpha:
        upload_rgba, clean_stats = clean_stray_alpha(rgba, cfg)
        info["cleaning"] = clean_stats
        if clean_stats["removedPixels"]:
            out_dpi = resolve_output_dpi(dpi, cfg)
            cleaned_path = out_dir / f"{path.stem}-clean.png"
            saved_meta = save_png_lossless(upload_rgba, cleaned_path, path, out_dpi,
                                           fallback_icc=fallback_icc, fallback_exif=fallback_exif)
            info["uploadDpi"] = saved_meta["dpi"]
            info["uploadBytes"] = saved_meta["bytes"]
            info["preservedChunks"] = saved_meta["preservedChunks"]
            report.note(f"{label}: removed {clean_stats['removedPixels']:,} nearly invisible stray pixels (alpha "
                        f"{clean_stats['maxRemovedAlpha']} or less) outside the artwork. Saved full-resolution "
                        f"lossless copy ({width} × {height} px @ {saved_meta['dpi'][0]} DPI); original is unchanged.")
    info["upload"] = str(cleaned_path or path)
    info["cleanedFile"] = str(cleaned_path) if cleaned_path else None

    left, top, right, bottom = bbox
    margins = {"left": left, "top": top, "right": width - right, "bottom": height - bottom}
    off_x = abs(margins["left"] - margins["right"]) / width
    off_y = abs(margins["top"] - margins["bottom"]) / height
    info.update(bbox=list(bbox), margins=margins, offCenter={"x": round(off_x, 4), "y": round(off_y, 4)})
    if max(off_x, off_y) > icfg["offCenterWarnFraction"]:
        report.warn(f"{label}: the artwork sits off-center ({off_x:.1%} horizontally, {off_y:.1%} vertically). "
                    f"Redbubble's Center buttons center the whole canvas, so the art prints off-center.")
    tight = [side for side, value in margins.items()
             if value < icfg["edgeMarginWarnFraction"] * (width if side in ("left", "right") else height)]
    if tight:
        report.warn(f"{label}: the artwork touches the {', '.join(tight)} edge. Borders and die-cuts may clip it.")

    visible = total - hist[0]
    content = sum(hist[icfg["strayAlphaMax"] + 1:])
    see_through = sum(hist[icfg["strayAlphaMax"] + 1:icfg["seeThroughAlphaMax"] + 1])
    info["alpha"] = {"transparentFraction": round(hist[0] / total, 4),
                     "visibleFraction": round(visible / total, 4),
                     "seeThroughFraction": round(see_through / content, 4) if content else 0.0}
    if has_alpha and content and see_through / content > icfg["seeThroughWarnFraction"]:
        report.warn(f"{label}: {see_through / content:.0%} of the artwork is semi-transparent. "
                    f"It can print faded, so check the dark and light product previews.")

    upload_alpha = upload_rgba.getchannel("A")
    info["pieces"] = count_pieces(upload_alpha, icfg["pieceMaskMaxSide"], icfg["cutBorderFraction"])
    if sticker and info["pieces"] > 1:
        report.warn(f"{label}: the sticker outline has {info['pieces']} separate pieces. "
                    f"Check the cut in the Stickers preview.")

    small = scaled(upload_rgba, icfg["previewMaxSide"])
    info["preview"] = f"preview-{key}.png"
    small.save(out_dir / info["preview"], format="PNG", optimize=True)
    if sticker:
        info["cut"] = f"cut-{key}.png"
        cut_preview(upload_alpha, small, icfg["cutBorderFraction"]).convert("RGB").save(out_dir / info["cut"], optimize=True)
        if cleaned_path:
            info["cutBefore"] = f"cut-{key}-before.png"
            before_small = scaled(rgba, icfg["previewMaxSide"])
            cut_preview(alpha, before_small, icfg["cutBorderFraction"]).convert("RGB").save(
                out_dir / info["cutBefore"], optimize=True)
    return info


def fits(dims: tuple[int, int], need: list[int]) -> bool:
    return min(dims) >= min(need) and max(dims) >= max(need)


# ---------------------------------------------------------------- ledger

def load_ledger(path: Path) -> dict:
    if path.is_file():
        try:
            data = json.loads(path.read_text(encoding="utf-8-sig"))
        except json.JSONDecodeError as exc:
            sys.exit(f"Error: {path} isn't valid JSON ({exc}). Fix or restore the ledger before continuing.")
        if not isinstance(data, dict) or not isinstance(data.get("works", []), list):
            sys.exit(f"Error: {path} doesn't look like a Redbubble ledger JSON object.")
        data.setdefault("works", [])
        return data
    return {"version": 1, "works": []}


def save_ledger(path: Path, data: dict) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def parse_work_id(value: str) -> str | None:
    value = value.strip()
    if re.fullmatch(r"\d{6,12}", value):
        return value
    match = WORK_ID_RE.search(urllib.parse.urlsplit(value).path)
    return match.group(1) if match else None


def recorded_today(ledger: dict) -> int:
    today = dt.date.today().isoformat()
    return sum(1 for w in ledger["works"] if str(w.get("recordedAt", ""))[:10] == today)


def ledger_hits(ledger: dict, folder: Path, main_sha: str | None) -> list[dict]:
    return [w for w in ledger["works"]
            if (main_sha and w.get("mainSha256") == main_sha) or same_path(w.get("folder", ""), folder)]


# ---------------------------------------------------------------- sheet

INLINE_RE = re.compile(r"\[([^\]]+)\]\(([^)\s]+)\)|\*\*(.+?)\*\*|`([^`]+)`")


def md_inline(text: str) -> str:
    parts, pos = [], 0
    for m in INLINE_RE.finditer(text):
        parts.append(esc(text[pos:m.start()]))
        if m.group(1) is not None:
            label, url = m.group(1), m.group(2)
            if url.startswith(("http://", "https://")):
                parts.append(f'<a href="{esc(url)}" target="_blank" rel="noopener noreferrer">{md_inline(label)}</a>')
            else:
                parts.append(f'<span class="path">{esc(label)}</span>')
        elif m.group(3) is not None:
            parts.append(f"<strong>{md_inline(m.group(3))}</strong>")
        else:
            parts.append(f"<code>{esc(m.group(4))}</code>")
        pos = m.end()
    parts.append(esc(text[pos:]))
    return "".join(parts)


def md_block(text: str) -> str:
    text = re.sub(r"</?details>", "", text)
    text = re.sub(r"<summary>(.*?)</summary>", r"**\1**", text, flags=re.S)
    out: list[str] = []
    para: list[str] = []
    items: list[str] = []
    kind = "ul"

    def flush() -> None:
        nonlocal para, items
        if para:
            out.append(f"<p>{md_inline(' '.join(para))}</p>")
            para = []
        if items:
            out.append(f"<{kind}>" + "".join(f"<li>{md_inline(i)}</li>" for i in items) + f"</{kind}>")
            items = []

    for line in text.splitlines():
        s = line.strip()
        if not s or s.startswith("|"):
            flush()
            continue
        heading = re.match(r"^#{3,6}\s+(.*)", s)
        if heading:
            flush()
            out.append(f"<h4>{md_inline(heading.group(1))}</h4>")
            continue
        item = re.match(r"^([-*+]|\d+[.)])\s+(.*)", s)
        if item:
            if para:
                flush()
            new_kind = "ol" if item.group(1)[0].isdigit() else "ul"
            if items and new_kind != kind:
                flush()
            kind = new_kind
            items.append(item.group(2))
            continue
        if items:
            flush()
        para.append(s)
    flush()
    return "".join(out)


def copy_btn(value: str, label: str = "Copy") -> str:
    return f'<button type="button" class="copy" data-copy="{esc(value)}">{esc(label)}</button>'


def check_item(key: str, label_html: str) -> str:
    k = esc(key)
    return f'<li><input type="checkbox" id="chk-{k}" data-check="{k}"><label for="chk-{k}">{label_html}</label></li>'


def field(key: str, label: str, value_html: str, copy_value: str | None = None) -> str:
    k = esc(key)
    button = copy_btn(copy_value) if copy_value is not None else ""
    return (f'<div class="field"><label class="label"><input type="checkbox" data-check="{k}"> {esc(label)}</label>'
            f'<div class="value">{value_html}</div><div>{button}</div></div>')


def banner(kind: str, title: str, items: list[str]) -> str:
    if not items:
        return ""
    lis = "".join(f"<li>{esc(i)}</li>" for i in items)
    return f'<div class="banner {kind}"><strong>{esc(title)}</strong><ul>{lis}</ul></div>'


def pill(text: str, cls: str = "") -> str:
    return f'<span class="pill {cls}">{esc(text)}</span>'


STATUS_PILL = {"on": ("On", "on"), "optional": ("Optional", "opt"), "off": ("Leave off", "")}


def render_sheet(ctx: dict) -> str:
    listing, report, cfg = ctx["listing"], ctx["report"], ctx["cfg"]
    main = ctx["main"]
    images = ctx["images"]
    plan = ctx["plan"]
    settings = listing["settings"]
    rcfg = cfg["redbubble"]
    tags = listing["tags"]
    out: list[str] = []

    groups_on = [g for g in plan if g["target"] == "on"]
    groups_opt = [g for g in plan if g["target"] == "optional"]
    summary = [f"{len(tags)} of {cfg['listing']['maxTags']} tags",
               f"{len(groups_on)} product group{'s' if len(groups_on) != 1 else ''} on"]
    if groups_opt:
        summary.append(f"{len(groups_opt)} optional")
    summary.append(f"uploads recorded today: {ctx['today']} of {rcfg['dailyUploadLimit']}")

    thumbs = []
    if main and main.get("preview"):
        thumbs.append(f'<div><img class="thumb" src="{esc(main["preview"])}" alt="Upload preview on a transparent '
                      f'background"><figcaption>Main upload</figcaption></div>')
        thumbs.append(f'<div><img class="thumb dark" src="{esc(main["preview"])}" alt="Upload preview on a dark '
                      f'background"><figcaption>On a dark product</figcaption></div>')
    sticker_img = ctx.get("stickerImage")
    if sticker_img and sticker_img.get("cut"):
        thumbs.append(f'<div><img class="thumb cut" src="{esc(sticker_img["cut"])}" alt="Approximate sticker cut">'
                      f'<figcaption>Approximate sticker cut</figcaption></div>')

    out.append('<header class="top"><div>')
    out.append(f'<div class="muted">Redbubble upload sheet · {esc(ctx["folder"].name)}</div>')
    out.append(f"<h1>{esc(listing['title'] or 'Untitled')}</h1>")
    out.append(f'<div class="muted">{esc(" · ".join(summary))}</div>')
    out.append(f'</div><figure>{"".join(thumbs)}</figure></header>')
    out.append(banner("err", "Fix before uploading", report.errors))
    out.append(banner("warn", "Check these", report.warnings))
    out.append(banner("ok", "Prepared for you", report.notes))
    out.append(f'<div class="banner info">Redbubble doesn\'t allow automated uploading, so this sheet prepares the '
               f'files and text and you make the changes in the uploader by hand. '
               f'<a href="{esc(rcfg["policyUrl"])}" target="_blank" rel="noopener noreferrer">Redbubble guidelines</a></div>')

    # 1. Start
    out.append('<section class="card"><h2><span class="step-num">1</span> Start a new work</h2>')
    tpl = ctx.get("resolvedTemplate")
    if tpl:
        match_note = "matched from your product groups" if tpl.get("autoMatched") else "selected by listing"
        diffs = []
        if tpl.get("alreadyInTemplate"):
            diffs.append("Already on in template: " + ", ".join(tpl["alreadyInTemplate"]))
        if tpl.get("turnOnExtra"):
            diffs.append("Also turn on: " + ", ".join(tpl["turnOnExtra"]))
        if tpl.get("turnOffFromTemplate"):
            diffs.append("Turn off from template: " + ", ".join(tpl["turnOffFromTemplate"]))
        diff_html = f'<div class="muted">{" · ".join(esc(d) for d in diffs)}</div>' if diffs else ""
        note_html = f'<div class="muted">{esc(tpl["notes"])}</div>' if tpl.get("notes") else ""
        out.append(
            f'<div class="tpl-box">'
            f'<div><strong>Fast path — Copy settings from template: {esc(tpl["name"])}</strong> '
            f'<span class="pill on">{esc(match_note)}</span></div>'
            f'{note_html}{diff_html}'
            f'<div class="btn-row">'
            f'<a class="btn primary" href="{esc(tpl["copyUrl"])}" target="_blank" rel="noopener noreferrer">'
            f'Copy template on Redbubble</a> '
            f'<a class="btn" href="{esc(rcfg["newWorkUrl"])}" target="_blank" rel="noopener noreferrer">'
            f'Or start blank (Add New Work)</a> '
            f'<a class="btn" href="{esc(rcfg.get("manageWorksUrl", rcfg["newWorkUrl"]))}" target="_blank" '
            f'rel="noopener noreferrer">Manage portfolio</a>'
            f'</div>'
            f'<div class="muted">In the copied work, choose <strong>Replace all images</strong>, upload the file below, '
            f'then overwrite the copied Title, Tags, and Description. Your original template work is never changed.</div>'
            f'</div>'
        )
    else:
        out.append(f'<p><a class="btn primary" href="{esc(rcfg["newWorkUrl"])}" target="_blank" rel="noopener noreferrer">'
                   f'Open Add New Work</a> and choose <strong>Upload new work</strong> '
                   f'(or <strong>Copy settings from existing work</strong> to reuse a saved product layout).</p>')
    if main:
        upload_dpi = main.get("uploadDpi") or main.get("dpi")
        dpi_txt = f" · {upload_dpi[0]} DPI" if upload_dpi else ""
        detail = f'{main["width"]} × {main["height"]} px{dpi_txt} · {fmt_bytes(Path(main["upload"]).stat().st_size)}'
        if main.get("cleanedFile"):
            detail += " · cleaned lossless copy"
        out.append(field("upload-main", "Upload file",
                         f'<span class="path">{esc(main["upload"])}</span><div class="muted">{esc(detail)}</div>',
                         main["upload"]))
        out.append('<p class="muted">In the file dialog, paste the path into <strong>File name</strong> and '
                   'press Enter.</p>')
    staging = (ctx.get("profile") or {}).get("staging") or {}
    if staging.get("notes"):
        out.append(f'<p class="muted"><strong>Tip:</strong> {esc(staging["notes"])}</p>')
    out.append("</section>")

    # 2. Details
    out.append('<section class="card"><h2><span class="step-num">2</span> Title, tags, and description</h2>')
    out.append(field("title", "Title", esc(listing["title"]), listing["title"]))
    if tags:
        out.append(field("main-tag", "Main tag", esc(tags[0]), tags[0]))
        supporting = tags[1:]
        if supporting:
            chips = "".join(
                f'<button type="button" class="chip" data-copy="{esc(t)}" '
                f'data-chip-key="tag-{i}-{esc(slug(t))}">{esc(t)}</button>'
                for i, t in enumerate(supporting)
            )
            out.append(field("supporting-tags", f"Supporting tags ({len(supporting)})",
                             f'{esc(", ".join(supporting))}<div class="chips">{chips}</div>',
                             ", ".join(supporting)))
            out.append('<p class="muted">Paste the list into <strong>Supporting Tags</strong>. If it stays as one '
                       'tag, click each chip and paste the tags one at a time.</p>')
    out.append(field("description", "Description", esc(listing["description"]), listing["description"]))
    translations = listing.get("translations") or {}
    if translations:
        t_parts = []
        for code in ("de", "fr", "es"):
            entry = translations.get(code)
            if not entry:
                continue
            t_parts.append(f"<h4>{esc(LANG_LABELS.get(code, code.upper()))}</h4>")
            if entry.get("title"):
                t_parts.append(field(f"tr-{code}-title", "Title", esc(entry["title"]), entry["title"]))
            if entry.get("tags"):
                t_str = ", ".join(entry["tags"])
                t_parts.append(field(f"tr-{code}-tags", f"Tags ({len(entry['tags'])})", esc(t_str), t_str))
            if entry.get("description"):
                t_parts.append(field(f"tr-{code}-desc", "Description", esc(entry["description"]), entry["description"]))
        if t_parts:
            out.append(f'<details><summary>Translations ({", ".join(k.upper() for k in translations)})</summary>'
                       f'{"".join(t_parts)}</details>')
    out.append("</section>")

    # Trademark & copy screening
    screening = ctx.get("screening")
    if screening:
        risk = screening["risk"]
        risk_cls = {"clean": "on", "low": "opt", "medium": "warn-pill", "high": "err-pill"}.get(risk, "")
        risk_label = {"clean": "Local screen: clean", "low": "Local screen: low",
                      "medium": "Local screen: medium", "high": "Local screen: high risk"}.get(risk, risk)
        badge_sym = "✓" if risk in ("clean", "low") else "!"
        badge_cls = "check-ok" if risk in ("clean", "low") else ("check-err" if risk == "high" else "check-warn")
        out.append(f'<section class="card"><h2><span class="step-num {badge_cls}">{badge_sym}</span> '
                   f'Trademark &amp; copy screening {pill(risk_label, risk_cls)}</h2>')
        if screening["matches"]:
            rows_s = "".join(
                f'<tr><td>{pill(m["risk"].upper(), "err-pill" if m["risk"] == "high" else "warn-pill" if m["risk"] == "medium" else "opt")}</td>'
                f'<td><code>{esc(m["term"])}</code></td><td>{esc(m["category"])}</td>'
                f'<td>{esc(m["field"])}</td><td>{esc(m["reason"])}</td></tr>'
                for m in screening["matches"]
            )
            out.append(f'<table><tr><th>Risk</th><th>Term</th><th>Type</th><th>Field</th><th>Why</th></tr>{rows_s}</table>')
        else:
            out.append('<p class="muted">No built-in brand, blacklist, material-claim, or tag-spam hits found locally.</p>')
        uspto_phrases = []
        if listing.get("title"):
            uspto_phrases.append(("Title", listing["title"]))
        for t in screening.get("anchorTags") or []:
            uspto_phrases.append(("Tag", t))
        if uspto_phrases:
            chips_u = "".join(
                f'<button type="button" class="chip" data-copy="{esc(val)}" '
                f'data-chip-key="uspto-{i}-{esc(slug(val))}">{esc(val)}</button>'
                for i, (_, val) in enumerate(uspto_phrases)
            )
            classes_txt = ", ".join(f'{c["code"]} ({c["label"]})' for c in screening.get("niceClasses") or [])
            out.append(
                f'<div class="btn-row">'
                f'<a class="btn" href="{esc(screening["usptoUrl"])}" target="_blank" rel="noopener noreferrer">'
                f'Open USPTO Trademark Search</a> '
                f'<span class="muted">Click a phrase below to copy, then check Live marks on USPTO.</span>'
                f'</div>'
                f'<div class="chips">{chips_u}</div>'
            )
            if classes_txt:
                out.append(f'<p class="muted">Relevant POD Nice classes: {esc(classes_txt)}. '
                           f'Local screening is a quick check, not legal advice.</p>')
        out.append(f'<ul class="checklist">{check_item("uspto-checked", "Checked anchor phrases on USPTO (and cleared any flagged words)")}</ul>')
        out.append("</section>")

    # 3. Products
    out.append('<section class="card"><h2><span class="step-num">3</span> Product groups</h2>')
    if not listing["products"]:
        out.append('<p class="warn">The listing doesn\'t name any products, so review every group\'s preview.</p>')
    else:
        out.append('<p class="muted">Redbubble turns many groups on by default. Set each group to the state below, '
                   'then open <strong>Edit</strong> on every group you keep, check the preview, and choose '
                   '<strong>Apply changes</strong>.</p>')
    for group in groups_on + groups_opt:
        gkey = slug(group["name"])
        out.append(f'<div class="subcard"><h3>{esc(group["name"])} {pill(*STATUS_PILL[group["target"]])}</h3>')
        for row in group["rows"]:
            label, cls = STATUS_PILL[row["status"]]
            out.append(f'<div class="item"><div><strong>{esc(row["product"])}</strong> {pill(label, cls)}</div>')
            if row["sizes"]:
                out.append(f'<div class="muted">Sizes: {md_inline(row["sizes"])}</div>')
            if row["instructions"]:
                out.append(f'<div>{md_inline(row["instructions"])}</div>')
            out.append("</div>")
        checks = []
        if group["target"] == "on":
            checks.append(check_item(f"{gkey}-enabled", f"<strong>{esc(group['name'])}</strong> is Enabled"))
        else:
            checks.append(check_item(f"{gkey}-decided", "Decided whether to offer this optional group"))
        if group["image"]:
            img = ctx["imageByName"].get(group["image"])
            path = img["upload"] if img else str(ctx["folder"] / group["image"])
            checks.append(check_item(f"{gkey}-replace",
                                     f'<strong>Edit → Replace image</strong> with <span class="path">{esc(path)}</span> '
                                     f'{copy_btn(path, "Copy path")}'))
        checks.append(check_item(f"{gkey}-applied", "Edit → reviewed the preview → <strong>Apply changes</strong>"))
        out.append(f'<ul class="checklist">{"".join(checks)}</ul>')
        qa_lines = [c for c in ctx["productChecks"] if c["group"] == group["name"]]
        if group["name"] == "Stickers & Magnets" and ctx.get("stickerSizes"):
            sizes = ", ".join(f'{s["name"]} {"✓" if s["ok"] else "✗"}' for s in ctx["stickerSizes"])
            out.append(f'<div class="muted">Sticker sizes this file allows: {esc(sizes)}</div>')
        for c in qa_lines:
            mark = '<span class="ok">✓</span>' if c["ok"] else '<span class="warn">⚠</span>'
            out.append(f'<div class="muted">{mark} {esc(c["product"])} needs {c["need"][0]} × {c["need"][1]} px; '
                       f'{esc(c["file"])} is {c["have"][0]} × {c["have"][1]} px</div>')
        if group["name"] == "Stickers & Magnets" and sticker_img and sticker_img.get("cutBefore"):
            out.append(f'<div class="grid2"><figure><img class="thumb cut" src="{esc(sticker_img["cutBefore"])}" '
                       f'alt="Cut before cleaning"><figcaption>Cut before cleaning</figcaption></figure>'
                       f'<figure><img class="thumb cut" src="{esc(sticker_img["cut"])}" alt="Cut after cleaning">'
                       f'<figcaption>Cut after cleaning (upload this)</figcaption></figure></div>')
        out.append("</div>")
    if ctx["unmatched"]:
        out.append('<div class="subcard"><h3>Not matched to a group</h3>')
        for row in ctx["unmatched"]:
            out.append(f'<div class="item"><strong>{esc(row["product"])}</strong> {md_inline(row["instructions"])}</div>')
        out.append("</div>")
    if listing["products"]:
        off = [g for g in plan if g["target"] == "off"]
        boxes = "".join(f'<label><input type="checkbox" data-check="off-{esc(slug(g["name"]))}"> {esc(g["name"])}</label>'
                        for g in off)
        out.append(f'<h3>Turn these off ({len(off)})</h3><div class="groups">{boxes}</div>')
    out.append("</section>")

    # 4. Settings
    def setting_value(value) -> str:
        if not value:
            return '<span class="warn">Not in the listing. Choose it in the uploader.</span>'
        if isinstance(value, list):
            return "".join(pill(v) for v in value)
        return esc(value)

    rows = [("Default product", settings.get("defaultProduct")), ("Media", settings.get("media")),
            ("Collection", settings.get("collection")), ("Visibility", settings.get("visibility")),
            ("Mature content", settings.get("matureContent"))]
    body = "".join(f'<tr><td class="done"><input type="checkbox" data-check="setting-{slug(name)}"></td>'
                   f'<th>{esc(name)}</th><td>{setting_value(value)}</td></tr>' for name, value in rows)
    out.append('<section class="card"><h2><span class="step-num">4</span> Work settings</h2>'
               f'<table>{body}</table></section>')

    # 5. Save
    out.append('<section class="card"><h2><span class="step-num">5</span> Review and save</h2><ul class="checklist">')
    out.append(check_item("review-previews", "Reviewed the preview of every enabled product"))
    out.append(check_item("rights", "Read the rights declaration and ticked it only because you own the rights to "
                                    "sell this artwork"))
    out.append(check_item("saved", "Chose <strong>Save work</strong> and saw <strong>Design published</strong>"))
    out.append("</ul></section>")

    # 6. Record
    out.append('<section class="card"><h2><span class="step-num">6</span> Record the upload</h2>'
               '<p class="muted">Paste the work URL from the published page. Recording it stops the same design '
               'from being uploaded twice and counts it toward Redbubble\'s 30-works-a-day limit.</p>'
               '<input id="work-url" class="url" placeholder="https://www.redbubble.com/shop/ap/123456789" '
               'aria-label="Work URL">'
               f'<pre><code id="record-cmd" data-template="{esc(ctx["recordTemplate"])}"></code></pre>'
               '<button type="button" class="copy" id="copy-record" data-copy="">Copy command</button></section>')

    # Details
    out.append('<section class="card"><details><summary>Image checks</summary>')
    if images:
        def cell(img, key):
            return img.get(key, "")
        header = "".join(f"<th>{esc(img['label'])}</th>" for img in images)
        lines = []

        def add(name, values):
            lines.append(f"<tr><th>{esc(name)}</th>{''.join(f'<td>{v}</td>' for v in values)}</tr>")

        add("Source file", [f'<span class="path">{esc(img["sourceName"])}</span>' for img in images])
        add("Pixels", [f'{img["width"]} × {img["height"]}' for img in images])
        add("File size (source / upload)", [
            f'{fmt_bytes(img["bytes"])} / {fmt_bytes(img["uploadBytes"])}'
            if img.get("cleanedFile") and img.get("uploadBytes") else fmt_bytes(img["bytes"])
            for img in images
        ])
        add("DPI (source / upload)", [
            (f'{img["dpi"][0]} → {img["uploadDpi"][0]}' if img.get("dpi") and img.get("uploadDpi") and img["dpi"][0] != img["uploadDpi"][0]
             else esc(img["uploadDpi"][0]) if img.get("uploadDpi") else esc(img["dpi"][0]) if img.get("dpi") else "none")
            for img in images
        ])
        add("Transparent canvas", [f'{img["alpha"]["transparentFraction"]:.1%}' if img.get("alpha") else "" for img in images])
        add("Cleaning", [esc(f'removed {img["cleaning"]["removedPixels"]:,} px (alpha ≤ {img["cleaning"]["maxRemovedAlpha"]})'
                             if img.get("cleaning", {}).get("removedPixels") else "nothing to remove")
                         if img.get("cleaning") else "no transparency" for img in images])
        add("Artwork box", [esc(f'{img["bbox"][2] - img["bbox"][0]} × {img["bbox"][3] - img["bbox"][1]} px') if img.get("bbox") else ""
                            for img in images])
        add("Margins L/T/R/B", [esc("/".join(str(img["margins"][k]) for k in ("left", "top", "right", "bottom")))
                                if img.get("margins") else "" for img in images])
        add("Off-center", [esc(f'{img["offCenter"]["x"]:.1%} / {img["offCenter"]["y"]:.1%}') if img.get("offCenter") else ""
                           for img in images])
        add("Semi-transparent art", [f'{img["alpha"]["seeThroughFraction"]:.1%}' if img.get("alpha") else "" for img in images])
        add("Cut pieces", [esc(cell(img, "pieces")) for img in images])
        add("Upload file", [f'<span class="path">{esc(img.get("upload", ""))}</span>' for img in images])
        out.append(f'<table><tr><th></th>{header}</tr>{"".join(lines)}</table>')
        out.append(f'<p class="muted">Pixel minimums from <a href="{esc(rcfg["dimensionsHelpUrl"])}" target="_blank" '
                   f'rel="noopener noreferrer">Redbubble\'s dimensions guide</a>.</p>')
    out.append("</details></section>")

    notes_html = ""
    if listing.get("steps"):
        notes_html += "<h4>Upload steps in the listing</h4>" + md_block(listing["steps"])
    if listing.get("notes"):
        notes_html += md_block(listing["notes"])
    if listing.get("references"):
        notes_html += "<h4>References</h4><ul>" + "".join(
            f'<li><a href="{esc(r["url"])}" target="_blank" rel="noopener noreferrer">{esc(r["label"])}</a></li>'
            for r in listing["references"]) + "</ul>"
    if notes_html:
        out.append(f'<section class="card"><details><summary>Notes from the listing</summary>{notes_html}</details></section>')

    out.append(f'<footer><div>Generated {esc(ctx["generated"])} by redbubble_kit.py {KIT_VERSION} from '
               f'<span class="path">{esc(listing["source"])}</span>.</div>'
               '<button type="button" class="plain noprint" id="reset-checks">Clear checklist</button></footer>')
    return "\n".join(part for part in out if part)


# ---------------------------------------------------------------- commands

def clear_generated(out_dir: Path) -> None:
    for pattern in GENERATED_PATTERNS:
        for path in out_dir.glob(pattern):
            if path.is_file():
                path.unlink()


def plan_groups(listing: dict, cfg: dict) -> tuple[list[dict], list[dict]]:
    names = [g["name"] for g in cfg["redbubble"]["productGroups"]]
    rows_by_group: dict[str, list[dict]] = {n: [] for n in names}
    unmatched = []
    for row in listing["products"]:
        if row["group"] in rows_by_group:
            rows_by_group[row["group"]].append(row)
        else:
            unmatched.append(row)
    plan = []
    for name in names:
        rows = rows_by_group[name]
        statuses = {r["status"] for r in rows}
        target = "on" if "on" in statuses else "optional" if "optional" in statuses else "off"
        image = next((r["image"] for r in rows if r["status"] != "off" and r.get("image")), None)
        plan.append({"name": name, "target": target, "rows": rows, "image": image})
    return plan, unmatched


def prepare_folder(folder: Path, cfg: dict, ledger_path: Path, profile: dict | None = None,
                   quiet: bool = False) -> tuple[int, Path | None, dict]:
    folder = folder.resolve()
    report = Report()
    summary: dict = {"folder": str(folder), "name": folder.name}
    if not folder.is_dir():
        msg = f"{folder}: not a folder"
        if not quiet:
            print(msg)
        summary.update(code=2, errors=[msg], warnings=[], notes=[])
        return 2, None, summary
    listing = resolve_listing(folder, cfg, report)
    if listing is None:
        if not quiet:
            print(f"{folder.name}\n  ERROR {report.errors[0]}")
        summary.update(code=2, errors=report.errors, warnings=report.warnings, notes=report.notes)
        return 2, None, summary
    validate_listing(listing, cfg, report, profile=profile)
    screening = screen_listing(listing, cfg, profile, report)

    out_dir = folder / OUT_DIRNAME
    out_dir.mkdir(exist_ok=True)
    prev_dims_by_name: dict[str, tuple[int, int]] = {}
    prev_qa_path = out_dir / "qa-report.json"
    if prev_qa_path.is_file():
        try:
            prev_qa = json.loads(prev_qa_path.read_text(encoding="utf-8"))
            for pimg in prev_qa.get("images") or []:
                if pimg.get("sourceName") and pimg.get("width") and pimg.get("height"):
                    prev_dims_by_name[pimg["sourceName"]] = (int(pimg["width"]), int(pimg["height"]))
        except (json.JSONDecodeError, OSError, TypeError, ValueError):
            pass
    clear_generated(out_dir)

    plan, unmatched = plan_groups(listing, cfg)
    resolved_template = resolve_template(listing, plan, cfg, profile, report)
    sticker_group = next(g for g in plan if g["name"] == "Stickers & Magnets")
    sticker_on = sticker_group["target"] in ("on", "optional")

    images: list[dict] = []
    image_by_name: dict[str, dict] = {}
    main = None
    if listing["mainImage"] and not is_preview_artifact(Path(listing["mainImage"])):
        main_path = folder / listing["mainImage"]
        main = analyze_image(main_path, "Main upload", "main", out_dir, cfg, report,
                             sticker=sticker_on and not sticker_group["image"],
                             prev_dims=prev_dims_by_name.get(main_path.name))
        if main:
            images.append(main)
            image_by_name[listing["mainImage"]] = main
    for group in plan:
        if (group["image"] and group["target"] != "off"
                and group["image"] not in image_by_name
                and not is_preview_artifact(Path(group["image"]))):
            rep_path = folder / group["image"]
            info = analyze_image(rep_path, f"{group['name']} image", slug(group["name"]), out_dir,
                                 cfg, report, sticker=group is sticker_group,
                                 prev_dims=prev_dims_by_name.get(rep_path.name))
            if info:
                images.append(info)
                image_by_name[group["image"]] = info

    sticker_image = image_by_name.get(sticker_group["image"] or listing["mainImage"] or "") if sticker_on else None
    sticker_sizes = []
    if sticker_image and sticker_image.get("width"):
        dims = (sticker_image["width"], sticker_image["height"])
        sticker_sizes = [{"name": s["name"], "need": s["minPx"], "ok": fits(dims, s["minPx"])}
                         for s in cfg["redbubble"]["stickerSizes"]]

    product_checks = []
    for group in plan:
        for row in group["rows"]:
            if row["status"] == "off":
                continue
            img = image_by_name.get(group["image"] or listing["mainImage"] or "")
            if not img or not img.get("width"):
                continue
            entries = [e for e in cfg["redbubble"]["productMinimums"]
                       if group["name"] in e.get("groups", [])
                       or any(re.search(r"\b" + re.escape(k), row["product"], re.I) for k in e.get("keywords", []))]
            for entry in entries:
                if any(c["group"] == group["name"] and c["product"] == entry["product"] for c in product_checks):
                    continue
                dims = (img["width"], img["height"])
                ok = fits(dims, entry["minPx"])
                product_checks.append({"group": group["name"], "product": entry["product"], "need": entry["minPx"],
                                       "have": list(dims), "file": img["sourceName"], "ok": ok})
                if not ok:
                    report.warn(f"{entry['product']} needs at least {entry['minPx'][0]} x {entry['minPx'][1]} px, "
                                f"but {img['sourceName']} is {dims[0]} x {dims[1]} px.")

    default = listing["settings"].get("defaultProduct")
    if default and listing["products"] and default != "Optimized (recommended)":
        owner = match_group(default, default, cfg["redbubble"]["productGroups"])
        if owner and next(g for g in plan if g["name"] == owner)["target"] == "off":
            report.warn(f"The default product '{default}' belongs to {owner}, which the listing leaves off.")

    ledger = load_ledger(ledger_path)
    main_sha = main["sha256"] if main else None
    for hit in ledger_hits(ledger, folder, main_sha):
        report.error(f"Already recorded as uploaded: work {hit['workId']} on {str(hit.get('recordedAt', ''))[:10]} "
                     f"({hit.get('shopUrl', '')}). Don't upload it again unless you mean to.")
    today = recorded_today(ledger)
    limit = cfg["redbubble"]["dailyUploadLimit"]
    if today >= limit:
        report.error(f"{today} uploads are already recorded today. Redbubble allows {limit} works a day.")

    record_template = (f'python "{KIT_DIR / "redbubble_kit.py"}" record "{folder}" --work "__WORK__"')
    generated = dt.datetime.now().strftime("%Y-%m-%d %H:%M")
    ctx = {"folder": folder, "listing": listing, "report": report, "cfg": cfg, "profile": profile,
           "main": main, "images": images, "imageByName": image_by_name, "plan": plan, "unmatched": unmatched,
           "stickerImage": sticker_image, "stickerSizes": sticker_sizes, "productChecks": product_checks,
           "resolvedTemplate": resolved_template, "screening": screening, "today": today,
           "recordTemplate": record_template, "generated": generated}
    storage_key = "rbkit:" + hashlib.sha256(f"{folder}|{main_sha}".encode()).hexdigest()[:16]
    template = TEMPLATE_PATH.read_text(encoding="utf-8")
    page = (template.replace("{{TITLE}}", esc(listing["title"] or folder.name))
            .replace("{{STORAGE_KEY}}", esc(storage_key))
            .replace("{{BODY}}", render_sheet(ctx)))
    sheet = out_dir / "upload-sheet.html"
    sheet.write_text(page, encoding="utf-8", newline="\n")

    resolved = dict(listing)
    resolved["kitVersion"] = KIT_VERSION
    resolved["folder"] = str(folder)
    resolved["folderName"] = folder.name
    resolved["uploadFile"] = main["upload"] if main else None
    resolved["recordTemplate"] = record_template
    resolved["resolvedTemplate"] = resolved_template
    resolved["screening"] = screening
    resolved["groups"] = [
        {"name": g["name"], "target": g["target"], "image": g["image"],
         "uploadImage": image_by_name[g["image"]]["upload"] if g["image"] and g["image"] in image_by_name else None,
         "rows": g["rows"]}
        for g in plan
    ]
    resolved["previews"] = {
        "main": main.get("preview") if main else None,
        "cut": sticker_image.get("cut") if sticker_image else None,
        "cutBefore": sticker_image.get("cutBefore") if sticker_image else None,
    }
    (out_dir / "listing.resolved.json").write_text(json.dumps(resolved, indent=2, ensure_ascii=False) + "\n",
                                                   encoding="utf-8")
    qa = {"kitVersion": KIT_VERSION, "generated": now_iso(), "errors": report.errors, "warnings": report.warnings,
          "notes": report.notes, "screening": screening, "resolvedTemplate": resolved_template,
          "images": images, "stickerSizes": sticker_sizes, "productChecks": product_checks}
    (out_dir / "qa-report.json").write_text(json.dumps(qa, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    on = [g["name"] for g in plan if g["target"] == "on"]
    optional = [g["name"] for g in plan if g["target"] == "optional"]
    if not quiet:
        print(folder.name)
        print(f"  Listing: {listing['source']} ({listing['sourceType']})")
        if main:
            print(f"  Upload:  {main['upload']}")
        if resolved_template:
            print(f"  Template:{' '}{resolved_template['name']} ({resolved_template['copyUrl']})")
        print(f"  Groups:  on: {', '.join(on) or 'none'}" + (f" | optional: {', '.join(optional)}" if optional else ""))
        print(f"  Screen:  {screening['risk']} ({len(screening['matches'])} hit(s))")
        for msg in report.notes:
            print(f"  NOTE  {msg}")
        for msg in report.warnings:
            print(f"  WARN  {msg}")
        for msg in report.errors:
            print(f"  ERROR {msg}")
        print(f"  Result:  {len(report.errors)} error(s), {len(report.warnings)} warning(s)")
        print(f"  Sheet:   {sheet}")
    code = 1 if report.errors else 0
    summary.update(code=code, listingSource=listing["source"], sourceType=listing["sourceType"],
                   title=listing["title"], uploadFile=main["upload"] if main else None,
                   resolvedTemplate=resolved_template, screeningRisk=screening["risk"],
                   groupsOn=on, groupsOptional=optional, errors=report.errors, warnings=report.warnings,
                   notes=report.notes, sheet=str(sheet))
    return code, sheet, summary


def candidate_folders(root: Path) -> list[Path]:
    if not root.is_dir():
        return []
    return [p for p in sorted(root.iterdir())
            if p.is_dir() and not p.name.startswith(".") and p.name not in SKIP_DIRS]


def listing_folders(root: Path) -> list[Path]:
    return [p for p in candidate_folders(root) if find_listing_source(p)]


def needs_listing_folders(root: Path) -> list[Path]:
    return [p for p in candidate_folders(root) if not find_listing_source(p) and folder_images(p)]


def open_file(path: Path) -> None:
    if hasattr(os, "startfile"):
        os.startfile(str(path))  # type: ignore[attr-defined]
    else:
        webbrowser.open(path.as_uri())


def inspect_image_quick(path: Path, cfg: dict, preview_dir: Path | None = None) -> dict:
    info: dict = {"name": path.name, "bytes": path.stat().st_size, "sha256": sha256_file(path)}
    try:
        with Image.open(path) as im:
            width, height = im.size
            has_alpha = im.mode in ("RGBA", "LA", "PA") or (im.mode == "P" and "transparency" in im.info)
            dpi = im.info.get("dpi")
            info.update(
                width=width,
                height=height,
                aspectRatio=round(width / height, 3) if height else None,
                orientation="square" if abs(width - height) <= max(width, height) * 0.05
                else ("portrait" if height > width else "landscape"),
                format=im.format,
                mode=im.mode,
                hasAlpha=has_alpha,
                dpi=[round(float(d)) for d in dpi] if dpi else None,
            )
            if preview_dir is not None:
                preview_dir.mkdir(exist_ok=True)
                max_side = int(cfg["image"].get("aiPreviewMaxSide", 1024))
                rgba = im if im.mode == "RGBA" else im.convert("RGBA")
                thumb = scaled(rgba, max_side)
                out_path = preview_dir / f"ai-preview-{path.stem}.png"
                thumb.save(out_path, format="PNG", optimize=True)
                info["aiPreview"] = str(out_path)
                info["aiPreviewBytes"] = out_path.stat().st_size
                info["aiPreviewSize"] = list(thumb.size)
    except Exception as exc:  # noqa: BLE001
        info["error"] = str(exc)
        return info
    dims = (width, height)
    info["stickerSizes"] = [s["name"] for s in cfg["redbubble"]["stickerSizes"] if fits(dims, s["minPx"])]
    eligible, too_small = [], []
    for entry in cfg["redbubble"]["productMinimums"]:
        (eligible if fits(dims, entry["minPx"]) else too_small).append(entry["product"])
    info["eligibleProducts"] = eligible
    info["tooSmallProducts"] = too_small
    return info


def resolve_artwork_folder(folder: Path, root: Path = DEFAULT_ROOT) -> Path:
    if folder.is_dir():
        return folder.resolve()
    if not folder.is_absolute():
        candidate = root / folder
        if candidate.is_dir():
            return candidate.resolve()
    return folder.resolve()


def cmd_inspect(args) -> int:
    cfg = load_config()
    profile = load_profile(args.profile)
    folder = resolve_artwork_folder(args.folder, getattr(args, "root", DEFAULT_ROOT))
    if not folder.is_dir():
        print(json.dumps({"error": f"{folder}: not a folder"}, indent=2))
        return 2
    ledger = load_ledger(args.ledger)
    preview_dir = (folder / OUT_DIRNAME) if getattr(args, "preview", False) else None
    images = [inspect_image_quick(folder / name, cfg, preview_dir=preview_dir) for name in folder_images(folder)]
    hits: list[dict] = []
    seen_ids: set[str] = set()
    for candidate in ([img.get("sha256") for img in images] or [None]):
        for hit in ledger_hits(ledger, folder, candidate):
            wid = str(hit.get("workId", ""))
            if wid not in seen_ids:
                seen_ids.add(wid)
                hits.append(hit)
    source = find_listing_source(folder)
    sheet = folder / OUT_DIRNAME / "upload-sheet.html"
    qa_path = folder / OUT_DIRNAME / "qa-report.json"
    qa_summary = None
    if qa_path.is_file():
        try:
            qa = json.loads(qa_path.read_text(encoding="utf-8"))
            qa_summary = {"generated": qa.get("generated"), "errors": qa.get("errors", []),
                          "warnings": qa.get("warnings", []), "notes": qa.get("notes", []),
                          "screeningRisk": (qa.get("screening") or {}).get("risk")}
        except json.JSONDecodeError:
            qa_summary = None
    payload = {
        "folder": str(folder),
        "name": folder.name,
        "listingSource": source.name if source else None,
        "prepared": sheet.is_file(),
        "sheet": str(sheet) if sheet.is_file() else None,
        "recordedWorks": hits,
        "todayUploads": recorded_today(ledger),
        "dailyUploadLimit": cfg["redbubble"]["dailyUploadLimit"],
        "images": images,
        "qaSummary": qa_summary,
        "sellerProfile": profile or None,
    }
    print(json.dumps(payload, indent=2, ensure_ascii=False))
    return 0


def cmd_prepare(args) -> int:
    cfg = load_config()
    profile = load_profile(args.profile)
    folders = [resolve_artwork_folder(f, args.root) for f in args.folders]
    skipped: list[str] = []
    if args.all:
        ledger = load_ledger(args.ledger)
        for folder in listing_folders(args.root):
            if not args.include_recorded and any(same_path(w.get("folder", ""), folder) for w in ledger["works"]):
                skipped.append(folder.name)
                if not args.json:
                    print(f"{folder.name}: already recorded, skipped (use --include-recorded to prepare it anyway)")
                continue
            folders.append(folder)
    if not folders:
        if args.json:
            print(json.dumps({"results": [], "skipped": skipped, "message": "Nothing to prepare."}, indent=2))
        else:
            print("Nothing to prepare. Pass artwork folders or use --all.")
        return 2
    worst = 0
    results = []
    for i, folder in enumerate(folders):
        if i and not args.json:
            print()
        code, sheet, summary = prepare_folder(folder, cfg, args.ledger, profile=profile, quiet=args.json)
        results.append(summary)
        worst = max(worst, code)
        if sheet and args.open:
            open_file(sheet)
    if args.json:
        print(json.dumps({"results": results, "skipped": skipped}, indent=2, ensure_ascii=False))
    return worst


def cmd_record(args) -> int:
    cfg = load_config()
    folder = resolve_artwork_folder(args.folder, getattr(args, "root", DEFAULT_ROOT))
    work_id = parse_work_id(args.work)
    if not work_id:
        print(f"'{args.work}' doesn't look like a Redbubble work URL or number.")
        return 2
    report = Report()
    listing = resolve_listing(folder, cfg, report) if folder.is_dir() else None
    if not listing or not listing.get("mainImage"):
        print(f"{folder}: can't find the listing or its main image. "
              + (report.errors[0] if report.errors else ""))
        return 2
    main_sha = sha256_file(folder / listing["mainImage"])
    ledger = load_ledger(args.ledger)
    existing = next((w for w in ledger["works"] if w.get("workId") == work_id), None)
    if existing:
        existing_folder = Path(existing.get("folder", "")).name
        if same_path(existing.get("folder", ""), folder):
            print(f"Work {work_id} is already recorded for {existing_folder}.")
            return 0
        print(f"Error: work {work_id} is already recorded for a different folder ({existing_folder}), "
              f"not {folder.name}. Check the URL or work ID.")
        return 1
    hits = ledger_hits(ledger, folder, main_sha)
    if hits and not args.force:
        print(f"This artwork is already recorded as work {hits[0]['workId']}. "
              f"Use --force to record another upload of it.")
        return 1
    ledger["works"].append({
        "workId": work_id,
        "title": listing["title"],
        "folder": str(folder),
        "mainImage": listing["mainImage"],
        "mainSha256": main_sha,
        "shopUrl": f"https://www.redbubble.com/shop/ap/{work_id}",
        "editUrl": f"https://www.redbubble.com/portfolio/images/{work_id}/edit",
        "recordedAt": now_iso(),
    })
    save_ledger(args.ledger, ledger)
    limit = cfg["redbubble"]["dailyUploadLimit"]
    print(f"Recorded work {work_id} for {folder.name} in {args.ledger}.")
    print(f"Uploads recorded today: {recorded_today(ledger)} of {limit}.")
    return 0


def _is_fresh(artifact: Path, source: Path | None) -> bool:
    if not artifact.is_file():
        return False
    if source is None or not source.is_file():
        return True
    try:
        return artifact.stat().st_mtime >= source.stat().st_mtime
    except OSError:
        return False


def _load_fresh_listing(folder: Path, source: Path | None, cfg: dict) -> dict | None:
    resolved_path = folder / OUT_DIRNAME / "listing.resolved.json"
    if _is_fresh(resolved_path, source):
        try:
            return json.loads(resolved_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            pass
    if source is not None:
        return resolve_listing(folder, cfg, Report())
    return None


def catalog_stats(root: Path, cfg: dict) -> dict:
    tag_counts: collections.Counter[str] = collections.Counter()
    col_counts: collections.Counter[str] = collections.Counter()
    for folder in listing_folders(root):
        listing = _load_fresh_listing(folder, find_listing_source(folder), cfg)
        if not listing:
            continue
        for tag in listing.get("tags") or []:
            tag_counts[str(tag).strip().lower()] += 1
        col = (listing.get("settings") or {}).get("collection")
        if col:
            col_counts[str(col)] += 1
    return {
        "topTags": [{"tag": t, "count": c} for t, c in tag_counts.most_common(15)],
        "collectionsUsed": dict(col_counts.most_common()),
    }


def cmd_status(args) -> int:
    cfg = load_config()
    ledger = load_ledger(args.ledger)
    limit = cfg["redbubble"]["dailyUploadLimit"]
    today = recorded_today(ledger)
    works = sorted(ledger["works"], key=lambda w: str(w.get("recordedAt", "")), reverse=True)
    pending = []
    for folder in listing_folders(args.root):
        if any(same_path(w.get("folder", ""), folder) for w in works):
            continue
        source = find_listing_source(folder)
        sheet = folder / OUT_DIRNAME / "upload-sheet.html"
        qa_path = folder / OUT_DIRNAME / "qa-report.json"
        qa_counts = None
        if qa_path.is_file():
            try:
                qa = json.loads(qa_path.read_text(encoding="utf-8"))
                qa_counts = {"errors": len(qa.get("errors", [])), "warnings": len(qa.get("warnings", [])),
                             "screeningRisk": (qa.get("screening") or {}).get("risk")}
            except json.JSONDecodeError:
                qa_counts = None
        if not sheet.is_file():
            state = "not prepared"
        elif not _is_fresh(sheet, source):
            state = "stale (re-run prepare)"
        else:
            state = "prepared"
        pending.append({
            "name": folder.name,
            "folder": str(folder),
            "listingSource": source.name if source else None,
            "state": state,
            "sheet": str(sheet) if sheet.is_file() else None,
            "qa": qa_counts,
        })
    missing_listing = [
        {"name": folder.name, "folder": str(folder), "images": folder_images(folder)}
        for folder in needs_listing_folders(args.root)
        if not any(same_path(w.get("folder", ""), folder) for w in works)
    ]
    stats = catalog_stats(args.root, cfg)
    if args.json:
        print(json.dumps({
            "ledger": str(args.ledger),
            "root": str(args.root),
            "todayUploads": today,
            "dailyUploadLimit": limit,
            "remainingToday": max(0, limit - today),
            "recordedWorks": works,
            "waitingForUpload": pending,
            "needsListing": missing_listing,
            "stats": stats,
        }, indent=2, ensure_ascii=False))
        return 0
    print(f"Ledger: {args.ledger}")
    print(f"Uploads recorded today: {today} of {limit}")
    print(f"Recorded works: {len(works)}")
    for w in works:
        print(f"  {str(w.get('recordedAt', ''))[:10]}  {w.get('workId')}  {w.get('title')}  ({Path(w.get('folder', '')).name})")
    print(f"Waiting for upload: {len(pending)}")
    for item in pending:
        extra = ""
        if item["qa"]:
            risk = f", screen={item['qa']['screeningRisk']}" if item["qa"].get("screeningRisk") else ""
            extra = f", {item['qa']['errors']} error(s), {item['qa']['warnings']} warning(s){risk}"
        print(f"  {item['name']}  ({item['state']}{extra})")
    if missing_listing:
        print(f"Needs listing (AI step): {len(missing_listing)}")
        for item in missing_listing:
            print(f"  {item['name']}  ({len(item['images'])} image(s): {', '.join(item['images'][:3])})")
    if getattr(args, "stats", False):
        if stats["collectionsUsed"]:
            cols = ", ".join(f"{k} ({v})" for k, v in stats["collectionsUsed"].items())
            print(f"Collections: {cols}")
        if stats["topTags"]:
            tags_s = ", ".join(f"{t['tag']} ({t['count']})" for t in stats["topTags"][:10])
            print(f"Top tags: {tags_s}")
    return 0


CATALOG_COLUMNS = [
    "folder", "status", "workId", "shopUrl", "recordedAt", "listingSource", "title", "description", "tags",
    "mainImage", "uploadFile", "groupsOn", "groupsOptional", "defaultProduct", "media", "collection",
    "visibility", "matureContent", "template", "qaErrors", "qaWarnings", "screeningRisk", "notes",
]


def cmd_export_csv(args) -> int:
    cfg = load_config()
    ledger = load_ledger(args.ledger)
    rows = []
    for folder in candidate_folders(args.root):
        source = find_listing_source(folder)
        imgs = folder_images(folder)
        if not source and not imgs:
            continue
        hit = next((w for w in ledger["works"] if same_path(w.get("folder", ""), folder)), None)
        qa_path = folder / OUT_DIRNAME / "qa-report.json"
        resolved_path = folder / OUT_DIRNAME / "listing.resolved.json"
        qa = {}
        if _is_fresh(qa_path, source):
            try:
                qa = json.loads(qa_path.read_text(encoding="utf-8"))
            except json.JSONDecodeError:
                qa = {}
        listing = _load_fresh_listing(folder, source, cfg)

        sheet_path = folder / OUT_DIRNAME / "upload-sheet.html"
        if hit:
            status = "recorded"
        elif not source:
            status = "needs-listing"
        elif not sheet_path.is_file():
            status = "not-prepared"
        elif not _is_fresh(sheet_path, source):
            status = "stale"
        else:
            status = "prepared"

        settings = (listing or {}).get("settings") or {}
        plan, _ = plan_groups(listing, cfg) if listing else ([], [])
        groups_on = [g["name"] for g in plan if g["target"] == "on"]
        groups_opt = [g["name"] for g in plan if g["target"] == "optional"]
        tpl = (listing or {}).get("resolvedTemplate") or {}
        rows.append({
            "folder": folder.name,
            "status": status,
            "workId": hit.get("workId", "") if hit else "",
            "shopUrl": hit.get("shopUrl", "") if hit else "",
            "recordedAt": hit.get("recordedAt", "") if hit else "",
            "listingSource": source.name if source else "",
            "title": (listing or {}).get("title", ""),
            "description": (listing or {}).get("description", ""),
            "tags": ", ".join((listing or {}).get("tags") or []),
            "mainImage": (listing or {}).get("mainImage") or (imgs[0] if imgs else ""),
            "uploadFile": (listing or {}).get("uploadFile", ""),
            "groupsOn": "; ".join(groups_on),
            "groupsOptional": "; ".join(groups_opt),
            "defaultProduct": settings.get("defaultProduct") or "",
            "media": "; ".join(settings.get("media") or []),
            "collection": settings.get("collection") or "",
            "visibility": settings.get("visibility") or "",
            "matureContent": settings.get("matureContent") or "",
            "template": (listing or {}).get("template") or tpl.get("id") or "",
            "qaErrors": len(qa.get("errors", [])) if qa else "",
            "qaWarnings": len(qa.get("warnings", [])) if qa else "",
            "screeningRisk": (qa.get("screening") or {}).get("risk", "") if qa else "",
            "notes": (listing or {}).get("notes", ""),
        })

    out_path = args.out.resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w", encoding="utf-8-sig", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=CATALOG_COLUMNS)
        writer.writeheader()
        writer.writerows(rows)
    print(f"Exported {len(rows)} artwork folder(s) to {out_path}")
    return 0


def _split_multi(val: str, known_options: list[str] | None = None) -> list[str]:
    if not val or not val.strip():
        return []
    text = val.strip()
    if ";" in text:
        return [part.strip() for part in text.split(";") if part.strip()]
    if known_options:
        # Protect known option names that legitimately contain commas (e.g. "Prints, Cards & Posters")
        placeholders: dict[str, str] = {}
        protected = text
        comma_opts = sorted((o for o in known_options if "," in o), key=len, reverse=True)
        for idx, opt in enumerate(comma_opts):
            token = f"__OPT{idx}__"
            pat = re.compile(re.escape(opt), re.I)
            if pat.search(protected):
                placeholders[token] = opt
                protected = pat.sub(token, protected)
        return [placeholders.get(part.strip(), part.strip())
                for part in protected.split(",") if part.strip()]
    return [part.strip() for part in text.split(",") if part.strip()]


def cmd_import_csv(args) -> int:
    cfg = load_config()
    lcfg, rcfg = cfg["listing"], cfg["redbubble"]
    profile = load_profile(args.profile)
    defaults = profile.get("defaults") or {}
    group_names = [g["name"] for g in rcfg["productGroups"]]
    csv_path = args.csv.resolve()
    if not csv_path.is_file():
        print(f"{csv_path}: CSV file not found.")
        return 2

    created: list[Path] = []
    skipped = 0
    errors = 0
    with open(csv_path, "r", encoding="utf-8-sig", newline="") as fh:
        reader = csv.DictReader(fh)
        for idx, raw in enumerate(reader, 2):
            row = {str(k).strip().lower(): (v or "").strip() for k, v in raw.items() if k is not None}
            folder_val = row.get("folder") or ""
            if not folder_val:
                continue
            folder = Path(folder_val)
            if not folder.is_absolute():
                folder = (args.root / folder).resolve()
            if not folder.is_dir():
                if args.create_folders:
                    folder.mkdir(parents=True, exist_ok=True)
                else:
                    print(f"Row {idx}: folder '{folder_val}' doesn't exist (use --create-folders to create it); skipped.")
                    skipped += 1
                    continue
            target = folder / "listing.json"
            if target.is_file() and not args.overwrite:
                print(f"Row {idx}: {folder.name}/listing.json already exists; skipped (use --overwrite to replace).")
                skipped += 1
                continue

            title = row.get("title", "")
            description = row.get("description", "")
            seen_tags: set[str] = set()
            tags: list[str] = []
            for t in parse_tags(row.get("tags", "")):
                if t.lower() not in seen_tags:
                    seen_tags.add(t.lower())
                    tags.append(t)
            main_img = row.get("mainimage") or row.get("image") or (folder_images(folder)[0] if folder_images(folder) else "")
            if not title or not tags or not main_img:
                print(f"Row {idx} ({folder.name}): missing required title, tags, or image; skipped.")
                errors += 1
                continue
            if not description:
                print(f"Row {idx} ({folder.name}): WARN empty description (add one before uploading).")

            products = []
            for raw_g in _split_multi(row.get("groupson") or row.get("groups") or "", group_names):
                g = canonical(raw_g, group_names)
                if g not in group_names:
                    print(f"Row {idx} ({folder.name}): WARN unknown product group '{raw_g}'.")
                products.append({"group": g, "status": "on", "product": g})
            for raw_g in _split_multi(row.get("groupsoptional") or row.get("optionalgroups") or "", group_names):
                g = canonical(raw_g, group_names)
                if g not in group_names:
                    print(f"Row {idx} ({folder.name}): WARN unknown optional product group '{raw_g}'.")
                products.append({"group": g, "status": "optional", "product": g})
            if not products:
                products = [{"group": "Stickers & Magnets", "status": "on",
                             "product": "Sticker and Glossy Sticker"}]

            raw_media = (_split_multi(row.get("media", ""), lcfg["mediaOptions"])
                         or list(defaults.get("media") or ["Design & Illustration", "Digital Art"]))
            media_vals = list(dict.fromkeys(canonical(m, lcfg["mediaOptions"]) for m in raw_media))
            settings: dict = {
                "defaultProduct": canonical(row.get("defaultproduct") or defaults.get("defaultProduct") or "Sticker",
                                            rcfg["defaultProductOptions"]),
                "media": media_vals[:lcfg["maxMedia"]],
                "visibility": canonical(row.get("visibility") or defaults.get("visibility") or "Anybody (public)",
                                        lcfg["visibilityOptions"]),
                "matureContent": canonical(row.get("maturecontent") or defaults.get("matureContent") or "No",
                                           lcfg["matureOptions"]),
            }
            if row.get("collection"):
                settings["collection"] = row["collection"]

            try:
                schema_ref = os.path.relpath(KIT_DIR / "listing.schema.json", folder).replace("\\", "/")
            except ValueError:
                schema_ref = "../redbubble-kit/listing.schema.json"

            doc: dict = {
                "$schema": schema_ref,
                "schemaVersion": 1,
                "title": title,
                "description": description,
                "tags": tags,
                "mainImage": main_img,
                "products": products,
                "settings": settings,
            }
            if row.get("template"):
                doc["template"] = row["template"]
            if row.get("notes"):
                doc["notes"] = row["notes"]

            target.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            created.append(folder)
            print(f"Row {idx}: wrote {target}")

    print(f"Imported {len(created)} listing(s), skipped {skipped}, errors {errors}.")
    worst = 1 if errors else 0
    if args.prepare and created:
        for folder in created:
            code, _, _ = prepare_folder(folder, cfg, args.ledger, profile=profile)
            worst = max(worst, code)
    return worst


def _parse_size_arg(text: str) -> tuple[int, int] | None:
    match = re.fullmatch(r"\s*(\d{2,5})\s*[x×]\s*(\d{2,5})\s*", text, re.I)
    if not match:
        return None
    w, h = int(match.group(1)), int(match.group(2))
    if not (1 <= w <= MAX_SIDE_PX and 1 <= h <= MAX_SIDE_PX):
        return None
    return (w, h)


def cmd_rework(args) -> int:
    """Lossless, resolution-preserving PNG rework (clean, center, margin, size, DPI)."""
    cfg = load_config()
    src = args.image.resolve()

    def fail(msg: str) -> int:
        if args.json:
            print(json.dumps({"error": msg}, indent=2, ensure_ascii=False))
        else:
            print(f"Error: {msg}")
        return 2

    if not src.is_file():
        return fail(f"{src}: image file not found.")
    if is_preview_artifact(src):
        return fail(f"{src.name} is a downscaled preview thumbnail inside {OUT_DIRNAME}/. "
                    f"Always rework the original full-resolution source PNG instead.")
    if args.out and args.in_place:
        return fail("Pass either --out or --in-place, not both.")
    if args.margin is not None and not (0.0 <= args.margin < 45.0):
        return fail("--margin must be between 0 and 44.9 (percent per edge).")
    if args.dpi is not None and args.dpi < 72:
        return fail("--dpi must be at least 72 (300 recommended for Redbubble print).")

    target_size = None
    if args.size:
        target_size = _parse_size_arg(args.size)
        if target_size is None:
            return fail(f"Invalid --size '{args.size}'. Expected WxH (e.g. 5000x5000, max {MAX_SIDE_PX}px).")

    if args.in_place:
        out_path = src
    elif args.out:
        out_path = args.out.resolve()
    else:
        out_path = None  # computed after target_w/target_h are finalized

    if out_path is not None and not args.in_place and same_path(src, out_path):
        return fail("Output path matches the source file. Pass --in-place to overwrite or choose another --out path.")

    try:
        with Image.open(src) as im:
            im.load()
            src_w, src_h = im.size
            src_dpi = im.info.get("dpi")
            fallback_icc = im.info.get("icc_profile")
            fallback_exif = im.info.get("exif")
            rgba = im.copy() if im.mode == "RGBA" else im.convert("RGBA")
    except Exception as exc:  # noqa: BLE001
        return fail(f"Can't open {src.name} as an image ({exc}).")

    removed_stray = 0
    if args.clean:
        rgba, clean_stats = clean_stray_alpha(rgba, cfg)
        removed_stray = clean_stats["removedPixels"]

    alpha = rgba.getchannel("A")
    art_bbox = alpha.point(lut(lambda v: v > 0)).getbbox()
    if art_bbox is None:
        return fail(f"{src.name} has no visible artwork (fully transparent).")
    art_w = art_bbox[2] - art_bbox[0]
    art_h = art_bbox[3] - art_bbox[1]

    out_img = rgba
    resampled = False
    target_w, target_h = src_w, src_h

    if target_size is not None:
        target_w, target_h = target_size
        if (target_w < src_w or target_h < src_h) and not args.allow_downscale:
            return fail(f"Refusing to downscale {src_w}×{src_h} px to {target_w}×{target_h} px (resolution would be lost). "
                        f"Pass --allow-downscale only if intentionally exporting a smaller variant.")
        art_crop = rgba.crop(art_bbox)
        if args.margin is not None:
            pad_x = math.ceil(target_w * (args.margin / 100.0))
            pad_y = math.ceil(target_h * (args.margin / 100.0))
            avail_w = max(1, target_w - 2 * pad_x)
            avail_h = max(1, target_h - 2 * pad_y)
            art_scale = min(avail_w / art_w, avail_h / art_h)
            if target_w == src_w and target_h == src_h and art_scale >= 1.0:
                art_scale = 1.0  # Keep 1:1 native sharpness when artwork already fits cleanly
        elif target_w == src_w and target_h == src_h:
            art_scale = 1.0
        else:
            # Proportional canvas upscale/resize preserving relative margins
            art_scale = min(target_w / src_w, target_h / src_h)

        if art_scale < 1.0 - 1e-6 and not args.allow_downscale:
            return fail(f"Fitting {art_w}×{art_h} px artwork inside {target_w}×{target_h} px"
                        + (f" with {args.margin:g}% margin" if args.margin is not None else "")
                        + f" would downscale artwork to {round(art_w * art_scale)}×{round(art_h * art_scale)} px. "
                        f"Omit --size to expand the canvas at 100% native resolution, pick a larger --size, "
                        f"or pass --allow-downscale.")
        if abs(art_scale - 1.0) < 1e-6:
            placed = art_crop
        else:
            new_w = max(1, round(art_w * art_scale))
            new_h = max(1, round(art_h * art_scale))
            placed = art_crop.resize((new_w, new_h), Image.LANCZOS)
            resampled = True
        canvas = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
        if args.center or args.margin is not None or target_w != src_w or target_h != src_h:
            dx = (target_w - placed.width) // 2
            dy = (target_h - placed.height) // 2
        else:
            dx, dy = art_bbox[0], art_bbox[1]
        canvas.paste(placed, (dx, dy))
        out_img = canvas
    elif args.center or args.margin is not None:
        # Keep artwork at 100% native 1:1 pixels (zero resampling!); expand canvas if margin requires it
        art_crop = rgba.crop(art_bbox)
        if args.margin is not None:
            m = args.margin / 100.0
            need_w = math.ceil(art_w / (1.0 - 2.0 * m))
            need_h = math.ceil(art_h / (1.0 - 2.0 * m))
            target_w = max(src_w, need_w)
            target_h = max(src_h, need_h)
            if src_w == src_h:
                side = max(target_w, target_h)
                target_w = target_h = side
            if max(target_w, target_h) > MAX_SIDE_PX:
                return fail(f"Expanding canvas for {args.margin:g}% margin requires {target_w}×{target_h} px, "
                            f"exceeding Redbubble's {MAX_SIDE_PX} px limit. Pass --size and --allow-downscale if needed.")
        canvas = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
        dx = (target_w - art_w) // 2
        dy = (target_h - art_h) // 2
        canvas.paste(art_crop, (dx, dy))
        out_img = canvas

    if out_path is None:
        stem = src.stem
        if (target_w, target_h) != (src_w, src_h) and filename_declared_dims(src.name):
            stem = FILENAME_DIMS_RE.sub(
                lambda m: f"{m.group(0)[:m.start(1) - m.start(0)]}{target_w}x{target_h}",
                stem,
                count=1,
            )
        out_path = src.with_name(f"{stem}-reworked.png")

    out_dpi = resolve_output_dpi(src_dpi, cfg, requested_dpi=args.dpi)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    saved = save_png_lossless(out_img, out_path, src, out_dpi,
                              fallback_icc=fallback_icc, fallback_exif=fallback_exif)

    out_strong = out_img.getchannel("A").point(lut(lambda v: v >= cfg["image"]["strongAlphaMin"]))
    obb = out_strong.getbbox() or (0, 0, target_w, target_h)
    margins = {"left": obb[0], "top": obb[1], "right": target_w - obb[2], "bottom": target_h - obb[3]}
    result = {
        "source": str(src),
        "output": str(out_path),
        "sourceSize": [src_w, src_h],
        "outputSize": saved["size"],
        "sourceDpi": [round(float(d)) for d in src_dpi] if src_dpi else None,
        "outputDpi": saved["dpi"],
        "artworkResampled": resampled,
        "removedStrayPixels": removed_stray,
        "margins": margins,
        "preservedChunks": saved["preservedChunks"],
        "bytes": saved["bytes"],
    }
    if args.json:
        print(json.dumps(result, indent=2, ensure_ascii=False))
    else:
        print(f"Reworked: {out_path}")
        print(f"  Resolution: {src_w}×{src_h} px -> {saved['size'][0]}×{saved['size'][1]} px "
              f"({'LANCZOS resampled' if resampled else '1:1 native pixels, 0 resampling'})")
        print(f"  DPI:        {result['sourceDpi'][0] if result['sourceDpi'] else 'none'} -> {saved['dpi'][0]} DPI")
        if removed_stray:
            print(f"  Cleaned:    removed {removed_stray:,} outer stray pixels")
        print(f"  Margins:    L={margins['left']} T={margins['top']} R={margins['right']} B={margins['bottom']} px")
        print(f"  Metadata:   preserved chunks {', '.join(saved['preservedChunks']) or 'none'} + pHYs")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="redbubble_kit.py",
                                     description="Prepare Redbubble uploads without automating Redbubble.")
    sub = parser.add_subparsers(dest="command", required=True)

    insp = sub.add_parser("inspect", help="print compact JSON of images, sizes, ledger hits, and seller profile")
    insp.add_argument("folder", type=Path, help="artwork folder to inspect")
    insp.add_argument("--preview", action="store_true",
                      help="also write <=1024px upload-kit/ai-preview-*.png copies for fast vision-LLM use")
    insp.add_argument("--ledger", type=Path, default=DEFAULT_LEDGER)
    insp.add_argument("--profile", type=Path, default=DEFAULT_PROFILE)
    insp.set_defaults(func=cmd_inspect)

    rw = sub.add_parser("rework", help="lossless full-resolution PNG rework (clean, center, margin, size, DPI)")
    rw.add_argument("image", type=Path, help="source PNG/JPG path (never a downscaled preview)")
    rw.add_argument("--clean", action="store_true", help="remove faint outer alpha specks without touching artwork")
    rw.add_argument("--center", action="store_true", help="center artwork symmetrically on transparent canvas")
    rw.add_argument("--margin", type=float, default=None,
                    help="minimum transparent safety margin percent per edge (e.g. 9); expands canvas at 1:1 if --size omitted")
    rw.add_argument("--size", default=None, help="target canvas WxH (e.g. 5000x5000); refuses downscale unless --allow-downscale")
    rw.add_argument("--dpi", type=int, default=None, help="output DPI metadata (default: max(source DPI, 300))")
    rw.add_argument("--allow-downscale", action="store_true",
                    help="explicitly allow shrinking below original resolution (e.g. Small/Medium sticker export)")
    rw.add_argument("--out", type=Path, default=None, help="output PNG path (default: <stem>-reworked.png)")
    rw.add_argument("--in-place", action="store_true", help="atomically overwrite source PNG after verification")
    rw.add_argument("--json", action="store_true", help="emit machine-readable JSON summary")
    rw.set_defaults(func=cmd_rework)

    prep = sub.add_parser("prepare", help="check the listing and images and write upload-kit/upload-sheet.html")
    prep.add_argument("folders", nargs="*", type=Path, help="artwork folders")
    prep.add_argument("--all", action="store_true", help="also prepare every unrecorded folder under --root")
    prep.add_argument("--root", type=Path, default=DEFAULT_ROOT, help=f"folder to scan with --all (default {DEFAULT_ROOT})")
    prep.add_argument("--include-recorded", action="store_true", help="with --all, include folders already recorded")
    prep.add_argument("--open", action="store_true", help="open each upload sheet in the browser")
    prep.add_argument("--json", action="store_true", help="emit machine-readable JSON summary")
    prep.add_argument("--ledger", type=Path, default=DEFAULT_LEDGER, help=f"upload ledger (default {DEFAULT_LEDGER})")
    prep.add_argument("--profile", type=Path, default=DEFAULT_PROFILE, help=f"seller profile (default {DEFAULT_PROFILE})")
    prep.set_defaults(func=cmd_prepare)

    rec = sub.add_parser("record", help="record a published work in the ledger")
    rec.add_argument("folder", type=Path, help="artwork folder that was uploaded")
    rec.add_argument("--work", required=True, help="work URL or number from Redbubble")
    rec.add_argument("--force", action="store_true", help="record even if this artwork already has a recorded work")
    rec.add_argument("--ledger", type=Path, default=DEFAULT_LEDGER)
    rec.set_defaults(func=cmd_record)

    stat = sub.add_parser("status", help="show recorded works, folders waiting for upload, and folders needing a listing")
    stat.add_argument("--root", type=Path, default=DEFAULT_ROOT)
    stat.add_argument("--ledger", type=Path, default=DEFAULT_LEDGER)
    stat.add_argument("--stats", action="store_true", help="also print top tags and collection usage")
    stat.add_argument("--json", action="store_true", help="emit machine-readable JSON")
    stat.set_defaults(func=cmd_status)

    exp = sub.add_parser("export-csv", help="export workspace catalog and status to an Excel-friendly CSV")
    exp.add_argument("--out", type=Path, default=WORKSPACE_ROOT / "redbubble-catalog.csv",
                     help="destination CSV path (default redbubble-catalog.csv)")
    exp.add_argument("--root", type=Path, default=DEFAULT_ROOT)
    exp.add_argument("--ledger", type=Path, default=DEFAULT_LEDGER)
    exp.set_defaults(func=cmd_export_csv)

    imp = sub.add_parser("import-csv", help="create listing.json files in bulk from a CSV spreadsheet")
    imp.add_argument("csv", type=Path, help="source CSV path")
    imp.add_argument("--root", type=Path, default=DEFAULT_ROOT)
    imp.add_argument("--ledger", type=Path, default=DEFAULT_LEDGER)
    imp.add_argument("--profile", type=Path, default=DEFAULT_PROFILE)
    imp.add_argument("--overwrite", action="store_true", help="overwrite existing listing.json files")
    imp.add_argument("--create-folders", action="store_true", help="create missing artwork folders")
    imp.add_argument("--prepare", action="store_true", help="run prepare on each imported folder")
    imp.set_defaults(func=cmd_import_csv)

    args = parser.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
