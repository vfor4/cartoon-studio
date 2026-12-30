// Cuts a character out of a picture with a plain background: removes the background, finds the
// character, and finds its feet. Only numbers in, numbers out, so that it can be tested.

export interface Pixels { width: number; height: number; data: Uint8ClampedArray }
export interface Cut {
  /** Where the character is. The pixels of the input are changed: the background is now transparent. */
  box: { x: number; y: number; w: number; h: number };
  /** Pixels from the left side of the box. */
  feet: number;
  /** Things the user should know. The picture can be used. */
  notes: string[];
}

const SOLID = 128;

export function cutOut(img: Pixels): Cut | { problem: string } {
  const { width: W, height: H, data: d } = img, N = W * H;
  const notes: string[] = [];

  // The colour of the background is the most usual colour of the border.
  const border: number[] = [];
  const edge = Math.max(1, Math.round(Math.min(W, H) * 0.012));
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2)
    if (x < edge || y < edge || x >= W - edge || y >= H - edge) border.push(y * W + x);
  const empty = border.filter((i) => d[i * 4 + 3] < 16).length / border.length;

  if (empty < 0.4) {
    const middle = (c: number) => border.map((i) => d[i * 4 + c]).sort((a, b) => a - b)[border.length >> 1];
    const B = [middle(0), middle(1), middle(2)];
    const far = (i: number) => Math.hypot(d[i * 4] - B[0], d[i * 4 + 1] - B[1], d[i * 4 + 2] - B[2]);
    if (border.filter((i) => far(i) < 60).length / border.length < 0.6)
      return { problem: 'The background is not one plain colour. Make the picture again with a "plain solid green background".' };

    const green = B[1] - Math.max(B[0], B[2]) > 60;
    const vivid = green || Math.max(...B) - Math.min(...B) > 120; // blue or pink, for a character with green clothes
    const BB = B[0] * B[0] + B[1] * B[1] + B[2] * B[2];
    // How much of each pixel is character: 0 = background, 1 = character.
    const a = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      if (vivid) {
        // darker green (a shadow on the floor) is also background
        const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
        const k = Math.min(1.15, Math.max(0, (r * B[0] + g * B[1] + b * B[2]) / BB));
        const rest = Math.hypot(r - k * B[0], g - k * B[1], b - k * B[2]);
        a[i] = Math.min(1, Math.max(0, (rest - 42) / 70, (0.82 - k) / 0.62));
      } else a[i] = Math.min(1, Math.max(0, (far(i) - 22) / 50));
      a[i] *= d[i * 4 + 3] / 255;
    }
    // Is it background? With a strong colour: anywhere. With another colour: only what touches the border,
    // because white eyes on a white background are not background.
    const back = new Uint8Array(N);
    const stack: number[] = [];
    const visit = (i: number) => { if (!back[i] && a[i] < 0.5) { back[i] = 1; stack.push(i); } };
    for (let x = 0; x < W; x++) { visit(x); visit(N - W + x); }
    for (let y = 0; y < H; y++) { visit(y * W); visit(y * W + W - 1); }
    if (vivid) for (let i = 0; i < N; i++) if (a[i] < 0.08) visit(i);
    while (stack.length) {
      const i = stack.pop()!, x = i % W;
      if (x > 0) visit(i - 1);
      if (x < W - 1) visit(i + 1);
      if (i >= W) visit(i - W);
      if (i < N - W) visit(i + W);
    }
    // The soft edge is only 2 pixels wide. Everything else is fully there, or not at all.
    const near = (i: number, value: 0 | 1, r: number) => {
      const x = i % W, y = (i / W) | 0;
      for (let v = Math.max(0, y - r); v <= Math.min(H - 1, y + r); v++)
        for (let u = Math.max(0, x - r); u <= Math.min(W - 1, x + r); u++) if (back[v * W + u] === value) return true;
      return false;
    };
    for (let i = 0; i < N; i++) {
      const j = i * 4;
      if (back[i]) {
        if (a[i] < 0.06 || !near(i, 0, 1)) { d[j + 3] = 0; continue; }
      } else if (a[i] > 0.97 || !near(i, 1, 2)) {
        if (green) d[j + 1] = near(i, 1, 3) ? Math.min(d[j + 1], Math.max(d[j], d[j + 2]) + 12) : d[j + 1];
        continue;
      }
      // take the background colour out of the edge pixel
      const k = Math.max(a[i], 0.05);
      for (let c = 0; c < 3; c++) d[j + c] = (d[j + c] - (1 - k) * B[c]) / k;
      if (green) d[j + 1] = Math.min(d[j + 1], Math.max(d[j], d[j + 2]));
      d[j + 3] = 255 * a[i];
    }
    if (!vivid) notes.push('The background was removed, but green works better: with this colour, small places between the arms and the body can stay.');
  }

  // The character is the biggest thing in the picture. Small loose things near it (a tear, a hat) belong to it.
  const label = new Int32Array(N);
  const parts: { n: number; x0: number; y0: number; x1: number; y1: number }[] = [];
  for (let s = 0; s < N; s++) {
    if (label[s] || d[s * 4 + 3] < SOLID) continue;
    const id = parts.length + 1, part = { n: 0, x0: W, y0: H, x1: 0, y1: 0 }, stack = [s];
    label[s] = id;
    while (stack.length) {
      const i = stack.pop()!, x = i % W, y = (i / W) | 0;
      part.n++;
      part.x0 = Math.min(part.x0, x); part.x1 = Math.max(part.x1, x); part.y0 = Math.min(part.y0, y); part.y1 = Math.max(part.y1, y);
      for (const [ok, j] of [[x > 0, i - 1], [x < W - 1, i + 1], [y > 0, i - W], [y < H - 1, i + W]] as [boolean, number][])
        if (ok && !label[j] && d[j * 4 + 3] >= SOLID) { label[j] = id; stack.push(j); }
    }
    parts.push(part);
  }
  const main = parts.reduce((m, p) => (p.n > m.n ? p : m), { n: 0, x0: 0, y0: 0, x1: 0, y1: 0 });
  if (main.n < N * 0.004) return { problem: 'There is no character in this picture.' };
  const others = parts.filter((p) => p !== main && p.n > main.n * 0.3 && p.y1 - p.y0 > (main.y1 - main.y0) * 0.5);
  if (others.length) return { problem: `There are ${others.length + 1} characters in this picture. Use one picture for each action, with the character once.` };
  const reach = (main.y1 - main.y0) * 0.06;
  const keep = parts.map((p) => p === main || (p.n > main.n * 0.0004
    && p.x0 < main.x1 + reach && p.x1 > main.x0 - reach && p.y0 < main.y1 + reach && p.y1 > main.y0 - reach));
  if (parts.some((p, i) => !keep[i] && p.n > main.n * 0.002)) notes.push('Something far from the character (text or a mark) was left out.');
  const box = { x0: W, y0: H, x1: 0, y1: 0 };
  parts.forEach((p, i) => { if (keep[i]) { box.x0 = Math.min(box.x0, p.x0); box.y0 = Math.min(box.y0, p.y0); box.x1 = Math.max(box.x1, p.x1); box.y1 = Math.max(box.y1, p.y1); } });
  // loose things that do not belong to it, and their soft edges
  for (let i = 0; i < N; i++) {
    if (label[i] ? keep[label[i] - 1] : d[i * 4 + 3] === 0) continue;
    if (label[i]) { d[i * 4 + 3] = 0; continue; }
    const x = i % W, y = (i / W) | 0;
    let mine = false;
    for (let v = Math.max(0, y - 2); v <= Math.min(H - 1, y + 2) && !mine; v++)
      for (let u = Math.max(0, x - 2); u <= Math.min(W - 1, x + 2); u++) { const l = label[v * W + u]; if (l && keep[l - 1]) { mine = true; break; } }
    if (!mine) d[i * 4 + 3] = 0;
  }
  if (main.x0 < 2 || main.y0 < 2 || main.x1 > W - 3 || main.y1 > H - 3)
    notes.push('The character touches the edge of the picture, so a part of it may be cut off.');

  // The feet are the middle of the lowest part.
  let x0 = W, x1 = 0;
  for (let y = Math.round(box.y1 - (box.y1 - box.y0) * 0.09); y <= box.y1; y++)
    for (let x = box.x0; x <= box.x1; x++) if (d[(y * W + x) * 4 + 3] >= SOLID) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  return { box: { x: box.x0, y: box.y0, w: box.x1 - box.x0 + 1, h: box.y1 - box.y0 + 1 }, feet: (x0 + x1) / 2 - box.x0, notes };
}

/** The middle of the whole body: for a run or a jump, where one foot is far in front. */
export function middleOf(img: Pixels, box: Cut['box']): number {
  let sum = 0, n = 0;
  for (let y = box.y; y < box.y + box.h; y += 2) for (let x = box.x; x < box.x + box.w; x += 2)
    if (img.data[(y * img.width + x) * 4 + 3] >= SOLID) { sum += x; n++; }
  return n ? sum / n - box.x : box.w / 2;
}
