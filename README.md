# Shorts Maker

A plugin for the Claude desktop app that turns a recording of you talking into a vertical Short with animated graphics and captions.

## What it does

1. Writes down what you said and shows you what it plans to cut. It waits for your yes.
2. Matches each phrase to a graphic from a library of 50, or asks you before drawing a new one.
3. Shows you a storyboard of still pictures. It waits for your yes.
4. Makes a half-size preview with captions.
5. Makes the full-size video only when you ask for it.

You can give it your brand colors. It uses them only when you give them or say yes.

**[Getting started](docs/GETTING-STARTED.md)** · **[All the graphics](docs/GRAPHICS.md)** · [Changes](CHANGELOG.md) · [Report a problem](../../issues/new/choose)

## What you need

- The [Claude desktop app](https://claude.com/download), with its **Code** tab
- Node.js 22 or newer

## What it downloads by itself

You install Node.js. The plugin downloads the rest the first time, without asking you again:

| What | What it is for |
|---|---|
| [FFmpeg](https://ffmpeg.org), only if your computer has none, by way of [ffmpeg-static](https://github.com/eugeneware/ffmpeg-static) and [ffprobe-installer](https://github.com/SavageCore/node-ffprobe-installer) | Reads and writes the video |
| [HyperFrames](https://github.com/heygen-com/hyperframes) 0.10.18, by HeyGen | Fetches the drawing browser and runs the speech model |
| A headless Chrome browser, fetched by HyperFrames | Draws every graphic |
| [puppeteer-core](https://github.com/puppeteer/puppeteer) 24 | Lets the plugin drive that browser |
| Parakeet TDT 0.6B v3, a speech model by NVIDIA, about 640 MB, fetched with your first recording | Turns your speech into text on your computer |

If Parakeet cannot be installed, the plugin uses the Whisper speech model instead.

## Install

You add it by uploading the zip file (`shorts-maker.zip`, from [Releases](../../releases/latest) or from whoever gave it to you). Keep it zipped.

1. In the Claude desktop app, open **Plugins**.
2. Press **New**, then **Upload plugin**.
3. Drag in `shorts-maker.zip`, then press **Upload**.

To see which version you have, look at [the changes](CHANGELOG.md). To move to a new one, remove the old one first.

**Using another AI agent?** Paste this to it (not tried yet):

```
Set up https://github.com/rocket-angel/shorts-video-maker for me and tell me what it will change before you do it.
```

## Use it

Open the **Code** tab, choose a new, empty folder, and type:

```
/shorts-maker:make-a-short
```

Then give it your recording.

## Your files and privacy

- Speech is turned into text on your computer.
- Claude reads those words and looks at still pictures from your recording, so they are sent to Anthropic like anything else you
  show Claude.
- Your brand colors and settings are kept in the folder `.shorts-maker` in your home folder.
- Pictures and clips from free libraries are searched only when a Short needs them. Clips need your own free Pixabay key.

## The lock

While you use the skill, the plugin stops Claude from making a video any other way than through its own renderer, which checks
the storyboard first. This stops shortcuts and forgetting. It is not a security boundary. It does nothing in sessions where you
did not start the skill.

## What has not been tested

- Whole Shorts have been made on macOS only, not on Windows or Linux.
- Installing by upload in the desktop app, and the lock there, have not yet been confirmed.
- It has been tried with English speech.
- A full-size 1080 x 1920 video has not yet been made with it.
- A recording filmed upright has not been tried.
- The files for Codex and Cursor in this repository, their lock included, have not been tried in either app.

## Remove it

Remove Shorts maker on the **Plugins** screen, then delete the `.shorts-maker` folder in your home folder.

## License

Free to use and change for noncommercial purposes, under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). Selling it or
using it for a business needs permission from The Expert Impact. Screens, logos and tools made by others keep their own terms:
see [THIRD-PARTY.md](THIRD-PARTY.md) and the [licenses](licenses) folder.

Made by Monika Mileva, The Expert Impact.
