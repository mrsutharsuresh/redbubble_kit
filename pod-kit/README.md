# Redbubble upload kit

Prepares each artwork folder for a fast manual Redbubble upload. The scripts handle checks, cleanup, and paperwork. You make the changes in Redbubble's uploader yourself.

For the full LLM/agent-assisted playbook (custom agent, slash prompts, skill, and using external LLMs), see [WORKFLOW.md](../WORKFLOW.md).

Redbubble's [Community and Content Guidelines](https://help.redbubble.com/hc/en-us/articles/202270929-Community-and-Content-Guidelines) say you can't "upload, list or manage works using bots, scrapers, scripts or other automated means". Accounts that do are disabled. So this kit never opens Redbubble or touches your account.

## What runs where

| Step | Who | What happens |
| --- | --- | --- |
| Concept & prompt | AI (optional) | [redbubble-new-artwork.prompt.md](../.github/prompts/redbubble-new-artwork.prompt.md) drafts an IP-safe, die-cut-friendly ImageGen prompt and scaffolds the folder. |
| Listing | AI (or CSV), when a folder has no listing | [redbubble-listing.prompt.md](../.github/prompts/redbubble-listing.prompt.md) runs `inspect --preview`, views `aiPreview`, and writes `listing.json` (or use `import-csv`). Folders with `*-redbubble-listing.md` skip this. |
| Prepare | `redbubble_kit.py prepare` | Reads the listing, checks tags, collections, and settings, runs local trademark/claim/spam/mature screening, matches a Copy-Settings template, cleans stray pixels, checks Redbubble's pixel minimums and sticker sizes, makes previews, and writes `upload-kit/upload-sheet.html`. |
| Non-English text review | Separate reviewer | [Independently verify the text on each final PNG](../WORKFLOW.md#independent-review-of-non-english-artwork-text) that contains non-English lettering before upload. |
| QA audit | AI (optional) | [redbubble-review-qa.prompt.md](../.github/prompts/redbubble-review-qa.prompt.md) reviews `qa-report.json`, screening hits, previews, SEO copy, and IP/policy safety. |
| Master metadata | Agent or daily batch finalizer | [Update and verify the local main catalog and shard registry](../WORKFLOW.md#finalize-artwork-metadata-locally) before handoff. The user handles Git sync. |
| Upload | You | Follow `upload-kit/upload-sheet.html` or the [Chrome Side Panel Companion](chrome-extension/README.md) in Redbubble's uploader. Both offer 1-click copy buttons, template links, USPTO chips, and persisted checklists. |
| Record | `redbubble_kit.py record` | Saves the work number in `redbubble-uploads.json` so the same design isn't uploaded twice. It also counts uploads toward Redbubble's 30-a-day limit. |

## Commands

Run these from the workspace root (`C:\Suresh\Software\Labs_Apks\Redbubble`). You need Python 3.10 or later and a recent Pillow; the kit was tested with Pillow 12.

```powershell
# Inspect a folder's images, eligible products, ledger hits, templates, and seller profile (add --preview for <=1024px AI copy)
python pod-kit\redbubble_kit.py inspect .\ArtWorks\christmas-bookshop-snow-globe --preview

# Lossless full-resolution PNG rework (clean specks, center, add >=9% transparent margin at 1:1 pixels, stamp 300 DPI)
python pod-kit\redbubble_kit.py rework .\ArtWorks\my-design\my-design-5000x5000.png --clean --center --margin 9 --dpi 300

# Prepare one folder and open its sheet (add --json for machine-readable output; bare slug also resolves under ArtWorks\)
python pod-kit\redbubble_kit.py prepare .\ArtWorks\christmas-bookshop-snow-globe --open

# Prepare every folder under ArtWorks\ that has a listing and isn't recorded yet
python pod-kit\redbubble_kit.py prepare --all

# After "Design published", record the work (URL or number)
python pod-kit\redbubble_kit.py record .\ArtWorks\christmas-bookshop-snow-globe --work https://www.redbubble.com/shop/ap/123456789

# See recorded works, today's count, folders waiting to upload, missing listings, and tag/collection stats
python pod-kit\redbubble_kit.py status --stats
python pod-kit\redbubble_kit.py status --json

# Export the ArtWorks\ catalog to Excel-friendly CSV, or bulk-import listing.json files into ArtWorks\ from CSV
python pod-kit\redbubble_kit.py export-csv
python pod-kit\redbubble_kit.py import-csv .\batch.csv --prepare
```

`prepare` returns exit code 0 when automated preparation succeeds, 1 when the sheet lists errors, and 2 when it can't find a listing. Artwork with non-English text also requires the [independent lettering review](../WORKFLOW.md#independent-review-of-non-english-artwork-text) before upload.

## Chrome / Edge Side Panel Companion

See [chrome-extension/README.md](chrome-extension/README.md) to load the unpacked **Redbubble Studio Companion** extension in Chrome (`chrome://extensions`) or Edge (`edge://extensions`). It docks your prepared queue, previews, Copy-Settings template links, 1-click copy buttons, clicked-tag tracking, USPTO search chips, and checklists right beside your browser tab — with **zero `redbubble.com` permissions or DOM automation**.

## Artwork folder

```text
ArtWorks/
  my-design/
    my-design-redbubble-listing.md   # or listing.json
    my-design-5000x5000.png          # main upload
    my-design-sticker.png            # optional replacement for one product group
    upload-kit/                      # written by prepare / inspect --preview; safe to delete
      upload-sheet.html              # open this while uploading
      *-clean.png                    # cleaned copies to upload, when cleaning was needed
      preview-*.png, cut-*.png       # previews and the approximate sticker cut
      listing.resolved.json          # the listing as the kit understood it (also read by Chrome companion)
      qa-report.json                 # every check & screening result
```

The markdown listing needs `## Title`, `## Description`, and `## Tags` sections, plus a product table whose header includes "Product". The kit maps each table row to a Redbubble product group. A row that starts with "Optional" becomes optional, and "Leave … off" turns the item off. A file name in a row becomes that group's replacement image. Settings come from bold text such as **Sticker** as the default product, **Design & Illustration**, the **Christmas** collection, **Anybody (public)**, and **No** for mature content.

When the markdown can't express something, write `listing.json` instead (see [listing.schema.json](listing.schema.json)). `listing.json` takes priority over the markdown.

## Image cleanup & lossless rework

Generated artwork often has nearly invisible pixels (alpha 1–16) floating away from the design. Redbubble's sticker cut treats them as part of the design, which adds bumps or specks. `prepare` removes only faint pixels more than 12 px from solid artwork and saves a **lossless 32-bit RGBA** copy as `upload-kit/<name>-clean.png` at full pixel dimensions, preserving source color chunks (`sRGB`, `gAMA`, `cHRM`, `iCCP`, text metadata) and print DPI (`≥300 DPI`). Your original file isn't changed. The sheet shows the sticker cut before and after cleaning.

For centering, padding/margin fixes, canvas upscaling, or intentional smaller sticker exports without losing resolution or PNG metadata, use `redbubble_kit.py rework`:

- **Zero resampling by default:** `--center` and `--margin` keep the artwork at 100% native 1:1 pixels and expand the transparent canvas if extra margin is needed.
- **Downscale guard:** `rework` refuses to shrink canvas or artwork pixels below the original resolution unless `--allow-downscale` is explicitly passed, and refuses downscaled `upload-kit/*preview*.png` thumbnails as inputs.
- **Regression guard in `prepare`:** `prepare` raises an error if an artwork shrinks below dimensions declared in its filename (e.g. `*-5000x5000.png`) or below its previous `qa-report.json`.

## Settings

- [config.json](config.json) holds the cleanup thresholds, Redbubble's product groups and options, and the pixel minimums from Redbubble's [dimensions guide](https://help.redbubble.com/hc/en-us/articles/202270679-Dimensions-Format). Update it if Redbubble changes its uploader, and keep [listing.schema.json](listing.schema.json) synced with it.
- [seller-profile.json](seller-profile.json) holds your shop's existing Redbubble collections, Copy-Settings `templates`, custom screening `whitelist`/`blacklist`, staging preference, and default preferences. Both LLMs (via `inspect`) and `prepare` read it so collection typos and custom blocked words are caught before upload and the closest Redbubble template is linked automatically.

Run the tests with:

```powershell
python -m unittest discover -s pod-kit -p "test_*.py"
```
