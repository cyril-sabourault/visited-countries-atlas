import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useAtlas } from '../state/AtlasContext';

function normalizeQuery(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function isApplePlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  const uaDataPlatform = (navigator as Navigator & { userAgentData?: { platform?: string } })
    .userAgentData?.platform;
  const platform = uaDataPlatform ?? navigator.platform ?? navigator.userAgent ?? '';
  return /mac|iphone|ipad|ipod/i.test(platform);
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.closest('[contenteditable="true"], [contenteditable=""]') !== null;
}

function hasOpenModalDialog(): boolean {
  return typeof document !== 'undefined' && document.querySelector('dialog[open]') !== null;
}

interface CountrySearchProps {
  onOpenChange?: (open: boolean) => void;
}

export function CountrySearch({ onOpenChange }: CountrySearchProps = {}) {
  const { worldMap, visitedCodes, selectCountry } = useAtlas();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const isApple = useMemo(() => isApplePlatform(), []);
  const shortcutBadge = isApple ? '⌘K' : 'Ctrl K';
  const shortcutTitle = isApple ? '⌘K or /' : 'Ctrl+K or /';
  const ariaKeyShortcuts = isApple ? 'Meta+K Control+K /' : 'Control+K Meta+K /';

  useEffect(() => {
    onOpenChange?.(open);
  }, [onOpenChange, open]);

  const shellRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const openRef = useRef(open);
  const restoreFocusTargetRef = useRef<'trigger' | HTMLElement | null>(null);
  const shouldRestoreFocusRef = useRef(false);

  openRef.current = open;

  const openSearch = useCallback((viaTrigger: boolean) => {
    if (openRef.current) {
      inputRef.current?.focus();
      inputRef.current?.select();
      return;
    }

    const active = document.activeElement;
    if (viaTrigger || active === triggerRef.current) {
      restoreFocusTargetRef.current = 'trigger';
    } else if (active instanceof HTMLElement && active !== document.body) {
      restoreFocusTargetRef.current = active;
    } else {
      restoreFocusTargetRef.current = null;
    }

    setOpen(true);
  }, []);

  const closeSearch = useCallback(
    (options?: { clearQuery?: boolean; restoreFocus?: boolean }) => {
      shouldRestoreFocusRef.current = Boolean(options?.restoreFocus);
      setOpen(false);
      if (options?.clearQuery) {
        setQuery('');
      }
    },
    [],
  );

  const results = useMemo(() => {
    const q = normalizeQuery(query);
    if (!q) {
      // Show visited countries first, then alphabetical sample when empty
      const visited = worldMap.countries.filter((c) => visitedCodes.has(c.code));
      const others = worldMap.countries.filter((c) => !visitedCodes.has(c.code));
      return [...visited, ...others].slice(0, 12);
    }

    const startsWith: typeof worldMap.countries = [];
    const contains: typeof worldMap.countries = [];

    for (const country of worldMap.countries) {
      const normalizedName = normalizeQuery(country.name);
      if (normalizedName.startsWith(q)) {
        startsWith.push(country);
      } else if (country.searchKey.includes(q)) {
        contains.push(country);
      }
    }

    return [...startsWith, ...contains].slice(0, 14);
  }, [query, visitedCodes, worldMap.countries]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
      inputRef.current?.select();
      return;
    }

    if (shouldRestoreFocusRef.current) {
      shouldRestoreFocusRef.current = false;
      const target = restoreFocusTargetRef.current;
      restoreFocusTargetRef.current = null;
      if (target === 'trigger') {
        triggerRef.current?.focus();
      } else if (target && target.isConnected) {
        target.focus();
      }
    }
  }, [open]);

  // Global keyboard shortcuts: Cmd/Ctrl+K (anywhere) and / (outside editable controls)
  useEffect(() => {
    const onGlobalKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
      if (hasOpenModalDialog()) return;

      const isModK =
        (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k';
      if (isModK) {
        e.preventDefault();
        openSearch(false);
        return;
      }

      const isSlash =
        e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !isEditableTarget(e.target);
      if (isSlash) {
        e.preventDefault();
        openSearch(false);
      }
    };

    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [openSearch]);

  // Capture-phase Escape handler while search is open so dismissing search doesn't close panels underneath
  useEffect(() => {
    if (!open) return;
    const onEscape = (e: globalThis.KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || hasOpenModalDialog()) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeSearch({ restoreFocus: true });
      }
    };
    window.addEventListener('keydown', onEscape, true);
    return () => window.removeEventListener('keydown', onEscape, true);
  }, [closeSearch, open]);

  // Close search popover on click outside
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (shellRef.current && !shellRef.current.contains(e.target as Node)) {
        closeSearch();
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [closeSearch, open]);

  const handlePick = (code: string) => {
    selectCountry(code, undefined, true);
    closeSearch({ clearQuery: true });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeSearch({ restoreFocus: true });
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((idx) => (results.length > 0 ? (idx + 1) % results.length : 0));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((idx) =>
        results.length > 0 ? (idx - 1 + results.length) % results.length : 0,
      );
      return;
    }
    if (e.key === 'Enter' && results[activeIndex]) {
      e.preventDefault();
      handlePick(results[activeIndex].code);
    }
  };

  return (
    <search className={`search-shell${open ? ' is-open' : ''}`} ref={shellRef}>
      {!open ? (
        <div className="hud-pill-group">
          <button
            ref={triggerRef}
            type="button"
            className="hud-btn hud-search-trigger"
            aria-label="Search countries and territories"
            aria-keyshortcuts={ariaKeyShortcuts}
            title={`Search countries and territories (${shortcutTitle})`}
            onClick={() => openSearch(true)}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
            </svg>
            <kbd className="search-kbd" aria-hidden="true">
              {shortcutBadge}
            </kbd>
          </button>
        </div>
      ) : (
        <div>
          <form
            className="search-expanded"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              if (results[activeIndex]) handlePick(results[activeIndex].code);
            }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" style={{ color: 'var(--color-ink-muted)', flexShrink: 0 }}>
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
            </svg>
            <label htmlFor="atlas-country-search" className="visually-hidden">
              Search countries and territories
            </label>
            <input
              ref={inputRef}
              id="atlas-country-search"
              name="countryQuery"
              type="search"
              className="search-input"
              placeholder="Find a country or island..."
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
            />
            <button
              type="button"
              className="btn-icon"
              style={{ width: 28, height: 28 }}
              aria-label="Close search"
              aria-keyshortcuts="Escape"
              title="Close search (Esc)"
              onClick={() => closeSearch({ clearQuery: true, restoreFocus: true })}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
              </svg>
            </button>
          </form>

          <ul className="search-results" aria-label="Matching countries">
            {results.length === 0 ? (
              <li className="search-empty">No matching country or territory.</li>
            ) : (
              results.map((country, idx) => {
                const isVisited = visitedCodes.has(country.code);
                return (
                  <li key={country.code}>
                    <button
                      type="button"
                      className={`search-result-btn ${idx === activeIndex ? 'is-active' : ''}`}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => handlePick(country.code)}
                    >
                      <span className="search-result-name">
                        <span>{country.name}</span>
                        {country.parentName && (
                          <span className="search-result-parent">{country.parentName}</span>
                        )}
                      </span>
                      {isVisited && (
                        <span className="search-result-badge">
                          <span className="map-hover-pill-dot" />
                          Visited
                        </span>
                      )}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </search>
  );
}
