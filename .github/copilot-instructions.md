# Copilot Instructions — Redbubble Studio Workspace

This workspace prepares original artwork for manual publishing on Redbubble using deterministic Python scripts (`pod-kit/`) and targeted LLM assistance. See [WORKFLOW.md](../WORKFLOW.md) for the complete guide.

## Hard Policy Guardrail
Redbubble's Community and Content Guidelines prohibit uploading, listing, or managing works with bots, scrapers, scripts, or other automated means (accounts that do are permanently disabled).
- **Never** open `redbubble.com` via browser tools, sign in, fill the uploader, or click Save on the user's behalf.
- Prepare local files and hand the user `upload-kit/upload-sheet.html` to upload by hand.

## How to Assist (Minimal-LLM Principle)
- **Research before choosing new design ideas.** Follow the [demand research workflow](../WORKFLOW.md#research-demand-before-choosing-concepts) for single concepts and [the dated batch guide](../DAILY-BATCH.md) for 30 new designs.
- **Duplicate checks:** Compare both account catalogs using [master metadata](../WORKFLOW.md#check-for-duplicates-using-master-metadata). Inspect the current export and keep historical asset checkouts sparse.
- **Artwork completion:** [Update and verify the local master metadata](../WORKFLOW.md#finalize-artwork-metadata-locally) after artwork review and before handoff. The user handles Git sync.
- **Use the CLI first** (from workspace root; artwork folders live under `ArtWorks\<slug>\` and bare slugs resolve inside `ArtWorks\` automatically):
  - `python pod-kit\redbubble_kit.py status --json --stats` — queue overview (`recordedWorks`, `waitingForUpload`, `needsListing`, daily quota out of 30, top tags & collections).
  - `python pod-kit\redbubble_kit.py inspect <folder> [--preview]` — image dimensions, transparency, eligible sticker sizes, eligible/too-small products, ledger hits, `seller-profile.json` (with Copy-Settings templates), and optional `≤1024 px` read-only vision preview.
  - `python pod-kit\redbubble_kit.py rework <source.png> [--clean] [--center] [--margin 9] [--size WxH] [--dpi 300]` — lossless, resolution-preserving PNG rework preserving `sRGB`/`gAMA`/`iCCP` chunks and `≥300 DPI` (refuses downscaling unless `--allow-downscale`).
  - `python pod-kit\redbubble_kit.py prepare <folder> [--open] [--json]` — validates listing, runs local trademark/material-claim/tag-spam/mature screening, matches Copy-Settings template, cleans stray alpha pixels into lossless `≥300 DPI` `upload-kit/*-clean.png`, checks Redbubble minimums & resolution regressions, builds previews and `upload-kit/upload-sheet.html`.
  - `python pod-kit\redbubble_kit.py record <folder> --work <url-or-id>` — records published work in `redbubble-uploads.json`.
  - `python pod-kit\redbubble_kit.py export-csv` / `import-csv <file.csv>` — Excel-friendly catalog export and bulk `listing.json` creation.
- **Preserve full resolution and keep originals untouched.** Never rework from `upload-kit/ai-preview-*.png` or `preview-*.png`, and never re-run high-res PNGs through ImageGen just to fix centering, margins, specks, or DPI — use `redbubble_kit.py rework` on the original source PNG instead.
- **Listing standards:** Conform strictly to [pod-kit/listing.schema.json](../pod-kit/listing.schema.json) (supports optional `template` and `translations` for `de`/`fr`/`es`) and prefer collections & Copy-Settings templates listed in [pod-kit/seller-profile.json](../pod-kit/seller-profile.json). Avoid trademarks, brand names, copyrighted franchises, celebrities, misleading print-material claims (`glitter`, `foil`, `metallic`, etc.), and product-word tag spam. Flag anything that may require Mature Content = `Yes`.
- Mix short-tail and long-tail search phrases in every tag set. [Redbubble tag guidance](../WORKFLOW.md#write-redbubble-tags)
- **Listing languages:** Verify the artwork's printed wording. Use English plus the relevant non-English artwork language in the default fields, and provide German, French, and Spanish copy. Follow the [dated batch language workflow](../DAILY-BATCH.md#prepare-listing-languages) for Excel delivery.
- **Independent artwork text review:** Require [a separate review of every final PNG containing non-English text](../WORKFLOW.md#independent-review-of-non-english-artwork-text) before marking any individual artwork or batch ready.
- **Browser companion:** [pod-kit/chrome-extension/](../pod-kit/chrome-extension/) provides a Manifest V3 Chrome/Edge Side Panel companion with zero `redbubble.com` permissions or automation.
- **Customizations in this workspace:**
  - Custom agent: `.github/agents/redbubble-assistant.agent.md` (`Redbubble Assistant`)
  - Skill: `.github/skills/redbubble-workflow/SKILL.md`
  - Prompts: `/redbubble-new-artwork`, `/redbubble-listing`, `/redbubble-review-qa`, `/redbubble-batch`, `/redbubble-record`
