/** A theme colour (e.g. "var(--color-brand-pink)") as the browser resolves it, for canvas and WebGL drawing. */
export function resolveColor(value: string) {
  const name = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
  return name ? getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#ffffff" : value;
}
