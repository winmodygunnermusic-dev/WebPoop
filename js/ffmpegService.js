// ffmpegService: improved wrapper for @ffmpeg/ffmpeg with corePath support, logger and progress
// NOTE: Place ffmpeg-core.js, ffmpeg-core.wasm, ffmpeg-core.worker.js (from ffmpeg.wasm v12.15)
// into the repo folder `/ffmpeg-core/` so they are served alongside your site.
import { createFFmpeg, fetchFile } from 'https://unpkg.com/@ffmpeg/ffmpeg@0.12.0/dist/ffmpeg.min.js';

export function createFFmpegService({ log = console.log, corePath = '/ffmpeg-core/ffmpeg-core.js' } = {}) {
  // createFFmpeg takes corePath (path to ffmpeg-core.js) so the wasm & worker are loaded relative to it
  const ffmpeg = createFFmpeg({
    log: true,
    corePath, // ensures the JS core loads the correct .wasm & worker from your site
  });

  let loaded = false;
  let lastProgress = 0;

  // internal helper to format log messages for UI
  const uiLog = (msg) => {
    try { log(msg); } catch(e){ console.log(msg); }
  };

  // wire logger & progress callbacks available on ffmpeg instance
  ffmpeg.setLogger(({ type, message }) => {
    // forward logs, trim excessive whitespace
    uiLog(`[ffmpeg ${type}] ${message.trim()}`);
  });

  ffmpeg.setProgress(({ ratio }) => {
    // ratio is 0..1; forward percent only when it increases significantly
    const pct = Math.round(ratio * 100);
    if (pct !== lastProgress) {
      lastProgress = pct;
      uiLog(`[ffmpeg progress] ${pct}%`);
      // you can also dispatch custom events here for UI progress bars
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('ffmpeg-progress', { detail: { percent: pct } }));
      }
    }
  });

  return {
    load: async () => {
      if (!loaded) {
        uiLog('Loading ffmpeg core from: ' + corePath);
        await ffmpeg.load();
        loaded = true;
        uiLog('ffmpeg.wasm loaded');
      }
      return true;
    },
    isLoaded: () => loaded,
    // write a File/Blob into ffmpeg FS (name must be unique)
    writeFile: async (name, file) => {
      const data = await fetchFile(file);
      ffmpeg.FS('writeFile', name, data);
      uiLog(`Wrote ${name} (${data.length} bytes)`);
    },
    // run ffmpeg command (args array). Common recommended flags can be injected by caller.
    run: async (...args) => {
      if (!loaded) throw new Error('ffmpeg not loaded');
      uiLog('ffmpeg run: ' + args.join(' '));
      // call ffmpeg.run with args (already an array of strings)
      await ffmpeg.run(...args);
    },
    // convenience: run ffmpeg with common output-friendly encode options
    runEncode: async (input, output, extraArgs = []) => {
      // Example encode defaults (fast interactive preset and web-friendly flags)
      // Note: callers can choose to provide full custom args instead of this helper.
      const args = [
        '-i', input,
        ...extraArgs,
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '28',
        '-movflags', '+faststart',
        '-threads', '2',
        output
      ];
      await ffmpeg.run(...args);
    },
    readFile: (name) => {
      try {
        const data = ffmpeg.FS('readFile', name);
        uiLog(`Read ${name} (${data.length} bytes)`);
        return data;
      } catch (e) {
        uiLog('readFile error: ' + (e && e.message ? e.message : e));
        throw e;
      }
    },
    unlink: (name) => {
      try { ffmpeg.FS('unlink', name); } catch(e){ /* ignore */ }
    },
    // expose ffmpeg instance for advanced use
    _ffmpeg: ffmpeg
  };
}