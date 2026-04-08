// ffmpegService: wraps @ffmpeg/ffmpeg for easier use
import { createFFmpeg, fetchFile } from 'https://unpkg.com/@ffmpeg/ffmpeg@0.11.6/dist/ffmpeg.min.js';

export function createFFmpegService({ log = console.log } = {}) {
  const ffmpeg = createFFmpeg({ log: true });
  let loaded = false;

  return {
    load: async () => {
      if (!loaded) {
        await ffmpeg.load();
        loaded = true;
        log('ffmpeg.wasm loaded');
      }
      return true;
    },
    isLoaded: () => loaded,
    // write a File/Blob into ffmpeg FS
    writeFile: async (name, file) => {
      const data = await fetchFile(file);
      ffmpeg.FS('writeFile', name, data);
      log(`Wrote ${name} (${data.length} bytes)`);
    },
    // run arbitrary ffmpeg command (args array)
    run: async (...args) => {
      if (!loaded) throw new Error('ffmpeg not loaded');
      log('ffmpeg run: ' + args.join(' '));
      await ffmpeg.run(...args);
    },
    // read output file as Uint8Array
    readFile: (name) => {
      try {
        const data = ffmpeg.FS('readFile', name);
        log(`Read ${name} (${data.length} bytes)`);
        return data;
      } catch (e) {
        log('readFile error: ' + e.message);
        throw e;
      }
    },
    // remove file from FS
    unlink: (name) => {
      try { ffmpeg.FS('unlink', name); } catch(e){ /* ignore */ }
    },
    // expose ffmpeg instance for advanced usage
    _ffmpeg: ffmpeg
  };
}