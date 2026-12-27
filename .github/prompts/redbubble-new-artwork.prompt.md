---
description: Brainstorm an original Redbubble artwork concept, write a print-ready ImageGen prompt, and scaffold the artwork folder
argument-hint: Theme, holiday, niche, or rough idea (plus optional target products or collection)
agent: agent
---
Turn the user's artwork idea into a clean, print-ready Redbubble design brief and ImageGen prompt, then scaffold the folder.

1. Read [seller-profile.json](../../pod-kit/seller-profile.json) to check existing collections and default product preferences. Follow the [demand research workflow](../../WORKFLOW.md#research-demand-before-choosing-concepts) before choosing a concept.
2. Check the concept for duplicates and IP/trademark/guideline safety:
   - Check both account catalogs using the [master metadata procedure](../../WORKFLOW.md#check-for-duplicates-using-master-metadata) before choosing the concept.
   - Keep both the visual artwork and any text rendered inside the PNG free of copyrighted characters, logos, brands, celebrities, song/movie quotes, and trademarked slogans (check non-generic phrases on `tmsearch.uspto.gov`).
   - **Live POD Fan Art Program gate:** If the user asks for a movie, game, comic, or studio IP, **validate live first** that the partner program is currently active on the target POD (`Redbubble` or `TeePublic` only; never cross-post to Amazon Merch, Society6, Threadless, Zazzle, or Printful/Printify). Record `platform`, `partner`, `verifiedDate`, `verifiedUrl`, brand rules, required official tags, and any `legalLine` in `brief.md` (otherwise reject unpartnered/inactive IP).
   - Flag if the concept would require Mature Content = `Yes`.
3. Propose:
   - A short kebab-case folder slug (e.g., `retro-ski-cat`).
   - Lead product, canvas orientation, and resolution for its print area. For dated batches, use the [product-format mix and export guide](../../DAILY-BATCH.md).
   - Target product groups and matching collection from `seller-profile.json` (if one fits).
4. Write a self-contained **ImageGen prompt** for the lead product.
   - For text-led apparel, specify the exact original lettering and a transparent chest-print composition that reads on the chosen garment colors. For stickers, specify a compact transparent cutout that reads at small sizes.
   - For seamless repeats, plan edge-matched motifs in both directions and a full-bleed layout at the intended motif scale. For prints and cards, compose for the planned crop.
   - Specify the palette and intended lettering. Exclude stray text, logos, watermarks, and product mockups.
5. Create `ArtWorks\<slug>\` and write `ArtWorks\<slug>\brief.md` containing the concept, dated demand evidence, target products, collection, and ImageGen prompt. Do not create `listing.json` yet—tell the user to drop their generated PNG into `ArtWorks\<slug>\` and run `/redbubble-listing` next.
   - For non-English artwork text, record the exact wording, language, intended meaning, and variant in the brief for the [independent review of the final PNG](../../WORKFLOW.md#independent-review-of-non-english-artwork-text).

Never open Redbubble or automate any interaction with `redbubble.com`.
