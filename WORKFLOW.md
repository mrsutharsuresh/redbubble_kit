# Redbubble LLM & Agent-Assisted Workflow

This workspace splits Redbubble publishing into **three clear lanes** so you get fast help from LLMs/agents without risking your Redbubble account or wasting tokens on repetitive file work:

1. **LLMs / Agents** handle creative and judgment work: ideation, ImageGen prompts, titles/descriptions/tags, IP/policy checks, product selection, and interpreting QA warnings.
2. **Python scripts (`pod-kit/redbubble_kit.py`)** handle everything deterministic: reading image sizes, cleaning stray transparent pixels, checking Redbubble minimums & sticker sizes, checking duplicates and the 30/day cap, building the HTML upload sheet, and updating the ledger.
3. **You** do the clicks inside Redbubble's uploader using the prepared `upload-kit/upload-sheet.html`.

> **Hard Policy Boundary:** Redbubble's [Community and Content Guidelines](https://help.redbubble.com/hc/en-us/articles/202270929-Community-and-Content-Guidelines) prohibit uploading, listing, or managing works using bots, scripts, or other automated means (violation can permanently disable the account). **No script, prompt, or agent in this workspace ever opens Redbubble, signs in, fills the uploader, or publishes a work.**

---

## Daily Artwork Batches

Use [the daily batch guide](DAILY-BATCH.md) to prepare 30 original images and one Excel listing workbook per store, for 60 prepared images per production day. Use each account registry's `dailyBatchRoot` to open `DailyBatches/YYYY-MM-DD/` through the store's local `_PodAssets_1` folder. Assign both stores the same product format for the day and rotate T-shirts, stickers, and seamless covers. Keep EarthlyGlamour’s designs tied to its nature or outdoor theme.

