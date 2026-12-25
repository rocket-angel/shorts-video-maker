# Getting started

## 1. Install what you need

| | Mac | Windows (not tested) | Linux (not tested) |
|---|---|---|---|
| Node.js 22 or newer | `brew install node` | `winget install OpenJS.NodeJS.LTS` | from nodejs.org |
| FFmpeg | `brew install ffmpeg` | `winget install Gyan.FFmpeg` | `sudo apt install ffmpeg` |

Then install [Claude Code](https://claude.com/claude-code) and the plugin, as shown in the [README](../README.md#install).

## 2. Start

Make a new, empty folder, open a terminal in it, start Claude Code and type:

```
/shorts-maker:make-a-short
```

Give it your recording, for example: `make a Short from ~/Downloads/take1.mp4`.
Claude Code asks your permission before it runs things on your computer.

## 3. What happens, and where you say yes

| Step | What you see | You |
|---|---|---|
| Setup, the first time | It checks Node.js and FFmpeg and downloads the rest | Wait |
| Words | Your whole transcript, with what will be cut | Say yes, or what to keep |
| Storyboard | A page with a still picture for every phrase: `stills/index.html` | Say yes, or what to change |
| Preview | A half-size video with captions: `preview-captions.mp4` | Watch it, ask for changes |
| Full size | `final.mp4`, only when you ask | Ask for it |

On one Mac, a recording of about a minute took roughly 15 minutes of planning, 2 minutes for the storyboard and 4 for the
preview. Your computer and recording will differ.

## 4. Things you can ask

- `Do the small cuts only.`
- `Use my brand colors: #1877D2 and #F59E0B.`
- `Use the default cream look.`
- `Change the graphic where I say "...".`
- `Show me the storyboard again.`
- `The captions spell that name wrong. It is "...".`
- `Make the full-size video.`

A question gets an answer and changes nothing.

## 5. Common problems

**It says Node.js or FFmpeg is missing.** Install it with the command above, open a new terminal and try again.

**The speech model download stops.** It tries again by itself and keeps the finished files. If it still cannot be installed,
the plugin uses Whisper. Whisper leaves out "um" and "uh", so check the transcript for them.

**The storyboard reports faults.** Claude fixes them before showing you anything. A common one is a stretch where nothing new
happens for more than 1.5 seconds.

**A name is misspelled in the captions.** Say the right spelling. Only the captions are made again.

**My recording already has captions on it.** They are part of the picture and cannot be removed.

**My recording is wide.** It is only shown in a split screen, never on its own.

**It refuses to make a video another way.** That is [the lock](../README.md#the-lock).

Still stuck? [Report it](https://github.com/rocket-angel/shorts-video-maker/issues/new/choose).
