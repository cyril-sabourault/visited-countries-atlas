import { useEffect } from 'react';
import { useAtlas } from '../state/AtlasContext';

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

  if (!multiSelectActive || panelOpen || selectedCountries.length === 0) return null;

  const maxChips = 4;
  const visibleChips = selectedCountries.slice(0, maxChips);
  const extraCount = selectedCountries.length - visibleChips.length;

  return (
    <div className="multiselect-bar" role="region" aria-label="Multi-country trip selection">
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
