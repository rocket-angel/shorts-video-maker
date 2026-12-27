# Changes

## 0.4.2 (2026-12-27)

- The storyboard page says which colors the Short was drawn in and where they came from (your saved brand kit, a `brand.json` beside the
  Short, or the library's own), so a wrong choice shows at once. The renderer prints the same line.
- The lock lets an ffmpeg command that only reads name its input by a variable (a silence check was refused). A variable in what ffmpeg
  writes is still refused.
- A brand kit's background can be any color. Give only `--ground "#color"` and the card and the text color are worked out from it
  (tested on every hue and every grey). The skill now asks for a background when only colors are given, and asks the brand question
  in a message of its own.
- The scale graphic no longer shows white edges on a full screen or a split screen: a library page drawn on a canvas keeps its own
  ground around it.

## 0.4.1 (2026-12-27)

- The storyboard page (`stills/index.html`) carries its own clips, and a picture of how each graphic ends, so it shows in the Claude app's
  preview pane too. Before, it pointed to the clips beside it, and the pane showed empty players.
- The storyboard opens in your own browser as soon as it is ready.

## 0.4.0 (2026-12-27)

- A drawn graphic can have its own page: a segment names it with "film". Changing one page redraws only that graphic. Before, all the
  drawn graphics shared one file, so changing one redrew them all. A plan-wide "film" still works.
- On the test Short, a new graphic on its own page took 20 s for the storyboard and 34 s for the preview (77 s and 86 s before). A
  preview of a plan that did not change takes 26 s (69 s before).
- Fixed: a graphic's movement reading could be kept when only its neighbor changed. It is now kept only for the same pictures.
- A kept drawing is used only while the pictures, icons and scripts its page asked for are unchanged, so a picture replaced under the
  same name shows.
- The captions are checked on the finished copy several at a time, so that step takes about 15 s and not 23 s. The check is the same.
- Timing helpers for new graphics (`Parts.move`), and a worked example page, `examples/scene-business.html`.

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
