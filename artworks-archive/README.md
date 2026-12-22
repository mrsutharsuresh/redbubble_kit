# Artworks Metadata Archive (`redbubble_kit`)

`redbubble_kit` is the central lightweight metadata registry for all created artworks across both POD accounts. **No artwork PNGs are stored here** (~1.5 KB per artwork in JSON instead of ~3 MB per PNG).

## Account Structure

- [`SutharWorks/`](SutharWorks/)
  - `repos.json` — Numbered asset repo registry (`SutharWorks_PodAssets_1`, `_2`, `_3`, …).
  - `visual-catalog.json` — `visualDescription`, `inDesignText`, `tags`, `sha256`, `dHash`, `date`, `image`, and `repo` for all `SutharWorks` artworks (currently 212 items).
- [`EarthlyGlamour/`](EarthlyGlamour/)
  - `repos.json` — Numbered asset repo registry (`EarthlyGlamour_PodAssets_1`, `_2`, …).
  - `visual-catalog.json` — Visual catalog & duplicate-guard index for all `EarthlyGlamour` artworks.

## Space-Minimization Strategy

1. **Shard asset repos at ~300 artworks / ~800 MB:** Keep each `*_PodAssets_<srno>` repo well below GitHub's 1 GB soft limit. When shard `_1` fills up, mark `"status": "archived"` in `repos.json` and create `_2`.
2. **Archive old shards off-disk:** Because `sha256`, `dHash`, `visualDescription`, and `repo` live permanently in `redbubble_kit/artworks-archive/<Account>/visual-catalog.json`, archived shards do **not** need to stay cloned locally for duplicate checking.
3. **Shallow local clones:** Clone active asset repos with `git clone --depth 1` to avoid storing duplicate Git pack history locally.
4. **Lossless PNG optimization before commit:** Strip redundant ancillary chunks (while preserving `sRGB`/`gAMA`/`cHRM`/`iCCP` + 300 DPI) and use Pillow `optimize=True` (or `oxipng -o 4 --strip safe`) before pushing to `*_PodAssets_<srno>`.
5. **Never commit `.work/` or preview PNGs:** Keep only final delivery PNGs and `.xlsx` workbooks in asset repos.
