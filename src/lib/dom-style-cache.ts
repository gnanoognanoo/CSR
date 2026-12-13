/**
 * Dirty-checked DOM style / CSS-variable / dataset writer for 60fps Orbit loops.
 * Prevents redundant style recalculations and layout reflows when projected
 * hit-target coordinates or sizes have not changed beyond sub-pixel noise.
 */

type ElementCache = Record<string, string>;
const cache = new WeakMap<HTMLElement, ElementCache>();

function getCache(el: HTMLElement): ElementCache {
  let entry = cache.get(el);
  if (!entry) {
    entry = Object.create(null) as ElementCache;
    cache.set(el, entry);
  }
  return entry;
}

export function setStyleIfChanged(
  el: HTMLElement,
  prop: 'transform' | 'width' | 'height' | 'zIndex',
  value: string,
): void {
  const entry = getCache(el);
  if (entry[prop] === value) return;
  entry[prop] = value;
  el.style[prop] = value;
}

export function setCssVarIfChanged(el: HTMLElement, name: string, value: string): void {
  const entry = getCache(el);
  if (entry[name] === value) return;
  entry[name] = value;
  el.style.setProperty(name, value);
}

export function setDataIfChanged(el: HTMLElement, key: string, value: string): void {
  const cacheKey = `data:${key}`;
  const entry = getCache(el);
  if (entry[cacheKey] === value) return;
  entry[cacheKey] = value;
  el.dataset[key] = value;
}

export const roundHalf = (n: number): number => Math.round(n * 2) / 2;
export const round3 = (n: number): number => Math.round(n * 1000) / 1000;
