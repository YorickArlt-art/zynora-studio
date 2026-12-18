let context, iosAudio;
const apple = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);

// Unlock the same playback route as the full sampler in a trusted gesture.
export async function unlock() {
  if (apple) {
    let playback = false;
    try {
      navigator.audioSession.type = 'playback';
      playback = navigator.audioSession.type === 'playback';
    } catch {}
    if (!playback) {
      iosAudio ??= new Audio('assets/audio/ios-silence.mp3');
      iosAudio.loop = true;
      iosAudio.playsInline = true;
      iosAudio.play().catch(() => {});
    }
  }
  const Context = window.AudioContext || window.webkitAudioContext;
  context ??= new Context({latencyHint: 'interactive'});
  if (context.state !== 'running') await context.resume();
  return context;
}

export function releaseRoute() {
  iosAudio?.pause();
}
