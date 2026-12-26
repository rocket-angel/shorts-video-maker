# Changes

## 0.3.0 (2026-12-27)

- A change to one graphic redraws only that graphic, in the storyboard and in the preview. Before, everything was drawn again.
  On a one-minute test Short, the storyboard went from about 2 minutes to under a minute, and a preview of an unchanged plan from
  about 3 minutes to about 1.
- Each graphic prints how long it took to draw, or that it was kept from before.
- With brand colors, adding or removing a graphic redraws the ones after it, because their colors move with their place.
  Graphics drawn new from parts share one scene file: changing it redraws all of them.
- Drawn pictures are kept in a `.cache` folder inside the `stills` folder. Nothing else needs to be done with it.

## 0.2.2 (2026-12-26)

- Tidied the library files and the catalog.

## 0.2.1 (2026-12-26)

- The skill's instructions now say that setup downloads FFmpeg.

## 0.2.0 (2026-12-26)

- Install by uploading the zip in the Claude desktop app.
- Setup downloads FFmpeg when the computer has none.
- The lock also watches PowerShell and background commands.
- Fixed on Windows: folder paths, first-time setup and the lock.
- Files for Codex and Cursor, with the lock written for each (not tried in either app).

## 0.1.0 (2026-12-26)

The first public version.

- Cuts, storyboard, half-size preview, captions and full size from one talking recording.
- A library of 50 graphics.
- Brand colors, used only when you give them or say yes.
- A lock that stops a video being made any way but through the plugin's renderer.
- Set up for Codex (not tested there).
