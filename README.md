# WebPoop V2

WebPoop V2 is a browser-based, static-site video editor that runs completely in the client using ffmpeg.wasm (ffmpeg.js). It is designed to produce quick "YouTube Poop (YTP)" style edits with automatic pipelines and a set of creative effects (datamosh, sentence-mix, pitch shifting, reverse, stutter, random zoom/distortion, overlay sprinkling, etc.). Everything runs in your browser — no backend required — so media never leaves your machine.

This repo is intended to be hosted on GitHub Pages (static only).

---

## Demo / Quick idea
- Load the page, click **Load ffmpeg**, upload one or more videos/images/audio, drag clips to the timeline, press **Auto Generate YTP** to automatically produce a YTP-style remix, or export a manual timeline using **Export**.

---

## Features

- Multi-file + folder upload (client-side)
- File Manager UI with previews (video, audio, image)
- Drag-and-drop timeline with 3 simple tracks: Video, Overlay, Audio
- Overlay layers (images / videos over the base video)
- Auto-generate YTP pipeline (splits, random per-segment effects, concat + export)
- Effect modules:
  - Datamoshing (frame blending / frame skipping approximations)
  - Sentence mixing (audio segmentation & resequencing — recommended via WebAudio)
  - Pitch shifting (via sample rate manipulation)
  - Reverse (video and audio reversal)
  - Stutter / repeat effects
  - Random zoom & distortion (zoompan / simple content-aware simulation)
  - Overlay random images/videos at intervals
  - Optional beat sync hooks (not fully implemented; instructions included)
- Export final video using ffmpeg.wasm and download locally
- Modular JS code for extendability

---

## Files & Structure

- `index.html` — Main UI
- `styles.css` — Styling
- `js/`
  - `main.js` — App entry: wires UI, ffmpeg service, buttons
  - `ffmpegService.js` — Wrapper around `@ffmpeg/ffmpeg` (write/read/run)
  - `ui.js` — File manager, preview, timeline drag-and-drop
  - `effects.js` — Effect functions and the example `autoGenerateYTP` and `exportTimeline` pipelines

---

## Quickstart (local / GitHub Pages)

1. Clone this repo and push to GitHub.
2. Ensure the files above are in the repository root.
3. In GitHub > Settings > Pages, select the branch (e.g., `main`) and root directory to publish the site.
4. Visit the published GitHub Pages URL.

Local testing:
- You can open `index.html` locally, but some browsers may block WASM/ffmpeg resources due to CORS. Use a local web server:
  - Python: `python -m http.server 8000`
  - Node: `npx http-server`
- Visit `http://localhost:8000/`.

---

## Browser & Resource Notes

- ffmpeg.wasm (ffmpeg.js) is large. Expect a multi-megabyte download and some CPU work.
- Recommended browsers: latest Chrome/Edge/Firefox. Performance is best on Chromium-based browsers with WASM threads support.
- For large files (>100–200 MB) expect long processing times and large memory usage. Use smaller proxy copies for editing when possible.
- All processing is client-side — media is never uploaded to any server.

---

## How to Use

1. Click **Load ffmpeg** and wait until status shows ready.
2. Upload media with the file input (supports selecting a folder in Chromium via `webkitdirectory`).
3. Click items in File Manager to preview. Drag them onto tracks in the Timeline or double-click to add to the Video track.
4. Toggle effects or adjust sliders to set global/default parameters (effects UI is minimal/prototype).
5. Click **Auto Generate YTP** to run the example auto-edit pipeline on the first uploaded video.
6. Click **Export** to render current timeline and download an MP4.

---

## Effects Implementation Notes

- Datamosh: simulated with frame blending (`tblend`), frame skipping (`framestep`) and re-encoding. True codec-level datamoshing requires manipulating compressed bitstreams and I-frame removal; this approximates the visual artifact.
- Sentence mixing: recommended approach — extract audio as an AudioBuffer, slice into segments via WebAudio, shuffle/reorder in JS, then re-encode via ffmpeg.wasm. The repo includes placeholders and notes to implement this safely in JS for speed.
- Pitch shift: performed by changing audio sample rate (`asetrate`) and resampling (`aresample`) before remuxing.
- Reverse: uses `reverse` video filter + `areverse` for audio.
- Stutter / repeats: extracts a short slice and concatenates it repeatedly using ffmpeg concat.
- Random zoom/distort: uses `zoompan` or scaling filters. This is CPU intensive.
- Overlay sprinkling: overlays images/videos using `overlay` filter with `enable='between(t,start,end)'` to control timing.
- Beat sync (optional): Not fully implemented. Suggested approaches:
  - Use WebAudio to analyze peaks / onset detection in JS and then cut on timestamps.
  - Use aubio compiled to WASM for robust onset detection, then feed timestamps into ffmpeg trimming operations.

