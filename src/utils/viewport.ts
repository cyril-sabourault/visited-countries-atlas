import { useEffect, useState } from 'react';

export const SMALL_VIEWPORT_BREAKPOINT = 640;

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
