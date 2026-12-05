/**
 * Maths for the site's playful motion (fly-to-cart, sparkle bursts), kept free of the DOM so it
 * can be tested. Screen coordinates: x to the right, y down, in CSS pixels.
 */

export type Point = { x: number; y: number };

/**
 * Points along a thrown arc from `from` to `to`: a quadratic curve whose top sits `lift` px above
 * the higher end (by default a third of the distance across, at least 80 px), so the picture
 * hops up before dropping into the cart.
 */
export function arcPoints(from: Point, to: Point, steps = 16, lift?: number): Point[] {
  const h = lift ?? Math.max(80, Math.hypot(to.x - from.x, to.y - from.y) / 3);
  const c = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - h };
  const out: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push({ x: u * u * from.x + 2 * u * t * c.x + t * t * to.x, y: u * u * from.y + 2 * u * t * c.y + t * t * to.y });
  }
  return out;
}

/**
 * Where each piece of a burst ends up, relative to its start: `count` pieces spread evenly round a
 * circle (turned by `turn` degrees so two bursts don't look the same), `distance` px out, the
 * odd ones a little shorter for a lively look.
 */
export function burstOffsets(count: number, distance: number, turn = 0): Point[] {
  return Array.from({ length: count }, (_, i) => {
    const a = ((360 / count) * i + turn) * (Math.PI / 180);
    const d = i % 2 ? distance * 0.7 : distance;
    return { x: Math.cos(a) * d, y: Math.sin(a) * d };
  });
}

/** A rectangle scaled to fit a `max` px square, kept centred on its own middle (for the flying picture). */
export function fitSquare(rect: { left: number; top: number; width: number; height: number }, max: number) {
  const size = Math.min(max, rect.width, rect.height);
  return { left: rect.left + (rect.width - size) / 2, top: rect.top + (rect.height - size) / 2, size };
}
