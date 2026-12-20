# Daily Redbubble Artwork Batch

Each completed batch contains exactly 30 original transparent PNGs and `redbubble-listings-YYYY-MM-DD.xlsx` in `DailyBatches/YYYY-MM-DD/`. All 30 images sit beside the workbook. **Listings** has one row per artwork with its date, topic, default title, description, tags and image paths. **Translations** has localized copy keyed by the exact PNG filename. Use **Load Excel** in the [side panel companion](redbubble-kit/chrome-extension/README.md) to work through the rows while publishing manually. Daily production is local and leaves `redbubble-uploads.json` untouched.

## Plan the dated batch

Use the India calendar date when the run starts and keep that date through retries. Run the commands below from the `Redbubble` workspace. The finalizer takes an explicit date so it can resume an earlier batch.

```powershell
$batchDate = [TimeZoneInfo]::ConvertTimeBySystemTimeZoneId([DateTimeOffset]::UtcNow, 'India Standard Time').ToString('yyyy-MM-dd')
$batchWork = "DailyBatches/.work/$batchDate"
```

If `DailyBatches/$batchDate/` already exists, run the finalizer to verify it. For an in-progress date, reuse its existing plan, research notes, and accepted artwork.

Before choosing ideas for a new date, follow the [demand research workflow](WORKFLOW.md#research-demand-before-choosing-concepts) and save the evidence in `$batchWork/research.md`. Compare roughly five to eight themes, replacing weak candidates where the research suggests better options. Check recent or recurring interest, buyer intent, comparable products, and seasonal timing. Give more slots to themes with stronger evidence and distinct design opportunities, and mark any limited tests as hypotheses. Record the assigned filenames under each selected theme so all 30 ideas can be traced to their research. Keep `research.md` in the dated work area.

Write 30 distinct topics and briefs in `$batchWork/plan.json`. Assign filenames `01-descriptive-slug.png` through `30-descriptive-slug.png`, with one stable filename per design. Rotate evergreen subjects and seasonal ideas across runs. Vary subjects, silhouettes, compositions, and palettes, and check `artworks-archive/visual-catalog.json` (plus `redbubble-uploads.json`, `ArtWorks/`, and prior `DailyBatches/`) so no topic, title, visual concept, or image slug duplicates an already created work. Include a concise `visualDescription` (`[Subject] + [Action/Pose] + [Style] + [Palette] + [Composition] + [In-Design Text]`) on each entry so `daily_batch.py` indexes it into `artworks-archive/visual-catalog.json` (and `../pod_assets/visual-catalog.json`) alongside its `sha256` and 64-bit `dHash` perceptual fingerprint.

Keep titles descriptive, descriptions faithful to the artwork, and tags specific. Clear **both** the visual design and any text rendered inside the PNG (`inDesignText`) against copyright and trademark rules—no protected characters, logos, celebrity likenesses, trademarked slogans, or song/movie quotes. If a slot targets a movie, game, comic, or studio under a **POD Fan Art Program**, validate live **before** starting the run that the brand is currently active on that POD (`redbubble` or `teepublic` only—never cross-post licensed fan art to Amazon Merch, Society6, Threadless, Zazzle, or Printful/Printify), record the check in `$batchWork/research.md`, and include `"fanArt": { "platform": "redbubble", "partner": "...", "confirmed": true, "verifiedDate": "YYYY-MM-DD", "requiredTags": ["..."] }` (plus `"legalLine"` if required) on that entry.

For each design with non-English printed text, record the language, intended meaning, and any script variant in the plan alongside `inDesignText`. During review, check the final image for additional lettering, including text the prompt did not request.

The example shows one entry. A complete plan has 30 entries.

```json
{
  "date": "2026-12-15",
  "entries": [
    {
      "topic": "Mushroom lantern reading nook",
      "title": "Mushroom Lantern Reading Nook",
      "description": "A stack of open books glows beneath a little mushroom lantern.",
      "tags": ["mushroom lantern", "reading nook", "book stack", "cozy reading", "woodland illustration", "bookish art", "whimsical books", "warm glow", "forest nook", "story time"],
      "image": "01-mushroom-lantern-reading-nook.png",
      "prompt": "Original square woodland illustration with an open stack of books beneath a small, glowing mushroom lantern. Use an earthy palette, a clean silhouette, and generous clear margins. Render on a genuinely transparent background with no lettering or stray particles."
    }
  ]
}
```

Validate the plan before generating any images.

```powershell
python redbubble-kit/daily_batch.py $batchDate --check-plan
```

## Generate and review

1. Use the built-in ImageGen tool with `transparent_background: true` and the entry's own prompt for each design. Run independent calls in manageable groups and checkpoint each accepted item. Copy the selected original output into the work area, for example `$batchWork/sources/`, and preserve its generated alpha.
2. Inspect the native output against light and dark backgrounds. Check concept accuracy, clean transparent edges, fit, and legibility. Compare the rendered text with `inDesignText`. Review the set together for similar designs, and revise listing copy to describe the actual artwork. Keep proofs in the work area outside `delivery/`.
3. Export each selected source with the existing image rework command, substituting its exact `image` name from the plan. Review the full-resolution reworked file before staging it for delivery.

   ```powershell
   $imageName = '01-mushroom-lantern-reading-nook.png'
   New-Item -ItemType Directory -Force -Path "$batchWork/qa" | Out-Null
   python redbubble-kit/redbubble_kit.py rework "$batchWork/sources/$imageName" --clean --center --margin 7 --size 5000x5000 --dpi 300 --out "$batchWork/qa/$imageName" --json
   ```

   Record the native size and the export size when reporting quality. The `5000×5000` print canvas can include resampled artwork. Check the rework result for `artworkResampled` and describe any enlargement as resampling.

4. For every export with non-English printed text, follow the [independent text review](WORKFLOW.md#independent-review-of-non-english-artwork-text). Have the separate reviewer inspect the exported file and save their decision in the dated QA report. Copy accepted exports into `$batchWork/delivery/` using the exact files reviewed.

## Prepare listing languages

Keep the English base title, description, and tags in `plan.json`. Once the accepted artwork is reviewed, save `listing-localizations.json` beside the plan with the same date and one record per exact `image` filename. Provide German (`de`), French (`fr`), and Spanish (`es`) copy for each listing. For artwork with a relevant non-English language, add its language code to `artworkLanguages` and provide a title, description, and tags in that language too. For Chinese New Year artwork, use `"artworkLanguages": ["zh"]` and use simplified Chinese that matches the brief. Describe the lettering actually printed on the design and give its meaning where useful.

This is an example record from `listing-localizations.json`.

```json
{
  "date": "2026-12-21",
  "entries": [
    {
      "image": "05-koi-for-lasting-abundance.png",
      "artworkLanguages": ["zh"],
      "zh": {"title": "年年有余锦鲤", "description": "锦鲤与浪花围绕年年有余的春节祝福。", "tags": ["春节", "锦鲤", "年年有余"]},
      "de": {"title": "Koi zum chinesischen Neujahr", "description": "Koi und Wellen begleiten einen Wunsch nach Wohlstand.", "tags": ["chinesisches Neujahr", "Koi", "Wohlstand"]},
      "fr": {"title": "Carpes koï du Nouvel An chinois", "description": "Des carpes koï et des vagues illustrent un souhait de prospérité.", "tags": ["Nouvel An chinois", "carpes koï", "prospérité"]},
      "es": {"title": "Carpas koi del Año Nuevo chino", "description": "Unas carpas koi entre olas ilustran un deseo de prosperidad.", "tags": ["Año Nuevo chino", "carpas koi", "prosperidad"]}
    }
  ]
}
```

The workbook adds artwork-language copy to the English default fields. Keep the combined description at 250 characters or fewer, and plan for up to 15 total tags with each tag at most 50 characters. The first tag stays the main tag. Translate the meaning and search terms with natural wording in each language. Keep the same artwork facts and evergreen wording in every translation. [Redbubble upload guidance](https://help.redbubble.com/hc/en-us/articles/202982515-Uploading-Work) · [Redbubble tag guidance](https://help.redbubble.com/hc/en-us/articles/360047166432-How-do-I-tag-my-designs)

```powershell
python redbubble-kit/daily_batch.py $batchDate --check-localizations
```

Apply **Listings** as the default copy. Use the DE, FR, and ES entries from **Translations** for the corresponding optional language sections in the Redbubble editor. Use their translated title where available. Other artwork languages are included in the default fields, with their own copy available in the workbook and side panel. See [Redbubble language and traffic research](docs/redbubble-language-traffic.md) when choosing local search vocabulary or a market to test.

## Finalize and hand off

Before finalizing, confirm that each staged PNG with non-English printed text has an independent pass for that exact export. Report the filenames of any artwork still pending review.

```powershell
python redbubble-kit/daily_batch.py $batchDate # Verify an already completed date
```

The finalizer validates the accepted images, builds the workbook, and promotes the complete dated folder. Workbook creation uses the bundled Node runtime and `@oai/artifact-tool`. For a new workbook, call `load_workspace_dependencies` and pass the Node executable and `node_modules` directory it returns.

```powershell
python redbubble-kit/daily_batch.py $batchDate --node $bundledNode --node-modules $bundledNodeModules
```

To rebuild an already delivered workbook after a listing edit, update the companion file and use `--refresh-listings` with the same Node arguments. The command validates and replaces the workbook in its dated folder.

```powershell
python redbubble-kit/daily_batch.py $batchDate --refresh-listings --node $bundledNode --node-modules $bundledNodeModules
```

Report the verified PNG and listing counts, language coverage, dated folder, and workbook path. If a generation tool, quota, or workbook error interrupts the run, report the accepted count out of 30 and the error. Resume the same date from its work area until all 30 designs and the workbook pass. Start each batch manually when you want a new set. The agent session needs ImageGen, the bundled workbook runtime, and this Windows workspace.
