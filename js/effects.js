// Effects module builds ffmpeg command pipelines for requested effects.
// Note: these functions are designed to build and run ffmpeg.wasm commands via ffmpegService.
// They favor streaming/segment processing where possible to reduce memory spikes.
export const Effects = {
  // autoGenerateYTP: example pipeline that slices video into random segments and applies effects
  autoGenerateYTP: async ({ ui, ffmpegSvc, log }) => {
    if (!ffmpegSvc.isLoaded()) throw new Error('ffmpeg not loaded');
    // pick a video and overlays from UI
    const vids = Array.from(ui.files.values()).filter(f => f.type.startsWith('video/'));
    const imgs = Array.from(ui.files.values()).filter(f => f.type.startsWith('image/'));
    const auds = Array.from(ui.files.values()).filter(f => f.type.startsWith('audio/'));

    if (vids.length === 0) throw new Error('No videos uploaded');

    // pick first video as base
    const base = vids[0];
    const baseName = 'base' + sanitize(base.name);
    await ffmpegSvc.writeFile(baseName, base);

    // get duration (quick probe)
    try {
      // run ffprobe-like command using -i and print format
      // Simplify: attempt to get duration via ffmpeg -i output parsing is not available; assume segments length
    } catch(e) { log('probe failed: ' + e.message); }

    // split into N segments
    const segs = 6;
    // create segments of equal duration using -f segment (approx). First create a temporary mp4 with fixed frame rate for better cuts
    const tmp = 'tmp_base.mp4';
    await ffmpegSvc.run('-i', baseName, '-c', 'copy', tmp);

    // create segments (this uses ffmpeg's segment muxer)
    const segPattern = 'seg_%03d.mp4';
    await ffmpegSvc.run('-i', tmp, '-map', '0', '-f', 'segment', '-segment_time', '2', '-reset_timestamps', '1', segPattern);

    // list created segments from FS
    // We'll iterate seg_*.mp4 keys; in ffmpeg.wasm FS we cannot list easily here, but we can attempt typical names and stop on errors.
    const segmentFiles = [];
    for (let i=0;i<50;i++){
      const name = `seg_${String(i).padStart(3,'0')}.mp4`;
      try {
        // attempt to read to check presence
        ffmpegSvc._ffmpeg.FS('stat', name);
        segmentFiles.push(name);
      } catch(e){
        break;
      }
    }
    log('Created segments: '+segmentFiles.join(', '));

    // apply random effect to each segment and save as proc_{i}.mp4
    for (let i=0;i<segmentFiles.length;i++){
      const s = segmentFiles[i];
      const out = `proc_${i}.mp4`;
      // choose a random effect
      const choice = Math.floor(Math.random()*5);
      if (choice === 0) {
        // datamosh-like: blend frames and drop I-frames by re-encoding with tblend and fps shift
        await ffmpegSvc.run('-i', s, '-vf', 'tblend=all_mode=addition,framestep=2,scale=iw:ih', '-c:v', 'libx264', '-crf', '28', '-preset', 'veryfast', out);
      } else if (choice === 1) {
        // stutter: concat repeated short clips
        // extract a 0.5s slice then repeat concat
        const short = `short_${i}.mp4`;
        await ffmpegSvc.run('-i', s, '-t', '0.5', '-c', 'copy', short);
        // create a text file for concat
        const listTxt = `list_${i}.txt`;
        const repeat = 4 + Math.floor(Math.random()*6);
        // write file into FS
        const lines = new Array(repeat).fill(`file '${short}'`).join('\n');
        ffmpegSvc._ffmpeg.FS('writeFile', listTxt, toUTF8(lines));
        await ffmpegSvc.run('-f', 'concat', '-safe', '0', '-i', listTxt, '-c', 'copy', out);
        // cleanup
        ffmpegSvc.unlink(listTxt);
        ffmpegSvc.unlink(short);
      } else if (choice === 2) {
        // reverse segment
        await ffmpegSvc.run('-i', s, '-vf', 'reverse', '-af', 'areverse', '-c:v', 'libx264', '-crf', '28', out);
      } else if (choice === 3) {
        // random zoom using zoompan
        const zoomExpr = `zoom+0.001*random(1)`;
        // keep zoompan simple with eval
        await ffmpegSvc.run('-i', s, '-vf', 'scale=iw*1.0:ih*1.0,zoompan=z=\'if(lte(zoom,1.0),1.2,zoom+0.001)\':d=25', '-c:v', 'libx264', '-crf', '28', out);
      } else {
        // pitch shift on audio only (simulate by changing sample rate then aresample)
        const audOut = `aud_${i}.aac`;
        await ffmpegSvc.run('-i', s, '-vn', '-af', 'asetrate=44100*1.2,aresample=44100,atempo=1.0', '-c:a', 'aac', audOut);
        // remux audio back with video
        await ffmpegSvc.run('-i', s, '-i', audOut, '-c:v', 'copy', '-c:a', 'aac', out);
        ffmpegSvc.unlink(audOut);
      }
      log(`Processed ${s} -> ${out}`);
    }

    // concat processed files into final
    const concatList = segmentFiles.map((seg, idx) => `file 'proc_${idx}.mp4'`).join('\n');
    ffmpegSvc._ffmpeg.FS('writeFile', 'concat_list.txt', toUTF8(concatList));
    await ffmpegSvc.run('-f', 'concat', '-safe', '0', '-i', 'concat_list.txt', '-c', 'copy', 'final.mp4');
    const data = ffmpegSvc.readFile('final.mp4');
    // convert to blob and trigger download handled by caller
    const blob = new Blob([data.buffer], { type: 'video/mp4' });

    // cleanup (optional, but frees FS)
    try {
      segmentFiles.forEach(s => ffmpegSvc.unlink(s));
      for (let i=0;i<segmentFiles.length;i++) ffmpegSvc.unlink(`proc_${i}.mp4`);
      ffmpegSvc.unlink('tmp_base.mp4');
      ffmpegSvc.unlink('concat_list.txt');
      ffmpegSvc.unlink('final.mp4');
      ffmpegSvc.unlink(baseName);
    } catch(e){/* ignore cleanup errors */ }

    return blob;
  },

  // Export timeline: collects tracks from UI, does basic concat/overlay and returns Blob
  exportTimeline: async ({ ui, ffmpegSvc, log }) => {
    if (!ffmpegSvc.isLoaded()) throw new Error('ffmpeg not loaded');
    // For simplicity: take video track clips in order, write to FS, then concat
    const clips = ui.tracks.video;
    if (clips.length === 0) throw new Error('Timeline empty');

    // write files into FS
    for (let i=0;i<clips.length;i++) {
      const name = `clip_${i}_${sanitize(clips[i].name)}`;
      await ffmpegSvc.writeFile(name, clips[i].file);
      clips[i].ffname = name;
    }

    // Convert any differing formats to a uniform mp4 (fast rewrap if possible)
    for (let i=0;i<clips.length;i++){
      const src = clips[i].ffname;
      const out = `norm_${i}.mp4`;
      // re-encode veryfast to ensure concatenation works
      await ffmpegSvc.run('-i', src, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-c:a', 'aac', out);
      clips[i].ffname = out;
    }

    // create concat list
    const list = clips.map(c => `file '${c.ffname}'`).join('\n');
    ffmpegSvc._ffmpeg.FS('writeFile', 'to_concat.txt', toUTF8(list));

    // Optionally apply overlay track: if overlays exist, use complex filter; simplified: overlay first overlay over final
    await ffmpegSvc.run('-f', 'concat', '-safe', '0', '-i', 'to_concat.txt', '-c', 'copy', 'concatenated.mp4');

    // if overlay track has items, superimpose the first overlay at t=1..2
    if (ui.tracks.overlay.length) {
      const ov = ui.tracks.overlay[0];
      await ffmpegSvc.writeFile('overlay.png', ov.file);
      // overlay at position and time
      await ffmpegSvc.run('-i', 'concatenated.mp4', '-i', 'overlay.png', '-filter_complex', "[1]scale=iw*0.3:-1[ov];[0][ov]overlay=10:10:enable='between(t,1,4)'", '-c:v', 'libx264', '-crf', '28', '-c:a', 'copy', 'with_overlay.mp4');
      const data = ffmpegSvc.readFile('with_overlay.mp4');
      return new Blob([data.buffer], { type: 'video/mp4' });
    } else {
      const data = ffmpegSvc.readFile('concatenated.mp4');
      return new Blob([data.buffer], { type: 'video/mp4' });
    }
  },

  // Utility wrappers for single effects (these build commands; you can call them directly)
  datamosh: async ({ ffmpegSvc, srcName, destName = 'datamosh.mp4', intensity = 5 }) => {
    // Rough datamosh: frame blending + frame stepping + re-encode
    await ffmpegSvc.run('-i', srcName, '-vf', `tblend=all_mode=average,framestep=${Math.max(1,intensity)}`, '-c:v', 'libx264', '-crf', '28', '-preset', 'veryfast', destName);
  },

  sentenceMix: async ({ ffmpegSvc, srcName, destName='sentence_mix.mp4', segments=6 }) => {
    // Extract audio, split into segments, reorder randomly, remux
    // This is a simplified approach: create audio segments via atrim and concat them in random order
    // Implementation left as an exercise; prefer to export audio, do JS slicing, then re-encode
    throw new Error('sentenceMix: Use autoGenerateYTP or implement specific pipeline for your files');
  },

  pitchShift: async ({ ffmpegSvc, srcName, destName='pitch.mp4', semitones=3 }) => {
    // pitch shifts via sample-rate change: semitone ratio = 2^(n/12)
    const ratio = Math.pow(2, semitones/12);
    // adjust audio sample rate then resample
    await ffmpegSvc.run('-i', srcName, '-af', `asetrate=44100*${ratio},aresample=44100`, '-c:v', 'copy', '-c:a', 'aac', destName);
  },

  reverse: async ({ ffmpegSvc, srcName, destName='reversed.mp4' }) => {
    await ffmpegSvc.run('-i', srcName, '-vf', 'reverse', '-af', 'areverse', '-c:v', 'libx264', '-crf', '28', destName);
  },

  stutter: async ({ ffmpegSvc, srcName, destName='stutter.mp4', repeats = 3, slice='0.2' }) => {
    // take a short slice and repeat
    const short = 'stutter_short.mp4';
    await ffmpegSvc.run('-i', srcName, '-t', slice, '-c', 'copy', short);
    const list = new Array(repeats).fill(`file '${short}'`).join('\n');
    ffmpegSvc._ffmpeg.FS('writeFile', 'st_list.txt', toUTF8(list));
    await ffmpegSvc.run('-f', 'concat', '-safe', '0', '-i', 'st_list.txt', '-c', 'copy', destName);
    ffmpegSvc.unlink('st_list.txt');
    ffmpegSvc.unlink(short);
  },

  zoomDistort: async ({ ffmpegSvc, srcName, destName='zoom.mp4' }) => {
    // random zoompan; this is heavy on CPU; use small preset
    await ffmpegSvc.run('-i', srcName, '-vf', "zoompan=z='min(zoom+0.0005,1.5)':d=1", '-c:v', 'libx264', '-crf', '28', destName);
  }
};

// helper utilities
function sanitize(name){ return name.replace(/[^a-z0-9_.\-]/gi,'_'); }
function toUTF8(str){ return new TextEncoder().encode(str); }