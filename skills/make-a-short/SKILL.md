---
name: make-a-short
description: Turns a recording of someone talking into a vertical Short with animated graphics. Use when the user gives a video and asks for a Short, a Reel or a vertical edit.
---

# Make a Short

Made by Monika Mileva, The Expert Impact.

Read instructions.md first. What the user asks for in this video comes before those lines.
S is this skill's folder. P is one new folder for each Short.

0. Setup, once: node S/scripts/setup.mjs
   The user installs Node.js. Setup downloads FFmpeg if the computer has none. If something is missing, walk them through the fix it prints.
   Use brand colors only when the user gives them or says yes. If you find a brand kit or brand skill, ask first, in a message of its own, never together with another question, and wait for the answer.
   If the user gave brand colors: node S/brand.mjs save "#main" "#second" (the first is the main one).
   If they gave colors but no background, ask what background they want, in a message of its own: any color at all, or the library's own. Add --ground "#background"; the card and the text color are worked out from it.
1. node S/scripts/prepare.mjs <recording> --project P
   node S/scripts/transcribe.mjs P
2. node S/scripts/repeats.mjs P, then write P/cut.json with what to drop: retakes, stumbles and fillers.
   Before cutting, run node S/scripts/cut.mjs P --show, show the user the whole transcript with what will be cut, and wait for their yes.
   node S/scripts/cut.mjs P, then node S/scripts/heard.mjs P. The video starts on the first word.
3. Read every word, then split the recording into phrases (lines 1, 2 and 6).
4. Look through the whole library: node S/shelf.mjs P/sheets
5. node S/scripts/stills.mjs P to see where the face is.
   Write P/plan.json. For each phrase: its times, its layout, each word with what happens on screen,
   and where the graphic comes from (line 30).
   In the plan, write for every phrase what will be seen on screen, never a name or a letter in its place.
   Use the library first. When nothing in it fits a phrase, tell the user which phrase it is and ask before drawing a new one.
   How the plan and a new drawing are written: node S/render.mjs --how
6. node S/render.mjs P/plan.json --stills
   Fix every fault it reports. Never change a tool or get around it.
7. Look at every graphic with its words in P/stills/words.html (line 41). Then give the user P/stills/index.html, list every made-up detail, and wait for their yes.
8. After their yes: node S/render.mjs P/plan.json P/preview.mp4
   Show the preview (line 42).
9. node S/captions.mjs P/plan.json P/preview.mp4 P/preview-captions.mp4
   Every Short has captions. Show this copy. To change the captions, write P/captions.json and run only this step again.
10. Only when the user asks for the full video: node S/render.mjs P/plan.json P/final.mp4 --full

When the user asks a question, answer it and stop. Change nothing until they say so.
A new drawing moves as fast as the library graphics: something new happens at least every 1.5 seconds.
Anything that starts empty or stands alone, like a window or a terminal: within the first 1 to 2 seconds something has to start happening in it.
A video is made only with render.mjs.
