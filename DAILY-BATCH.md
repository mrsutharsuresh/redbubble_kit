# Daily Redbubble Artwork Batch

Prepare 30 original images per store, for 60 total on each production day. Each completed store batch places its 30 images and one `redbubble-listings-YYYY-MM-DD.xlsx` in the store's dated folder. Use transparent PNGs for T-shirts and stickers and high-quality JPGs for seamless cover patterns. **Listings** has one row per artwork with its date, topic, default title, description, tags and image paths in columns A–G. The first tag in the tags column is the main tag. Product-aware plans also write **Product format** and **Lead product** in columns H and I. **Translations** has German, French and Spanish copy keyed by the exact upload filename, plus additional artwork languages where applicable. Use **Load Excel** in the [side panel companion](pod-kit/chrome-extension/README.md) to work through the rows while publishing manually. Daily production is local and leaves `redbubble-uploads.json` untouched.

## Plan the dated batch

Use the India calendar date when the run starts and keep that date through retries. Run the commands below from the `Redbubble` workspace. The finalizer takes an explicit date so it can resume an earlier batch. The account registry's `dailyBatchRoot` sets the local batch root.

| Store | Dated local delivery folder |
| --- | --- |
| SutharWorks | `C:\Suresh\Software\Labs_Apks\POD\SutharWorks_PodAssets_1\DailyBatches\YYYY-MM-DD` |
| EarthlyGlamour | `C:\Suresh\Software\Labs_Apks\POD\EarthlyGlamour_PodAssets_1\DailyBatches\YYYY-MM-DD` |

Store new and existing local daily batches directly under these two paths. Keep the master catalog's archive assignments in step with the physical location of the released files.

```powershell
$batchDate = [TimeZoneInfo]::ConvertTimeBySystemTimeZoneId([DateTimeOffset]::UtcNow, 'India Standard Time').ToString('yyyy-MM-dd')
$account = 'SutharWorks' # Use EarthlyGlamour for its batch
$registry = Get-Content "artworks-archive/$account/repos.json" -Raw | ConvertFrom-Json
$batchRoot = Join-Path '..' $registry.dailyBatchRoot
$batchWork = Join-Path $batchRoot ".work/$batchDate"
```

If the selected account’s dated folder already exists locally, run the finalizer to verify it. For an in-progress date, reuse its existing plan, research notes, and accepted artwork.

Use the user's topic when provided. For an open brief, shortlist upcoming events that fit the store, check demand and delivery timing, and pick a researched evergreen topic if a viable event window is unavailable. Follow the [topic and delivery checks](WORKFLOW.md#select-the-topic-and-verify-the-delivery-window) and save the evidence in `$batchWork/research.md`. Check recent or recurring interest, buyer intent, and comparable products. Give more slots to concepts with stronger evidence and distinct design opportunities. Record the assigned filenames so all 30 ideas can be traced to their research.

Review a small sample of the store’s successful or approved earlier work. Use locally available upload files and earlier prompts when available, and use the master catalog for the wider search. Carry forward useful traits such as confident typography, material detail, color separation, or a strong print silhouette. Choose and record the palette, illustration medium, texture, and layout for each new subject and lead product. Vary those choices within the dated theme. Smooth color separations, transparent watercolor, cut paper, pencil shading, and engraved ink can each suit different subjects. Check the batch proof for repeated colors and surface texture as well as repeated compositions.

