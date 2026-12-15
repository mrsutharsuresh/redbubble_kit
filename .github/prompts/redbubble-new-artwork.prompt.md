---
description: Brainstorm an original Redbubble artwork concept, write a print-ready ImageGen prompt, and scaffold the artwork folder
argument-hint: Theme, holiday, niche, or rough idea (plus optional target products or collection)
agent: agent
---
Turn the user's artwork idea into a clean, print-ready Redbubble design brief and ImageGen prompt, then scaffold the folder.

1. Read [seller-profile.json](../../redbubble-kit/seller-profile.json) to check existing collections and default product preferences. Follow the [demand research workflow](../../WORKFLOW.md#research-demand-before-choosing-concepts) before choosing a concept.
2. Check the concept for IP/trademark/guideline safety:
   - Keep everything 100% original (no copyrighted characters, logos, brands, celebrities, or trademarked phrases).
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

Never open Redbubble or automate any interaction with `redbubble.com`.