For seamless covers, [plan pattern placement before rendering](DAILY-BATCH.md#plan-pattern-placement-before-rendering) so the product trim falls through clear space where practical. Approve the crop on the lossless repeat before encoding the JPG, then check the expanded master joins and the final cover again. [Repeat and crop review](DAILY-BATCH.md#review-pattern-repeats-and-cover-crops)

Choose the lead product before writing each brief. Refer to approved earlier work for print finish and vary palette, medium, and texture to suit each new subject and product. Generate each original illustration at the highest available native resolution and inspect the art at 100% and at the intended product scale. Use transparent cutouts for T-shirts and stickers. Approve the same T-shirt PNG only after checking legible lettering on pure black and pure white. Use a substantial contrasting edge around solid letterforms. Check full-bleed repeat joins in both directions and inspect the decoded JPG for seams and compression artifacts. Preview the selected cover or home product for crop and motif scale. Record the format and lead product in the workbook. [Redbubble product dimensions](https://help.redbubble.com/hc/en-us/articles/202270679-Dimensions-Format) · [Redbubble upload previews](https://help.redbubble.com/hc/en-us/articles/202982515-Uploading-Work)

Design lettering as part of the illustration. Match its forms, weight, palette, outlines, and texture to the medium, then place it where it supports the composition. Use subtle texture on broad letters and keep thin strokes and small counters clear. Read the exact wording at the intended product size and proof T-shirt lettering on both background swatches. Compare coined spellings, case, punctuation, and line breaks with the brief and record the accepted wording and export SHA-256. Keep trial variants in QA until one is selected for delivery. For named wildlife, confirm visible field marks against a reliable reference before approving the artwork and listing copy.

Open the workbook via **Load Excel** in the [Chrome or Edge side panel](pod-kit/chrome-extension/README.md) to copy listing details, move through the queue, and mark listings uploaded after publishing them manually. Daily production is local and leaves `redbubble-uploads.json` untouched.

## Group Existing Artwork for Listing

Assign listing days by product format across earlier mixed batches. Keep the original creation date and artwork identity in each Excel row, and use a separate listing-day number to order the upload queue. Give both stores the same product format on each listing day. Use up to 30 combined upload slots for one operator and carry the remaining artwork into the next matching day. Record the exact upload filename, lead product, listing copy, and review status per entry. Keep pending revisions in the schedule and load only the rows whose files have passed artwork and duplicate review. [Redbubble upload limits](https://help.redbubble.com/hc/en-us/articles/202270929-Community-and-Content-Guidelines)

Keep a separate Excel workbook in each reviewed store and day folder. Use the plain filename and an absolute Windows path for imports. Load the PNG workbook in the side panel. Use the cover workbook to copy listing fields manually when the installed importer accepts PNG only.

## Independent Review of Non-English Artwork Text

Every artwork with non-English text in the image requires an **independent review of the actual upload image** before it is marked ready. This includes bilingual designs, transliterated phrases, and text on small details such as signs and seals. Review each distinct product-specific image that contains non-English text. Use the text printed in the artwork to determine whether the review applies.

For selected festival apparel, alternate Hindi artwork text with text in the festival’s regional script. Match the language and wording to the subject, such as Gujarati for Uttarayan, Punjabi for Lohri and Vaisakhi, Marathi for tilgul, or Tamil for Pongal. Give each design its own composition. Record the exact phrase, line breaks, meaning, and language source. Check the final export’s glyph shapes, vowel and nasal marks, conjuncts, joins, and punctuation before approval.

1. **Record the intended text.** Use `brief.md` for an individual artwork or `plan.json` for a batch. Include the exact phrase, language, intended meaning, and any required script or regional variant. Record the reading order for layouts with several lines or columns.
2. **Assign a separate reviewer.** Use a qualified person or a fresh reviewer agent who was independent of the text writing, image generation, and editing. Give the reviewer the full-resolution upload image and the language or variant. Have them transcribe the visible text in reading order and flag anything unclear before sharing the expected wording or the creator’s notes.
3. **Compare the reading with the brief.** Have the reviewer check spelling, grammar, meaning, reading direction, and the intended script, including accents, marks, joins, and strokes. Look for missing, repeated, or unintended lettering. Use full-resolution crops, and inspect ambiguous details on both light and dark backgrounds. Check legibility at the intended print size. Resolve uncertainty with a reliable language reference or a reviewer with the necessary language expertise.
4. **Record the result.** Save the reviewer’s transcription, date, identity, exact upload filename and SHA-256, findings, and `PASS` or `NEEDS REVIEW` in `ArtWorks/<slug>/qa/independent-lettering-review.md` or `DailyBatches/.work/YYYY-MM-DD/qa/independent-lettering-review.md`. A batch report can cover multiple images, with a decision for each. Keep any artwork with an error or unresolved reading pending. Send each corrected export back for independent review and reuse approval only for the exact file hash that passed.

## Independently Review Listing Translations

Have a separate reviewer or fresh review agent check every localized title, description, and tag set before marking listing copy ready. Assign a reviewer with the right language skills who did not write the copy. Review translated metadata for all artwork, including artwork with English lettering or no lettering. Apply the [independent lettering review](#independent-review-of-non-english-artwork-text) when the image itself contains non-English text.

1. **Match the exact listing and artwork.** Give the reviewer the English listing, the exact upload filename and artwork SHA-256, the approved brief or visual description, and the recorded on-art wording. Verify that secondary elements, colors, depicted materials, species, and lead-product details match. Inspect the finished artwork when the copy and brief disagree. Look up an uncertain common name or use an accurate descriptive name at the level the art supports. Use verified species and craft terms consistently across related listings in that language.
2. **Review each language as buyer-facing copy.** Check idiom, accents, spelling, agreement, names, and meaning. When quoting the printed wording, reproduce it exactly and quote it once. Identify any paraphrase as an explanation of its meaning. Replace generic boilerplate with concrete details visible in the artwork. Describe visual effects as part of the illustration so the description reflects the actual product material.
3. **Review the search terms.** Keep the default Redbubble and TeePublic tags in English. Each new translation has exactly 14 unique tags in its own language, with one main tag followed by 13 supporting tags. Mix short-tail and long-tail phrases, keep each tag within 50 characters, and check relevance to that artwork. Replace keyword stacks, near-repeated wording, and categories copied from unrelated subjects.
4. **Save and verify the reviewed copy.** Record the reviewer, image filename, language, artwork SHA-256, outcome, and any corrections in `ArtWorks/<slug>/qa/translation-review.json` or the dated batch work folder as `translation-review.json`. Keep unresolved rows pending. Apply the reviewed changes to the listing source and corresponding **Translations** rows together, keyed by filename and language. Reopen the workbook and verify that the localized title, description, and tags match. Record the reviewed copy or its hash so later changes can be checked again.

## Research Demand Before Choosing Concepts

Research the intended buyer market before choosing any new single design or daily batch concepts. Use a user-provided theme to focus the search. Record the target market and language. If the user leaves the market open, choose a reasonable buyer market and record the assumption. The batch date follows the India calendar independently of that market.

1. **Check current and seasonal interest.** In Google Trends Explore, compare related terms in the same region, search property, and date range. Use a recent window such as 30–90 days for momentum and a year or several years for recurring seasonal peaks. The Top and Rising queries under Associated searches can reveal the wording people use. The 0–100 index measures relative search interest. A low-volume term may show zero, and a Breakout label can start from a small baseline. If Explore is rate-limited or unavailable, record the gap and use accessible published Google Trends reports or official exports. Record the source's date, market, and metric. Pinterest Trends, when available for the market, can corroborate visual or seasonal interest with its own normalized data. [Google Trends data FAQ](https://support.google.com/trends/answer/4365533?hl=en-ca), [Google Trends Associated searches](https://support.google.com/trends/answer/4355000?hl=en), [Pinterest Trends documentation](https://help.pinterest.com/en-gb/business/article/pinterest-trends).
2. **Check shopping intent and available products.** Look for product, recipient, and occasion wording in the Shopping property of Google Trends where data is available, related search queries, or other permitted public shopping sources. Check a comparable marketplace search for how many close substitutes are visible, what visual approaches recur, and where an original design would differ. In a manual Redbubble search, record the typed prefix and the exact suggestions. Record ordinary autocomplete wording and explicitly labeled trending searches separately, with the market and date. Use autocomplete to choose natural buyer wording and visible results as a sample of supply. Tie any claims about search volume or trends to the source and metric. Redbubble search can omit listings, so record where the competition check is limited or unavailable. [Google Trends search properties](https://support.google.com/trends/answer/4355000?hl=en), [Redbubble search indexing guidance](https://help.redbubble.com/hc/en-us/articles/15802770096020-Why-isn-t-my-work-showing-up-in-Redbubble-s-search-results).
3. **Choose and record the direction.** Favor themes where current or recurring interest aligns with a plausible buyer, a recognizable product use, and an original visual idea. Allow enough time for manual listing, discovery, and delivery before a seasonal occasion. When evidence is thin, widen the query or try another permitted source. Use clearly labeled test concepts sparingly and record what remains a hypothesis. Record unavailable data as such and keep numeric claims tied to the source and its metric. Use verified transaction data for any sales figures. If no current evidence is available from any source, report the research gap and leave concept selection pending.

For each selected theme, record the date checked, market and language, source URL, exact query and filters, observation, buyer intent, visible competition or its limits, and the concept decision. Include a second signal where available and identify uncertain inferences. Keep this in `ArtWorks/<slug>/brief.md` for a single design or `DailyBatches/.work/YYYY-MM-DD/research.md` for a batch. Carry accurate shopper wording into the listing where it describes the artwork. Use product and gift qualifiers for the research when useful and apply the existing artwork-relevance rules to final tags. [Redbubble tagging guidance](https://help.redbubble.com/hc/en-us/articles/360047166432-How-do-I-tag-my-designs).

For example, if a book-themed query rises around a gift-giving season while related searches name a specific recipient and product, use those observations to explore a distinct composition for that audience. A spike driven by reading challenges or book recommendations supplies weaker evidence for merchandise. Recheck the pattern and comparable products for the target market before committing.

Use public research pages, official exports or authorized access under each provider's terms. For Redbubble, use manual observations of public pages or manual observations supplied by the user. [Redbubble community guidelines](https://help.redbubble.com/hc/en-us/articles/202270929-Community-and-Content-Guidelines), [Google Terms of Service](https://policies.google.com/terms), [Pinterest Terms of Service](https://policy.pinterest.com/en/terms-of-service).

### Select the topic and verify the delivery window

1. **Use the supplied topic first.** Research a user-supplied topic in the intended buyer market and develop it for the day's product format. For an open brief, look for an upcoming event with verified local dates, buyer interest, and a credible fit for the store. Keep EarthlyGlamour within its nature, wildlife, or outdoor theme.
2. **Plan the launch and estimate delivery.** Account for artwork preparation, QA, the shared manual listing queue, and time for buyers to find the listing. Use six weeks before the event to start design and five weeks before to target publication as defaults. Use a user-supplied manual Redbubble checkout estimate for the lead product, buyer destination and intended shipping method. Redbubble's estimated delivery includes production and shipping and varies by route and service. Use the later date in the displayed range. If publication is planned for later, project the observed order-to-delivery interval from the expected buyer order date. Allow at least three calendar days before the event as a planning buffer and recheck the estimate at launch or before making delivery-related claims. [Production and delivery targets](docs/topic-plan-2027-01-02.md#production-and-delivery-targets) · [Redbubble estimates and shipping options](https://help.redbubble.com/hc/en-us/articles/206683443-What-are-the-shipping-options) · [What the delivery estimate includes](https://help.redbubble.com/hc/en-us/articles/4409481540500-How-do-I-check-on-my-order-status)
3. **Record the decision.** Save the event and source, local event date, target market and destination, lead product, planned listing date, date and upper end of the checked estimate, and delivery buffer in the brief or `research.md`. If delivery timing is unverified or the window has closed, use a later viable event or a researched evergreen topic for an open brief. For a user-supplied event topic, keep the topic and record the timing limitation before any event-specific delivery promotion.

## Write Redbubble Tags

Mix short-tail and long-tail search phrases in every listing's tags. Use short-tail tags for the broader subject or theme, such as `red fox` and `winter wildlife`. Use long-tail tags for more specific searches that describe the artwork, such as `fox in a snowy pine forest` and `winter fox linocut`.

Put the strongest relevant buyer search phrase first as the main tag. Write 13 supporting tags for exactly 14 unique tags in each new default and translated listing. Use short-tail and long-tail searches phrased naturally in the listing language. Check the count, relevance, and 50-character limit during listing review and batch QA. [Redbubble tag limits](https://help.redbubble.com/hc/en-us/articles/360047166432-How-do-I-tag-my-designs)

Use English tags in the default Redbubble and TeePublic listing fields. Keep each non-English tag set in its own translation record. When a bilingual title or description is appropriate, keep its default tag set in English. [TeePublic main and supporting tags](https://www.teepublic.com/blog/tagging-101)

### Research Tags for Chinese Artwork

Search the target marketplace for the actual motif and occasion before writing tags. Compare terms such as `chinese new year`, `lunar new year`, `spring festival`, and the pictured motif. Record the query, market, date, and the evidence in the artwork brief or batch research notes. Use marketplace results to check wording and relevance. Use measured trend data to make any claim about search demand. [Redbubble Lunar New Year search](https://www.redbubble.com/shop/lunar%2Bnew%2Byear%2Ball-departments) · [UNESCO Spring Festival](https://ich.unesco.org/en/RL/spring-festival-social-practices-of-the-chinese-people-in-celebration-of-traditional-new-year-02126)

Lead with a buyer phrase that describes the design, such as `chinese new year paper cut` or `year of the goat`. Keep English defaults in English. Put Chinese characters and any evidence-backed pinyin variants in the `zh` translation. Use the script intended for the Chinese-language audience and match any quoted lettering to the artwork. In `zh`, mix compact terms such as `春节` and `剪纸` with specific phrases such as `春节剪纸风锦鲤` when the design depicts koi in a paper-cut style. Chinese phrases do not need spaces to count as long-tail.

Keep `zh` in the batch localization and workbook, or in the brief for an individual Redbubble upload kit. Apply it in a platform field that supports Chinese. Redbubble documents manual translation fields for German, French, and Spanish. [Redbubble uploader guide](https://help.redbubble.com/hc/en-us/articles/202982515-Uploading-Work)

| Term | When to use it |
|---|---|
| `春节`, `新春`, `过年` | Chinese Spring Festival and New Year imagery. Combine one with the pictured subject for the main tag. |
| `中国剪纸`, `窗花`, `中国结`, `福字`, `红灯笼` | Match the visible craft, character, or motif. Use `剪纸风` when the artwork imitates the style. |
| `生肖`, `生肖羊`, `羊年` | Use the specific zodiac animal only when the artwork depicts or names that year's sign. Keep recurring festival and zodiac tags free of Gregorian years. |
| `中国` (Zhongguo), `中华` (Zhonghua) | Use the country or cultural reference when it describes the subject. Prefer a relevant compound such as `中国剪纸` or `中华传统纹样` to a broad tag. |
| `华夏` (Huaxia) | Use for a historical or cultural identity theme, such as `华夏文明`, or when it appears in verified lettering. |

Choose terms per artwork. Reserve zodiac, sub-festival, and cultural identity terms for designs that depict them. Use one main tag and 13 distinct supporting tags in each new Chinese translation, each at most 50 characters. Have the independent reviewer check meaning, script, natural search phrasing, relevance to the exact export, and placement in the right language field. [Chinese paper-cut](https://ich.unesco.org/en/RL/chinese-paper-cut-00219) · [Spring Festival decorations](https://english.www.gov.cn/news/photos/202301/20/content_WS63ca083ec6d0a757729e5ed0.html) · [Huaxia in Chinese thought and culture](https://www.chinesethought.cn/EN/shuyu_show.aspx?shuyu_id=2148) · [Zhongguo in the Ministry of Education dictionary](https://dict.revised.moe.edu.tw/dictView.jsp?ID=119852) · [Chinese zodiac ram, sheep, and goat](https://www.metmuseum.org/exhibitions/celebrating-the-year-of-the-ram)

## Check for Duplicates Using Master Metadata

Use the local master `redbubble_kit` checkout for planning artwork. Read [both account catalogs](artworks-archive/README.md) for every SutharWorks or EarthlyGlamour design. Compare the visual descriptions, titles, topics, slugs, and printed text with the new brief. Use the master `redbubble-uploads.json` for publication history.

Compute the SHA-256 and dHash of the **new export** and compare them with the stored values. An exact SHA-256 match or a dHash distance of six bits or fewer fails the duplicate check. The daily batch CLI compares both accounts, including designs from the same date. When checking a completed batch again, it excludes the batch's own matching account, date, and filenames.

Reload both local master catalogs immediately before each dated release, including entries finalized earlier in the same run. Retain any rejected version in QA and rerun the duplicate check after approving its replacement. Use the [completed-work cleanup check](DAILY-BATCH.md#reclaim-space-in-completed-work-folders) for byte-identical storage copies and preserve the canonical source referenced in each review receipt.

The asset repos store delivery files. Keep an active shard sparse and select the delivery paths you need. Catalog lookup needs only the master checkout.

## Finalize Artwork Metadata Locally

After the final exports and listing copy pass review, update and verify `artworks-archive/<account>/visual-catalog.json` and `repos.json` in the main `redbubble_kit` checkout before handing off the artwork as ready or packaging it for delivery.

1. **Dated batches.** Run the [dated batch finalizer](DAILY-BATCH.md#finalize-and-hand-off) for the selected account. It records every accepted design and reads back both main metadata files. If an existing delivery needs a metadata refresh, rerun the finalizer for that account and date.
2. **Individual artworks.** Add or update one catalog entry for the account, creation date and design slug. Use the approved title and tags, topic, visual description, printed text, and registered asset shard used for delivery. Record the filename, SHA-256, and dHash of the approved primary upload PNG. Use the same `compute_dhash` function as the daily finalizer. Recalculate the catalog count and the affected shard's count and date range. Read both JSON files back and check the saved entry and counts against the approved files.
3. **Handoff.** Report the number of verified catalog entries and the two local metadata paths. Leave the metadata changes in the working tree for the user's manual Git sync. The user handles Git synchronization and publication.

## IP, Design & Text Clearance, Duplicate Guard, and Fan Art Program

1. **Copyright & trademark clearance on both the artwork and any text inside the design:**
   - **Visual artwork:** Never include copyrighted characters, recognizable silhouettes, mascots, logos, trade dress, album/movie posters, or celebrity likenesses—unless confirmed under Redbubble's official Fan Art Program (step 3 below).
   - **Text rendered inside the design:** Treat every word, quote, slogan, or typography inside the PNG as a trademark/copyright surface. Do not render trademarked catchphrases, song lyrics, movie quotes, brand names, or stylized brand marks. Check any non-generic phrase on `tmsearch.uspto.gov` and record `inDesignText` in `brief.md` or `plan.json` so `daily_batch.py` screens it alongside metadata.
2. **Avoid duplicates across already created works (DAM Visual Catalog Index):**
   - Follow the [master metadata check](#check-for-duplicates-using-master-metadata).
   - Write `visualDescription` with the subject, pose or action, style, palette, composition, and in-design text so future checks can compare the visual concept.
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
[4. Finalize Metadata]     (LLM/Agent)   -> Local master visual-catalog.json + repos.json verified
           │
           ▼
[5. Manual Upload]        (You)          -> Copy/paste from upload-sheet.html into Redbubble -> "Design published"
           │
           ▼
[6. Record & Queue Status] (Python CLI   -> redbubble-uploads.json updated (prevents duplicates, tracks 30/day cap)
                            or Agent)
```

| Stage | Who | Prompt / Command | Output |
| --- | --- | --- | --- |
| 1. Concept & ImageGen prompt | LLM / Agent | `/redbubble-new-artwork` | `ArtWorks/<slug>/` folder + IP-safe ImageGen prompt (`brief.md`) |
| 2. Listing & SEO metadata | LLM / Agent (or CSV) | `/redbubble-listing` or `redbubble_kit.py import-csv` | `ArtWorks/<slug>/listing.json` (with optional `template` & `translations`) + runs `prepare` |
| 3. Deterministic prep, screening & QA | Python script | `python pod-kit\redbubble_kit.py prepare <folder> --open` | `upload-kit/upload-sheet.html`, `*-clean.png`, `qa-report.json` (with local TM/claim screening + Copy-Settings template match) |
| 3b. QA & policy audit (optional) | LLM / Agent | `/redbubble-review-qa` | Fixes listing errors/screening hits & flags IP/mature risks |
| 4. Finalize master metadata | LLM / Agent | [Finalize artwork metadata locally](#finalize-artwork-metadata-locally) | Verified `visual-catalog.json` and `repos.json` in the local main repository |
| 5. Fast manual upload | You | Open `upload-kit/upload-sheet.html` **or** the Chrome Side Panel Companion ([chrome-extension/](pod-kit/chrome-extension/)) | Published Redbubble work URL (uses Redbubble's native **Copy settings** template to cut clicks ~80%) |
| 6. Record & catalog export | Python / Agent | `/redbubble-record`, `redbubble_kit.py record`, `export-csv` | Updated `redbubble-uploads.json` & optional `redbubble-catalog.csv` |
| Anytime: Batch triage & stats | LLM / Agent | `/redbubble-batch` or `status --stats` | Queue of missing listings, prepared sheets, tag stats & daily quota |

---

## Faster Compliant Uploading (Borrowed from Top POD Workflows)

1. **Redbubble's official "Copy settings" templates:** Save 1–3 master works in [pod-kit/seller-profile.json](pod-kit/seller-profile.json) under `templates` (pre-seeded with your published work `#186755451`). `prepare` auto-matches the closest template to your listing's product groups, shows the exact diff, and puts a 1-click **Copy template on Redbubble** link in Step 1.
2. **Local trademark & copy pre-screening + USPTO chips:** Every `prepare` run screens Title, Description, Tags, and Translations against major protected brands, misleading print-material claims (`glitter`, `foil`, `metallic`, etc.), product-word tag spam, mature hints, and your custom `whitelist`/`blacklist` in `seller-profile.json`, and provides 1-click Copy chips + a direct link to `tmsearch.uspto.gov` for your title and top 4 anchor tags.
3. **Chrome / Edge Side Panel Companion ([pod-kit/chrome-extension/](pod-kit/chrome-extension/)):** Dock your prepared upload queue, previews, copy buttons, clicked-tag tracker, template links, USPTO chips, and checklists right beside your browser tab — with **zero `redbubble.com` permissions or DOM automation**.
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
   python pod-kit\redbubble_kit.py inspect .\ArtWorks\my-new-design --preview
   ```
2. Upload the generated `upload-kit\ai-preview-*.png` to the web chat along with the `inspect` JSON and [pod-kit/listing.schema.json](pod-kit/listing.schema.json), and paste:
   > Write a valid `listing.json` for this Redbubble artwork conforming strictly to the attached JSON schema. Use only the image filenames and eligible product groups shown in the `inspect` JSON, pick a matching collection from `sellerProfile.collections` (or omit `collection`), optionally pick a matching `template` from `sellerProfile.templates`, keep the title 4–8 words, write 1–3 plain sentences for description (≤250 chars), and provide exactly 14 lowercase unique tags per listing language (one main search phrase first, 13 supporting tags, ≤50 chars each, no trademarks, brands, celebrities, misleading print-material claims like glitter/foil/metallic, or product-word tag spam like sticker/t-shirt/gift). Return only valid JSON.
3. Save the returned JSON as `ArtWorks\my-new-design\listing.json` and run:
   ```powershell
   python pod-kit\redbubble_kit.py prepare .\ArtWorks\my-new-design --open
   ```
4. Complete the [independent text review](#independent-review-of-non-english-artwork-text) for any final PNG with non-English lettering. Upload by hand from `ArtWorks\my-new-design\upload-kit\upload-sheet.html`, then run:
   ```powershell
   python pod-kit\redbubble_kit.py record .\ArtWorks\my-new-design --work <published-url>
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
| [pod-kit/redbubble_kit.py](pod-kit/redbubble_kit.py) | CLI: `inspect`, `rework`, `prepare`, `record`, `status`, `export-csv`, `import-csv` | Script |
| [POD_Studio (`../SutharLabs/POD_Studio/`)](https://github.com/SutharLabs/POD_Studio.git) | Separate repo with POD Studio Chrome/Edge extension (`chrome-extension/`), Android app (`pod-studio-android/`), `sync_extension_android.py`, and CI APK build | Load unpacked / CI APK |
| [pod-kit/config.json](pod-kit/config.json) | Redbubble product groups, options, pixel minimums, QA thresholds, local screening lists | Update if Redbubble changes |
| [pod-kit/listing.schema.json](pod-kit/listing.schema.json) | Strict JSON Schema for LLM-written `listing.json` (including `template` & `translations`) | Keep synced with `config.json` |
| [pod-kit/seller-profile.json](pod-kit/seller-profile.json) | Your shop's collections, Copy-Settings templates, whitelist/blacklist & defaults | **Edit when shop changes** |
| [redbubble-uploads.json](redbubble-uploads.json) | Published-work ledger (duplicate & daily-limit guard) | `redbubble_kit.py record` |

---

## Keeping Your Seller Profile Updated

Edit [pod-kit/seller-profile.json](pod-kit/seller-profile.json) whenever you add or rename a Redbubble collection, create a new master Copy-Settings `template`, add custom `screening.whitelist`/`blacklist` words, or change your default preferences. Both LLMs (via `inspect`) and `prepare` read it automatically.

## Resolution-Preserving PNG Rework

To prevent accidental resolution, DPI, or color-profile loss whenever a PNG needs rework:

1. **Always rework the original full-resolution PNG — never a preview.** Files inside `upload-kit/` (`ai-preview-*.png` at ≤1024 px, `preview-*.png` at 520 px, `cut-*.png`) are read-only thumbnails for viewing only. Both `rework` and `prepare` refuse them as inputs.
2. **Use `redbubble_kit.py rework` (not ImageGen) for geometry, margin, speck, or DPI fixes:**
   ```powershell
   # Clean outer specks, center symmetrically, guarantee >=9% transparent margin at 1:1 native pixels, stamp 300 DPI
   python pod-kit\redbubble_kit.py rework .\ArtWorks\my-design\my-design-5000x5000.png --clean --center --margin 9 --dpi 300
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

Both the Chrome extension (`chrome-extension/`) and Android app (`pod-studio-android/`) are hosted in [`POD_Studio`](https://github.com/SutharLabs/POD_Studio.git) (`../SutharLabs/POD_Studio/`) and share `fillers.js`, `xlsx-import.js`, and `xlsx-export.js`.

1. **After any change to `chrome-extension/` in `POD_Studio`:**
   - Run `python sync_extension_android.py` (or `--check` in CI/verification) inside `POD_Studio` to copy the shared JS files into `pod-studio-android/app/src/main/assets/extension/`.
   - If you added a new platform, option, or queue control in `sidepanel.js`/`sidepanel.html`, apply the matching update in `pod-studio-android/app/src/main/java/com/sutharworks/podstudio/` (`PodModels.kt`, `MainActivity.kt`, and `activity_main.xml`).
2. **Automatic Gradle & CI Sync + APK Build:**
   - Local Gradle builds run `syncExtensionAssets` automatically before `preBuild`.
   - Pushing to `main` in `POD_Studio` runs `.github/workflows/sync-and-build-apk.yml`, compiles `pod-studio-android`, and uploads the installable `app-debug.apk` artifact (`pod-studio-android-debug-apk`).
