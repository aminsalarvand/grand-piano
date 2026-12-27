const N = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
export const name = m => N[m % 12] + (Math.floor(m / 12) - 1);
const midi = s => {
  const x = /^([A-G])([#b]?)([0-8])$/.exec(s);
  if (!x) return null;
  const m = 'C D EF G A B'.indexOf(x[1]) + (x[2] === '#' ? 1 : x[2] === 'b' ? -1 : 0) + 12 * (Number(x[3]) + 1);
  return m >= 21 && m <= 108 ? m : null;
};
// "C4 D4:2 [C4 E4 G4] -"  (:n = beats, - = rest)
export function parseNotes(text, beat = 0.45) {
  let t = 0; const out = [];
  for (const tok of text.match(/\[[^\]]*\](:[\d.]+)?|[^\s,]+/g) || []) {
    const [body, len] = tok.split(':');
    const d = beat * (Number(len) || 1);
    if (body !== '-') {
      const ms = body.replace(/[[\]]/g, '').trim().split(/[\s,]+/).map(midi).filter(Boolean);
      if (!ms.length) continue;
      ms.forEach(m => out.push({ m, t, d }));
    }
    t += d;
  }
  return out;
}
export const LESSONS = {
  'C scale': 'C4 D4 E4 F4 G4 A4 B4 C5',
  'Twinkle': 'C4 C4 G4 G4 A4 A4 G4:2 F4 F4 E4 E4 D4 D4 C4:2',
  'Ode to Joy': 'E4 E4 F4 G4 G4 F4 E4 D4 C4 C4 D4 E4 E4:1.5 D4:0.5 D4:2',
  'Für Elise': 'E5 D#5 E5 D#5 E5 B4 D5 C5 A4:2',
};
export const CHORDS = {
  C: [60,64,67], Dm: [62,65,69], Em: [64,67,71], F: [65,69,72], G: [67,71,74], Am: [69,72,76], G7: [55,59,62,65],
};
