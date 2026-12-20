# Redbubble LLM & Agent-Assisted Workflow

This workspace splits Redbubble publishing into **three clear lanes** so you get fast help from LLMs/agents without risking your Redbubble account or wasting tokens on repetitive file work:

1. **LLMs / Agents** handle creative and judgment work: ideation, ImageGen prompts, titles/descriptions/tags, IP/policy checks, product selection, and interpreting QA warnings.
2. **Python scripts (`redbubble-kit/redbubble_kit.py`)** handle everything deterministic: reading image sizes, cleaning stray transparent pixels, checking Redbubble minimums & sticker sizes, checking duplicates and the 30/day cap, building the HTML upload sheet, and updating the ledger.
3. **You** do the clicks inside Redbubble's uploader using the prepared `upload-kit/upload-sheet.html`.

> **Hard Policy Boundary:** Redbubble's [Community and Content Guidelines](https://help.redbubble.com/hc/en-us/articles/202270929-Community-and-Content-Guidelines) prohibit uploading, listing, or managing works using bots, scripts, or other automated means (violation can permanently disable the account). **No script, prompt, or agent in this workspace ever opens Redbubble, signs in, fills the uploader, or publishes a work.**

---

## Daily Artwork Batches

Use [the daily batch guide](DAILY-BATCH.md) to produce 30 original transparent PNGs and one Excel listing workbook in `DailyBatches/YYYY-MM-DD/`. Open the workbook via **Load Excel** in the [Chrome or Edge side panel](redbubble-kit/chrome-extension/README.md) to copy listing details, move through the queue, and mark listings uploaded after publishing them manually. Daily production is local and leaves `redbubble-uploads.json` untouched.

## Independent Review of Non-English Artwork Text

Every artwork with non-English text in the image requires an **independent review of the actual upload PNG** before it is marked ready. This includes bilingual designs, transliterated phrases, and text on small details such as signs and seals. Review each distinct product-specific image that contains non-English text. Use the text printed in the artwork to determine whether the review applies.

1. **Record the intended text.** Use `brief.md` for an individual artwork or `plan.json` for a batch. Include the exact phrase, language, intended meaning, and any required script or regional variant. Record the reading order for layouts with several lines or columns.
2. **Assign a separate reviewer.** Use a qualified person or a fresh reviewer agent who was independent of the text writing, image generation, and editing. Give the reviewer the full-resolution upload PNG and the language or variant. Have them transcribe the visible text in reading order and flag anything unclear before sharing the expected wording or the creator’s notes.
3. **Compare the reading with the brief.** Have the reviewer check spelling, grammar, meaning, reading direction, and the intended script, including accents, marks, joins, and strokes. Look for missing, repeated, or unintended lettering. Use full-resolution crops, and inspect ambiguous details on both light and dark backgrounds. Check legibility at the intended print size. Resolve uncertainty with a reliable language reference or a reviewer with the necessary language expertise.
4. **Record the result.** Save the reviewer’s transcription, date, identity, exact upload filename and SHA-256, findings, and `PASS` or `NEEDS REVIEW` in `ArtWorks/<slug>/qa/independent-lettering-review.md` or `DailyBatches/.work/YYYY-MM-DD/qa/independent-lettering-review.md`. A batch report can cover multiple images, with a decision for each. Keep any artwork with an error or unresolved reading pending. Send each corrected export back for independent review and reuse approval only for the exact PNG hash that passed.

## Research Demand Before Choosing Concepts

Research the intended buyer market before choosing any new single design or daily batch concepts. Use a user-provided theme to focus the search. Record the target market and language. If the user leaves the market open, choose a reasonable buyer market and record the assumption. The batch date follows the India calendar independently of that market.

