import { useEffect, useState } from 'react';

/**
 * SSR- and hydration-safe media query hook.
 * Always initializes to `initialValue` (default `false`) on both the server and the
 * first client render so React 19 `hydrateRoot` never mismatches on mobile or
 * reduced-motion viewports, then syncs inside `useEffect`.
 */
export function useMedia(query: string, initialValue = false): boolean {
  const [matches, setMatches] = useState(initialValue);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);

  return matches;
}
