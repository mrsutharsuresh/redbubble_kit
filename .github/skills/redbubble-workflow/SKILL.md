---
name: redbubble-workflow
description: Use when assisting with Redbubble artwork folders in this workspace — brainstorming print-ready ImageGen prompts, writing schema-valid listing.json files, running redbubble_kit.py (inspect, rework, prepare, record, status, export-csv, import-csv), lossless PNG rework without resolution loss, auditing SEO/IP/screening/QA reports, or triaging upload batches without automating Redbubble.com.
---

# Redbubble Local-Prep Workflow Skill

Use this skill for every Redbubble design-to-upload task in this workspace. Deterministic checks, stray-pixel cleanup, previews, upload sheets, and ledger tracking belong to `pod-kit\redbubble_kit.py`; reserve LLM reasoning for creative, visual, SEO, IP/policy, and QA-interpretation steps.

## Hard Policy Rule
Redbubble's Community and Content Guidelines prohibit uploading, listing, or managing works using bots, scrapers, scripts, or other automated means (violating accounts are permanently disabled).
- **Never** open `redbubble.com` via browser/Playwright tools, log in, fill upload forms, or save/manage works.
- Stop at local preparation and hand the user `upload-kit/upload-sheet.html`.

## CLI Reference (run from workspace root; artwork folders live under `ArtWorks\`)

```powershell
# 1. Whole-workspace queue + tag/collection stats
python pod-kit\redbubble_kit.py status --json --stats

# 2. Fast read-only folder probe (+ optional <=1024px read-only vision preview in upload-kit/)
python pod-kit\redbubble_kit.py inspect "<folder>" --preview

# 2b. Lossless full-resolution PNG rework (clean, center, margin, size, >=300 DPI, preserves color chunks)
python pod-kit\redbubble_kit.py rework "<source.png>" --clean --center --margin 9 --dpi 300 --json

# 3. Validate listing, screen copy, match Copy-Settings template, clean alpha specks, build upload-sheet.html
python pod-kit\redbubble_kit.py prepare "<folder>" --json
python pod-kit\redbubble_kit.py prepare --all --json

# 4. Record a manually published work URL or numeric ID
python pod-kit\redbubble_kit.py record "<folder>" --work "<url-or-id>"

# 5. Spreadsheet batch export / import
python pod-kit\redbubble_kit.py export-csv
python pod-kit\redbubble_kit.py import-csv "<file.csv>" --prepare
```

Exit codes for `prepare`: `0` = ready, `1` = sheet has errors to fix, `2` = missing folder or listing.

## Files That Govern Decisions
- `pod-kit/listing.schema.json` — Strict JSON Schema for `listing.json` (22 exact product group names, 69 exact `defaultProduct` options, 5 `media` options, plus optional `template` and `translations` for `de`/`fr`/`es`).
- `pod-kit/seller-profile.json` — User's existing Redbubble collections, Copy-Settings `templates`, custom `screening` (`whitelist`/`blacklist`), `staging` preference, and default settings (`defaultProduct`, `media`, `visibility`, `matureContent`, `preferredGroups`).
- `pod-kit/config.json` — Pixel minimums, sticker size cutoffs, image QA thresholds, and local trademark/claim/spam/mature screening lists.
- `pod-kit/chrome-extension/` — Manifest V3 Chrome/Edge Side Panel companion (zero `redbubble.com` permissions or automation).
- `redbubble-uploads.json` — Published work ledger (blocks duplicate uploads by folder path or source PNG SHA-256 and tracks the 30-works/day limit).

## Standard Procedures

