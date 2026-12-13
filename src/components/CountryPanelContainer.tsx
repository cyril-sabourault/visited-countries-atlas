import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useAtlas } from '../state/AtlasContext';
import { computePopoverPosition, type PopoverCoordinates } from '../utils/popoverPosition';
import { CountryPanelContent } from './CountryPanelContent';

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

export function CountryPanelContainer() {
  const {
    selectedCountries,
    panelOpen,
    preferences,
    anchorBounds,
    panelDirty,
    setPanelDirty,
    closeCountryPanel,
  } = useAtlas();
  const headingId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const [dirtyPromptVisible, setDirtyPromptVisible] = useState(false);
  const [popoverCoords, setPopoverCoords] = useState<PopoverCoordinates | null>(null);

  const isVisible = panelOpen && selectedCountries.length > 0;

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
    recalculatePopover();
  }, [recalculatePopover, selectedCountries]);

  useEffect(() => {
    if (preferences.panelMode !== 'popover' || !isVisible) return;
    const el = popoverRef.current;
    window.addEventListener('resize', recalculatePopover);

    let observer: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => recalculatePopover());
      observer.observe(el);
    }

    return () => {
      window.removeEventListener('resize', recalculatePopover);
      observer?.disconnect();
    };
  }, [isVisible, preferences.panelMode, recalculatePopover]);

  if (!isVisible) return null;

  if (preferences.panelMode === 'modal') {
    return (
      <dialog
        ref={dialogRef}
        className="panel-modal"
        aria-labelledby={headingId}
        {...({ closedby: panelDirty ? 'none' : 'any' } as Record<string, string>)}
      >
        <CountryPanelContent
          countries={selectedCountries}
          headingId={headingId}
          headingLevel={1}
          dirtyPromptVisible={dirtyPromptVisible}
          onDirtyChange={setPanelDirty}
          onDismissDirtyPrompt={() => setDirtyPromptVisible(false)}
          onRequestClose={handleRequestClose}
          onForceClose={handleForceClose}
        />
      </dialog>
    );
  }

  if (preferences.panelMode === 'side-panel') {
    return (
      <aside role="dialog" aria-labelledby={headingId} className="panel-shell panel-side">
        <CountryPanelContent
          countries={selectedCountries}
          headingId={headingId}
          headingLevel={2}
          dirtyPromptVisible={dirtyPromptVisible}
          onDirtyChange={setPanelDirty}
          onDismissDirtyPrompt={() => setDirtyPromptVisible(false)}
          onRequestClose={handleRequestClose}
          onForceClose={handleForceClose}
        />
      </aside>
    );
  }

  // Default Mode: Anchored Popover (positioned clear of the selected country/region)
  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-labelledby={headingId}
      data-placement={popoverCoords?.placement ?? 'right'}
      className="panel-shell panel-popover"
      style={
        popoverCoords
          ? { left: `${popoverCoords.left}px`, top: `${popoverCoords.top}px` }
          : { left: '50%', top: '76px', transform: 'translateX(-50%)' }
      }
    >
      <CountryPanelContent
        countries={selectedCountries}
        headingId={headingId}
        headingLevel={2}
        dirtyPromptVisible={dirtyPromptVisible}
        onDirtyChange={setPanelDirty}
        onDismissDirtyPrompt={() => setDirtyPromptVisible(false)}
        onRequestClose={handleRequestClose}
        onForceClose={handleForceClose}
      />
    </div>
  );
}
