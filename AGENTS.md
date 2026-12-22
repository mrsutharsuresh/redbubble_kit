# Agent Instructions — Redbubble Studio Workspace

For a daily batch of 30 designs and one listing workbook, follow [DAILY-BATCH.md](DAILY-BATCH.md). For individual designs and upload-kit preparation, follow the 5-stage process in [WORKFLOW.md](WORKFLOW.md). Use the local CLI for deterministic checks and image rework.

Before choosing new design ideas, verify current demand in the intended buyer market and record what supports the choice. Follow the [demand research workflow](WORKFLOW.md#research-demand-before-choosing-concepts), including for user-provided themes. Keep the evidence with the design brief or in the dated batch work area.

Before handing off any artwork with non-English printed text, including mixed-language and product-specific versions, obtain a [separate review of the actual upload PNG](WORKFLOW.md#independent-review-of-non-english-artwork-text). Check this even when the folder already has a listing.

## Hard Policy Rule (Never Override)
- Deliver verified local files. The daily batch delivers PNGs and an Excel workbook and leaves the publication ledger untouched unless asked.

## Workspace Layout
- `ArtWorks/<artwork-slug>/` — One folder per design (default `--root` for `redbubble_kit.py`) containing source PNG/JPG file(s), either `listing.json` (preferred for AI-generated listings) or `*-redbubble-listing.md`, and generated `upload-kit/` artifacts. Passing a bare `<artwork-slug>` to `inspect`, `prepare`, or `record` automatically resolves inside `ArtWorks/`.
- `DailyBatches/YYYY-MM-DD/` — One delivery folder with exactly 30 transparent PNGs and `redbubble-listings-YYYY-MM-DD.xlsx`. Keep in-progress files in `DailyBatches/.work/YYYY-MM-DD/`.
- `redbubble-kit/redbubble_kit.py` — Local CLI (Python 3.10+ and Pillow).
- `artworks-archive/SutharWorks/` & `artworks-archive/EarthlyGlamour/` — Central lightweight artwork metadata & `repos.json` shard registry (`SutharWorks_PodAssets_1`, `EarthlyGlamour_PodAssets_1`, etc., kept in `POD/`).
- `../SutharLabs/POD_Studio/` (`https://github.com/SutharLabs/POD_Studio.git`) — Separate repository hosting the POD Studio Chrome/Edge Side Panel extension (`chrome-extension/`), Android app (`pod-studio-android/`), `sync_extension_android.py`, and CI APK build.
- `redbubble-kit/config.json` — Redbubble product groups, options, pixel minimums, QA thresholds, and local screening wordlists.
- `redbubble-kit/listing.schema.json` — Strict JSON Schema for `listing.json` (including optional `template` and `translations`).
- `redbubble-kit/seller-profile.json` — Seller's existing Redbubble collections, Copy-Settings `templates`, custom screening `whitelist`/`blacklist`, staging preference, and default preferences.
- `redbubble-uploads.json` — Published work ledger (duplicate detection and 30-works/day tracking).

## Standard CLI Commands (run from workspace root)
```powershell
python redbubble-kit\redbubble_kit.py status --json --stats
python redbubble-kit\redbubble_kit.py inspect <folder> --preview
python redbubble-kit\redbubble_kit.py rework <source.png> --clean --center --margin 9 --dpi 300
python redbubble-kit\redbubble_kit.py prepare <folder> --json
python redbubble-kit\redbubble_kit.py prepare --all --json
python redbubble-kit\redbubble_kit.py record <folder> --work <url-or-id>
python redbubble-kit\redbubble_kit.py export-csv
python redbubble-kit\import-csv <file.csv> --prepare
```

## Extension & Android App Sync Rule
- The Chrome extension and Android app now live in `../SutharLabs/POD_Studio/` (`https://github.com/SutharLabs/POD_Studio.git`). Whenever you modify `chrome-extension/` there (`fillers.js`, `xlsx-import.js`, `xlsx-export.js`, platform definitions, or queue behavior), **always keep `pod-studio-android/` in sync**:
  1. Run `python sync_extension_android.py` inside `POD_Studio` to update `pod-studio-android/app/src/main/assets/extension/`.
  2. Mirror any new platforms, UI controls, or queue rules in `pod-studio-android/app/src/main/java/com/sutharworks/podstudio/`.
  3. Pushing changes to `main` in `POD_Studio` triggers `.github/workflows/sync-and-build-apk.yml`, which re-syncs assets and builds `app-debug.apk`.

## Division of Labor for Individual Designs
1. **Run `inspect --preview` / `status --json` first** instead of writing ad-hoc scripts to probe PNGs or directories (`--preview` writes a lightweight `≤1024 px` read-only thumbnail in `upload-kit/` for vision inspection only — **never** use it as a rework or upload source).
2. **Write `listing.json` only when a folder lacks a listing** (or when asked to revise or audit an existing one). Follow `redbubble-kit/listing.schema.json` and use collections and Copy-Settings `templates` from `redbubble-kit/seller-profile.json`. Verify text in the artwork, include a relevant non-English artwork language alongside English in the default fields, and supply `de`, `fr`, and `es` translations. Reject trademarks, brands, celebrities, misleading print-material claims, and product-word tag spam.
3. **Never overwrite original PNGs or lose resolution during rework.** `prepare` automatically writes lossless full-resolution `≥300 DPI` cleaned copies (preserving `sRGB`/`gAMA`/`cHRM`/`iCCP` chunks) to `upload-kit/*-clean.png`. For centering, padding/margins, DPI, or canvas fixes, always use `redbubble_kit.py rework <original.png>` rather than re-running ImageGen or editing `upload-kit/*preview*.png`.
4. **Always run `prepare`** after creating or editing `listing.json`, fix any listing validation errors or local screening hits (`[Screen HIGH/MEDIUM/LOW]`), summarize image warnings clearly, and return the path to `upload-kit/upload-sheet.html` (or remind the user they can load it in the Chrome Side Panel Companion at `redbubble-kit/chrome-extension/`).
5. **After the user publishes manually**, run `record` with the work URL/ID they provide.
