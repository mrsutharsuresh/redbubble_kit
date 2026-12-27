---
description: Audit a prepared Redbubble folder's qa-report.json, previews, SEO copy, and IP/policy safety
argument-hint: Artwork folder path to review
agent: agent
---
Review the prepared Redbubble artwork folder the user names and help resolve any QA, SEO, or policy issues.

1. If `<folder>\upload-kit\qa-report.json` does not exist yet, run `python pod-kit\redbubble_kit.py prepare "<folder>" --json` from the workspace root first.
2. Read `<folder>\upload-kit\qa-report.json` and `<folder>\upload-kit\listing.resolved.json`.
3. View `<folder>\upload-kit\preview-main.png` and any `cut-*.png` (plus `cut-*-before.png` if present) to verify:
   - Legibility on dark garments and light backgrounds.
   - Die-cut contour continuity (no detached specks or clipped edges).
4. Audit the listing across four checklists:
   - **QA report:** Explain every `error` and `warning` in plain language and state whether it's a listing fix or an image re-export.
   - **SEO quality:** 4–8 word clear title, natural 1–3 sentence description, 10–15 varied lowercase tags with the strongest buyer search phrase first and no filler/duplicates. Check that each tag set mixes short-tail and long-tail phrases. [Redbubble tag guidance](../../WORKFLOW.md#write-redbubble-tags)
   - **IP, Screening & Content Guidelines:** Review `qa-report.json`'s `screening` findings (`trademark`, `blacklist`, `material-claim`, `product-spam`, `mature`), inspect the artwork preview for copyrighted characters/logos/celebrity likenesses AND any text rendered inside the PNG (slogans, quotes, brand marks), and follow the [master metadata duplicate check](../../WORKFLOW.md#check-for-duplicates-using-master-metadata). If the work targets a Redbubble Fan Art Program partner, verify partner confirmation, brand rules, and required official tags. If a safe word false-positives, suggest adding it to `screening.whitelist` in [seller-profile.json](../../pod-kit/seller-profile.json). Remind the user to check anchor phrases on `tmsearch.uspto.gov`.
   - **Product fit & seller profile:** Confirm enabled products match the artwork's resolution, aspect ratio, and [seller-profile.json](../../pod-kit/seller-profile.json) collections.
5. If listing fixes are needed:
   - If `<folder>\listing.json` exists, update it (conforming to [listing.schema.json](../../pod-kit/listing.schema.json)) and re-run `prepare`.
   - If the folder uses `*-redbubble-listing.md`, either propose exact edits or ask before converting to `listing.json`.
   - For geometry/margin/DPI issues (off-center, tight edges, stray specks), use or suggest `python pod-kit\redbubble_kit.py rework "<original.png>" --clean --center --margin 9 --dpi 300` (1:1 native pixels, preserves `sRGB`/`gAMA`/`iCCP` and `≥300 DPI`; never rework from `upload-kit/*preview*.png` or re-run ImageGen for layout fixes, and never overwrite original source PNGs without explicit user approval).
6. Before giving a ready verdict, confirm the [independent translation review](../../WORKFLOW.md#independently-review-listing-translations) for every localized title, description, and tag set. For a PNG containing non-English printed text, also confirm the [independent lettering review](../../WORKFLOW.md#independent-review-of-non-english-artwork-text) for that exact upload file and any product-specific files. Assign a separate reviewer if you wrote the copy or generated or edited the art. Report pending decisions with the prepared sheet link.
7. When this review completes a creation task, [update and verify the local master metadata](../../WORKFLOW.md#finalize-artwork-metadata-locally) before handoff.

Never open Redbubble, sign in, or modify anything on `redbubble.com`.
