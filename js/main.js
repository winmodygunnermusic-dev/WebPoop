// Entry point: loads UI, ffmpeg service, sets up interactions
import { createFFmpegService } from './ffmpegService.js';
import { Effects } from './effects.js';
import { UI } from './ui.js';

const log = (msg) => {
  const el = document.getElementById('log');
  el.textContent += msg + '\n';
  el.scrollTop = el.scrollHeight;
};

const ffmpegSvc = createFFmpegService({ log: (m)=>log('[ffmpeg] '+m) });

const ui = UI({
  onFiles: async (fileList) => {
    // add files to ffmpeg FS for later processing if needed
    for (const f of fileList) {
      // store in memory map for preview & timeline
      ui.addFile(f);
    }
  },
  onLoadFFmpeg: async () => {
    document.getElementById('ffmpeg-status').textContent = 'ffmpeg: loading...';
    await ffmpegSvc.load();
    document.getElementById('ffmpeg-status').textContent = 'ffmpeg: ready';
    log('ffmpeg loaded');
  },
  onAutoYTP: async () => {
    log('Auto generating YTP...');
    const pipeline = Effects.autoGenerateYTP({ ui, ffmpegSvc, log });
    pipeline.catch(err => log('Auto YTP error: ' + err));
  },
  onExport: async () => {
    log('Export started...');
    document.getElementById('export-btn').disabled = true;
    try {
      const output = await Effects.exportTimeline({ ui, ffmpegSvc, log });
      // create object URL and prompt download
      const url = URL.createObjectURL(output);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'webpoop_v2_output.mp4';
      a.click();
      URL.revokeObjectURL(url);
      log('Export complete, downloaded.');
    } catch (e) {
      log('Export failed: ' + e.message);
    } finally {
      document.getElementById('export-btn').disabled = false;
    }
  }
});

window.ui = ui;
window.ffmpegSvc = ffmpegSvc;
window.log = log;

// wire UI buttons
document.getElementById('file-input').addEventListener('change', (ev)=>{
  const files = Array.from(ev.target.files);
  ui.onFiles(files);
});
document.getElementById('load-ffmpeg').addEventListener('click', ui.onLoadFFmpeg);
document.getElementById('auto-ytp').addEventListener('click', ui.onAutoYTP);
document.getElementById('export-btn').addEventListener('click', ui.onExport);

log('WebPoop V2 ready. Load ffmpeg and add media to begin.');