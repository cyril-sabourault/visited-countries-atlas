import { useEffect, useState } from 'react';

export const SMALL_VIEWPORT_BREAKPOINT = 640;

export interface ViewportSize {
  width: number;
  height: number;
}

export function getViewportSize(): ViewportSize {
  if (typeof window === 'undefined') {
    return { width: 1024, height: 768 };
  }
  return {
    width: window.innerWidth > 0 ? window.innerWidth : 1024,
    height: window.innerHeight > 0 ? window.innerHeight : 768,
  };
}

export function isSmallViewportWidth(width?: number): boolean {
  const w =
    width !== undefined
      ? width
      : typeof window !== 'undefined'
        ? window.innerWidth
        : 1024;
  return w < SMALL_VIEWPORT_BREAKPOINT;
}

export function useIsSmallViewport(): boolean {
  const [isSmall, setIsSmall] = useState<boolean>(() => isSmallViewportWidth());

  useEffect(() => {
    const update = () => setIsSmall(isSmallViewportWidth());
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  return isSmall;
}

export function useViewportSize(): ViewportSize {
  const [size, setSize] = useState<ViewportSize>(() => getViewportSize());

  useEffect(() => {
    const update = () => {
      const next = getViewportSize();
      setSize((prev) =>
        prev.width === next.width && prev.height === next.height ? prev : next,
      );
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  return size;
}
