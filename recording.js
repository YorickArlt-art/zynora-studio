import {prepareMp3} from './music-audio.js?v=20261107-music1';

// The sampler sends its recordings here even when community publishing is disabled.
export function initRecording({getUser, requestLogin}) {
  const dialog = document.createElement('dialog');
  dialog.id = 'music-save-dialog';
  dialog.innerHTML = `
    <form method="dialog"><button class="dialog-close" aria-label="Schließen">×</button></form>
    <h2>Deine Aufnahme</h2>
    <p role="status"></p>
    <audio controls hidden></audio>
    <a class="button primary" download hidden>Aufnahme als MP3 speichern</a>`;
  document.body.append(dialog);
  const preview = dialog.querySelector('audio');
  const save = dialog.querySelector('a');
  const status = dialog.querySelector('p');
  let task, savedURL, owner;

  function clearDownload() {
    if (savedURL) URL.revokeObjectURL(savedURL);
    savedURL = null;
    save.removeAttribute('href');
    document.querySelector('#ht-recording-download')?.remove();
  }
  dialog.onclose = () => {
    task?.abort();
    preview.pause();
  };
  window.addEventListener('zynora-auth-change', () => {
    if (owner && owner !== getUser()?.id) {
      dialog.close();
      clearDownload();
      preview.removeAttribute('src');
      preview.load();
    }
  });
  save.onclick = () => {
    dialog.close();
    window.dispatchEvent(new CustomEvent('zynora-recording-saved', {
      detail:{mode:'mp3', url:save.href, filename:save.download}
    }));
  };
  window.addEventListener('zynora-recording-ready', async ({detail}) => {
    detail.handled = true;
    task?.abort();
    preview.hidden = save.hidden = true;
    if (!detail.saveChoice) {
      status.textContent = 'Veröffentlichen ist zurzeit nicht verfügbar.';
      dialog.showModal();
      return;
    }
    owner = getUser()?.id;
    if (!owner) return requestLogin();
    status.textContent = 'Deine Aufnahme wird als MP3 vorbereitet …';
    dialog.showModal();
    task = new AbortController();
    const {signal} = task;
    try {
      const {blob} = await prepareMp3(detail.file, undefined, signal);
      if (signal.aborted || !dialog.open || owner !== getUser()?.id) return;
      clearDownload();
      savedURL = URL.createObjectURL(blob);
      preview.src = save.href = savedURL;
      save.download = detail.file.name.replace(/\.[^.]+$/, '').replace(/[^a-z0-9äöüß_-]+/gi,'-').slice(0,80) + '.mp3';
      preview.hidden = save.hidden = false;
      status.textContent = 'Deine Aufnahme ist im Projekt gespeichert.';
    } catch (e) {
      if (!signal.aborted) status.textContent = e.message;
    }
  });
}
