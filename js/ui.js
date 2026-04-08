// UI module: file manager, timeline, preview, drag-drop (simplified)
export function UI({ onFiles, onLoadFFmpeg, onAutoYTP, onExport }) {
  const files = new Map(); // id -> File
  const tracks = { video: [], overlay: [], audio: [] };

  const fileListEl = document.getElementById('file-list');
  const previewVideo = document.getElementById('preview-video');
  const previewAudio = document.getElementById('preview-audio');
  const previewImage = document.getElementById('preview-image');

  const addFile = (file) => {
    const id = `${file.name}_${file.size}_${file.lastModified}`;
    files.set(id, file);

    const el = document.createElement('div');
    el.className = 'file-item';
    el.draggable = true;
    el.dataset.id = id;
    el.innerHTML = `<span>${file.name}</span><small>${(file.size/1024|0)} KB</small>`;
    el.addEventListener('click', ()=>previewFile(id));
    el.addEventListener('dragstart', (ev)=>{
      ev.dataTransfer.setData('text/plain', id);
    });

    // double click to add to timeline default track
    el.addEventListener('dblclick', ()=>addClipToTrack(id, 'video'));

    fileListEl.appendChild(el);
  };

  const previewFile = (id) => {
    const file = files.get(id);
    if (!file) return;
    const url = URL.createObjectURL(file);
    if (file.type.startsWith('video/')) {
      previewVideo.src = url;
      previewVideo.style.display = 'block';
      previewAudio.style.display = 'none';
      previewImage.style.display = 'none';
    } else if (file.type.startsWith('audio/')) {
      previewAudio.src = url;
      previewAudio.style.display = 'block';
      previewVideo.style.display = 'none';
      previewImage.style.display = 'none';
    } else if (file.type.startsWith('image/') || /\.(png|jpe?g|gif)$/i.test(file.name)) {
      previewImage.src = url;
      previewImage.style.display = 'block';
      previewVideo.style.display = 'none';
      previewAudio.style.display = 'none';
    }
  };

  // timeline / tracks drag & drop
  document.querySelectorAll('.track').forEach(trackEl=>{
    trackEl.addEventListener('dragover', (ev)=>{ ev.preventDefault(); trackEl.classList.add('dragover'); });
    trackEl.addEventListener('dragleave', ()=>trackEl.classList.remove('dragover'));
    trackEl.addEventListener('drop', (ev)=>{
      ev.preventDefault(); trackEl.classList.remove('dragover');
      const id = ev.dataTransfer.getData('text/plain');
      addClipToTrack(id, trackEl.dataset.track);
    });
  });

  function addClipToTrack(fileId, trackName) {
    const file = files.get(fileId);
    if (!file) return;
    const clip = { id: fileId, name: file.name, file };
    tracks[trackName].push(clip);

    const trackEl = document.querySelector(`.track[data-track="${trackName}"]`);
    const clipEl = document.createElement('div');
    clipEl.className = 'clip';
    clipEl.draggable = true;
    clipEl.textContent = file.name.split('.').slice(0,1);
    clipEl.dataset.id = fileId;
    clipEl.addEventListener('dragstart', ev => ev.dataTransfer.setData('text/plain', fileId));
    trackEl.appendChild(clipEl);
  }

  // simple accessors for pipeline
  return {
    onFiles,
    onLoadFFmpeg,
    onAutoYTP,
    onExport,
    addFile,
    files,
    tracks,
  };
}