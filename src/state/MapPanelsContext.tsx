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
const DockedMapPanelsContext = createContext<readonly MapPanelOverlay[]>(EMPTY_PANELS);
const MapPanelsActionsContext = createContext<MapPanelsActions>(NOOP_ACTIONS);

function panelsListEqual(a: readonly MapPanelOverlay[], b: readonly MapPanelOverlay[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].id !== b[i].id || a[i].dock !== b[i].dock || !rectsEqual(a[i].rect, b[i].rect)) {
      return false;
    }
  }
  return true;
}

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
  if (vw < 640) {
    return {
      left: 12,
      top: 66,
      right: Math.max(12, vw - 12),
      bottom: Math.max(66, vh - 12),
    };
  }
  const w = Math.min(390, Math.max(0, vw - 32));
  return {
    left: 20,
    top: 72,
    right: 20 + w,
    bottom: Math.max(72, vh - 20),
  };
}

/**
 * Default fallback rect for `.drawer-right` in non-layout test environments (jsdom).
 */
export function getRightDrawerFallbackRect(): ScreenRect {
  const { width: vw, height: vh } = getViewportSize();
  if (vw < 640) {
    return {
      left: 12,
      top: 66,
      right: Math.max(12, vw - 12),
      bottom: Math.max(66, vh - 12),
    };
  }
  const w = Math.min(390, Math.max(0, vw - 32));
  return {
    left: Math.max(0, vw - 20 - w),
    top: 72,
    right: Math.max(0, vw - 20),
    bottom: Math.max(72, vh - 20),
  };
}

export function MapPanelsProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{
    all: MapPanelOverlay[];
    docked: MapPanelOverlay[];
  }>({ all: EMPTY_PANELS, docked: EMPTY_PANELS });

  const registerPanel = useCallback((overlay: MapPanelOverlay) => {
    setState((prev) => {
      const idx = prev.all.findIndex((item) => item.id === overlay.id);
      let nextAll: MapPanelOverlay[];
      if (idx >= 0) {
        const existing = prev.all[idx];
        if (existing.dock === overlay.dock && rectsEqual(existing.rect, overlay.rect)) {
          return prev;
        }
        nextAll = prev.all.slice();
        nextAll[idx] = overlay;
      } else {
        nextAll = [...prev.all, overlay];
      }
      const candidateDocked = nextAll.filter((item) => item.dock !== 'floating');
      const nextDocked = panelsListEqual(prev.docked, candidateDocked)
        ? prev.docked
        : candidateDocked;
      return { all: nextAll, docked: nextDocked };
    });
  }, []);

  const unregisterPanel = useCallback((id: string) => {
    setState((prev) => {
      if (!prev.all.some((item) => item.id === id)) return prev;
      const nextAll = prev.all.filter((item) => item.id !== id);
      const candidateDocked = nextAll.filter((item) => item.dock !== 'floating');
      const nextDocked = panelsListEqual(prev.docked, candidateDocked)
        ? prev.docked
        : candidateDocked;
      return { all: nextAll, docked: nextDocked };
    });
  }, []);

  const actions = useMemo<MapPanelsActions>(
    () => ({ registerPanel, unregisterPanel }),
    [registerPanel, unregisterPanel],
  );

  return (
    <MapPanelsActionsContext.Provider value={actions}>
      <DockedMapPanelsContext.Provider value={state.docked}>
        <MapPanelsStateContext.Provider value={state.all}>{children}</MapPanelsStateContext.Provider>
      </DockedMapPanelsContext.Provider>
    </MapPanelsActionsContext.Provider>
  );
}

export function useMapPanels(): readonly MapPanelOverlay[] {
  return useContext(MapPanelsStateContext);
}

export function useDockedMapPanels(): readonly MapPanelOverlay[] {
  return useContext(DockedMapPanelsContext);
}

export function useViewableMapRect(excludePanelId?: string): ViewableMapRect {
  const viewport = useViewportSize();
  const dockedPanels = useDockedMapPanels();
  return useMemo(() => {
    const relevant = excludePanelId
      ? dockedPanels.filter((panel) => panel.id !== excludePanelId)
      : dockedPanels;
    return computeViewableMapRect(viewport, relevant);
  }, [dockedPanels, excludePanelId, viewport]);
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
  /** Horizontal pixel offset applied to the resting layout rect (e.g. CSS translate shift). */
  rectOffsetX?: number;
}

export function useRegisterMapPanel({
  id,
  active,
  ref,
  dock,
  getFallbackRect,
  layoutKey = '',
  rectOffsetX = 0,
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
      const baseRect = measureFixedElementRect(el) ?? fallbackRef.current();
      const rect: ScreenRect =
        rectOffsetX !== 0
          ? {
              left: baseRect.left + rectOffsetX,
              top: baseRect.top,
              right: baseRect.right + rectOffsetX,
              bottom: baseRect.bottom,
            }
          : baseRect;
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
  }, [active, dock, id, layoutKey, rectOffsetX, ref, registerPanel]);
}
