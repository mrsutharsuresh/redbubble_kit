# Artworks Metadata Archive (`redbubble_kit`)

`redbubble_kit` is the central lightweight metadata registry for all created artworks across both POD accounts. **No artwork PNGs are stored here** (~1.5 KB per artwork in JSON instead of ~3 MB per PNG).

## Account Structure

- [`SutharWorks/`](SutharWorks/)
  - `repos.json` — Numbered asset repo registry (`SutharWorks_PodAssets_1`, `_2`, `_3`, …).
  - `visual-catalog.json` — `visualDescription`, `inDesignText`, `tags`, `sha256`, `dhash`, `date`, `image`, and `repo` for `SutharWorks` artwork.
- [`EarthlyGlamour/`](EarthlyGlamour/)
  - `repos.json` — Numbered asset repo registry (`EarthlyGlamour_PodAssets_1`, `_2`, …).
  - `visual-catalog.json` — Visual catalog & duplicate-guard index for all `EarthlyGlamour` artworks.

[Artwork finalization](../WORKFLOW.md#finalize-artwork-metadata-locally) records accepted designs and verifies the catalog and shard counts and date ranges locally. Batch finalization and listing refresh cover the selected account and date. The user syncs these metadata files manually. Earlier artwork remains available to duplicate checks through its stored descriptions and fingerprints.

The account registry's `dailyBatchRoot` is the local day-wise workspace under its `_PodAssets_1` folder. Store dated batches directly in that workspace. The catalog's `repo` field identifies the asset repo assigned to the actual files. Keep dated working material under `.work/` out of Git.

## Space-Minimization Strategy

1. **Keep each store's local batches together.** Use the store's `_PodAssets_1` folder for its local batches. If the user later requests a change to the archive assignment, update `repos.json` and the catalog with the files.
2. **Use master metadata for duplicate checks.** Read both central `visual-catalog.json` files. They hold the visual descriptions and fingerprints for earlier artworks across active and archived shards.
3. **Use sparse delivery checkouts.** When an asset checkout is needed, use a shallow sparse clone with blob filtering (`git clone --depth 1 --filter=blob:none --sparse`). Add the specific delivery paths needed for the task.
4. **Lossless PNG optimization before commit:** Strip redundant ancillary chunks (while preserving `sRGB`/`gAMA`/`cHRM`/`iCCP` + 300 DPI) and use Pillow `optimize=True` (or `oxipng -o 4 --strip safe`) before pushing to `*_PodAssets_<srno>`.
5. **Commit the dated deliverables:** Include final PNGs, seamless JPGs, and `.xlsx` workbooks. Keep previews and working files under `.work/`.
