import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useAtlas } from '../state/AtlasContext';
import {
  useDockedMapPanels,
  useRegisterMapPanel,
  useViewableMapRect,
} from '../state/MapPanelsContext';
import {
  clampPanelPosition,
  computePopoverPosition,
  PANEL_TOP_SAFE,
  type PopoverCoordinates,
} from '../utils/popoverPosition';
import type { PanelDock } from '../utils/viewableMap';
import { getViewportSize, useIsSmallViewport, useViewportSize } from '../utils/viewport';
import { CountryPanelContent, type PanelDragHandlers } from './CountryPanelContent';

function clampToViewport(
  left: number,
  top: number,
  width: number,
  height: number,
  margin = 8,
): { left: number; top: number } {
  return clampPanelPosition(
    left,
    top,
    width,
    height,
    window.innerWidth,
    window.innerHeight,
    margin,
    PANEL_TOP_SAFE,
  );
}

export function CountryPanelContainer() {
  const {
    selectedCountries,
    panelOpen,
    settingsOpen,
    preferences,
    anchorBounds,
    panelDirty,
    popoverDismissRequest,
    setMobilePanelHeight,
    setPanelDirty,
    setPanelMode,
    setPanelCollapsed,
    closeCountryPanel,
  } = useAtlas();
  const isSmallViewport = useIsSmallViewport();
  const viewport = useViewportSize();
  const dockedPanels = useDockedMapPanels();
  const viewableMapForPopover = useViewableMapRect('country-panel');
  const headingId = useId();
  const containerRef = useRef<HTMLElement | null>(null);

  const [dirtyPromptVisible, setDirtyPromptVisible] = useState(false);
  const [popoverCoords, setPopoverCoords] = useState<PopoverCoordinates | null>(null);
  const [dragPosition, setDragPosition] = useState<{ left: number; top: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragAnnouncement, setDragAnnouncement] = useState('');

  const dragSessionRef = useRef<{
    pointerId: number;
    offsetX: number;
    offsetY: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const announcementTimerRef = useRef<number | null>(null);

  const isVisible = panelOpen && selectedCountries.length > 0;
  const effectivePanelMode = isSmallViewport ? 'side-panel' : preferences.panelMode;
  const isPopover = effectivePanelMode === 'popover';
  const isDraggable = isPopover && !isSmallViewport;
  const isCollapsible = isPopover || isSmallViewport;
  const isCollapsed = isCollapsible && Boolean(preferences.panelCollapsed);
  const selectionKey = selectedCountries.map((c) => c.code).join(',');

  // Reset manual drag position when switching country, closing, or switching mode
  // (collapsed state is intentionally persisted until the user clicks the chevron)
  useEffect(() => {
    setDragPosition(null);
    setIsDragging(false);
    dragSessionRef.current = null;
  }, [isVisible, effectivePanelMode, isSmallViewport, selectionKey]);

  // Measure live mobile bottom-sheet height so the 2D map & 3D globe glide dynamically above it
  useLayoutEffect(() => {
    if (!isVisible || !isSmallViewport) {
      setMobilePanelHeight(0);
      return;
    }

    const el = containerRef.current;
    const reportHeight = () => {
      const measured = el ? el.getBoundingClientRect().height : 0;
      if (measured > 0) {
        setMobilePanelHeight(Math.round(measured + 12));
      } else {
        // Fallback for non-layout test environments (jsdom)
        setMobilePanelHeight(isCollapsed ? 76 : Math.round((window.innerHeight || 800) * 0.46));
      }
    };

    reportHeight();

    let observer: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(reportHeight);
      observer.observe(el);
    }
    window.addEventListener('resize', reportHeight);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', reportHeight);
    };
  }, [isCollapsed, isSmallViewport, isVisible, selectionKey, setMobilePanelHeight]);

  useEffect(() => {
    return () => {
      if (announcementTimerRef.current !== null) {
        window.clearTimeout(announcementTimerRef.current);
      }
    };
  }, []);

  const announceMove = useCallback((message: string) => {
    setDragAnnouncement(message);
    if (announcementTimerRef.current !== null) {
      window.clearTimeout(announcementTimerRef.current);
    }
    announcementTimerRef.current = window.setTimeout(() => {
      setDragAnnouncement('');
      announcementTimerRef.current = null;
    }, 1000);
  }, []);

  const movePanelTo = useCallback((left: number, top: number) => {
    const el = containerRef.current;
    const width = el && el.offsetWidth > 0 ? el.offsetWidth : 390;
    const height = el && el.offsetHeight > 0 ? el.offsetHeight : 420;
    setDragPosition(clampToViewport(left, top, width, height));
  }, []);

  // Re-clamp dragged panel on viewport resize
  useEffect(() => {
    if (!dragPosition || !isVisible) return;
    const onResize = () => {
      const el = containerRef.current;
      if (!el) return;
      setDragPosition((prev) =>
        prev
          ? clampToViewport(
              prev.left,
              prev.top,
              el.offsetWidth || 390,
              el.offsetHeight || 420,
            )
          : null,
      );
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [dragPosition, isVisible]);

  // Document-level pointer drag listeners
  useEffect(() => {
    const onWindowPointerMove = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session || e.pointerId !== session.pointerId) return;
      if (!session.moved && Math.hypot(e.clientX - session.startX, e.clientY - session.startY) < 3) {
        return;
      }
      session.moved = true;
      setIsDragging(true);
      movePanelTo(e.clientX - session.offsetX, e.clientY - session.offsetY);
    };

    const endDrag = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session || e.pointerId !== session.pointerId) return;
      dragSessionRef.current = null;
      setIsDragging(false);
    };

    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    return () => {
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
    };
  }, [movePanelTo]);

  const handleDragPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (!isDraggable || e.button !== 0) return;
      const target = e.target as HTMLElement;
      const control = target.closest('button, input, select, textarea, a');
      if (control && control !== e.currentTarget) return;

      const containerEl = containerRef.current;
      if (!containerEl) return;

      const rect = containerEl.getBoundingClientRect();
      dragSessionRef.current = {
        pointerId: e.pointerId,
        offsetX: e.clientX - rect.left,
        offsetY: e.clientY - rect.top,
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
      };

      if (typeof e.currentTarget.setPointerCapture === 'function') {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore synthetic pointerId errors in non-browser test environments
        }
      }
    },
    [isDraggable],
  );

  const handleDragLostCapture = useCallback(() => {
    dragSessionRef.current = null;
    setIsDragging(false);
  }, []);

  const handleDragKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLButtonElement>) => {
      if (!isDraggable) return;
      const step = 20;
      const deltas: Record<string, [number, number, string]> = {
        ArrowLeft: [-step, 0, 'Panel moved left'],
        ArrowRight: [step, 0, 'Panel moved right'],
        ArrowUp: [0, -step, 'Panel moved up'],
        ArrowDown: [0, step, 'Panel moved down'],
      };
      const delta = deltas[e.key];
      if (!delta) return;

      e.preventDefault();
      const containerEl = containerRef.current;
      if (!containerEl) return;
      const rect = containerEl.getBoundingClientRect();
      const baseLeft = dragPosition ? dragPosition.left : rect.left;
      const baseTop = dragPosition ? dragPosition.top : rect.top;
      movePanelTo(baseLeft + delta[0], baseTop + delta[1]);
      announceMove(delta[2]);
    },
    [announceMove, dragPosition, isDraggable, movePanelTo],
  );

  const dragHandlers: PanelDragHandlers = {
    isDragging,
    onPointerDown: handleDragPointerDown,
    onLostPointerCapture: handleDragLostCapture,
    onKeyDown: handleDragKeyDown,
  };

  const handleRequestClose = useCallback(() => {
    if (panelDirty) {
      setDirtyPromptVisible(true);
      return;
    }
    closeCountryPanel();
  }, [closeCountryPanel, panelDirty]);

  const handleForceClose = useCallback(() => {
    setDirtyPromptVisible(false);
    setPanelDirty(false);
    closeCountryPanel();
  }, [closeCountryPanel, setPanelDirty]);

  const lastHandledDismissRef = useRef(popoverDismissRequest);

  useEffect(() => {
    if (popoverDismissRequest === lastHandledDismissRef.current) return;
    lastHandledDismissRef.current = popoverDismissRequest;
    if (isVisible && isPopover) {
      handleRequestClose();
    }
  }, [handleRequestClose, isPopover, isVisible, popoverDismissRequest]);

  // Global Escape handler (yield to Settings drawer when Settings is open on top)
  useEffect(() => {
    if (!isVisible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !settingsOpen) {
        e.preventDefault();
        handleRequestClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRequestClose, isVisible, settingsOpen]);

  // Anchored Popover: position strictly OUTSIDE the selected country/region's bounding box
  const recalculatePopover = useCallback(() => {
    if (!isPopover || !isVisible) {
      setPopoverCoords(null);
      return;
    }

    const el = containerRef.current;
    const popoverWidth = el && el.offsetWidth > 0 ? el.offsetWidth : 390;
    const popoverHeight = el && el.offsetHeight > 0 ? el.offsetHeight : 480;

    setPopoverCoords(
      computePopoverPosition({
        anchor: anchorBounds,
        popoverWidth,
        popoverHeight,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        bounds: viewableMapForPopover,
      }),
    );
  }, [anchorBounds, isPopover, isVisible, viewableMapForPopover]);

  useLayoutEffect(() => {
    if (isPopover && !dragPosition) {
      recalculatePopover();
    }
  }, [dragPosition, isPopover, recalculatePopover, selectedCountries]);

  useEffect(() => {
    if (!isPopover || !isVisible) return;
    const el = containerRef.current;
    const onResize = () => {
      if (!dragPosition) recalculatePopover();
    };
    window.addEventListener('resize', onResize);

    let observer: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        if (!dragPosition) recalculatePopover();
      });
      observer.observe(el);
    }

    return () => {
      window.removeEventListener('resize', onResize);
      observer?.disconnect();
    };
  }, [dragPosition, isPopover, isVisible, recalculatePopover]);

  const resolvedLeft = dragPosition?.left ?? popoverCoords?.left;
  const resolvedTop = dragPosition?.top ?? popoverCoords?.top;
  const panelDock: PanelDock = isSmallViewport
    ? 'bottom'
    : !isPopover && !dragPosition
      ? 'right'
      : 'floating';

  // Shift right-docked Side Panel left when the right-side Settings drawer is open
  const sidePanelShiftPx = useMemo(() => {
    if (!isVisible || panelDock !== 'right') return 0;
    const settingsPanel = dockedPanels.find(
      (panel) => panel.id === 'settings-drawer' && panel.dock === 'right',
    );
    if (!settingsPanel) return 0;

    const vw = viewport.width;
    const baseRight = 20;
    const panelGap = 16;
    const settingsOccupiedRight = Math.max(0, vw - settingsPanel.rect.left);
    const desiredRight = settingsOccupiedRight + panelGap;
    const measuredWidth = containerRef.current?.offsetWidth ?? 0;
    const panelWidth = measuredWidth > 0 ? measuredWidth : Math.min(410, Math.max(0, vw - 32));
    const maxRight = Math.max(baseRight, vw - panelWidth - 16);
    const targetRight = Math.min(desiredRight, maxRight);
    return Math.max(0, Math.round(targetRight - baseRight));
  }, [dockedPanels, isVisible, panelDock, viewport.width]);

  useRegisterMapPanel({
    id: 'country-panel',
    active: isVisible,
    ref: containerRef,
    dock: panelDock,
    rectOffsetX: panelDock === 'right' ? -sidePanelShiftPx : 0,
    layoutKey: `${panelDock}:${resolvedLeft ?? 'auto'}:${resolvedTop ?? 'auto'}:${sidePanelShiftPx}:${
      isCollapsible && isCollapsed ? 1 : 0
    }:${selectionKey}`,
    getFallbackRect: () => {
      const { width: vw, height: vh } = getViewportSize();
      if (isSmallViewport) {
        const occupiedBottom = isCollapsed ? 76 : Math.round(vh * 0.46);
        return {
          left: 12,
          top: Math.max(0, vh - occupiedBottom),
          right: Math.max(12, vw - 12),
          bottom: Math.max(0, vh - 12),
        };
      }
      if (!isPopover && !dragPosition) {
        const w = Math.min(410, Math.max(0, vw - 32));
        return {
          left: Math.max(0, vw - 20 - w),
          top: 72,
          right: Math.max(0, vw - 20),
          bottom: Math.max(72, vh - 20),
        };
      }
      const w = Math.min(isPopover ? 390 : 410, Math.max(0, vw - 24));
      const h =
        isCollapsible && isCollapsed
          ? 76
          : Math.min(Math.round(vh * 0.8), isPopover ? 480 : Math.max(120, vh - 92));
      const left = resolvedLeft ?? Math.round((vw - w) / 2);
      const top = resolvedTop ?? 76;
      return {
        left,
        top,
        right: left + w,
        bottom: top + h,
      };
    },
  });

  const liveRegion = (
    <div className="visually-hidden" aria-live="polite">
      {dragAnnouncement}
    </div>
  );

  if (!isVisible) return liveRegion;

  const style: CSSProperties | undefined = isPopover
    ? resolvedLeft !== undefined && resolvedTop !== undefined
      ? { left: `${resolvedLeft}px`, top: `${resolvedTop}px` }
      : { left: '50%', top: '76px', transform: 'translateX(-50%)' }
    : sidePanelShiftPx > 0
      ? ({ '--panel-shift-x': `${sidePanelShiftPx}px` } as CSSProperties)
      : undefined;

  // Single unified <aside> preserves all unsaved form state when switching Popover <-> Side Panel
  return (
    <>
      {liveRegion}
      <aside
        ref={containerRef}
        role="dialog"
        aria-labelledby={headingId}
        data-placement={isPopover ? popoverCoords?.placement ?? 'right' : undefined}
        data-collapsed={isCollapsible ? (isCollapsed ? 'true' : 'false') : undefined}
        className={`panel-shell ${isPopover ? 'panel-popover' : 'panel-side'} ${
          isDraggable && isDragging ? 'is-dragging' : ''
        } ${isDraggable && dragPosition ? 'is-dragged' : ''} ${
          sidePanelShiftPx > 0 ? 'is-shifted' : ''
        } ${isCollapsed ? 'is-collapsed' : ''}`}
        style={isSmallViewport ? undefined : style}
      >
        <CountryPanelContent
          countries={selectedCountries}
          headingId={headingId}
          headingLevel={2}
          panelMode={effectivePanelMode}
          canSwitchPanelMode={!isSmallViewport}
          onSwitchPanelMode={setPanelMode}
          dragHandlers={isDraggable ? dragHandlers : undefined}
          collapsible={isCollapsible}
          isCollapsed={isCollapsed}
          onToggleCollapse={() => setPanelCollapsed(!isCollapsed)}
          dirtyPromptVisible={dirtyPromptVisible}
          onDirtyChange={setPanelDirty}
          onDismissDirtyPrompt={() => setDirtyPromptVisible(false)}
          onRequestClose={handleRequestClose}
          onForceClose={handleForceClose}
        />
      </aside>
    </>
  );
}
