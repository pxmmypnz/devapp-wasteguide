/* Feedback sounds for the bin check, made in the browser (no audio files). The audio context is created on the
   shutter tap (unlockSound), because browsers only let sound start after a user gesture. */
let ctx = null;

export function unlockSound() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx ??= new AC();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
}

function tone(freq, start, dur, type, gain) {
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = type; osc.frequency.value = freq;
  g.gain.setValueAtTime(gain, ctx.currentTime + start);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(ctx.currentTime + start);
  osc.stop(ctx.currentTime + start + dur + 0.05);
}

/* Right bin: a short bright bell (a ding). */
export function playDing() {
  if (!ctx || ctx.state !== 'running') return;
  tone(1318.5, 0, 0.9, 'sine', 0.35);   // E6
  tone(2637, 0, 0.6, 'sine', 0.12);     // overtone for the bell sparkle
}

/* Wrong bin: two low, falling buzzes. */
export function playWrong() {
  if (!ctx || ctx.state !== 'running') return;
  tone(196, 0, 0.22, 'square', 0.1);    // G3
  tone(146.8, 0.24, 0.4, 'square', 0.1); // D3
}

/* A redemption went through: a short rising chime (C5, E5, G5, C6). */
export function playSuccess() {
  if (!ctx || ctx.state !== 'running') return;
  tone(523.25, 0, 0.25, 'sine', 0.22);     // C5
  tone(659.25, 0.12, 0.25, 'sine', 0.22);  // E5
  tone(783.99, 0.24, 0.3, 'sine', 0.22);   // G5
  tone(1046.5, 0.36, 0.6, 'sine', 0.18);   // C6
}