### Creating `listing.json` for a New Folder
1. Run `inspect "<folder>" --preview` first. Never guess pixel sizes or eligible products.
2. View the generated `aiPreview` image(s) to describe the visual content accurately and check contrast on dark vs. light backgrounds.
3. If `listingSource` already exists (`*-redbubble-listing.md` or `listing.json`), do not overwrite unless the user explicitly asks to replace or improve it; run `prepare` directly.
4. Write `ArtWorks/<slug>/listing.json` matching `pod-kit/listing.schema.json` (with `"$schema": "../../pod-kit/listing.schema.json"`):
   - `title`: 4–8 descriptive words; no trademarks, brands, franchises, celebrities, misleading print-material claims (`glitter`, `foil`, `metallic`, etc.), or keyword stuffing.
   - `description`: 1–3 plain sentences (aim for ≤250 characters).
   - Use 10–15 unique lowercase `tags` of up to 50 characters each. Exclude product and promo filler such as `sticker`, `t-shirt`, and `gift`. Put the main search phrase first and mix short-tail and long-tail phrases in every tag set. [Redbubble tag guidance](../../../WORKFLOW.md#write-redbubble-tags)
   - `mainImage`: highest-res general merchandise file in the folder.
   - `template` (optional): matching `id` from `sellerProfile.templates`, `"none"` to opt out, or omit to let `prepare` auto-match.
   - Verify printed wording and script against the artwork. Use English and the relevant artwork language together in the default title and description for a non-English concept. Keep default tags in English and localized tags in their matching translation records.
   - For Chinese-themed designs, [research Chinese tags by motif](../../../WORKFLOW.md#research-tags-for-chinese-artwork). Keep Chinese terms in the Chinese-language listing copy and review their meaning and relevance before handoff.
   - Include German (`de`), French (`fr`), and Spanish (`es`) title, description, and 15 tags under `translations`. Assign an [independent listing translation reviewer](../../../WORKFLOW.md#independently-review-listing-translations) for each language.
   - `products`: only groups supported by `eligibleProducts` (or `stickerSizes` for stickers); set `image` only when a second PNG replaces the image for that group (e.g., dedicated sticker file). Set Magnet `off` if sticker image is under 2800×2800 px.
   - `settings`: valid `defaultProduct`, ≤2 `media` options, `collection` from `sellerProfile.collections` when a natural fit exists (omit if none fits), `visibility: "Anybody (public)"` (or `"Only You (private)"` if staging privately), `matureContent: "No"` (or `"Yes"` if nudity, violence, profanity, weapons, alcohol/drugs appear).
5. Run `prepare "<folder>" --json`. Fix any listing validation errors and resolve `[Screen HIGH/MEDIUM/LOW]` findings, then re-run.
6. Apply the [independent text review](../../../WORKFLOW.md#independent-review-of-non-english-artwork-text) to all final PNGs with non-English lettering, including product-specific images. Report any pending review.
7. After review passes, [update and verify the local master metadata](../../../WORKFLOW.md#finalize-artwork-metadata-locally) before returning the ready upload sheet. The user handles Git sync.

### Interpreting `qa-report.json` Warnings
- **Stray pixels removed (`NOTE`)**: Handled automatically in `upload-kit/*-clean.png`; original PNG untouched. Verify `cut-*.png` looks clean.
- **`[Screen HIGH]` (`trademark` / `blacklist` / `mature`)**: Remove/rephrase protected brands or blacklisted terms (or set `matureContent: "Yes"` when applicable) and re-run `prepare`.
- **`[Screen MEDIUM]` (`material-claim`) / `[Screen LOW]` (`product-spam`)**: Remove misleading material claims (`glitter`, `foil`, `metallic`) or product-word tag spam (`sticker`, `t-shirt`, `gift`). For genuine safe false positives, add the term to `screening.whitelist` in `seller-profile.json`.
- **Description > 250 characters**: Trim to 1–3 concise sentences per Redbubble's Uploading Work guide.
- **Resolution loss / dropped after rework (`ERROR`)**: The source PNG shrank below dimensions declared in its filename (`*-5000x5000.png`) or below the prior `qa-report.json`, or `listing.json` points at a downscaled `upload-kit/*preview*.png`. Restore the original full-resolution PNG and use `redbubble_kit.py rework` (never edit previews or re-prompt ImageGen for layout fixes).
- **Off-center (`>3%`) / Tight edge margins (`<1%`)**: Explain that Redbubble's Center buttons center the canvas, not the subject; fix losslessly at 1:1 native pixel resolution using `python pod-kit\redbubble_kit.py rework "<original.png>" --clean --center --margin 9 --dpi 300`.
- **Sticker outline has >1 piece**: Floating elements create detached sticker pieces; advise connecting with a shared keyline or checking Redbubble's cut preview.
- **Semi-transparent art (`>10%`)**: May print washed-out on garments; advise checking dark-product preview or flattening interior alpha.
- **Below pixel minimum**: Either disable that product (`status: "off"`) in `listing.json` or provide a higher-resolution PNG.
- **Collection not in `seller-profile.json`**: Fix spelling in `listing.json` or update `seller-profile.json` after creating the collection on Redbubble.
- **Already recorded (`ERROR`)**: Do not re-upload unless intentionally replacing/re-publishing.

### Crafting Print-Ready ImageGen Prompts
Before choosing a new concept, use the [demand research workflow](../../../WORKFLOW.md#research-demand-before-choosing-concepts) and record current evidence in the design brief. For a daily batch, follow [the dated batch guide](../../../DAILY-BATCH.md) and keep research notes in its work area.

1. **Duplicate guard:** Use the [master metadata check](../../../WORKFLOW.md#check-for-duplicates-using-master-metadata) across both account catalogs. Compare the concept before generation and check the new export against stored fingerprints.
2. **Design & in-design text IP check:** Keep the visual design and any text rendered inside the PNG free of copyrighted characters, logos, celebrity likenesses, trademarked slogans, or song/movie quotes.
3. **Live POD Fan Art Program gate:** Before creating a Fan Art run for a movie, TV show, game, comic, or studio IP, **validate live** that the partner program is currently active on the target POD (`Redbubble` or `TeePublic` only — Amazon Merch, Society6, Threadless, Zazzle, and Printful/Printify do not allow open fan art), record `platform`, `partner`, `verifiedDate`, `verifiedUrl`, `requiredTags`, and any `legalLine` in `brief.md`/`research.md`, and keep licensed fan art exclusive to that single POD.

Specify the lead product, original concept or confirmed Fan Art Program brief, print composition, canvas dimensions, and any intended text. Give sticker art a clean silhouette and use a keyline when the cut needs it. Use a transparent cutout and legible type for text-led apparel. For seamless patterns, [approve the product layout before rendering](../../../DAILY-BATCH.md#plan-pattern-placement-before-rendering), then inspect enlarged joins and the final JPG for clipped motif slivers. Prepare print and card layouts for their intended crop. Follow the [batch export workflow](../../../DAILY-BATCH.md#generate-and-review) for dated deliveries.
