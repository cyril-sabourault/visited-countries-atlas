import { useEffect, useMemo, type CSSProperties } from 'react';
import { useAtlas } from '../state/AtlasContext';
import { useViewableMapRect } from '../state/MapPanelsContext';
import { useIsSmallViewport, useViewportSize } from '../utils/viewport';

export function MultiSelectBar() {
  const {
    multiSelectActive,
    panelOpen,
    selectedCountries,
    openPanelForSelection,
    clearMultiSelect,
    toggleCountryInMultiSelect,
  } = useAtlas();

  useEffect(() => {
    if (!multiSelectActive || panelOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        clearMultiSelect();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clearMultiSelect, multiSelectActive, panelOpen]);

  const viewableMap = useViewableMapRect();
  const viewport = useViewportSize();
  const isSmallViewport = useIsSmallViewport();

  const barStyle = useMemo<CSSProperties | undefined>(() => {
    if (isSmallViewport) return undefined;
    const isConstrainedX = viewableMap.left > 0 || viewableMap.right < viewport.width;
    const isConstrainedY = viewableMap.bottom < viewport.height;
    if (!isConstrainedX && !isConstrainedY) return undefined;

    const style: CSSProperties = {};
    if (isConstrainedX && viewableMap.width >= 260) {
      const hudReserve = viewport.width <= 720 ? 64 : 76;
      const barLeft = viewableMap.left + 16;
      const barRight = viewableMap.right - hudReserve;
      if (barRight - barLeft >= 200) {
        style.left = `${Math.round((barLeft + barRight) / 2)}px`;
        style.maxWidth = `${Math.min(760, Math.round(barRight - barLeft))}px`;
      }
    }
    if (isConstrainedY) {
      style.bottom = `${Math.max(22, Math.round(viewport.height - viewableMap.bottom + 14))}px`;
    }
    return Object.keys(style).length > 0 ? style : undefined;
  }, [isSmallViewport, viewableMap, viewport.height, viewport.width]);

  if (!multiSelectActive || panelOpen || selectedCountries.length === 0) return null;

  const maxChips = 4;
  const visibleChips = selectedCountries.slice(0, maxChips);
  const extraCount = selectedCountries.length - visibleChips.length;

  return (
    <div
      className="multiselect-bar"
      role="region"
      aria-label="Multi-country trip selection"
      style={barStyle}
    >
      <div className="multiselect-summary">
        <span className="multiselect-count">
          {selectedCountries.length}{' '}
          {selectedCountries.length === 1 ? 'destination' : 'destinations'} selected
        </span>
        <span className="multiselect-hint">Click more on the map to add</span>
      </div>

      <div className="multiselect-chips">
        {visibleChips.map((country) => (
          <span key={country.code} className="country-chip">
            <span>{country.name}</span>
            <button
              type="button"
              className="country-chip-remove"
              aria-label={`Remove ${country.name} from selection`}
              onClick={() => toggleCountryInMultiSelect(country.code)}
            >
              ×
            </button>
          </span>
        ))}
        {extraCount > 0 && <span className="country-chip-more">+{extraCount} more</span>}
      </div>

      <div className="multiselect-actions">
        <button type="button" className="btn btn-secondary" onClick={clearMultiSelect}>
          Clear
        </button>
        <button type="button" className="btn btn-primary" onClick={openPanelForSelection}>
          Log trip ({selectedCountries.length})
        </button>
      </div>
    </div>
  );
}
