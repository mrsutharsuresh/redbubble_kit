---
description: Brainstorm an original Redbubble artwork concept, write a print-ready ImageGen prompt, and scaffold the artwork folder
argument-hint: Theme, holiday, niche, or rough idea (plus optional target products or collection)
agent: agent
---
Turn the user's artwork idea into a clean, print-ready Redbubble design brief and ImageGen prompt, then scaffold the folder.

1. Read [seller-profile.json](../../redbubble-kit/seller-profile.json) to check existing collections and default product preferences. Follow the [demand research workflow](../../WORKFLOW.md#research-demand-before-choosing-concepts) before choosing a concept.
2. Check the concept for duplicates and IP/trademark/guideline safety:
   - Check `redbubble-uploads.json`, `ArtWorks/`, and prior `DailyBatches/` (including `../pod_assets/DailyBatches/`) to avoid duplicating already created works.
   - Keep both the visual artwork and any text rendered inside the PNG free of copyrighted characters, logos, brands, celebrities, song/movie quotes, and trademarked slogans (check non-generic phrases on `tmsearch.uspto.gov`).
   - **Live POD Fan Art Program gate:** If the user asks for a movie, game, comic, or studio IP, **validate live first** that the partner program is currently active on the target POD (`Redbubble` or `TeePublic` only; never cross-post to Amazon Merch, Society6, Threadless, Zazzle, or Printful/Printify). Record `platform`, `partner`, `verifiedDate`, `verifiedUrl`, brand rules, required official tags, and any `legalLine` in `brief.md` (otherwise reject unpartnered/inactive IP).
   - Flag if the concept would require Mature Content = `Yes`.
3. Propose:
   - A short kebab-case folder slug (e.g., `retro-ski-cat`).
   - Target canvas orientation & resolution (default: **5000 × 5000 px transparent PNG** for stickers + versatile products, or **3600 × 4200 px** for apparel/tote + optional dedicated sticker PNG).
   - Target product groups and matching collection from `seller-profile.json` (if one fits).
4. Write a self-contained **ImageGen prompt** built for Redbubble print and die-cut stickers:
   - Genuine transparent alpha background with ≥9% clean transparent safety margin on all four edges.
   - Single continuous, compact silhouette with a subtle pale/cream outer keyline so die-cut stickers don't split into detached pieces and the art pops on both dark and light garments.
   - Strong value contrast, cohesive limited palette, clear shapes that still read well at 3-inch sticker scale.
   - Explicitly forbid lettering/logos (unless requested), borders, checkerboards, drop shadows on the transparent background, scattered dust, and product mockups.
5. Create `ArtWorks\<slug>\` and write `ArtWorks\<slug>\brief.md` containing the concept, dated demand evidence, target products, collection, and ImageGen prompt. Do not create `listing.json` yet—tell the user to drop their generated PNG into `ArtWorks\<slug>\` and run `/redbubble-listing` next.
   - For non-English artwork text, record the exact wording, language, intended meaning, and variant in the brief for the [independent review of the final PNG](../../WORKFLOW.md#independent-review-of-non-english-artwork-text).

Never open Redbubble or automate any interaction with `redbubble.com`.
