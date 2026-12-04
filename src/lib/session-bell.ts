let audio: AudioContext | null = null;
/** Only called from a learner gesture; never try to bypass browser autoplay policy. */
export function enableSessionAudio(): void {
  if (typeof AudioContext === 'undefined') return;
  audio ??= new AudioContext();
  void audio.resume().catch(() => undefined);
}
export function ringSessionBell(): boolean {
  if (!audio || audio.state !== 'running') return false;
  const now = audio.currentTime;
  for (const [frequency, level] of [[660, 0.055], [990, 0.025]]) {
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = 'sine'; oscillator.frequency.value = frequency ?? 660;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(level ?? 0.05, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
    oscillator.connect(gain); gain.connect(audio.destination);
    oscillator.start(now); oscillator.stop(now + 1.15);
  }
  return true;
}