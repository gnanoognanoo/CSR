import { useEffect, useState, type ReactNode } from 'react';

interface ClientOnlyProps {
  children: ReactNode;
  fallback?: ReactNode;
  /**
   * Defer mounting heavy client islands (e.g. WebGL / Three.js) until the browser
   * finishes root hydration and paints the pre-rendered shell.
   */
  defer?: boolean;
}

export function ClientOnly({ children, fallback = null, defer = false }: ClientOnlyProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (!defer) {
      setMounted(true);
      return;
    }

    let cancelled = false;
    const enable = () => {
      if (!cancelled) setMounted(true);
    };

    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      const id = window.requestIdleCallback(enable, { timeout: 120 });
      return () => {
        cancelled = true;
        window.cancelIdleCallback(id);
      };
    }

    const timer = setTimeout(enable, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [defer]);

  return mounted ? <>{children}</> : <>{fallback}</>;
}
