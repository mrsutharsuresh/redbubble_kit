---
description: Inspect an artwork folder, write schema-valid listing.json when missing, and prepare the upload sheet
argument-hint: Artwork folder path, plus any wishes for products or collection
agent: agent
---
Write `listing.json` for the Redbubble artwork folder the user names, then prepare its upload sheet. Keep LLM work minimal; let `redbubble-kit\redbubble_kit.py` handle image checks, cleaning, and HTML generation.

1. Run `python redbubble-kit\redbubble_kit.py inspect "<folder>" --preview` from the workspace root to read exact image dimensions, transparency, eligible sticker sizes, eligible/too-small products, ledger matches, `sellerProfile` (including Copy-Settings templates), and generate lightweight `≤1024 px` vision previews.
2. If `listingSource` is already present (`*-redbubble-listing.md` or `listing.json`) and the user did not ask to overwrite it, skip step 3 and go straight to step 4.
3. View the artwork preview(s) (`aiPreview` from `inspect`), then write `<folder>\listing.json` conforming strictly to [listing.schema.json](../../redbubble-kit/listing.schema.json):
   - `title`: 4 to 8 words describing what a buyer sees. No brand names, trademarks, franchises, celebrities, misleading print-material claims (`glitter`, `foil`, `metallic`, etc.), or keyword stuffing.
   - `description`: 1 to 3 plain sentences about the artwork (aim for ≤250 characters per Redbubble's guide).
   - `tags`: 10 to 15 unique lowercase search phrases, ≤50 chars each, no trademarks and no product/promo filler (`sticker`, `t-shirt`, `gift`, `redbubble`). Put the strongest buyer search phrase first (main tag).
   - `mainImage`: the highest-resolution image that fits the primary products.
   - `template` (optional): pick a matching `id` from `sellerProfile.templates` if appropriate (or omit to let `prepare` auto-match).
   - Check the printed text against its intended spelling and script before writing copy. For a relevant non-English artwork language, add that language alongside English in the default title, description, and tags within the field limits.
   - `translations`: include German (`de`), French (`fr`), and Spanish (`es`) with localized titles, descriptions, and tags.
   - `products`: only product groups that suit the artwork and satisfy `eligibleProducts` (or `stickerSizes`) from `inspect`. Use `status` `on`, `optional`, or `off` (set Magnet `off` if the sticker image is under 2800×2800 px). Keep `instructions` short and practical (placement, background/garment color). Set `image` only when a different file in the folder replaces the image for that group.
   - `settings`: pick `defaultProduct` from the schema's options, at most 2 `media` options, `collection` from `sellerProfile.collections` when one fits (or omit `collection`), `visibility` `"Anybody (public)"` (or `"Only You (private)"` if staging privately first), and `matureContent` `"No"` (or `"Yes"` if the artwork requires it).
4. Run `python redbubble-kit\redbubble_kit.py prepare "<folder>" --json`. Fix any listing validation errors and review any `[Screen HIGH/MEDIUM/LOW]` screening warnings, then re-run until clean. Report image warnings clearly without editing original PNGs.
5. Follow the [independent text review](../../WORKFLOW.md#independent-review-of-non-english-artwork-text) for any final PNG containing non-English text. This step also applies to existing listings and product-specific PNGs. Return the path to `upload-kit\upload-sheet.html` and identify any pending reviews before labeling it ready.

Never open Redbubble, sign in, or fill in its uploader. Redbubble's Community and Content Guidelines prohibit uploading or managing works with scripts or automated tools, so the user uploads by hand from the sheet.
