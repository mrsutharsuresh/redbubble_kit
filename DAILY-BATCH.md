# Daily Redbubble Artwork Batch

Each completed batch contains exactly 30 original transparent PNGs and `redbubble-listings-YYYY-MM-DD.xlsx` in `DailyBatches/YYYY-MM-DD/`. All 30 images sit beside the workbook. The workbook has one row per artwork with the batch date, topic, title, description, tags, filename (also the relative image path), and absolute Windows image path. Use **Load Excel** in the [side panel companion](redbubble-kit/chrome-extension/README.md) to work through the rows while publishing manually. Daily production is local and leaves `redbubble-uploads.json` untouched.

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
2. Inspect the native output and the reworked image against light and dark backgrounds. Check concept accuracy, clean transparent edges, fit, and legibility. Review the set together for similar designs, and revise titles, descriptions, and tags to match the accepted images. Keep previews in the work area outside `delivery/`.
3. Export each accepted native source with the existing image rework command, substituting its exact `image` name from the plan. Put only accepted PNGs in `$batchWork/delivery/`.

   ```powershell
   $imageName = '01-mushroom-lantern-reading-nook.png'
   python redbubble-kit/redbubble_kit.py rework "$batchWork/sources/$imageName" --clean --center --margin 7 --size 5000x5000 --dpi 300 --out "$batchWork/delivery/$imageName" --json
   ```

   Record the native size and the export size when reporting quality. The `5000×5000` print canvas can include resampled artwork. Check the rework result for `artworkResampled` and describe any enlargement as resampling.

## Finalize and hand off

```powershell
python redbubble-kit/daily_batch.py $batchDate # Verify an already completed date
```

The finalizer validates the accepted images, builds the workbook, and promotes the complete dated folder. Workbook creation uses the bundled Node runtime and `@oai/artifact-tool`. For a new workbook, call `load_workspace_dependencies` and pass the Node executable and `node_modules` directory it returns.

```powershell
python redbubble-kit/daily_batch.py $batchDate --node $bundledNode --node-modules $bundledNodeModules
```

Report the verified PNG count, workbook row count, dated folder, and workbook path. If a generation tool, quota, or workbook error interrupts the run, report the accepted count out of 30 and the error. Resume the same date from its work area until all 30 designs and the workbook pass. Start each batch manually when you want a new set. The agent session needs ImageGen, the bundled workbook runtime, and this Windows workspace.