---

## Developer Notes / API (functions you can call)

From the browser console (the demo exposés simple objects):
- `window.ffmpegSvc` — ffmpeg service object
  - `.load()` — loads ffmpeg.wasm
  - `.writeFile(name, file)` — write a File/Blob into ffmpeg FS
  - `.run(...args)` — run ffmpeg command
  - `.readFile(name)` — read result (Uint8Array)
- `window.ui` — UI state
  - `ui.files` — Map of uploaded files
  - `ui.tracks` — { video:[], overlay:[], audio:[] }
  - `ui.addFile(file)` — programmatically add a File
- `Effects` (imported in app)
  - `Effects.autoGenerateYTP({ ui, ffmpegSvc, log })` — example auto pipeline returns Blob
  - `Effects.exportTimeline({ ui, ffmpegSvc, log })` — export current timeline returns Blob
  - `Effects.datamosh(...)`, `Effects.pitchShift(...)`, `Effects.reverse(...)`, `Effects.stutter(...)`, `Effects.zoomDistort(...)` — individual effect helpers

Example (in console after loading ffmpeg and files):
```js
await ffmpegSvc.load();
ui.addFile(myFile);
const blob = await Effects.autoGenerateYTP({ ui, ffmpegSvc, log });
```

---

## Performance & Best Practices

- Use proxy workflow: transcode large uploads into low-resolution “proxy” files for editing, and only apply heavy effects / final encode to a small timeline export when ready.
- Break long processing into segments and process chunk-by-chunk (the provided pipeline demonstrates segmenting).
- Use `-preset veryfast` and higher CRF (lower quality) during interactive preview and switch to better encodes for final exports.
- Consider running ffmpeg operations inside Web Workers to avoid blocking the UI thread (ffmpeg.wasm supports threading where available).

---

## Security & Privacy

- All processing is local. Files are read into the browser and written to an in-memory Wasm FS. They are not uploaded anywhere by the app.
- Be cautious when running arbitrary (user-provided) ffmpeg commands embedded into the UI; this app uses limited, pre-built pipelines.

---

## Limitations / Known Issues

- Timeline UI is a minimal prototype (clips are simple draggable boxes). Precise trimming / keyframe editing is not implemented.
- True codec-level datamoshing (editing compressed bitstreams to remove I-frames) is not fully implemented — this is a visual approximation.
- Sentence-mix and beat-sync are prototype-level or placeholder; for robust behavior use WebAudio or aubio-wasm to compute timestamps in JS and then feed to ffmpeg.
- ffmpeg.wasm can be memory- and CPU-intensive. Mobile devices or low-memory machines may not complete heavy renders.

---

## Extending the Project

- Replace the timeline with a richer editor (canvas/SVG-based timeline, precise in/out handles).
- Implement WebAudio-based sentence-mix: decode audio into AudioBuffer, slice/reorder, export via `OfflineAudioContext` to WAV and re-import.
- Add aubio-wasm or other onset detection to implement beat-sync cutting.
- Implement progress parsing by watching ffmpeg logs (stderr) to report percent progress.

---

## Troubleshooting

- If ffmpeg fails to load: check network console for blocked resources or CORS. Serving the site via a simple local server typically helps.
- If operations run out of memory: try smaller inputs, reduce resolution, or process fewer segments at a time.
- If output is silence / no video: check ffmpeg logs (displayed in the app log). Some codecs require explicit re-encoding for filters to be applied.

---

## Contributing

Contributions welcome. Suggested areas:
- Improve timeline UI and clip trimming UX
- Implement full sentence-mix and beat-sync pipelines
- Add WebWorker-based ffmpeg usage and UI progress reporting
- Provide sample presets for YTP styles

Please open issues or pull requests in this repository.

---

## License

MIT — see `LICENSE` (or add one). By default this project is licensed under the MIT license. Include a LICENSE file if you plan to publish.

---

## A short note about what I prepared here

I built the README to document the shipped static UI, the core modules (`ffmpegService`, `ui`, `effects`) and to explain practical usage and limitations so users can run the page on GitHub Pages. If you want, I can:
- Add a small "How it works" diagram or flowchart.
- Provide a ready-to-paste GitHub Actions workflow that builds a `gh-pages` branch automatically.
- Implement the WebAudio sentence-mix example and add a sample file set for testing.

Which would you prefer next?