---
description: Record one or more manually published Redbubble works in redbubble-uploads.json and refresh queue status
argument-hint: Artwork folder(s) and published Redbubble work URL(s) or numeric work ID(s)
agent: agent
---
Record the user's manually published Redbubble work(s) in `redbubble-uploads.json` so they aren't uploaded twice and today's 30-work quota stays accurate.

1. Run `python redbubble-kit\redbubble_kit.py status --json` from the workspace root to see which folders are waiting for upload.
2. Match each work URL or numeric ID provided by the user to its artwork folder:
   - If the folder name is given or only one unrecorded folder matches unambiguously, proceed.
   - If ambiguous (multiple waiting folders and no folder name given), ask the user to clarify before recording.
3. For each pair, run:
   ```powershell
   python redbubble-kit\redbubble_kit.py record "<folder>" --work "<url-or-id>"
   ```
   Do **not** pass `--force` unless the user explicitly asks to record a second upload of the same artwork.
4. Run `python redbubble-kit\redbubble_kit.py status` and show:
   - Confirmed recorded work ID(s) and shop URL(s).
   - Updated daily count (`todayUploads` / 30).
   - Next prepared `upload-kit\upload-sheet.html` waiting in the queue, if any.

Never open Redbubble or interact with `redbubble.com`.
