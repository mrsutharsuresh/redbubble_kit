# Agent Instructions — Redbubble Studio Workspace

Prepare 30 designs and one listing workbook per store on each production day, for 60 prepared designs across both stores. Follow [DAILY-BATCH.md](DAILY-BATCH.md) for batches and [WORKFLOW.md](WORKFLOW.md) for individual designs and upload-kit preparation. Use the local CLI for deterministic checks and image rework.

Plan [one product format per day](DAILY-BATCH.md#rotate-product-formats-by-day) for both stores. Rotate T-shirts, stickers, and seamless cover patterns. Choose a lead product for each artwork and apply that format’s export and preview checks. EarthlyGlamour keeps the selected format within its daily nature, wildlife, or outdoor theme.

For seamless covers, [approve the product crop on the lossless repeat before rendering the JPG](DAILY-BATCH.md#plan-pattern-placement-before-rendering). Check the actual cover after export for tiny clipped motifs at edges or cutouts.

Use the user's topic when supplied and research it in the intended buyer market. For an open brief, choose a relevant upcoming event with time for listing and buyer delivery, or use a researched evergreen topic when that window is unavailable. Follow the [topic and delivery checks](WORKFLOW.md#select-the-topic-and-verify-the-delivery-window). Keep the evidence with the design brief or in the dated batch work area.

Use both short-tail and long-tail search phrases in every tag set. Keep default Redbubble and TeePublic tags in English. Keep localized tags in the matching translation record. [Tag guidance](WORKFLOW.md#write-redbubble-tags)

For Chinese-themed designs, [research Chinese tags by motif](WORKFLOW.md#research-tags-for-chinese-artwork) and check the Chinese translations independently. Use Huaxia and Zhongguo where they describe the subject or verified lettering.

Use the master `redbubble_kit` checkout for [duplicate checks across both accounts](WORKFLOW.md#check-for-duplicates-using-master-metadata). Read the central catalogs and inspect the current artwork files. Keep asset checkouts sparse and fetch specific historical PNGs only when a task needs those files.

After an individual artwork or batch passes review, [finalize the main metadata locally](WORKFLOW.md#finalize-artwork-metadata-locally) before marking the work complete. Run the dated finalizer for each batch account and date. The user handles Git sync.

Before handing off any artwork with non-English printed text, including mixed-language and product-specific versions, obtain a [separate review of the actual upload image](WORKFLOW.md#independent-review-of-non-english-artwork-text). Check this even when the folder already has a listing.

Assign a [separate listing translation reviewer](WORKFLOW.md#independently-review-listing-translations) for every localized title, description, and tag set. Match reviewed copy to the exported artwork by exact filename and record the review before handoff.

## Hard Policy Rule (Never Override)
- Deliver verified local files. The daily batch delivers PNGs, seamless JPGs, and an Excel workbook and leaves the publication ledger untouched unless asked.

## Workspace Layout
- `ArtWorks/<artwork-slug>/` — One folder per design (default `--root` for `redbubble_kit.py`) containing source PNG/JPG file(s), either `listing.json` (preferred for AI-generated listings) or `*-redbubble-listing.md`, and generated `upload-kit/` artifacts. Passing a bare `<artwork-slug>` to `inspect`, `prepare`, or `record` automatically resolves inside `ArtWorks/`.
- `POD/SutharWorks_PodAssets_Jan27/DailyBatches/YYYY-MM-DD/` and `POD/EarthlyGlamour_PodAssets_Jan27/DailyBatches/YYYY-MM-DD/` — The store-specific local delivery folders, each with 30 reviewed images and one `redbubble-listings-YYYY-MM-DD.xlsx`. Use JPG for seamless covers and PNG for T-shirts and stickers. Keep native source receipts, lossless repeat tiles, and approval proofs in each store's `DailyBatches/.work/YYYY-MM-DD/`. Reference retained native files in place.
- `pod-kit/redbubble_kit.py` — Local CLI (Python 3.10+ and Pillow).
- `artworks-archive/SutharWorks/` & `artworks-archive/EarthlyGlamour/` — Central lightweight artwork metadata & `repos.json` shard registry (`SutharWorks_PodAssets_Jan27`, `EarthlyGlamour_PodAssets_Jan27`, etc., kept in `POD/`).
- `../SutharLabs/POD_Studio/` (`https://github.com/SutharLabs/POD_Studio.git`) — Separate repository hosting the POD Studio Chrome/Edge Side Panel extension (`chrome-extension/`), Android app (`pod-studio-android/`), `sync_extension_android.py`, and CI APK build.
- `pod-kit/config.json` — Redbubble product groups, options, pixel minimums, QA thresholds, and local screening wordlists.
- `pod-kit/listing.schema.json` — Strict JSON Schema for `listing.json` (including optional `template` and `translations`).
- `pod-kit/seller-profile.json` — Seller's existing Redbubble collections, Copy-Settings `templates`, custom screening `whitelist`/`blacklist`, staging preference, and default preferences.
- `redbubble-uploads.json` — Published work ledger (duplicate detection and 30-works/day tracking).

## Standard CLI Commands (run from workspace root)
```powershell
python pod-kit\redbubble_kit.py status --json --stats
python pod-kit\redbubble_kit.py inspect <folder> --preview
python pod-kit\redbubble_kit.py rework <source.png> --clean --center --margin 9 --dpi 300
python pod-kit\redbubble_kit.py prepare <folder> --json
python pod-kit\redbubble_kit.py prepare --all --json
python pod-kit\redbubble_kit.py record <folder> --work <url-or-id>
python pod-kit\redbubble_kit.py export-csv
python pod-kit\import-csv <file.csv> --prepare
```

## Extension & Android App Sync Rule
- The Chrome extension and Android app now live in `../SutharLabs/POD_Studio/` (`https://github.com/SutharLabs/POD_Studio.git`). Whenever you modify `chrome-extension/` there (`fillers.js`, `xlsx-import.js`, `xlsx-export.js`, platform definitions, or queue behavior), **always keep `pod-studio-android/` in sync**:
  1. Run `python sync_extension_android.py` inside `POD_Studio` to update `pod-studio-android/app/src/main/assets/extension/`.
  2. Mirror any new platforms, UI controls, or queue rules in `pod-studio-android/app/src/main/java/com/sutharworks/podstudio/`.
  3. Pushing changes to `main` in `POD_Studio` triggers `.github/workflows/sync-and-build-apk.yml`, which re-syncs assets and builds `app-debug.apk`.

## Division of Labor for Individual Designs
1. **Run `inspect --preview` / `status --json` first** instead of writing ad-hoc scripts to probe PNGs or directories (`--preview` writes a lightweight `≤1024 px` read-only thumbnail in `upload-kit/` for vision inspection only — **never** use it as a rework or upload source).
2. **Write `listing.json` only when a folder lacks a listing** (or when asked to revise or audit an existing one). Follow `pod-kit/listing.schema.json` and use collections and Copy-Settings `templates` from `pod-kit/seller-profile.json`. Verify printed text and include a relevant non-English artwork language alongside English in the default title and description. Write default tags in English and supply `de`, `fr`, and `es` translations. Reject trademarks, brands, celebrities, misleading print-material claims, and product-word tag spam.
3. **Never overwrite original PNGs or lose resolution during rework.** `prepare` automatically writes lossless full-resolution `≥300 DPI` cleaned copies (preserving `sRGB`/`gAMA`/`cHRM`/`iCCP` chunks) to `upload-kit/*-clean.png`. For centering, padding/margins, DPI, or canvas fixes, always use `redbubble_kit.py rework <original.png>` rather than re-running ImageGen or editing `upload-kit/*preview*.png`.
4. **Always run `prepare`** after creating or editing `listing.json`. Fix listing validation errors or local screening hits (`[Screen HIGH/MEDIUM/LOW]`) and summarize image warnings.
5. **After review passes**, [update and verify the local master metadata](WORKFLOW.md#finalize-artwork-metadata-locally) and return the path to `upload-kit/upload-sheet.html`.
6. **After the user publishes manually**, run `record` with the work URL/ID they provide.
