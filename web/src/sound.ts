let audio: AudioContext | null = null;

/** Browsers only allow sound after a tap, so get ready on every tap until it works. */
function unlock(): void {
  try { audio ??= new AudioContext(); void audio.resume(); } catch { /* Alerts still show and vibrate. */ }
}
window.addEventListener('pointerdown', unlock);

function tone(from: number, to: number, after: number, length: number, volume: number, type: OscillatorType): void {
  if (audio?.state !== 'running') return;
  const start = audio.currentTime + after;
  const [wave, level] = [audio.createOscillator(), audio.createGain()];
  wave.type = type;
  wave.frequency.setValueAtTime(from, start);
  wave.frequency.linearRampToValueAtTime(to, start + length);
  level.gain.setValueAtTime(0.0001, start);
  level.gain.exponentialRampToValueAtTime(volume, start + 0.02);
  level.gain.exponentialRampToValueAtTime(0.0001, start + length);
  wave.connect(level).connect(audio.destination);
  wave.start(start);
  wave.stop(start + length + 0.05);
}

export function chime(): void {
  tone(660, 660, 0, 0.35, 0.25, 'sine');
  tone(880, 880, 0.18, 0.35, 0.25, 'sine');
  navigator.vibrate?.([200, 100, 200]);
}

/** One sweep of the SOS alarm. Repeat it until someone responds. */
export function siren(): void {
  tone(620, 1_250, 0, 0.6, 0.7, 'square');
  tone(1_250, 620, 0.6, 0.6, 0.7, 'square');
  navigator.vibrate?.([600, 150, 600]);
}
