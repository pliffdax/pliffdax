// The glow-in-the-dark constellation under the cards: "pliffdax" as a star chart.
// Each letter is drawn on its own grid (ascender 0, x-height 72, baseline 170,
// descender 232), then the word is laid out and scaled to 1000 units wide.
type Letter = { w: number; stars: [number, number][]; lines: [number, number][] };

const F: Letter = {
  w: 60,
  stars: [[56, 9], [24, 20], [15, 78], [17, 171], [-10, 82], [46, 73]],
  lines: [[0, 1], [1, 2], [2, 3], [4, 2], [2, 5]],
};

const WORD: Letter[] = [
  { w: 74, stars: [[2, 232], [0, 160], [3, 74], [46, 68], [75, 117], [43, 172]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 1]] }, // p
  { w: 8, stars: [[3, 2], [0, 90], [7, 170]], lines: [[0, 1], [1, 2]] }, // l
  { w: 6, stars: [[4, 28], [0, 76], [4, 169]], lines: [[1, 2]] }, // i
  F,
  F,
  { w: 74, stars: [[73, 0], [70, 82], [74, 170], [29, 68], [0, 121], [30, 173]], lines: [[0, 1], [1, 2], [1, 3], [3, 4], [4, 5], [5, 2]] }, // d
  { w: 70, stars: [[66, 74], [70, 170], [26, 69], [0, 122], [29, 172]], lines: [[0, 1], [0, 2], [2, 3], [3, 4], [4, 1]] }, // a
  { w: 72, stars: [[2, 72], [70, 170], [71, 69], [36, 119], [0, 172]], lines: [[0, 3], [3, 1], [2, 3], [3, 4]] }, // x
];
const GAP = 42;

const raw = { stars: [] as [number, number][], lines: [] as [number, number][] };
let cursor = 0;
for (const { w, stars, lines } of WORD) {
  const base = raw.stars.length;
  raw.stars.push(...stars.map(([x, y]): [number, number] => [x + cursor, y]));
  raw.lines.push(...lines.map(([a, b]): [number, number] => [a + base, b + base]));
  cursor += w + GAP;
}
const k = 1000 / (cursor - GAP);

const round = (n: number) => Math.round(n * 10) / 10;
export const skyHeight = round(232 * k);
export const stars = raw.stars.map(([x, y], i) => ({
  x: round(x * k),
  y: round(y * k),
  // stickers never go on straight or all the same size
  turn: (i * 47) % 72,
  size: 11 + ((i * 7) % 5),
}));
export const lines = raw.lines.map(([a, b]) => {
  const p = stars[a], q = stars[b];
  return { a, b, length: round(Math.hypot(q.x - p.x, q.y - p.y)), angle: round((Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI) };
});
