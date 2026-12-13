import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useAtlas } from '../state/AtlasContext';
import { computePopoverPosition, type PopoverCoordinates } from '../utils/popoverPosition';
import { CountryPanelContent, type PanelDragHandlers } from './CountryPanelContent';

function clampToViewport(
  left: number,
  top: number,
  width: number,
  height: number,
  margin = 8,
): { left: number; top: number } {
  const maxLeft = Math.max(margin, window.innerWidth - width - margin);
  const maxTop = Math.max(margin, window.innerHeight - height - margin);
  return {
    left: Math.round(Math.max(margin, Math.min(left, maxLeft))),
    top: Math.round(Math.max(margin, Math.min(top, maxTop))),
  };
}

export function CountryPanelContainer() {
  const {
    selectedCountries,
    panelOpen,
    preferences,
    anchorBounds,
    panelDirty,
    popoverDismissRequest,
    setPanelDirty,
    setPanelMode,
    closeCountryPanel,
  } = useAtlas();
  const headingId = useId();
  const containerRef = useRef<HTMLElement | null>(null);

  const [dirtyPromptVisible, setDirtyPromptVisible] = useState(false);
  const [popoverCoords, setPopoverCoords] = useState<PopoverCoordinates | null>(null);
  const [dragPosition, setDragPosition] = useState<{ left: number; top: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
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
  const isPopover = preferences.panelMode === 'popover';
  const selectionKey = selectedCountries.map((c) => c.code).join(',');

  // Reset manual drag position & collapsed state when switching country, closing, or switching mode
  useEffect(() => {
    setDragPosition(null);
    setIsDragging(false);
    setIsCollapsed(false);
    dragSessionRef.current = null;
  }, [isVisible, preferences.panelMode, selectionKey]);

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

  const handleDragPointerDown = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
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
  }, []);

  const handleDragLostCapture = useCallback(() => {
    dragSessionRef.current = null;
    setIsDragging(false);
  }, []);

  const handleDragKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLButtonElement>) => {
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
    [announceMove, dragPosition, movePanelTo],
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

  // Global Escape handler
  useEffect(() => {
    if (!isVisible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleRequestClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRequestClose, isVisible]);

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
      }),
    );
  }, [anchorBounds, isPopover, isVisible]);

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

  const liveRegion = (
    <div className="visually-hidden" aria-live="polite">
      {dragAnnouncement}
    </div>
  );

  if (!isVisible) return liveRegion;

  const resolvedLeft = dragPosition?.left ?? popoverCoords?.left;
  const resolvedTop = dragPosition?.top ?? popoverCoords?.top;

  const style = isPopover
    ? resolvedLeft !== undefined && resolvedTop !== undefined
      ? { left: `${resolvedLeft}px`, top: `${resolvedTop}px` }
      : { left: '50%', top: '76px', transform: 'translateX(-50%)' }
    : dragPosition
      ? {
          left: `${dragPosition.left}px`,
          top: `${dragPosition.top}px`,
          right: 'auto',
          bottom: 'auto',
          insetInlineEnd: 'auto',
          maxHeight: 'calc(100dvh - 32px)',
        }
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
        data-collapsed={isPopover ? (isCollapsed ? 'true' : 'false') : undefined}
        className={`panel-shell ${isPopover ? 'panel-popover' : 'panel-side'} ${
          isDragging ? 'is-dragging' : ''
        } ${dragPosition ? 'is-dragged' : ''} ${isPopover && isCollapsed ? 'is-collapsed' : ''}`}
        style={style}
      >
        <CountryPanelContent
          countries={selectedCountries}
          headingId={headingId}
          headingLevel={2}
          panelMode={preferences.panelMode}
          onSwitchPanelMode={setPanelMode}
          dragHandlers={dragHandlers}
          collapsible={isPopover}
          isCollapsed={isPopover && isCollapsed}
          onToggleCollapse={() => setIsCollapsed((c) => !c)}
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