Write 30 distinct topics and briefs in `$batchWork/plan.json`. Use a two-digit slot number and a descriptive slug, such as `01-coffee-pour.png` or `11-coffee-flower-repeat.jpg`. Use `.jpg` for cover patterns and `.png` for T-shirts and stickers. Give each entry a `productFormat` and a specific `leadProduct`. Follow the [master metadata check](WORKFLOW.md#check-for-duplicates-using-master-metadata) by comparing both account catalogs before creating images. Vary subjects, silhouettes, compositions, and palettes. Include a `visualDescription` of the subject, action, style, palette, composition, and printed text. Finalization saves it with the image’s fingerprints in the selected account’s master catalog.

### Rotate product formats by day

Give both stores the same format on a date. Prepare 30 designs per store in that format, then rotate to the next one. Use any format limits the user gives for that run. Declare the chosen format in `productMix`, such as `"productMix": {"sticker": 30}`. This verifies the count and requires JPG for cover patterns. On EarthlyGlamour, apply the selected format to the daily nature, wildlife, or outdoor theme.

| Rotation | `productFormat` | Lead product and composition |
| --- | --- | --- |
| T-shirts | `apparel` | Choose a T-shirt such as a Premium T-Shirt. Build a portrait chest-print composition within the transparent square canvas. Integrate short, legible lettering and record its exact wording in `inDesignText`. Approve the same PNG on solid black and pure white at wearable size. Use a solid fill with a substantial opposite-value outline to keep the letters clear on both. |
| Stickers | `sticker` | Choose Sticker and compose a clean silhouette with details readable at the intended size. Use transparent outer space and check the cutline, isolated details, and the smallest intended sticker preview. |
| Cover patterns | `seamless` | Choose a covered surface such as a Phone Case, Hardcover Journal, or Throw Pillow. Build a true repeating tile and export a repeated composition with coverage through the crop. Run the [repeat and crop review](#review-pattern-repeats-and-cover-crops) on the lead product, including its cutouts or spine where applicable. |

Size and crop the upload image for its lead product. Check current minimum dimensions, orientation, and the intended product sizes. For example, a journal cover needs room for its front, spine, and back, while a phone case benefits from a portrait crop. Enable a secondary product only after its own preview passes. [Redbubble dimensions and formats](https://help.redbubble.com/hc/en-us/articles/202270679-Dimensions-Format) · [Redbubble upload and product preview guidance](https://help.redbubble.com/hc/en-us/articles/202982515-Uploading-Work)

The finalizer can still verify earlier mixed batches, existing seamless PNGs, and plans without product fields. Use the [listing-day queue](WORKFLOW.md#group-existing-artwork-for-listing) to assign upload order to earlier artwork.

Keep titles descriptive, descriptions faithful to the artwork, and tags specific. Clear **both** the visual design and any text rendered inside the PNG (`inDesignText`) against copyright and trademark rules—no protected characters, logos, celebrity likenesses, trademarked slogans, or song/movie quotes. If a slot targets a movie, game, comic, or studio under a **POD Fan Art Program**, validate live **before** starting the run that the brand is currently active on that POD (`redbubble` or `teepublic` only—never cross-post licensed fan art to Amazon Merch, Society6, Threadless, Zazzle, or Printful/Printify), record the check in `$batchWork/research.md`, and include `"fanArt": { "platform": "redbubble", "partner": "...", "confirmed": true, "verifiedDate": "YYYY-MM-DD", "requiredTags": ["..."] }` (plus `"legalLine"` if required) on that entry.

Mix relevant short-tail and long-tail keywords in each listing’s tags. Write exactly 14 unique tags per new default and translated listing, with the strongest buyer search phrase first and 13 supporting tags. [Redbubble tag-writing workflow](WORKFLOW.md#write-redbubble-tags)

For selected festival apparel, alternate between Hindi and the festival’s regional script. Record the exact text and line breaks in `inDesignText`, with the language, intended meaning, script variant, and phrase source in the plan or batch research. Review the exported glyphs against the reference at print size and on light and dark backgrounds. Check the final image for additional lettering, including text the prompt did not request. [Independent lettering review](WORKFLOW.md#independent-review-of-non-english-artwork-text)

The example shows one entry. A complete plan has 30 entries.

```json
{
  "date": "2026-12-15",
  "productMix": {"sticker": 30},
  "entries": [
    {
      "topic": "Mushroom lantern reading nook",
      "title": "Mushroom Lantern Reading Nook",
      "description": "A stack of open books glows beneath a little mushroom lantern.",
      "tags": ["mushroom lantern reading nook", "mushrooms", "books", "reading nook", "cozy reading", "woodland illustration", "bookish art", "open books by lantern light", "storybook forest art", "glowing mushroom illustration", "fantasy still life", "woodland book stack", "mushroom cap lamp", "quiet fantasy scene"],
      "image": "01-mushroom-lantern-reading-nook.png",
      "productFormat": "sticker",
      "leadProduct": "Sticker",
      "prompt": "Original square woodland illustration with an open stack of books beneath a small, glowing mushroom lantern. Use an earthy palette, a clean silhouette, and generous clear margins. Render on a genuinely transparent background with no lettering or stray particles."
    }
  ]
}
```

Validate the plan before generating any images.

```powershell
python pod-kit/daily_batch.py $batchDate --account $account --root $batchRoot --check-plan
```

## Plan pattern placement before rendering

For `seamless`, choose the lead product and lay out the repeat with its finished trim, bleed, and any cutout, fold, or spine visible from the start.

1. **Build a reusable repeat.** Keep a lossless master tile with its horizontal and vertical repeat offsets. For a half-drop or staggered design, preserve the full cycle of the offset. Duplicate any motif that crosses a tile boundary at that exact offset so the neighboring tile completes it. Leave clear space between motifs for product crops.
2. **Choose where the trim falls before exporting.** Expand the master on a larger composition and overlay the actual lead-product crop. Test the intended scale and placement, then a larger scale and a small reposition within the available bleed. Look at each side, corner, and cutout. Shift the pattern so that trim runs through clear space wherever practical. If a clipped tip, stroke, or thin strip looks isolated, move or resize the motif in the master while the layout is still editable. Retain full bleed coverage at the approved placement.
3. **Approve the layout proof.** Save the lossless master and cropped placement proof in the dated work area. Record the repeat offsets, canvas size, lead product, and selected scale and placement. Encode the cover JPG only after the crop proof passes. Use the master tile when expanding or repeating the design, and use a single placement for a pre-repeated cover JPG.

## Generate and review

Plan any lettering with the artwork. Choose letter shapes, weight, palette, outlines, and finish that suit the illustration, such as restrained woodcut grain for a carved design. Place the text deliberately within the composition. Keep texture subtle on broad strokes and keep thin strokes and counters clear. At product size, confirm the wording is exact and the lettering retains strong contrast on light and dark backgrounds.

1. Use the built-in ImageGen tool for the original illustration in each design. Write an individual prompt that specifies subject, medium, composition, palette, exact lettering, and lead product. Aim for finished illustration with deliberate typography, clear value contrast, and detail appropriate to the product. Generate at the highest available native resolution. Use an existing retained native file in place as the canonical source. Store a native file in `$batchWork/sources/` when it needs a durable local home. Record its path, SHA-256, and prompt in the source receipt. Save each wave’s source-to-filename mapping as a separate file, merge the mappings on disk, and verify all 30 originals match the plan before preparing the batch. Use genuine alpha for T-shirts and stickers. Generate a complete seamless tile or isolated finished motifs that can be laid out on a repeat tile.
2. Inspect the native image at 100% for detail and artifacts, then review a proof at the product’s intended scale for legibility and placement. Reject flat clip-art treatments where the brief requires detailed illustration, repeated template compositions, misspelled text, stray shadows, unintended edges, and visibly soft or pixelated artwork. Proof each T-shirt PNG on solid black (`#000000`) and pure white (`#FFFFFF`). Read the exact exported wording in order and check case, punctuation, line breaks, and any deliberate coined spelling against the brief. Approve lettering only when every word reads on both swatches. Check a named species against the visible field marks and a reliable reference. Hold conflicting anatomy for correction, or use a broader, accurate identification when it still meets the brief. Keep wordmark and composition trials in the dated QA area. Stage a trial only after selecting it for a planned slot and completing the same review. Regenerate failed designs from their own briefs. Inspect the full set for variety in color, texture, and layout. Record the native size, export size, lead product, specific findings, and pass decision for the exact file. A contact sheet helps compare the set. Open each individual export before approving it.
3. Export `apparel` and `sticker` as transparent `5000×5000` RGBA PNGs with a clear perimeter. Use the existing rework command with the exact `image` name from the plan.

   ```powershell
   $imageName = '01-mushroom-lantern-reading-nook.png'
   $nativeImagePath = 'C:\path\to\retained-native.png' # Use the verified path from this image’s wave mapping.
   New-Item -ItemType Directory -Force -Path "$batchWork/qa" | Out-Null
   python pod-kit/redbubble_kit.py rework "$nativeImagePath" --clean --center --margin 7 --size 5000x5000 --dpi 300 --out "$batchWork/qa/$imageName" --json
   ```

   Export `seamless` as an opaque sRGB JPG with quality 95 or higher and 4:4:4 chroma where the exporter supports it. Build the cover canvas from the [approved crop layout and lossless master](#plan-pattern-placement-before-rendering) and encode the JPG once. Use at least 3500 pixels on the short edge and 5000 on the long edge, or more if the lead product requires it. Use the product’s aspect ratio and keep coverage through the crop. A landscape journal repeat could use `5200×3550`, while a portrait phone case could use `3500×5250`. Run the [repeat and crop review](#review-pattern-repeats-and-cover-crops) before accepting the export. Record any resampling alongside the source and export sizes.

4. For every export with non-English printed text, follow the [independent text review](WORKFLOW.md#independent-review-of-non-english-artwork-text). Have the separate reviewer inspect the exported file and save their decision in the dated QA report. Record the exact proof path, SHA-256, upload filename, and approval in the receipt that identifies the canonical native source. Stage the 30 accepted files in `$batchWork/delivery/`. Use same-volume hard links for the accepted proofs where supported and verify the staged hashes. A corrected export requires a new hash and a new review before staging.
5. During manual upload, verify the lead product’s size, placement, and preview in Redbubble. Use a single placement for the pre-repeated JPG. Check the displayed edges, corners, and any cutouts for the same slivers on every enabled product after changing size or placement. Set the enabled lead product as the shop’s default view. [Redbubble repeat patterns](https://blog.redbubble.com/2015/01/redbubble-tiling-feature-repeat-pattern-tutorial/) · [Redbubble default product preview](https://help.redbubble.com/hc/en-us/articles/4412500212116-How-do-I-change-the-default-product-that-displays-on-my-shop-page)

### Review pattern repeats and cover crops

1. **Inspect the expanded repeat.** Assemble a 2×2 proof from the lossless master using the actual repeat offsets. At fit-to-view, look for short marks that recur along a join. At 100% zoom, inspect both joins and the four-tile intersection. Follow every motif that crosses a join into the neighboring tile and check its outline and continuation. Reject disconnected strokes, doubled edges, thin gaps, and fragments that fail to reconnect.
2. **Inspect the final cover JPG.** Reopen the exported file and check all four outer edges and corners at fit-to-view and at 100%. Preview the lead product at the intended placement and at a larger scale. Move the crop within the available bleed and inspect the resulting trim, spine, or camera cutout as applicable. Look for a hairline, tiny tip, or narrow strip of an otherwise hidden motif that reads as a stray mark. A recognizable motif or a deliberate edge treatment can cross the trim when it reads cleanly at product size. If the mark shows up only when expanding a repeat, place copies of the decoded JPG edge to edge as a diagnostic. Check whether the offending join comes from the cover crop or the repeating master. Use the validated repeat tile for placements that repeat the file itself.
3. **Correct the layout and check again.** For a broken tile join, move the motif or wrap its full continuation to the opposite edge of the master. For a cover-edge sliver, shift the repeated pattern so the trim falls in clear space, or adjust the motif scale or spacing while keeping bleed coverage. Rebuild and export from the lossless master, then repeat both checks and the catalog duplicate check on the newest file.
4. **Record the check before approval.** Save the 2×2 proof and the final JPG crop proof in the dated QA area. Record the exact JPG filename and SHA-256, lead product, tested placements and scales, and the pass result in the dated QA report. Keep a close-up of any corrected edge or join with the proof.

For a new batch with cover JPGs, save `$batchWork/pattern-crop-review.json` after completing the review. Use the batch `date` and an `entries` array with one entry per JPG. Each entry needs `image`, `sha256`, `leadProduct`, `approved: true`, and three work-area-relative paths. `layoutProof` records the crop selected before export, `repeatProof` shows the master joins, and `coverProof` shows the final JPG at the intended and enlarged placements. Finalization checks these paths, the lead product, and the final JPG hash before promoting a new batch.

## Prepare listing languages

Keep the English base title, description, and tags in `plan.json`. Once the accepted artwork is reviewed, save `listing-localizations.json` beside the plan with the same date and one record per exact `image` filename. Provide German (`de`), French (`fr`), and Spanish (`es`) copy for each listing. For artwork with a relevant non-English language, add its language code to `artworkLanguages` and provide a title, description, and tags in that language too. For Chinese New Year artwork, use `"artworkLanguages": ["zh"]` and use simplified Chinese that matches the brief. Describe the lettering actually printed on the design and give its meaning where useful.

For each Chinese-themed design, record marketplace keyword evidence in the batch research notes and use the [Chinese artwork tag guidance](WORKFLOW.md#research-tags-for-chinese-artwork). Choose English defaults and a separate Chinese tag set based on the actual motif. Check the Chinese set with the independent translation reviewer before refreshing the workbook and local master metadata.

This example shows the `listing-localizations.json` structure with shortened tag lists. Write all 14 tags for each new translation, including each additional artwork language, in a delivery workbook.

```json
{
  "date": "2026-12-21",
  "entries": [
    {
      "image": "05-koi-for-lasting-abundance.png",
      "artworkLanguages": ["zh"],
      "zh": {"title": "年年有余锦鲤", "description": "锦鲤与浪花围绕年年有余的春节祝福。", "tags": ["年年有余锦鲤插画", "春节", "锦鲤"]},
      "de": {"title": "Koi zum chinesischen Neujahr", "description": "Koi und Wellen begleiten einen Wunsch nach Wohlstand.", "tags": ["Koi zum chinesischen Neujahr", "Koi", "Wohlstand"]},
      "fr": {"title": "Carpes koï du Nouvel An chinois", "description": "Des carpes koï et des vagues illustrent un souhait de prospérité.", "tags": ["carpes koï du Nouvel An chinois", "carpes koï", "prospérité"]},
      "es": {"title": "Carpas koi del Año Nuevo chino", "description": "Unas carpas koi entre olas ilustran un deseo de prosperidad.", "tags": ["carpas koi para el Año Nuevo chino", "carpas koi", "prosperidad"]}
    }
  ]
}
```

The workbook adds artwork-language titles and descriptions to their English equivalents in **Listings**. Keep the combined description at 250 characters or fewer. Keep all default tags in English for Redbubble and TeePublic. In **Translations**, give each supported translation one main tag and 13 supporting tags in its own language. Keep tags at 50 characters or fewer and mix short-tail and long-tail phrasing in each language. Use the same artwork facts and evergreen wording in all translations. [Redbubble upload guidance](https://help.redbubble.com/hc/en-us/articles/202982515-Uploading-Work) · [Redbubble tag guidance](https://help.redbubble.com/hc/en-us/articles/360047166432-How-do-I-tag-my-designs)

```powershell
python pod-kit/daily_batch.py $batchDate --account $account --root $batchRoot --check-localizations
```

Assign a separate reviewer to check every localized row against the English source and exact artwork. Save their findings and accepted copy in `$batchWork/translation-review.json`, then apply any corrections to `listing-localizations.json` and the workbook. For 30 artworks, confirm 30 reviewed rows in each of German, French, and Spanish. Use the CLI check above for field and local policy validation after the [independent translation review](WORKFLOW.md#independently-review-listing-translations). Count exactly 14 distinct tags in every new default and translated row before release. Historical workbooks keep their original tag counts when verified.

Apply **Listings** as the default copy. Use the DE, FR, and ES entries from **Translations** for the corresponding optional language sections in the Redbubble editor. Use their translated title where available. The workbook and side panel also retain additional artwork-language copy for supported translation fields. See [Redbubble language and traffic research](docs/redbubble-language-traffic.md) when choosing local search vocabulary or a market to test.

## Finalize and hand off

Before finalizing, confirm that all 30 staged images passed visual review, that each localized listing row passed independent translation review, and that exports with non-English printed text have a separate lettering pass for the exact file. Load the current local master catalogs for both stores immediately before releasing each account and date. Include dates finalized earlier in the same run. Recheck the accepted exports for [duplicates](WORKFLOW.md#check-for-duplicates-using-master-metadata). Keep held artwork or translations in the dated work area until a corrected export passes review and the renewed catalog check. For a date-range rework, stage 30 reviewed designs per store for every requested date, using one product format across both stores on that date. Keep each preceding delivery recoverable. Rebuild the dated workbook and metadata from the accepted files, and verify any listing queue paths affected by the replacement.

```powershell
python pod-kit/daily_batch.py $batchDate --account $account --root $batchRoot # Verify an already completed date
```

The finalizer validates the accepted images, builds the workbook, and promotes the dated folder. Reopen each delivered workbook and confirm that its 30 listing rows map to the 30 accepted filenames and paths. Verify image SHA-256 values, the expected translations keyed by image and language, the tag counts for new rows, and the declared product format and lead product. The finalizer updates and reads back the selected account's `visual-catalog.json` and `repos.json` in the main `redbubble_kit` checkout. The catalog records the approved listing details, visual description, printed text, image fingerprints, and shard. The registry's artwork count and date range come from the catalog. For a multi-date run, audit every completed account and date before handoff.

Run the finalizer for each account and date before handing off or packaging a batch. Check for `"metadataVerified": true` and the two reported main metadata paths. If metadata finalization fails after the dated folder is created, rerun the same account and date to recover. Leave the JSON changes in the main checkout for the user's manual Git sync. Workbook creation uses the bundled Node runtime and `@oai/artifact-tool`. For a new workbook, call `load_workspace_dependencies` and pass the Node executable and `node_modules` directory it returns.

```powershell
python pod-kit/daily_batch.py $batchDate --account $account --root $batchRoot --node $bundledNode --node-modules $bundledNodeModules
```

To rebuild an already delivered workbook after a listing edit, update the approved copy and use `--refresh-listings` with the same Node arguments. The command validates the existing images, replaces the workbook, and updates the master catalog and registry for that date.

```powershell
python pod-kit/daily_batch.py $batchDate --account $account --root $batchRoot --refresh-listings --node $bundledNode --node-modules $bundledNodeModules
```

Report the verified PNG, JPG, and listing counts, language coverage, dated folder, workbook path, and updated master metadata. If a generation, workbook, or metadata error interrupts the run, report the accepted count out of 30 and the error. Resume the same date until the designs, workbook, and catalog pass. Start each batch manually. Prepare both 30-image batches independently of the [shared manual listing allowance](WORKFLOW.md#group-existing-artwork-for-listing).

## Reclaim space in completed work folders

1. Audit the dated delivery, workbook, and catalog first. On a verified completed date, compare any redundant `$batchWork/sources/` PNG with its retained canonical native file by SHA-256. Confirm the canonical file will survive cleanup. Update every affected receipt to its exact path and recheck that the path resolves to the recorded hash before removing the redundant workspace path. Retain a workspace source whenever the canonical file is missing or the source is unique.
2. When byte-identical images need separate paths, use same-volume hard links. Compare SHA-256 and file identity first. Skip paths that already share a file identity. Compare exact bytes for storage cleanup. Keep unique native renders, alternate designs, and approval evidence available.
3. After cleanup, verify the retained source and proof paths and hashes again. Check the dated workbook paths, image and row counts, and catalog checksums. Report the reclaimed space and verified deliveries.
