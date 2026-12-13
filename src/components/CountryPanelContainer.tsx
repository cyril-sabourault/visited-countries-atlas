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

let cachedDisplayTransitionSupport: boolean | undefined;

function canTransitionDisplay(): boolean {
  if (cachedDisplayTransitionSupport !== undefined) return cachedDisplayTransitionSupport;
  if (
    typeof window === 'undefined' ||
    !window.CSS?.supports?.('transition-behavior', 'allow-discrete') ||
    !document.body
  ) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  void getComputedStyle(probe).display;
  probe.style.display = 'none';
  cachedDisplayTransitionSupport = getComputedStyle(probe).display === 'block';
  probe.remove();
  return cachedDisplayTransitionSupport;
}

function supportsTopLayerExit(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.CSS?.supports?.('overlay', 'auto')) &&
    canTransitionDisplay()
  );
}

async function closeDialogAnimated(dialog: HTMLDialogElement): Promise<void> {
  if (!dialog.open) return;
  if (!supportsTopLayerExit() && typeof dialog.getAnimations === 'function') {
    dialog.setAttribute('data-closing', '');
    const animations = dialog.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((r) => setTimeout(r, 350)),
      ]);
    }
    if (!dialog.hasAttribute('data-closing')) return;
    dialog.removeAttribute('data-closing');
  }
  if (dialog.open) {
    dialog.close();
  }
}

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
    closeCountryPanel,
  } = useAtlas();
  const headingId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const sideRef = useRef<HTMLElement | null>(null);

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
  const selectionKey = selectedCountries.map((c) => c.code).join(',');

  const getActiveContainerEl = useCallback((): HTMLElement | null => {
    if (preferences.panelMode === 'modal') return dialogRef.current;
    if (preferences.panelMode === 'side-panel') return sideRef.current;
    return popoverRef.current;
  }, [preferences.panelMode]);

  // Reset manual drag position & collapsed state when switching country, closing panel, or changing mode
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

  const movePanelTo = useCallback(
    (left: number, top: number) => {
      const el = getActiveContainerEl();
      const width = el && el.offsetWidth > 0 ? el.offsetWidth : 390;
      const height = el && el.offsetHeight > 0 ? el.offsetHeight : 420;
      setDragPosition(clampToViewport(left, top, width, height));
    },
    [getActiveContainerEl],
  );

  // Re-clamp dragged panel on viewport resize
  useEffect(() => {
    if (!dragPosition || !isVisible) return;
    const onResize = () => {
      const el = getActiveContainerEl();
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
  }, [dragPosition, getActiveContainerEl, isVisible]);

  // Document-level pointer fallback (ensures smooth dragging even if pointer capture isn't supported)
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
      if (e.button !== 0) return;
      const target = e.target as HTMLElement;
      const control = target.closest('button, input, select, textarea, a');
      if (control && control !== e.currentTarget) return;

      const containerEl = getActiveContainerEl();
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
    [getActiveContainerEl],
  );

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
      const containerEl = getActiveContainerEl();
      if (!containerEl) return;
      const rect = containerEl.getBoundingClientRect();
      const baseLeft = dragPosition ? dragPosition.left : rect.left;
      const baseTop = dragPosition ? dragPosition.top : rect.top;
      movePanelTo(baseLeft + delta[0], baseTop + delta[1]);
      announceMove(delta[2]);
    },
    [announceMove, dragPosition, getActiveContainerEl, movePanelTo],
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
    if (preferences.panelMode === 'modal' && dialogRef.current?.open) {
      void closeDialogAnimated(dialogRef.current).then(() => {
        closeCountryPanel();
      });
    } else {
      closeCountryPanel();
    }
  }, [closeCountryPanel, panelDirty, preferences.panelMode]);

  const handleForceClose = useCallback(() => {
    setDirtyPromptVisible(false);
    setPanelDirty(false);
    if (preferences.panelMode === 'modal' && dialogRef.current?.open) {
      void closeDialogAnimated(dialogRef.current).then(() => {
        closeCountryPanel();
      });
    } else {
      closeCountryPanel();
    }
  }, [closeCountryPanel, preferences.panelMode, setPanelDirty]);

  const lastHandledDismissRef = useRef(popoverDismissRequest);

  useEffect(() => {
    if (popoverDismissRequest === lastHandledDismissRef.current) return;
    lastHandledDismissRef.current = popoverDismissRequest;
    if (isVisible && preferences.panelMode === 'popover') {
      handleRequestClose();
    }
  }, [handleRequestClose, isVisible, popoverDismissRequest, preferences.panelMode]);

  // Centered Modal: Native <dialog> lifecycle, Escape interception, and Safari light-dismiss fallback
  useEffect(() => {
    if (preferences.panelMode !== 'modal') return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isVisible && !dialog.open) {
      dialog.removeAttribute('data-closing');
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    } else if (!isVisible && dialog.open) {
      dialog.close();
    }
  }, [isVisible, preferences.panelMode]);

  useEffect(() => {
    if (preferences.panelMode !== 'modal' || !isVisible) return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    const onCancel = (e: Event) => {
      e.preventDefault();
      handleRequestClose();
    };

    const onClose = () => {
      dialog.returnValue = '';
      if (isVisible) {
        closeCountryPanel();
      }
    };

    dialog.addEventListener('cancel', onCancel);
    dialog.addEventListener('close', onClose);

    const supportsClosedBy =
      typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        handleRequestClose();
      }
      pressedOutside = false;
    };

    if (!supportsClosedBy) {
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
    }

    return () => {
      dialog.removeEventListener('cancel', onCancel);
      dialog.removeEventListener('close', onClose);
      if (!supportsClosedBy) {
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      }
    };
  }, [closeCountryPanel, handleRequestClose, isVisible, preferences.panelMode]);

  // Global Escape handler for non-modal panel modes
  useEffect(() => {
    if (!isVisible || preferences.panelMode === 'modal') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleRequestClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRequestClose, isVisible, preferences.panelMode]);

  // Anchored Popover: position strictly OUTSIDE the selected country/region's bounding box
  const recalculatePopover = useCallback(() => {
    if (preferences.panelMode !== 'popover' || !isVisible) {
      setPopoverCoords(null);
      return;
    }

    const el = popoverRef.current;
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
  }, [anchorBounds, isVisible, preferences.panelMode]);

  useLayoutEffect(() => {
    if (!dragPosition) {
      recalculatePopover();
    }
  }, [dragPosition, recalculatePopover, selectedCountries]);

  useEffect(() => {
    if (preferences.panelMode !== 'popover' || !isVisible) return;
    const el = popoverRef.current;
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
  }, [dragPosition, isVisible, preferences.panelMode, recalculatePopover]);

  const liveRegion = (
    <div className="visually-hidden" aria-live="polite">
      {dragAnnouncement}
    </div>
  );

  if (!isVisible) return liveRegion;

  if (preferences.panelMode === 'modal') {
    return (
      <>
        {liveRegion}
        <dialog
          ref={dialogRef}
          className={`panel-modal ${isDragging ? 'is-dragging' : ''} ${
            dragPosition ? 'is-dragged' : ''
          }`}
          style={
            dragPosition
              ? { left: `${dragPosition.left}px`, top: `${dragPosition.top}px`, margin: 0 }
              : undefined
          }
          aria-labelledby={headingId}
          {...({ closedby: panelDirty ? 'none' : 'any' } as Record<string, string>)}
        >
          <CountryPanelContent
            countries={selectedCountries}
            headingId={headingId}
            headingLevel={1}
            dragHandlers={dragHandlers}
            dirtyPromptVisible={dirtyPromptVisible}
            onDirtyChange={setPanelDirty}
            onDismissDirtyPrompt={() => setDirtyPromptVisible(false)}
            onRequestClose={handleRequestClose}
            onForceClose={handleForceClose}
          />
        </dialog>
      </>
    );
  }

  if (preferences.panelMode === 'side-panel') {
    return (
      <>
        {liveRegion}
        <aside
          ref={sideRef}
          role="dialog"
          aria-labelledby={headingId}
          className={`panel-shell panel-side ${isDragging ? 'is-dragging' : ''} ${
            dragPosition ? 'is-dragged' : ''
          }`}
          style={
            dragPosition
              ? {
                  left: `${dragPosition.left}px`,
                  top: `${dragPosition.top}px`,
                  right: 'auto',
                  bottom: 'auto',
                  insetInlineEnd: 'auto',
                  maxHeight: 'calc(100dvh - 32px)',
                }
              : undefined
          }
        >
          <CountryPanelContent
            countries={selectedCountries}
            headingId={headingId}
            headingLevel={2}
            dragHandlers={dragHandlers}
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

  // Default Mode: Anchored Popover (positioned clear of selected country, freely draggable)
  const resolvedLeft = dragPosition?.left ?? popoverCoords?.left;
  const resolvedTop = dragPosition?.top ?? popoverCoords?.top;

  return (
    <>
      {liveRegion}
      <div
        ref={popoverRef}
        role="dialog"
        aria-labelledby={headingId}
        data-placement={popoverCoords?.placement ?? 'right'}
        data-collapsed={isCollapsed ? 'true' : 'false'}
        className={`panel-shell panel-popover ${isDragging ? 'is-dragging' : ''} ${
          dragPosition ? 'is-dragged' : ''
        } ${isCollapsed ? 'is-collapsed' : ''}`}
        style={
          resolvedLeft !== undefined && resolvedTop !== undefined
            ? { left: `${resolvedLeft}px`, top: `${resolvedTop}px` }
            : { left: '50%', top: '76px', transform: 'translateX(-50%)' }
        }
      >
        <CountryPanelContent
          countries={selectedCountries}
          headingId={headingId}
          headingLevel={2}
          dragHandlers={dragHandlers}
          collapsible
          isCollapsed={isCollapsed}
          onToggleCollapse={() => setIsCollapsed((c) => !c)}
          dirtyPromptVisible={dirtyPromptVisible}
          onDirtyChange={setPanelDirty}
          onDismissDirtyPrompt={() => setDirtyPromptVisible(false)}
          onRequestClose={handleRequestClose}
          onForceClose={handleForceClose}
        />
      </div>
    </>
  );
}
