---
description: Triage the Redbubble workspace queue, prepare waiting folders, and show today's upload plan
argument-hint: Optional: "also write missing listings" or specific folders to prioritize
agent: agent
---
Give the user a clean batch overview and prepare all ready-to-upload folders in this workspace.

1. Run `python redbubble-kit\redbubble_kit.py status --json` from the workspace root.
2. Report:
   - **Daily upload quota:** `todayUploads` / `dailyUploadLimit` (`remainingToday` left today; Redbubble enforces a strict 30 works/day limit across accounts).
   - **Needs listing (`needsListing`):** folders that have PNG/JPG images but no `listing.json` or `*-redbubble-listing.md`.
   - **Waiting for upload (`waitingForUpload`):** folders with a listing that aren't recorded in `redbubble-uploads.json`.
   - **Already recorded (`recordedWorks`):** count and most recent items.
3. If the user asked to also create missing listings, run the `/redbubble-listing` procedure (`inspect --preview` → view `aiPreview` → write `listing.json`) for each `needsListing` folder. Otherwise list them so the user can pick which ones to draft.
4. Run `python redbubble-kit\redbubble_kit.py prepare --all --json` (if any unrecorded listing folders exist).
5. Present a prioritized manual upload checklist with:
   - [Independent lettering review](../../WORKFLOW.md#independent-review-of-non-english-artwork-text) status for each final PNG with non-English text. Include existing listings and product-specific PNGs. Keep pending items out of the ready queue.
   - Each folder's `upload-kit\upload-sheet.html` link (and remind the user they can load the workspace root in the Chrome Side Panel Companion).
   - Error/warning counts and `screeningRisk` (put clean `0 error` sheets first; highlight any blockers or stale sheets clearly).
   - How many can safely be uploaded today within `remainingToday`.

Never open Redbubble, sign in, or automate uploads on `redbubble.com`.
