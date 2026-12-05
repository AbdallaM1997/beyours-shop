"use client";

import { arcPoints, burstOffsets, fitSquare, type Point } from "@/lib/motion";

/**
 * Playful one-off effects drawn on a layer above the page with the browser's Web Animations API
 * (no animation library). Every effect is skipped for visitors who ask for reduced motion.
 */

export const CART_BUMP_EVENT = "beyours:cart-bump";

const SPARKLE_COLORS = ["var(--color-brand-pink)", "var(--color-brand-yellow)", "var(--color-brand-lime)", "var(--color-brand-blue)"];
const BOUNCY = "cubic-bezier(0.34, 1.56, 0.64, 1)";

export function reducedMotion() {
  return typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** A fixed, click-through layer for flying pictures and sparkles. */
function layer() {
  let el = document.getElementById("fx-layer");
  if (!el) {
    el = document.createElement("div");
    el.id = "fx-layer";
    el.setAttribute("aria-hidden", "true");
    Object.assign(el.style, { position: "fixed", inset: "0", pointerEvents: "none", zIndex: "80", overflow: "hidden" });
    document.body.appendChild(el);
  }
  return el;
}

function centre(el: Element): Point {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function onScreen(el: Element) {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth;
}

/** A jelly squish, e.g. on the cart button when something lands in it. */
export function bump(el: Element | null | undefined) {
  if (!el || reducedMotion()) return;
  el.animate(
    [
      { transform: "scale(1)" },
      { transform: "scale(1.25, 0.8)", offset: 0.25 },
      { transform: "scale(0.88, 1.12)", offset: 0.5 },
      { transform: "scale(1.06, 0.95)", offset: 0.75 },
      { transform: "scale(1)" },
    ],
    { duration: 520, easing: "ease-out" },
  );
}

/** Little brand-coloured stars and dots flying out from a point or an element's middle. */
export function burst(at: Element | Point | null | undefined, opts: { count?: number; distance?: number } = {}) {
  if (!at || reducedMotion()) return;
  const p = at instanceof Element ? centre(at) : at;
  const count = opts.count ?? 10;
  const fx = layer();
  burstOffsets(count, opts.distance ?? 56, Math.random() * 360).forEach((o, i) => {
    const piece = document.createElement("span");
    const star = i % 3 === 0;
    piece.textContent = star ? "✦" : "";
    Object.assign(piece.style, {
      position: "absolute",
      left: `${p.x}px`,
      top: `${p.y}px`,
      width: star ? "auto" : "9px",
      height: star ? "auto" : "9px",
      marginLeft: star ? "-7px" : "-4.5px",
      marginTop: star ? "-10px" : "-4.5px",
      borderRadius: "9999px",
      border: star ? "0" : "2px solid #000",
      background: star ? "transparent" : SPARKLE_COLORS[i % SPARKLE_COLORS.length],
      color: SPARKLE_COLORS[(i + 1) % SPARKLE_COLORS.length],
      fontSize: "18px",
      lineHeight: "1",
      WebkitTextStroke: "1px #000",
    });
    fx.appendChild(piece);
    piece
      .animate(
        [
          { transform: "translate(0, 0) scale(0.2) rotate(0deg)", opacity: 1 },
          { transform: `translate(${o.x}px, ${o.y}px) scale(1) rotate(${star ? 180 : 0}deg)`, opacity: 1, offset: 0.7 },
          { transform: `translate(${o.x * 1.15}px, ${o.y * 1.15 + 14}px) scale(0.4) rotate(${star ? 260 : 0}deg)`, opacity: 0 },
        ],
        { duration: 650 + (i % 3) * 80, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      )
      .finished.finally(() => piece.remove());
  });
}

/** A "+1" that floats up from a point. */
function plusOne(p: Point) {
  const tag = document.createElement("span");
  tag.textContent = "+1";
  Object.assign(tag.style, {
    position: "absolute",
    left: `${p.x}px`,
    top: `${p.y}px`,
    transform: "translate(-50%, -50%)",
    font: "700 18px var(--font-display)",
    color: "var(--color-brand-pink)",
    WebkitTextStroke: "1px #000",
  });
  layer().appendChild(tag);
  tag
    .animate(
      [
        { transform: "translate(-50%, -50%) scale(0.4)", opacity: 0 },
        { transform: "translate(-50%, -130%) scale(1.2)", opacity: 1, offset: 0.35 },
        { transform: "translate(-50%, -260%) scale(1)", opacity: 0 },
      ],
      { duration: 900, easing: "ease-out" },
    )
    .finished.finally(() => tag.remove());
}

/**
 * When the header's cart button is scrolled away, a little cart sticker pops in at the top
 * corner (the end side, as in the header) to catch the picture, then leaves.
 */
function floatingCart(): { el: HTMLElement; done: () => void } {
  const el = document.createElement("span");
  el.textContent = "🛒";
  const rtl = document.documentElement.dir === "rtl";
  Object.assign(el.style, {
    position: "absolute",
    top: "16px",
    [rtl ? "left" : "right"]: "16px",
    width: "56px",
    height: "56px",
    display: "grid",
    placeItems: "center",
    fontSize: "28px",
    borderRadius: "9999px",
    border: "3px solid #000",
    background: "var(--color-brand-yellow)",
    boxShadow: "4px 4px 0 #000",
  });
  layer().appendChild(el);
  el.animate([{ transform: "scale(0) rotate(-30deg)" }, { transform: "scale(1) rotate(0deg)" }], { duration: 300, easing: BOUNCY });
  return {
    el,
    done: () =>
      void el
        .animate([{ transform: "scale(1)", opacity: 1 }, { transform: "scale(0) rotate(30deg)", opacity: 0 }], { duration: 260, delay: 650, easing: "ease-in", fill: "forwards" })
        .finished.finally(() => el.remove()),
  };
}

/**
 * Throw a picture of the item into the cart: it hops up, spins and shrinks along an arc into the
 * header's cart button, which squishes, sparkles and shows "+1". `from` is the element the
 * picture starts on; `image` (a URL) is drawn instead of a copy of that element.
 */
export async function flyToCart(from: Element | null | undefined, image?: string) {
  const target = document.querySelector("[data-cart-target]");
  const announce = () => window.dispatchEvent(new Event(CART_BUMP_EVENT));
  if (!from || reducedMotion()) return announce();

  const catcher = target && onScreen(target) ? null : floatingCart();
  const goal = catcher?.el ?? target;
  if (!goal) return announce();

  const box = fitSquare(from.getBoundingClientRect(), 220);
  let ghost: HTMLElement;
  if (image) {
    ghost = document.createElement("img");
    (ghost as HTMLImageElement).src = image;
    (ghost as HTMLImageElement).alt = "";
    ghost.style.objectFit = "cover";
  } else {
    ghost = from.cloneNode(true) as HTMLElement;
    ghost.removeAttribute("id");
    ghost.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
  }
  Object.assign(ghost.style, {
    position: "absolute",
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.size}px`,
    height: `${box.size}px`,
    margin: "0",
    borderRadius: "24px",
    border: "3px solid #000",
    overflow: "hidden",
    boxShadow: "6px 6px 0 #000",
    background: "var(--color-mist)",
    willChange: "transform",
  });
  layer().appendChild(ghost);

  const start = { x: box.left + box.size / 2, y: box.top + box.size / 2 };
  const end = centre(goal);
  const path = arcPoints(start, end, 14);
  const finalScale = Math.max(0.12, 34 / box.size);
  const frames: Keyframe[] = path.map((pt, i) => {
    const t = i / (path.length - 1);
    // A little squash at take-off, then shrink and spin into the cart.
    const scale = t < 0.15 ? 1 - t * 0.6 + Math.sin((t / 0.15) * Math.PI) * 0.08 : 1 - (1 - finalScale) * ((t - 0.15) / 0.85) ** 0.8;
    return { transform: `translate(${pt.x - start.x}px, ${pt.y - start.y}px) rotate(${t * 380}deg) scale(${scale})`, borderRadius: `${24 + t * 80}px` };
  });
  try {
    await ghost.animate(frames, { duration: 780, easing: "cubic-bezier(0.45, 0, 0.6, 1)" }).finished;
  } catch {
    // Cancelled (page left): nothing to finish.
  } finally {
    ghost.remove();
  }
  bump(goal);
  burst(end, { count: 8, distance: 44 });
  plusOne({ x: end.x, y: end.y - 20 });
  announce();
  catcher?.done();
}