1. **Check current and seasonal interest.** In Google Trends Explore, compare related terms in the same region, search property, and date range. Use a recent window such as 30–90 days for momentum and a year or several years for recurring seasonal peaks. The Top and Rising queries under Associated searches can reveal the wording people use. The 0–100 index measures relative search interest. A low-volume term may show zero, and a Breakout label can start from a small baseline. Pinterest Trends, when available for the market, can corroborate visual or seasonal interest with its own normalized data. [Google Trends data FAQ](https://support.google.com/trends/answer/4365533?hl=en-ca), [Google Trends Associated searches](https://support.google.com/trends/answer/4355000?hl=en), [Pinterest Trends documentation](https://help.pinterest.com/en-gb/business/article/pinterest-trends).
2. **Check shopping intent and available products.** Look for product, recipient, and occasion wording in the Shopping property of Google Trends where data is available, related search queries, or other permitted public shopping sources. Check a comparable marketplace search for how many close substitutes are visible, what visual approaches recur, and where an original design would differ. Use external public sources or manual Redbubble observations supplied by the user. Treat suggestions as wording clues and visible results as a sample of supply. Redbubble search can omit listings, so record where the competition check is limited or unavailable. [Google Trends search properties](https://support.google.com/trends/answer/4355000?hl=en), [Redbubble search indexing guidance](https://help.redbubble.com/hc/en-us/articles/15802770096020-Why-isn-t-my-work-showing-up-in-Redbubble-s-search-results).
3. **Choose and record the direction.** Favor themes where current or recurring interest aligns with a plausible buyer, a recognizable product use, and an original visual idea. Allow enough time for manual listing, discovery, and delivery before a seasonal occasion. When evidence is thin, widen the query or try another permitted source. Use clearly labeled test concepts sparingly and record what remains a hypothesis. Record unavailable data as such and keep numeric claims tied to the source and its metric. Use verified transaction data for any sales figures. If no current evidence is available from any source, report the research gap and leave concept selection pending.

For each selected theme, record the date checked, market and language, source URL, exact query and filters, observation, buyer intent, visible competition or its limits, and the concept decision. Include a second signal where available and identify uncertain inferences. Keep this in `ArtWorks/<slug>/brief.md` for a single design or `DailyBatches/.work/YYYY-MM-DD/research.md` for a batch. Carry accurate shopper wording into the listing where it describes the artwork. Use product and gift qualifiers for the research when useful and apply the existing artwork-relevance rules to final tags. [Redbubble tagging guidance](https://help.redbubble.com/hc/en-us/articles/360047166432-How-do-I-tag-my-designs).

For example, if a book-themed query rises around a gift-giving season while related searches name a specific recipient and product, use those observations to explore a distinct composition for that audience. A spike driven by reading challenges or book recommendations supplies weaker evidence for merchandise. Recheck the pattern and comparable products for the target market before committing.

Use public research pages, official exports or authorized access under each provider's terms. Redbubble marketplace checks in this workflow use user-supplied manual observations. [Redbubble community guidelines](https://help.redbubble.com/hc/en-us/articles/202270929-Community-and-Content-Guidelines), [Google Terms of Service](https://policies.google.com/terms), [Pinterest Terms of Service](https://policy.pinterest.com/en/terms-of-service).

## IP, Design & Text Clearance, Duplicate Guard, and Fan Art Program

1. **Copyright & trademark clearance on both the artwork and any text inside the design:**
   - **Visual artwork:** Never include copyrighted characters, recognizable silhouettes, mascots, logos, trade dress, album/movie posters, or celebrity likenesses—unless confirmed under Redbubble's official Fan Art Program (step 3 below).
   - **Text rendered inside the design:** Treat every word, quote, slogan, or typography inside the PNG as a trademark/copyright surface. Do not render trademarked catchphrases, song lyrics, movie quotes, brand names, or stylized brand marks. Check any non-generic phrase on `tmsearch.uspto.gov` and record `inDesignText` in `brief.md` or `plan.json` so `daily_batch.py` screens it alongside metadata.
2. **Avoid duplicates across already created works (DAM Visual Catalog Index):**
   - Instead of scanning the entire image repository every time, maintain the lightweight central index `artworks-archive/visual-catalog.json` (mirrored to `../pod_assets/visual-catalog.json`, modeled on Digital Asset Management / IPTC workflows).
   - For every created work, record a structured **`visualDescription`** following the formula: `[Subject] + [Action/Pose] + [Style/Medium] + [Color Palette] + [Composition/Silhouette] + [In-Design Text]`, alongside `sha256` (exact file match) and a 64-bit perceptual **`dHash`** (catches near-duplicates via Hamming distance ≤ 6 even if resized or re-saved).
   - Before generating new artwork or finalizing a batch, check `artworks-archive/visual-catalog.json`, `redbubble-uploads.json`, `ArtWorks/*/listing.json`, and prior `DailyBatches/`. `daily_batch.py` updates both catalog copies automatically on batch finalization (or run `python redbubble-kit\daily_batch.py --sync-catalog`).
3. **POD Fan Art Programs (live-validated partner IPs only):**
   - Designs based on movies, TV shows, games, comics, or studios are **prohibited by default** unless you **validate live before starting the run** that the IP is currently active in the target POD's official Fan Art Program (e.g., [Redbubble Current Brand Partnerships](https://help.redbubble.com/hc/en-us/articles/360000938143-Fan-Art) or TeePublic's Fan Art Program).
   - **Platform exclusivity:** Redbubble Fan Art licenses cover **Redbubble only**; TeePublic Fan Art licenses cover **TeePublic only**. Amazon Merch on Demand (invite-only *Merch Collabs*), Society6, Threadless, Zazzle, and Printful/Printify do **not** allow open fan art uploads—never cross-post licensed fan art to other PODs or external stores.
   - **Record & follow brand rules:** Record `platform`, `partner`, `verifiedDate`, `verifiedUrl`, `requiredTags`, and any required `legalLine` in `brief.md` / `research.md` (or `"fanArt": { "platform": "redbubble", "partner": "...", "confirmed": true, "verifiedDate": "YYYY-MM-DD", "requiredTags": [...] }` in `plan.json`). Create 100% original fan-made artwork (no screenshots, traced official art, unapproved logos, or cross-IP mashups), include any required `legalLine` in the design, and only whitelist confirmed partner terms in `seller-profile.json` after live verification.

## End-to-End Pipeline for Individual Designs

```text
[1. Idea & Image Prompt]   (LLM/Agent)   -> ArtWorks/<slug>/brief.md + your PNG(s)
           │
           ▼
[2. Listing & SEO Copy]    (LLM/Agent)   -> ArtWorks/<slug>/listing.json  (skip if *-redbubble-listing.md exists)
           │
           ▼
[3. Prepare, Clean & QA]   (Python CLI)  -> ArtWorks/<slug>/upload-kit/upload-sheet.html + *-clean.png + qa-report.json
           │                                (optional LLM/Agent QA review if warnings/errors appear)
           ▼
[4. Manual Upload]         (You)         -> Copy/paste from upload-sheet.html into Redbubble -> "Design published"
           │
           ▼
[5. Record & Queue Status] (Python CLI   -> redbubble-uploads.json updated (prevents duplicates, tracks 30/day cap)
                            or Agent)
```

| Stage | Who | Prompt / Command | Output |
| --- | --- | --- | --- |
| 1. Concept & ImageGen prompt | LLM / Agent | `/redbubble-new-artwork` | `ArtWorks/<slug>/` folder + IP-safe ImageGen prompt (`brief.md`) |
| 2. Listing & SEO metadata | LLM / Agent (or CSV) | `/redbubble-listing` or `redbubble_kit.py import-csv` | `ArtWorks/<slug>/listing.json` (with optional `template` & `translations`) + runs `prepare` |
| 3. Deterministic prep, screening & QA | Python script | `python redbubble-kit\redbubble_kit.py prepare <folder> --open` | `upload-kit/upload-sheet.html`, `*-clean.png`, `qa-report.json` (with local TM/claim screening + Copy-Settings template match) |
| 3b. QA & policy audit (optional) | LLM / Agent | `/redbubble-review-qa` | Fixes listing errors/screening hits & flags IP/mature risks |
| 4. Fast manual upload | You | Open `upload-kit/upload-sheet.html` **or** the Chrome Side Panel Companion ([chrome-extension/](redbubble-kit/chrome-extension/)) | Published Redbubble work URL (uses Redbubble's native **Copy settings** template to cut clicks ~80%) |
| 5. Record & catalog export | Python / Agent | `/redbubble-record`, `redbubble_kit.py record`, `export-csv` | Updated `redbubble-uploads.json` & optional `redbubble-catalog.csv` |
| Anytime: Batch triage & stats | LLM / Agent | `/redbubble-batch` or `status --stats` | Queue of missing listings, prepared sheets, tag stats & daily quota |

---

## Faster Compliant Uploading (Borrowed from Top POD Workflows)

1. **Redbubble's official "Copy settings" templates:** Save 1–3 master works in [redbubble-kit/seller-profile.json](redbubble-kit/seller-profile.json) under `templates` (pre-seeded with your published work `#186755451`). `prepare` auto-matches the closest template to your listing's product groups, shows the exact diff, and puts a 1-click **Copy template on Redbubble** link in Step 1.
2. **Local trademark & copy pre-screening + USPTO chips:** Every `prepare` run screens Title, Description, Tags, and Translations against major protected brands, misleading print-material claims (`glitter`, `foil`, `metallic`, etc.), product-word tag spam, mature hints, and your custom `whitelist`/`blacklist` in `seller-profile.json`, and provides 1-click Copy chips + a direct link to `tmsearch.uspto.gov` for your title and top 4 anchor tags.
3. **Chrome / Edge Side Panel Companion ([redbubble-kit/chrome-extension/](redbubble-kit/chrome-extension/)):** Dock your prepared upload queue, previews, copy buttons, clicked-tag tracker, template links, USPTO chips, and checklists right beside your browser tab — with **zero `redbubble.com` permissions or DOM automation**.
4. **Private-mode staging:** Because Redbubble has no Drafts feature, you can publish as `Only You (private)` first to inspect live mockups, then switch to public.
5. **Spreadsheet batching (`export-csv` / `import-csv`) & optional DE/FR/ES translations:** Export your catalog to Excel/CSV, bulk-create `listing.json` files from a spreadsheet, or include optional `translations` (`de`, `fr`, `es`) in `listing.json`.

---

## Using This Workflow in VS Code / GitHub Copilot

Everything in `.github/` is wired for VS Code Copilot and compatible agent hosts:

- **Workspace instructions** (`.github/copilot-instructions.md` and `AGENTS.md`) load automatically so any chat knows the rules, commands, and files.
- **Custom agent:** Select **`Redbubble Assistant`** ([redbubble-assistant.agent.md](.github/agents/redbubble-assistant.agent.md)) in the agent picker for an end-to-end studio partner that handles all local stages and enforces the Redbubble policy boundary.
- **Skill:** [redbubble-workflow/SKILL.md](.github/skills/redbubble-workflow/SKILL.md) lets skill-aware agents load the full playbook on demand.
- **Slash-command prompts** (type `/` in Chat):
  - `/redbubble-new-artwork` — Turn a theme/idea into an IP-safe, die-cut-friendly ImageGen prompt and scaffold the folder.
  - `/redbubble-listing` — Inspect PNGs in a folder, write schema-valid `listing.json`, and run `prepare`.
  - `/redbubble-review-qa` — Audit an existing listing and `qa-report.json` for SEO, IP/trademark risk, and image warnings.
  - `/redbubble-batch` — Check `status`, handle folders missing listings, run `prepare --all`, and build today's upload order.
  - `/redbubble-record` — Record one or more published Redbubble work URLs and report remaining daily quota.

### Example VS Code Chat Requests

- *"Use `/redbubble-new-artwork` for a retro ski-chalet cat for the Christmas collection."*
- *"Use `/redbubble-listing` on `winter-owl` — focus on stickers, tote bags, and hoodies."*
- *"Use `/redbubble-review-qa` on `christmas-bookshop-snow-globe`."*
- *"Use `/redbubble-batch` — prepare everything waiting and tell me what still needs a listing."*
- *"Use `/redbubble-record`: `christmas-bookshop-snow-globe` is live at `https://www.redbubble.com/shop/ap/186999999`."*

---

## Using This Workflow with Any Other LLM (ChatGPT, Claude, Gemini, CLI Agents)

You don't need VS Code to use an LLM with this kit.

### With CLI / filesystem agents (Copilot CLI, Claude Code, Codex, Cursor)
Point the agent at this folder. `AGENTS.md` and `.github/skills/redbubble-workflow/SKILL.md` give it the exact commands and guardrails automatically.

### With web chat LLMs (ChatGPT, Claude.ai, Gemini)
1. Run `inspect --preview` locally to get a compact JSON summary plus a lightweight `≤1024 px` PNG (`upload-kit/ai-preview-*.png`) instead of uploading a 40 MB original:
   ```powershell
   python redbubble-kit\redbubble_kit.py inspect .\ArtWorks\my-new-design --preview
   ```
2. Upload the generated `upload-kit\ai-preview-*.png` to the web chat along with the `inspect` JSON and [redbubble-kit/listing.schema.json](redbubble-kit/listing.schema.json), and paste:
   > Write a valid `listing.json` for this Redbubble artwork conforming strictly to the attached JSON schema. Use only the image filenames and eligible product groups shown in the `inspect` JSON, pick a matching collection from `sellerProfile.collections` (or omit `collection`), optionally pick a matching `template` from `sellerProfile.templates`, keep the title 4–8 words, write 1–3 plain sentences for description (≤250 chars), and provide 10–15 lowercase unique tags (main search phrase first, ≤50 chars each, no trademarks, brands, celebrities, misleading print-material claims like glitter/foil/metallic, or product-word tag spam like sticker/t-shirt/gift). Return only valid JSON.
3. Save the returned JSON as `ArtWorks\my-new-design\listing.json` and run:
   ```powershell
   python redbubble-kit\redbubble_kit.py prepare .\ArtWorks\my-new-design --open
   ```
4. Complete the [independent text review](#independent-review-of-non-english-artwork-text) for any final PNG with non-English lettering. Upload by hand from `ArtWorks\my-new-design\upload-kit\upload-sheet.html`, then run:
   ```powershell
   python redbubble-kit\redbubble_kit.py record .\ArtWorks\my-new-design --work <published-url>
   ```

---

## Key Workspace Files

| File | Purpose | Who edits it |
| --- | --- | --- |
| [WORKFLOW.md](WORKFLOW.md) | This guide (master process) | You / Agent |
| [AGENTS.md](AGENTS.md) | Short cross-agent rules at repo root | You / Agent |
| [.github/copilot-instructions.md](.github/copilot-instructions.md) | Auto-loaded VS Code Copilot rules | You / Agent |
| [.github/agents/redbubble-assistant.agent.md](.github/agents/redbubble-assistant.agent.md) | Custom VS Code Copilot agent | You / Agent |
| [.github/skills/redbubble-workflow/SKILL.md](.github/skills/redbubble-workflow/SKILL.md) | Portable Agent Skill | You / Agent |
| [.github/prompts/](.github/prompts/) | Focused slash-command prompts | You / Agent |
| [redbubble-kit/redbubble_kit.py](redbubble-kit/redbubble_kit.py) | CLI: `inspect`, `rework`, `prepare`, `record`, `status`, `export-csv`, `import-csv` | Script |
| [redbubble-kit/chrome-extension/](redbubble-kit/chrome-extension/) | Manifest V3 Chrome/Edge Side Panel companion | Load unpacked |
| [pod-studio-android/](pod-studio-android/) | Android companion app (Android 8.0+ / Android 12 / 13+) synced with extension JS | Android Studio / CI APK |
| [redbubble-kit/sync_extension_android.py](redbubble-kit/sync_extension_android.py) | Syncs `fillers.js`, `xlsx-import.js`, and `xlsx-export.js` into Android assets | `python redbubble-kit\sync_extension_android.py` |
| [.github/workflows/sync-and-build-apk.yml](.github/workflows/sync-and-build-apk.yml) | CI workflow to sync extension assets and build installable `app-debug.apk` | GitHub Actions |
| [redbubble-kit/config.json](redbubble-kit/config.json) | Redbubble product groups, options, pixel minimums, QA thresholds, local screening lists | Update if Redbubble changes |
| [redbubble-kit/listing.schema.json](redbubble-kit/listing.schema.json) | Strict JSON Schema for LLM-written `listing.json` (including `template` & `translations`) | Keep synced with `config.json` |
| [redbubble-kit/seller-profile.json](redbubble-kit/seller-profile.json) | Your shop's collections, Copy-Settings templates, whitelist/blacklist & defaults | **Edit when shop changes** |
| [redbubble-uploads.json](redbubble-uploads.json) | Published-work ledger (duplicate & daily-limit guard) | `redbubble_kit.py record` |

---

## Keeping Your Seller Profile Updated

Edit [redbubble-kit/seller-profile.json](redbubble-kit/seller-profile.json) whenever you add or rename a Redbubble collection, create a new master Copy-Settings `template`, add custom `screening.whitelist`/`blacklist` words, or change your default preferences. Both LLMs (via `inspect`) and `prepare` read it automatically.

## Resolution-Preserving PNG Rework

To prevent accidental resolution, DPI, or color-profile loss whenever a PNG needs rework:

1. **Always rework the original full-resolution PNG — never a preview.** Files inside `upload-kit/` (`ai-preview-*.png` at ≤1024 px, `preview-*.png` at 520 px, `cut-*.png`) are read-only thumbnails for viewing only. Both `rework` and `prepare` refuse them as inputs.
2. **Use `redbubble_kit.py rework` (not ImageGen) for geometry, margin, speck, or DPI fixes:**
   ```powershell
   # Clean outer specks, center symmetrically, guarantee >=9% transparent margin at 1:1 native pixels, stamp 300 DPI
   python redbubble-kit\redbubble_kit.py rework .\ArtWorks\my-design\my-design-5000x5000.png --clean --center --margin 9 --dpi 300
   ```
   - Preserves `sRGB`, `gAMA`, `cHRM`, `iCCP`, `eXIf`, and PNG text chunks verbatim and keeps DPI at `≥300 DPI` (never downgrading higher DPI).
   - Never downscales canvas or artwork pixels unless you explicitly pass `--allow-downscale` (e.g., for an intentional `1500x1500` Small/Medium sticker export).
   - Writes a new `*-reworked.png` by default (use `--out <file>` or `--in-place` only when intended).
3. **Automatic resolution-loss checks in `prepare`:** `prepare` raises an **ERROR** if a PNG's actual dimensions are smaller than dimensions declared in its filename (e.g., `*-5000x5000.png` saved at `1024×1024`) or smaller than the previous `qa-report.json`.

## Common QA Warnings & How Agents Help

| Warning in `qa-report.json` | Meaning | Typical fix |
| --- | --- | --- |
| Stray pixels removed (`NOTE`) | Faint alpha 1–16 specks outside art were cleaned | Upload `upload-kit/*-clean.png` (lossless full-res @ ≥300 DPI; sheet already links it); compare before/after cut previews |
| Resolution loss / dropped after rework (`ERROR`) | File shrank below filename dimensions or prior QA report | Restore the original full-res PNG and use `redbubble_kit.py rework` instead of editing a preview or re-running ImageGen |
| `[Screen HIGH]` (`trademark` / `blacklist` / `mature`) | Protected brand, blacklisted term, or mature-theme keyword found | Remove/rewrite the flagged term (or set `matureContent: "Yes"` if appropriate), then re-run `prepare` |
| `[Screen MEDIUM]` (`material-claim`) | Word implies a physical finish standard prints lack (`glitter`, `foil`, `metallic`, etc.) | Remove or rephrase; if safe in context, add to `screening.whitelist` in `seller-profile.json` |
| `[Screen LOW]` (`product-spam`) | Product/promo filler (`sticker`, `t-shirt`, `gift`, etc.) found in tags | Remove from tags (Redbubble appends product names automatically) |
| Description > 250 characters | Longer than Redbubble's Uploading Work guide suggests | Trim to 1–3 crisp sentences under 250 characters |
| Artwork sits off-center | Canvas margins are uneven (`>3%`) | Run `redbubble_kit.py rework <png> --clean --center --dpi 300` (1:1 native pixels, zero resampling) |
| Artwork touches edge | Margin `<1%` on one or more sides | Run `redbubble_kit.py rework <png> --clean --center --margin 9 --dpi 300` (expands canvas at 1:1 native pixels) |
| Sticker outline has >1 piece | Floating accent/sparkle separated from main silhouette | Connect accents with a shared keyline or confirm Redbubble's cut preview |
| Semi-transparent art `>10%` | Large translucent areas may print muted on garments | Check dark-background preview; flatten interior opacity if unintended |
| Product below pixel minimum | Image is smaller than Redbubble's minimum for that product | Set that product to `off` in `listing.json` or supply a larger PNG |
| Collection not in `seller-profile.json` | Typo or new collection | Fix spelling in `listing.json` or add the collection to Redbubble + `seller-profile.json` |
| Already recorded as uploaded (`ERROR`) | Folder or image SHA-256 already exists in `redbubble-uploads.json` | Skip duplicate upload (unless intentionally re-uploading a revised design) |

---

## Keeping Chrome Extension & Android App in Sync

`pod-studio-android/` shares the exact filler and Excel engines (`fillers.js`, `xlsx-import.js`, `xlsx-export.js`) from `redbubble-kit/chrome-extension/`.

1. **After any change to `redbubble-kit/chrome-extension/`:**
   - Run `python redbubble-kit\sync_extension_android.py` (or `--check` in CI/verification) to copy the shared JS files into `pod-studio-android/app/src/main/assets/extension/`.
   - If you added a new platform, option, or queue control in `sidepanel.js`/`sidepanel.html`, apply the matching update in `pod-studio-android/app/src/main/java/com/sutharworks/podstudio/` (`PodModels.kt`, `MainActivity.kt`, and `activity_main.xml`).
2. **Automatic Gradle & CI Sync + APK Build:**
   - Local Gradle builds run `syncExtensionAssets` automatically before `preBuild`.
   - Pushing to `main` (or triggering **Sync Extension & Build Android APK** in GitHub Actions via [.github/workflows/sync-and-build-apk.yml](.github/workflows/sync-and-build-apk.yml)) runs `sync_extension_android.py`, compiles `pod-studio-android`, and uploads the installable `app-debug.apk` artifact (`pod-studio-android-debug-apk`).
