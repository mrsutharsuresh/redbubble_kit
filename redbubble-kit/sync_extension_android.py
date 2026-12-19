#!/usr/bin/env python3
"""Sync shared Chrome extension scripts into the Android app assets directory."""
from __future__ import annotations

import argparse
import filecmp
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXT_DIR = ROOT / "redbubble-kit" / "chrome-extension"
ANDROID_ASSETS_DIR = ROOT / "pod-studio-android" / "app" / "src" / "main" / "assets" / "extension"
SHARED_FILES = ("fillers.js", "xlsx-import.js", "xlsx-export.js")


def sync_files(check_only: bool = False) -> int:
    if not EXT_DIR.is_dir():
        print(f"ERROR: Chrome extension dir not found: {EXT_DIR}", file=sys.stderr)
        return 1

    ANDROID_ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    out_of_sync: list[str] = []

    for name in SHARED_FILES:
        src = EXT_DIR / name
        dst = ANDROID_ASSETS_DIR / name
        if not src.is_file():
            print(f"ERROR: Missing source file: {src}", file=sys.stderr)
            return 1
        same = dst.is_file() and filecmp.cmp(src, dst, shallow=False)
        if not same:
            out_of_sync.append(name)
            if not check_only:
                shutil.copy2(src, dst)
                print(f"Synced: {name} -> {dst.relative_to(ROOT)}")
        else:
            print(f"Up to date: {name}")

    if check_only and out_of_sync:
        print(
            "Out of sync: " + ", ".join(out_of_sync) +
            ". Run: python redbubble-kit/sync_extension_android.py",
            file=sys.stderr,
        )
        return 2
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Exit non-zero if Android assets differ from extension")
    args = parser.parse_args()
    return sync_files(check_only=args.check)


if __name__ == "__main__":
    raise SystemExit(main())
