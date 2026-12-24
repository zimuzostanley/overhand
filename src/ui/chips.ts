// Chips, drawn: one for every chip, in stacks of ten. The number beside them is always exact.
const NS = 'http://www.w3.org/2000/svg';
const [WIDE, STEP, BACK, TALL] = [14, 2.2, 8, 10];

/** `across` stacks to a row, and any more in rows behind. A heap that fills them all just looks huge. From the left edge, or centred. */
export function pile(count: number, across: number, rows: number, fresh = 0, from: 'left' | 'centre' = 'centre'): SVGSVGElement {
  const drawn = Math.min(count, across * rows * TALL);
  const stacks = Math.ceil(drawn / TALL);
  const height = TALL * STEP + 7 + (rows - 1) * BACK;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'pile');
  svg.setAttribute('viewBox', `0 0 ${across * WIDE} ${height}`);
  svg.setAttribute('width', String(across * WIDE));
  svg.setAttribute('aria-hidden', 'true');
  // From the back, so the stacks in front cover the ones behind.
  for (let row = Math.ceil(stacks / across) - 1; row >= 0; row--) {
    const here = Math.min(across, stacks - row * across);
    for (let col = 0; col < here; col++) {
      const first = (row * across + col) * TALL;
      const x = from === 'left' ? 6.6 + col * WIDE : (across * WIDE) / 2 + (col - (here - 1) / 2) * WIDE;
      for (let i = 0; i < Math.min(TALL, drawn - first); i++) {
        const chip = document.createElementNS(NS, 'ellipse');
        chip.setAttribute('cx', String(x));
        chip.setAttribute('cy', (height - 3.5 - row * BACK - i * STEP).toFixed(1));
        chip.setAttribute('rx', '6.2');
        chip.setAttribute('ry', '2.8');
        if (first + i >= count - fresh) chip.setAttribute('class', 'new');
        svg.append(chip);
      }
    }
  }
  return svg;
}
