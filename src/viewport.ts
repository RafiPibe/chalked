/**
 * Phones play in landscape. Held upright (or with rotation locked) the page itself is turned a quarter, so there is one layout to keep.
 * index.css reads the data attributes and sizes set here; `phone:` in Tailwind is [data-phone].
 */
export const touch = window.matchMedia('(pointer: coarse)').matches;
/** "Click" or "Tap", for hints. */
export const TAP = touch ? 'Tap' : 'Click';

let sideways = false;

export function fitViewport() {
  const { innerWidth: vw, innerHeight: vh } = window;
  sideways = touch && vh > vw && vw <= 900;
  const [w, h] = sideways ? [vh, vw] : [vw, vh];
  const el = document.documentElement;
  el.toggleAttribute('data-touch', touch);
  el.toggleAttribute('data-sideways', sideways);
  el.toggleAttribute('data-phone', h <= 520);
  el.style.setProperty('--app-w', `${w}px`);
  el.style.setProperty('--app-h', `${h}px`);
  el.style.setProperty('--fit-shop', `${h <= 520 ? Math.min(1, w / 900, h / 531) : Math.min(1, h / 760)}`); // the fullest shop needs 900 x 531 to fit without scrolling, and 760 high in its roomier desktop form
  el.style.setProperty('--fit', `${Math.min(1, h / 520)}`);
}

/** A step on the screen, as the page sees it. */
export const pageStep = (dx: number, dy: number) => (sideways ? { x: dy, y: -dx } : { x: dx, y: dy });

/** Where an element is inside another, as the page sees it. */
export function rectIn(root: Element, el: Element) {
  const r = el.getBoundingClientRect();
  const { x, y } = pointIn(root, { clientX: sideways ? r.right : r.left, clientY: r.top });
  return sideways ? { x, y, w: r.height, h: r.width } : { x, y, w: r.width, h: r.height };
}

/** Where a pointer is inside an element, from its top left corner as the page sees it. */
export function pointIn(el: Element, e: { clientX: number; clientY: number }) {
  const r = el.getBoundingClientRect();
  return sideways ? { x: e.clientY - r.top, y: r.right - e.clientX, w: r.height, h: r.width } : { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
}
