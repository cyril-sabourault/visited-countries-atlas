import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  computeViewableMapRect,
  detectDrawerDock,
  type MapPanelOverlay,
  type PanelDock,
  type ScreenRect,
  type ViewableMapRect,
} from '../utils/viewableMap';
import { getViewportSize, useViewportSize } from '../utils/viewport';

interface MapPanelsActions {
  registerPanel: (overlay: MapPanelOverlay) => void;
  unregisterPanel: (id: string) => void;
}

const NOOP_ACTIONS: MapPanelsActions = {
  registerPanel: () => {},
  unregisterPanel: () => {},
};

const EMPTY_PANELS: MapPanelOverlay[] = [];

const MapPanelsStateContext = createContext<readonly MapPanelOverlay[]>(EMPTY_PANELS);
const MapPanelsActionsContext = createContext<MapPanelsActions>(NOOP_ACTIONS);

function rectsEqual(a: ScreenRect, b: ScreenRect): boolean {
  return (
    a.left === b.left &&
    a.top === b.top &&
    a.right === b.right &&
    a.bottom === b.bottom
  );
}

/**
 * Measures the settled viewport layout box of a `position: fixed` element without
 * distortion from CSS entry transform animations (e.g. translateX / scale).
 */
export function measureFixedElementRect(el: HTMLElement | null): ScreenRect | null {
  if (!el) return null;

  const width = el.offsetWidth;
  const height = el.offsetHeight;
  if (width > 0 && height > 0) {
    const parentRect = el.offsetParent ? el.offsetParent.getBoundingClientRect() : null;
    const left = (parentRect ? parentRect.left : 0) + el.offsetLeft;
    const top = (parentRect ? parentRect.top : 0) + el.offsetTop;
    return {
      left: Math.round(left),
      top: Math.round(top),
      right: Math.round(left + width),
      bottom: Math.round(top + height),
    };
  }

  const rect = el.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    return {
      left: Math.round(rect.left),
      top: Math.round(rect.top),
      right: Math.round(rect.right),
      bottom: Math.round(rect.bottom),
    };
  }

  return null;
}

/**
 * Default fallback rect for `.drawer-left` in non-layout test environments (jsdom).
 */
export function getLeftDrawerFallbackRect(): ScreenRect {
  const { width: vw, height: vh } = getViewportSize();
  const w = Math.min(390, Math.max(0, vw - 32));
  return {
    left: 20,
    top: 72,
    right: 20 + w,
    bottom: Math.max(72, vh - 20),
  };
}

export function MapPanelsProvider({ children }: { children: ReactNode }) {
  const [panels, setPanels] = useState<MapPanelOverlay[]>([]);

  const registerPanel = useCallback((overlay: MapPanelOverlay) => {
    setPanels((prev) => {
      const idx = prev.findIndex((item) => item.id === overlay.id);
      if (idx >= 0) {
        const existing = prev[idx];
        if (existing.dock === overlay.dock && rectsEqual(existing.rect, overlay.rect)) {
          return prev;
        }
        const next = prev.slice();
        next[idx] = overlay;
        return next;
      }
      return [...prev, overlay];
    });
  }, []);

  const unregisterPanel = useCallback((id: string) => {
    setPanels((prev) => {
      if (!prev.some((item) => item.id === id)) return prev;
      return prev.filter((item) => item.id !== id);
    });
  }, []);

  const actions = useMemo<MapPanelsActions>(
    () => ({ registerPanel, unregisterPanel }),
    [registerPanel, unregisterPanel],
  );

  return (
    <MapPanelsActionsContext.Provider value={actions}>
      <MapPanelsStateContext.Provider value={panels}>{children}</MapPanelsStateContext.Provider>
    </MapPanelsActionsContext.Provider>
  );
}

export function useMapPanels(): readonly MapPanelOverlay[] {
  return useContext(MapPanelsStateContext);
}

export function useViewableMapRect(): ViewableMapRect {
  const viewport = useViewportSize();
  const panels = useMapPanels();
  return useMemo(() => computeViewableMapRect(viewport, panels), [panels, viewport]);
}

export interface RegisterMapPanelOptions {
  id: string;
  active: boolean;
  ref: RefObject<HTMLElement | null>;
  /** `'auto-drawer'` infers left vs right edge from the live bounding rect. */
  dock: PanelDock | 'auto-drawer';
  getFallbackRect: () => ScreenRect;
  /** String key representing layout-affecting state (position, collapse, selection). */
  layoutKey?: string;
}

export function useRegisterMapPanel({
  id,
  active,
  ref,
  dock,
  getFallbackRect,
  layoutKey = '',
}: RegisterMapPanelOptions) {
  const { registerPanel, unregisterPanel } = useContext(MapPanelsActionsContext);
  const fallbackRef = useRef(getFallbackRect);
  fallbackRef.current = getFallbackRect;

  useLayoutEffect(() => {
    if (!active) {
      unregisterPanel(id);
      return;
    }
    return () => {
      unregisterPanel(id);
    };
  }, [active, id, unregisterPanel]);

  useLayoutEffect(() => {
    if (!active) return;

    const report = () => {
      const el = ref.current;
      const rect = measureFixedElementRect(el) ?? fallbackRef.current();
      const resolvedDock: PanelDock =
        dock === 'auto-drawer' ? detectDrawerDock(rect, getViewportSize().width) : dock;
      registerPanel({ id, dock: resolvedDock, rect });
    };

    report();

    const el = ref.current;
    let observer: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(report);
      observer.observe(el);
    }
    window.addEventListener('resize', report);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', report);
    };
  }, [active, dock, id, layoutKey, ref, registerPanel]);
}
