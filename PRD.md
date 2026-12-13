# Product Requirements Document (PRD): Personal Visited-Countries World Atlas

**Document Status:** Aligned - Phase 1 Shipped; Phase 2 Ready for Planning & Development  
**Version:** 2.0 (Phase 1 Shipped + Phase 2 Auth & Cloud Sync Aligned)  
**Target Release:** Iteration 2 (Optional Google Accounts & Cloud Firestore Sync)  
**Reference Inspiration:** [Where We Live, and Where We Don't](https://wherewelive.bogachev.fr)

---

## 1. Executive Summary & Product Vision

**Product Vision:** Create a serene, minimalist, interactive world atlas where individuals can visually track the countries they have visited and preserve personal memories, structured trip dates, and photo album links for each destination-all within an uncluttered, map-first single-page application.

Many travelers want a visual record of where they have been-similar to a classic physical scratch-off map-paired with the ability to remember *when* they went and *what* made each trip meaningful. Existing solutions tend to fall into two extremes: overly cluttered mapping apps filled with roads, cities, and commercial noise, or bloated travel-logging platforms requiring accounts, social feeds, and rigid itinerary builders.

This product occupies the quiet middle ground: **a crisp, country-only flat 2D world map that occupies nearly the entire screen**, styled in a **light editorial muted palette** so that visited countries emerge vividly as a personal atlas. Hovering over any nation gives it a subtle, tactile lift toward the viewer; clicking it lets the user log and revisit **one or multiple chronological trips** per country, using a progressive structured date input and an open free-text memory field. In Iteration 1, everything runs client-side with browser local storage so users can begin building their atlas immediately without creating an account. Iteration 2 will introduce user accounts and server-side persistence for cross-device access and durability.

---

## 2. Problem Statement & Why It Matters

### The User Problem

1. **Visual clutter breaks the "atlas" feeling:** Standard web maps are built for navigation (roads, cities, transit, labels, commercial POIs). When used to reflect on personal travels, that detail obscures the simple joy of seeing one's geographic footprint at a glance.
2. **Static maps lack memory & timeline:** Physical scratch maps or simple "check-the-box" country counters show *where* someone has been, but lose *when* they visited (especially across repeat visits), key stories, or where their photos live (Google Photos, iCloud, Notion, blogs, etc.).
3. **High friction kills adoption:** Many travel trackers demand account creation, complex itinerary builders, or social profiles before a user can even mark their first country.

### Why This Product Matters

- **Emotional resonance through restraint:** By stripping the map down to pure country outlines on a calm editorial canvas, each highlighted country becomes a meaningful visual milestone.
- **Structured chronology with free-form storytelling:** Combining structured progressive dates with an open memory/link text area keeps trips analyzable and chronologically sortable while letting travelers write and link whatever matters to them.
- **Immediate gratification:** Opening the app immediately presents the user's world atlas and lets them log trips in seconds, establishing core value before introducing accounts in Iteration 2.

---

## 3. Target Audience & Personas

### Primary Persona: The Visual Traveler ("Claire")

- **Profile:** Leisure traveler who visits 1–4 countries per year, occasionally returning to favorite destinations, and loves reminiscing about past trips.
- **Goals:** Wants a clean, aesthetically pleasing world map showing all countries visited so far, a quick way to record each trip's date (even if she only remembers the year or month for older trips), favorite moments, and clickable links to her photo albums.
- **Pain Points:** Finds traditional travel apps overly complex and social-media-like; forgets which year she visited certain countries or which cloud album holds the photos.
- **Success for Claire:** Can open the app, immediately admire her growing atlas, click any highlighted country (or open her chronological trip timeline), and jump straight into her memories and photo albums.

### Secondary Persona: The Frequent Explorer / Digital Nomad ("Marc")

- **Profile:** Has visited 25+ countries and territories across work and personal travel-including repeat trips and smaller nations/territories-and enjoys tracking global coverage accurately.
- **Goals:** Wants a fast, frictionless way to log multiple trips per destination, select autonomous territories independently (e.g., Hong Kong, Greenland, Puerto Rico), and quickly locate tiny nations (e.g., Singapore, Luxembourg, Malta).
- **Pain Points:** Struggles with maps that distort country sizes, lump overseas territories under distant parent countries, or make small countries hard to select.
- **Success for Marc:** Smoothly scans, zooms, searches, and logs trips in rapid succession while enjoying a clean, distortion-conscious map.

---

## 4. Product Principles & Design Philosophy

1. **Map as Hero:** The world map occupies the vast majority of the viewport. Controls stay minimal, discreet, and tucked cleanly at the edges until needed.
2. **Cartographic Minimalism:** Countries and their outlines only. No roads, cities, rivers, terrain clutter, or dense labels competing for attention.
3. **Light Editorial Calm, Expressive Progress:** Warm off-white/stone ocean and muted neutral-gray unvisited land let visited countries stand out clearly in a refined highlight accent-evoking a modern print atlas.
4. **Tactile Feedback:** Every interaction feels physical and responsive-most notably, hovering over a country subtly highlights and elevates ("pushes") it toward the viewer, making each nation feel like a selectable, tangible piece of an atlas.
5. **Structured Yet Effortless Capture:** Progressive date entry avoids free-text ambiguity so trips stay chronologically sortable and analyzable, while never forcing users to invent a day or year they don't remember.

---

## 5. Analysis of Reference Inspiration

The product takes visual and experiential inspiration from **[Where We Live, and Where We Don't](https://wherewelive.bogachev.fr)** (by Alexander Bogachev), adapted specifically for personal travel tracking:

| Dimension | What Works Well in the Reference | How Our Product Adapts It |
| :--- | :--- | :--- |
| **Visual Restraint** | Full-bleed canvas, uncluttered cartography, crisp borders, and restrained floating UI chrome. | **Adopt:** Keep the viewport dedicated to the map with discreet corner controls and high figure-ground contrast between muted base land and highlighted visited countries. |
| **Projection** | Defaults to a 3D globe, with a toggle to a flat **Equal Earth** projection that preserves proportional land area. | **Diverge by Default:** Default to a **flat 2D equal-area world map projection** (e.g., Equal Earth or Natural Earth) so the user sees their entire global footprint at once without rotating a globe. *(Optional 3D globe toggle may be explored in a later phase.)* |
| **Country Focus & Tactility** | Hovering/probing countries highlights territory cleanly and communicates spatial depth. | **Adopt & Specialize:** Hovering a country highlights it and subtly elevates/pushes it toward the viewer to invite clicking, without overlaying complex analytical charts. |
| **Content Complexity** | Rich editorial data storytelling with multi-variable population datasets and comparative charts. | **Simplify:** Replace analytical overlays with personal travel storytelling-visited vs. unvisited states, per-country trip memories, and a toggleable chronological trip list. |

---

## 6. Scope & Phased Roadmap

### Phase 1: Iteration 1 - Frontend-Only MVP (Current Scope)

- Full-viewport interactive flat 2D world map showing country & territory outlines only (~240 ISO countries and major territories selectable independently).
- Light editorial muted base styling for unvisited countries; distinct refined highlight color for visited countries.
- Hover interaction: country highlight + subtle forward elevation ("pushed toward viewer") + country name identification.
- Click interaction with **multiple dated trips per country**:
  - Unvisited country -> opens the "Add Trip" form directly.
  - Visited country -> opens a clean chronological memory-list view of all saved trips (with auto-clickable photo album links), plus "+ Add trip" and per-trip Edit/Delete actions.
- **Structured progressive ("funnel") date input** supporting Year only (`YYYY`), Year + Month (`YYYY-MM`), exact Date (`YYYY-MM-DD`), or Date Range (`start` to `end`), with Year optional (undated trips allowed).
- **Three user-switchable country panel presentation modes** included in MVP: **Side Panel** (default), **Centered Modal**, and **Anchored Popover** (near the clicked country), toggleable via a subtle preference control.
- **Discreet, hidden-by-default "All Trips" chronological drawer** listing trips across all countries in chronological order; clicking any trip focuses/opens that country on the map.
- Minimal floating corner controls: smooth zoom/pan + reset view, quiet visited counter (e.g., "12 visited"), collapsible country search (for microstates & island nations), "All Trips" toggle, panel-mode switcher, and a **Settings** view with a **Map Display** section (including a **Show Antarctica** toggle, off by default).
- Independent selection for geographically distant island/overseas territories (French DOMs, Canary & Balearic Islands, Azores & Madeira, Hawaii & Alaska, Svalbard, Galápagos, Socotra) in addition to territories already distinct in ISO datasets.
- Automatic persistence to and restoration from browser `localStorage` on page load (including user UI preferences like selected panel mode and Antarctica display).

### Explicitly Out of Scope for Phase 1

- User registration, login, authentication, or multi-user profiles.
- Server-side database, cloud sync across devices, or backend APIs.
- Manual file Export / Import backup (deferred in favor of Phase 2 user accounts and cloud persistence).
- Dark theme toggle (Phase 1 ships with the light editorial palette).
- Street-level, city-level, regional/state-level, or road-network map layers.
- Built-in photo hosting/uploading (users paste external photo album links in free text).
- Social features (public profiles, following friends, leaderboards, comments).
- Itinerary planning, flight/booking imports, or expense tracking.

### Phase 2: Iteration 2 - Accounts & Cloud Persistence (Current Planning Scope)

- **Backend & Cost Profile:** **Firebase Authentication + Cloud Firestore (Spark free tier)** — zero backend server to maintain, never pauses on inactivity, works directly from static GitHub Pages hosting (`atlas.sabourau.lt` + `localhost`), with strict per-user Firestore Security Rules (`request.auth.uid == uid`).
- **Authentication Provider:** **Google Sign-In only** via one-click popup — zero password or email-verification management, automatically supplying profile photo and display name/initial.
- **Anonymous-First Usage:** The application remains 100% usable without an account or sign-in via browser `localStorage`.
- **Minimal Top-Right HUD Integration:**
  - **Signed out:** `[All Trips | Sign in | ⚙]` in the top-right HUD pill (plus a Sign-in card at the top of Settings).
  - **Signed in:** collapses into `[All Trips | Avatar]` showing the user's circular profile picture (or colored initial fallback); clicking the avatar opens Settings.
- **First-Time Migration & Conflict Resolution on Sign-In:**
  - **0 cloud trips + local trips exist:** silently upload local trips and synced map settings into the newly created cloud profile.
  - **Cloud trips exist + 0 local trips:** silently load cloud trips and synced map settings.
  - **Both local trips and cloud trips exist (conflict):** display an **Interactive Conflict Dialog** summarizing counts (*"X local trips on this device · Y trips in your account"*) with 3 explicit actions: **Merge both** (deduplicated union), **Keep cloud trips** (discard local trips, preventing demo/mock trips from polluting a real account), or **Replace cloud with local**.
- **Sign-Out & Account Deletion (Settings → Account):**
  - **Sign out:** clears the local trip cache and returns to a clean empty anonymous atlas (protects shared devices and avoids false conflict dialogs on next login).
  - **Delete account & cloud data:** behind a red confirmation modal; wipes the user's Firestore documents and deletes their Firebase Auth user (handling Google re-authentication popup when Firebase requires a recent login).
- **Synced vs. Per-Device Settings Split:**
  - **Synced Settings (Firestore):** Map Display (`mapProjection`: Flat 2D / 3D Globe, `showAntarctica`).
  - **This Device (`localStorage`):** Trip Form Panel Style (`panelMode`: Anchored Popover / Side Panel), kept per device to match different screen ratios.
- **Offline Persistence & Real-Time Multi-Device Sync:** Firestore IndexedDB offline persistence + live `onSnapshot` listeners so edits feel instant offline, auto-sync on reconnect, and reflect live across tabs/devices, with a quiet sync status indicator (`Synced`, `Syncing…`, `Offline`) inside Settings.

### Future Exploration (Post-Phase 2 Ideas)

- Shareable read-only atlas view or exportable static atlas image.
- Optional 3D globe projection toggle (while retaining flat 2D as the default).
- Optional dark muted theme toggle.
- "Want to visit" / wishlist secondary color state.
- Travel analytics leveraging structured trip dates (trips per year, travel history timeline, continents covered).

---

## 7. Core User Journeys

### Journey 1: First-Time User Explores and Logs Their First Trip

1. User opens the SPA and immediately sees the full-bleed, light editorial flat 2D world map-no onboarding wall, no login modal.
2. User moves the mouse across continents. Each hovered country subtly brightens and lifts slightly toward the viewer, displaying its name.
3. User clicks an unvisited country (e.g., Japan).
4. The country panel opens (defaulting to the Side Panel; user can also switch to Centered Modal or Anchored Popover) directly in the **Add Trip** form for Japan.
5. In the progressive date funnel, the user enters a Year (e.g., `2024`), optionally selects Month (`October`), optionally selects Day (`12`)-and optionally specifies an end date for a range-stopping whenever they leave a field blank (or leaving Year blank if they don't recall when they went).
6. User writes notes/memories and pastes a photo album link into the free-text area, then saves.
7. Japan immediately highlights in the visited accent color, the quiet visited counter updates, and the panel transitions to Japan's clean memory view showing the saved trip with a clickable album link.

### Journey 2: Returning User Revisits a Country & Adds a Repeat Trip

1. User reopens the application days later in the same browser.
2. On load, the app restores all saved trips from `localStorage` and immediately renders all visited countries in their highlighted color.
3. User clicks Japan (already visited). The panel opens in **Memory View**, displaying saved trips in chronological order with clickable photo album links.
4. User clicks **"+ Add trip"** to log a second visit (e.g., `2019` only), saves it, and sees both trips neatly ordered chronologically under Japan.

### Journey 3: Browsing the Global Chronological Trip Timeline

1. User clicks the discreet **"All Trips"** toggle in the corner HUD.
2. A clean chronological drawer opens listing every logged trip across all visited countries (most recent first or chronological order, with undated trips grouped neatly at the end under "Date not set").
3. Clicking any trip entry highlights/focuses that country on the map and opens its country memory view.

### Journey 4: Editing or Removing Trips

1. From a country's memory view, the user can **Edit** any trip's date or notes, or **Delete** an individual trip (with lightweight confirmation/undo if notes exist).
2. If the user deletes the **last remaining trip** for a country, that country is removed from the visited list, reverts to the muted unvisited base color, and updates the visited counter.

### Journey 5: Locating a Small Nation or Territory

1. User wants to log a geographically small nation or territory (e.g., Singapore, Monaco, Malta, Hong Kong, or French Polynesia).
2. User either zooms/pans smoothly into the region or clicks the collapsible search icon, types the name, selects the result, and immediately opens that country/territory's panel on the map.

---

## 8. Functional Requirements

Requirements are prioritized as **P0 (Must-Have for MVP)** and **P1 (Should-Have for strong MVP polish)**.

### FR-1: World Map Canvas & Cartographic Display

| ID | Priority | Requirement | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| FR-1.1 | P0 | **Flat 2D Default View:** The application opens directly into a flat 2D world map projection showing the full world at a glance. | On initial load, the inhabited world is cleanly framed in an area-respecting flat 2D projection (e.g., Equal Earth or Natural Earth) without scrolling or globe rotation. |
| FR-1.2 | P0 | **Countries-Only Minimalism:** The map displays only country/territory polygons and crisp outlines/borders. | No roads, cities, street grids, terrain shading, or commercial map labels are rendered. |
| FR-1.3 | P0 | **Full-Viewport Priority:** The map occupies the vast majority of the browser viewport across desktop and tablet screen sizes. | Floating corner controls stay compact and unobtrusive so ~85–90%+ of the viewport remains unobstructed map canvas. |
| FR-1.4 | P0 | **Broader ISO Country & Territory Granularity:** Map supports ~240 independently selectable countries and major territories (e.g., Greenland, Hong Kong, Puerto Rico, Taiwan, French Polynesia, French Guiana). | Selecting an autonomous or overseas territory highlights and stores trips for that territory independently rather than unexpectedly lighting up its sovereign parent nation (and vice versa). |

### FR-2: Visual States & Light Editorial Color Hierarchy

| ID | Priority | Requirement | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| FR-2.1 | P0 | **Light Editorial Muted Palette:** Ocean/canvas uses a warm off-white/stone surface; unvisited countries use calm muted neutral tones with crisp, delicate border lines. | Unvisited land is clearly distinct from ocean and neighboring borders while remaining visually understated like a modern print atlas. |
| FR-2.2 | P0 | **Visited Highlight Color:** Any country/territory with at least one saved trip renders in a distinct, refined highlight accent color. | At a glance, users immediately distinguish visited from unvisited entities, including multi-island nations where all constituent islands highlight together. |
| FR-2.3 | P0 | **Active / Selected State:** While a country's panel is open, that country remains visually distinguished on the map. | Users always maintain spatial context of which country they are viewing or editing. |

### FR-3: Hover & Tactile Elevation Interaction

| ID | Priority | Requirement | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| FR-3.1 | P0 | **Hover Highlight:** Moving the cursor over any country transitions it to a clear hover highlight state (distinct for both unvisited and visited states so visited status remains legible). | Visual change triggers immediately on pointer entry and smoothly resets on pointer exit. |
| FR-3.2 | P0 | **Forward Elevation ("Push Toward Viewer"):** Hovered countries appear subtly lifted/pushed toward the viewer (e.g., subtle scale, lift offset, and soft depth shadow). | The hovered country renders above adjacent borders without clipping behind neighboring polygons, with smooth motion and no "stuck" states during rapid mouse sweeps. |
| FR-3.3 | P0 | **Country Identification on Hover:** Hovering over a country displays its name (and optionally visit count/status if already visited). | Users can confidently identify unfamiliar or small countries before clicking. |
| FR-3.4 | P0 | **Multi-Polygon Cohesion:** Multi-island and non-contiguous nations (e.g., Japan, Indonesia, Greece, United States) highlight and elevate cohesively as one unit when any constituent landmass is hovered. | Hovering any island belonging to a country highlights the full entity consistently. |

### FR-4: Country Selection, Multi-Trip Memory View & Form

| ID | Priority | Requirement | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| FR-4.1 | P0 | **Smart Click Behavior (Unvisited vs. Visited):** Clicking an unvisited country opens the **Add Trip** form directly; clicking an already-visited country opens its **Memory View** listing all saved trips chronologically. | Zero extra clicks for first-time logging on an unvisited country; clean reading experience when revisiting a logged country. |
| FR-4.2 | P0 | **Multiple Trips per Country:** A single country can hold any number of distinct trip records, each with its own structured date and free-text notes. | Users can add additional trips via an **"+ Add trip"** action, and edit or delete individual trips independently. |
| FR-4.3 | P0 | **Structured Progressive ("Funnel") Date Input:** Trip date entry uses structured inputs (never free-text) following a progressive funnel: **Year -> Month -> Day**, plus an optional **End Date** (following the same precision/funnel) to express a date range (`YYYY-MM-DD` to `YYYY-MM-DD`, or coarser precision). | Users can stop at any step by leaving the next field blank-producing Year only (`YYYY`), Year + Month (`YYYY-MM`), exact Date (`YYYY-MM-DD`), or a Date Range. Invalid calendar combinations (e.g., Feb 30, or end date before start date) are prevented cleanly. |
| FR-4.4 | P0 | **Optional Year (Undated Visits Supported):** Entering a Year is encouraged but optional when saving a trip. | A user can still mark a country visited without knowing the year; undated trips display cleanly (e.g., *"Date not set"*) and sort after dated trips. |
| FR-4.5 | P0 | **Free-Text Memories & Auto-Clickable Links:** Each trip includes a multi-line free-text area for trip descriptions, memories, and external links (e.g., photo albums). | In Memory View, line breaks are preserved and URLs embedded in the text automatically render as clickable links opening safely in a new tab. |
| FR-4.6 | P0 | **Delete Trip & Unmark Country:** Users can delete any trip from Memory View. Deleting the last remaining trip for a country unmarks it as visited and returns it to the muted base color. | If a trip contains notes, a lightweight confirmation or undo prevents accidental loss. |
| FR-4.7 | P0 | **Dismiss Without Losing Unsaved Work:** Users can close the panel (close button, clicking outside, or pressing `Escape`) without accidentally saving incomplete entries. | Closing on an unvisited country leaves it unvisited; canceling an edit restores previously saved trip content. |

### FR-5: Three Switchable Panel Presentation Modes (MVP)

| ID | Priority | Requirement | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| FR-5.1 | P0 | **Three Presentation Modes:** The country Memory View / Add-Edit Trip UI supports all three presentation layouts in the MVP: **Side Panel** (default), **Centered Modal**, and **Anchored Popover** (positioned near the clicked country). | All three modes render the exact same trip data, date funnel, and actions with consistent visual polish. |
| FR-5.2 | P0 | **User-Switchable Preference:** A discreet control lets the user switch between Side Panel, Centered Modal, and Anchored Popover at any time, persisting the selected preference in `localStorage`. | Switching modes updates the presentation smoothly; reloading the app remembers the chosen mode. |
| FR-5.3 | P1 | **Viewport-Safe Positioning:** Anchored Popover automatically repositions within viewport bounds (avoiding clipping near screen edges) and gracefully adapts on small/mobile viewports where anchoring is impractical. | Panel content and save/close controls remain reachable regardless of which edge of the world map was clicked. |

### FR-6: Global Chronological "All Trips" Drawer

| ID | Priority | Requirement | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| FR-6.1 | P0 | **Hidden-by-Default Chronological Drawer:** A discreet corner control toggles an "All Trips" drawer displaying every trip across all visited countries in structured chronological order. | Remains hidden on initial load so the map owns the viewport; dated trips sort cleanly using their structured date values, with undated trips grouped neatly at the end. |
| FR-6.2 | P0 | **Map Synchronization:** Clicking a trip inside the "All Trips" drawer highlights/focuses the corresponding country on the map and opens its country Memory View. | Creates a cohesive link between the chronological timeline and geographic atlas. |

### FR-7: Map Navigation & Minimal Corner Controls

| ID | Priority | Requirement | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| FR-7.1 | P0 | **Smooth Zoom, Pan & Reset:** Users can zoom in/out, pan smoothly across continents, and reset back to the full world view with a single action. | Dense regions (Europe, Caribbean, Southeast Asia) and small islands become effortless to inspect and click. |
| FR-7.2 | P0 | **Quiet Visited Counter:** A minimal floating indicator displays the user's progress (e.g., `"12 visited"` or `"12 countries · 18 trips"`). | Updates immediately on trip creation/deletion without visually competing with the map. |
| FR-7.3 | P0 | **Collapsible Country Search:** A compact search icon expands into a quick-find input to search any of the ~240 countries/territories by name. | Selecting a search result focuses/zooms to the country on the map and opens its panel-ensuring microstates (Monaco, Vatican City, Singapore, Malta) are always easy to reach. |

### FR-8: Client-Side Data Persistence & Restoration (Phase 1)

| ID | Priority | Requirement | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| FR-8.1 | P0 | **Immediate Local Storage Persistence:** Every trip creation, edit, deletion, and UI preference change persists immediately to browser `localStorage`. | All visited highlights, trips, structured dates, notes, and selected panel mode survive page reloads and browser restarts on the same browser. |
| FR-8.2 | P0 | **Immediate Restoration on Load:** On application load, stored records are read from `localStorage` and all visited countries render in their highlighted state immediately. | Reloading reproduces the exact visual atlas state; clicking any visited country or opening "All Trips" shows all saved trips accurately. |
| FR-8.3 | P1 | **Resilience to Empty or Restricted Storage:** Empty storage loads a clean unvisited map; unavailable/corrupted storage never crashes the app and surfaces a calm, non-blocking notice. | App remains usable in private browsing or restricted environments with transparent user feedback. |
| FR-8.4 | P1 | **Phase 2 Migration-Ready Data Structure:** Records are keyed by stable ISO country/territory identifiers with a versioned schema wrapper so Phase 2 account sync can migrate Phase 1 local data cleanly. | No reliance on fragile display-name matching. |

### FR-9: Accounts, Authentication & Cloud Sync (Phase 2)

| ID | Priority | Requirement | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| FR-9.1 | P0 | **Anonymous-First Access:** Users can explore the map and log/edit/export trips in `localStorage` without ever creating an account or signing in. | Zero forced login prompts; signed-out experience remains identical in speed and capability. |
| FR-9.2 | P0 | **One-Click Google Sign-In:** Users can sign in with Google via Firebase Auth popup from either the top-right HUD (`Sign in`) or the Account card at the top of Settings. | Popup completes cleanly on `atlas.sabourau.lt` and `localhost`; user profile photo (or initial fallback), name, and email appear immediately. |
| FR-9.3 | P0 | **Top-Right HUD Avatar Replacement:** When signed out, the top-right pill shows `[All Trips \| Sign in \| ⚙]`. When signed in, it collapses to `[All Trips \| Avatar]` displaying the user's circular photo (or colored initial circle if no photo / image load error). | Clicking the circular avatar opens the Settings drawer (with Account details at the top). |
| FR-9.4 | P0 | **Seamless First-Account Migration:** Signing in for the first time (0 cloud trips) when local trips exist automatically saves all local trips and synced map settings to Firestore without interrupting the user. | Reloading or opening another browser with the same Google account immediately restores those trips. |
| FR-9.5 | P0 | **Interactive Local/Cloud Conflict Resolution:** When signing in and BOTH local trips and cloud trips are non-empty (and differ), an Interactive Conflict Dialog opens showing trip counts and offering **Merge both**, **Keep cloud trips**, and **Replace cloud with local**. | All 3 actions execute atomically without silent data loss; Merge deduplicates identical trip IDs (keeping the newer `updatedAt`) and matching content signatures. Returning users with 0 local trips load cloud trips silently with no dialog. |
| FR-9.6 | P0 | **Clean Sign-Out:** Clicking **Sign out** in Settings signs out of Firebase Auth, unsubscribes Firestore listeners, and clears local trip data from `localStorage`, returning to an empty anonymous atlas. | Shared browsers retain no private trip memories after sign-out, and signing back in later reloads cloud trips without false conflict dialogs. |
| FR-9.7 | P0 | **Synced vs. Per-Device Settings:** Settings separates **Synced Settings** (`mapProjection`, `showAntarctica`, stored in Firestore `users/{uid}`) from **This Device** (`panelMode`, stored in `localStorage`). | Changing Map Display syncs across devices; changing Panel Style stays local to each browser/screen ratio. |
| FR-9.8 | P0 | **Offline Persistence & Live Multi-Device Sync:** While signed in, Firestore offline persistence caches data locally and `onSnapshot` listeners reflect edits live across tabs/devices. Settings displays a quiet sync status indicator (`Synced`, `Syncing…`, `Offline`). | Edits made while disconnected persist across reloads and sync automatically upon reconnection; remote changes appear without manual refresh. |
| FR-9.9 | P0 | **Account & Cloud Data Deletion:** Signed-in users can delete their cloud data and Firebase Auth account from Settings behind a red confirmation modal. | All `users/{uid}/trips/*` documents and `users/{uid}` are deleted, the Firebase Auth account is removed (re-authenticating via Google popup if required by Firebase), and the app returns cleanly to an empty signed-out atlas. |
| FR-9.10 | P0 | **Per-User Data Isolation (Security Rules):** Cloud Firestore Security Rules enforce strict ownership (`request.auth != null && request.auth.uid == uid`) and schema validation on every read and write. | No authenticated or unauthenticated client can read, list, modify, or delete another user's profile or trip documents. |

---

## 9. Conceptual Data Model (User-Facing)

Without prescribing technical implementation or backend schema, the user's atlas consists of **Trip Records** grouped by canonical country/territory identifier, plus lightweight **UI Preferences**:

### Trip Record

| Attribute | Description | Required? |
| :--- | :--- | :--- |
| **Trip ID** | Unique identifier for each individual trip entry (enables multiple trips per country). | System-managed |
| **Country / Territory Code** | Standardized ISO identifier (~240 entities) linking the trip to its map geometry. | Required |
| **Start Date (Structured)** | Structured components: `year` (optional), `month` (optional, requires `year`), `day` (optional, requires `year` & `month`). | Optional (encouraged) |
| **End Date (Structured)** | Optional structured range end (`year`, optional `month`, optional `day`), validated to be on or after Start Date. | Optional |
| **Notes / Memories** | Multi-line free-form text supporting stories, reflections, and external photo album URLs. | Optional |
| **Created / Updated Timestamps** | System-managed timestamps (tie-breaker for sorting & Phase 2 sync readiness). | System-managed |

### Derived Country State

- **Visited Status:** Derived automatically - a country is **visited** if it has `>= 1` Trip Record, and **unvisited** if it has `0` Trip Records.

### UI Preferences & Cloud Storage Layout (Phase 2)

- **Synced Settings (Firestore `users/{uid}` when signed in; `localStorage` fallback when signed out):**
  - `mapProjection`: `'flat'` (default) | `'globe'`
  - `showAntarctica`: `false` (default) | `true`
  - `updatedAt`: ISO-8601 timestamp
- **Per-Device Settings (always `localStorage`):**
  - `panelMode`: `'popover'` (default) | `'side-panel'`
- **Cloud Trip Records (Firestore `users/{uid}/trips/{tripId}`):**
  - One document per `TripRecord` (`id`, `countryCodes[]`, optional `startDate`, optional `endDate`, `notes`, optional `stopovers[]`, `createdAt`, `updatedAt`). Keeps individual writes small and atomic, avoids the 1 MB single-document cap, and cleanly supports per-trip conflict merges and offline mutations.

---

## 10. Non-Functional Requirements

### Usability & Ease of Use

- **Zero-instruction clarity:** A new user understands how to hover, click, and log a trip within 5 seconds-no blocking onboarding modals.
- **Fast progressive entry:** The Year -> Month -> Day (+ optional End Date) funnel feels quick and forgiving, never making date entry tedious.

### Performance & Responsiveness

- **Fluid hover & map feel:** Hover highlighting, forward elevation, and pan/zoom respond instantaneously without jitter or frame drops across dense borders (e.g., Europe).
- **Fast initial render:** The world map and persisted visited states render cleanly on load with no jarring flash of unvisited state.

### Device & Input Compatibility

- **Desktop-first excellence, touch-friendly fallback:** Mouse hover lift + click is optimized for desktop pointers. On touch devices, tapping a country opens its panel cleanly (automatically using a viewport-safe layout if Anchored Popover does not fit comfortably).
- **Reduced motion respect:** Honors OS-level "prefers reduced motion" by softening or eliminating elevation/slide animations.

### Accessibility

- **Color contrast & clarity:** Light editorial palette maintains clear visual distinction between ocean, muted unvisited land, borders, visited highlight, and hover state-including for common color-vision deficiencies.
- **Keyboard support:** All forms, search, drawers, and panel modes support logical tab navigation, clear focus states, and `Escape` to dismiss.

### Privacy & Local-Only Transparency (Phase 1)

- All trip memories stay strictly in the user's browser (`localStorage`) in Phase 1; no data is transmitted externally.

---

## 11. Edge Cases & Product Rules

| Scenario | Desired Product Behavior |
| :--- | :--- |
| **Saving a trip with no date and no notes** | Allowed - marks the country as visited with one undated trip (*"Date not set"*), letting users quickly build their map and fill in details later. |
| **Sorting mixed-precision structured dates** | Chronological sorting compares structured dates deterministically (e.g., `2024-10-12` vs `2024-10` vs `2024`, using Start Date for ranges; undated trips appear grouped cleanly at the end under *"Date not set"*). |
| **Date funnel validation** | Month cannot be entered without Year; Day cannot be entered without Year + Month; invalid calendar days (e.g., April 31) and End Dates earlier than Start Dates are prevented with clear inline guidance. |
| **Deleting the last trip of a country** | Unmarks the country as visited, returns it to the muted base color, and updates the visited counter. |
| **Tiny nations & territories (Monaco, Vatican City, Singapore, Malta, Maldives)** | Reachable both by zooming into the map and via the collapsible country search, which focuses and opens the country cleanly. |
| **Anchored Popover near screen edges or on narrow screens** | Dynamically flips/clamps inside the viewport so it never clips off-screen; on narrow mobile viewports, falls back cleanly to a readable sheet/modal presentation. |
| **Hovering rapidly across dense borders** | Only one country is elevated/highlighted at a time; no queued animations or stuck elevated polygons. |
| **Unsaved changes in Add/Edit Trip form** | Closing while dirty (typed notes/date) protects against accidental loss (e.g., lightweight confirm or explicit Cancel vs. Save). |
| **Browser local storage unavailable or full** | App remains interactive for the session and displays a calm, non-blocking warning that changes cannot be persisted locally. |
| **Signing in with both local trips and existing cloud trips** | Opens the Interactive Conflict Dialog with counts and 3 clear options (**Merge both**, **Keep cloud trips**, **Replace cloud with local**) before writing to Firestore or overwriting local state. |
| **User loaded Demo/Mock trips while signed out, then signs into real account** | Interactive Conflict Dialog catches the mismatch so the user can choose **Keep cloud trips** and avoid polluting their cloud atlas with mock data. |
| **User clicks Sign out on a shared computer** | Local trip cache is cleared immediately, returning to an empty anonymous atlas; per-device `panelMode` preference stays intact. |
| **User edits trips while signed in and offline** | Firestore IndexedDB offline cache persists edits immediately, Settings displays `Offline — changes saved locally`, and changes sync automatically once back online. |
| **Google profile picture missing or blocked (`photoURL` 403/404)** | Avatar circle automatically falls back to a crisp editorial initial badge derived from `displayName` or `email`. |
| **Deleting account after a long-lived session (`auth/requires-recent-login`)** | App transparently prompts Google popup re-authentication (`reauthenticateWithPopup`) before finishing Firestore cleanup and Auth account deletion. |

---

## 12. Success Metrics & KPIs

### Phase 1 (Local-Only MVP) Success Criteria

| Category | Metric / Signal | Target for Phase 1 |
| :--- | :--- | :--- |
| **Core Task Completion** | First-time users log a visited country with a structured date + notes/link, add a second trip, view the "All Trips" timeline, reload the page, and verify restoration without guidance. | **100% completion** in usability walkthroughs; first trip logged in **< 20 seconds**. |
| **Visual & Aesthetic Bar** | Qualitative alignment against the light editorial restraint inspired by `wherewelive.bogachev.fr` (uncluttered map dominance, crisp borders, tactile hover lift, calm palette). | Positive sign-off from Product & Design; zero visual clutter complaints. |
| **Presentation Mode Evaluation** | All three panel modes (Side Panel, Centered Modal, Anchored Popover) work cleanly across desktop sizes so stakeholders can compare and validate UX feel. | Smooth switching and zero viewport clipping across all three modes. |
| **Interaction Smoothness** | Perceived responsiveness of hover elevation, pan/zoom, and search-to-focus across dense continents. | Smooth, jitter-free interaction on standard laptops. |
| **Data Reliability** | Persistence accuracy across multi-trip create/edit/delete/reload scenarios in major desktop browsers. | **0% data loss** and accurate chronological ordering across mixed date precisions. |

### Phase 2+ Growth & Engagement Metrics (Once Accounts/Backend Launch)

- **Activation Rate:** % of new users who log at least 3 visited countries in their first session.
- **Memory Richness:** % of trips containing notes and/or clickable photo album links.
- **Repeat Visit Depth:** % of users logging multiple trips per country and browsing the chronological "All Trips" view.
- **Local-to-Cloud Migration Success:** % of returning Phase 1 users who seamlessly carry their `localStorage` atlas into an authenticated account.

---

## 13. Resolved Product Decisions Log

All open alignment questions from v1.0 have been resolved before development:

| Topic | Final Decision |
| :--- | :--- |
| **Trips per Country** | **Multiple dated trips per country** from day one; country stays visited while it has `>= 1` trip. |
| **Visit Date Input** | **Structured progressive ("funnel") date input** (Year -> Month -> Day, plus optional End Date for ranges). No free-text dates, ensuring reliable chronological sorting and future analytics. |
| **Undated Visits** | **Year is optional** (encouraged); undated visits are allowed and sort gracefully at the end under *"Date not set"*. |
| **Click Experience (Visited vs. Unvisited)** | Unvisited country opens **Add Trip form** directly; visited country opens **clean Memory View** with chronological trips, auto-clickable links, "+ Add trip", and per-trip Edit/Delete. |
| **Global Trip Timeline** | Included in Phase 1 as a **discreet, hidden-by-default "All Trips" chronological drawer** synced with the map. |
| **Panel Presentation Style** | **All 3 modes in MVP** (**Side Panel** default, **Centered Modal**, and **Anchored Popover**) as a user-switchable preference persisted locally. |
| **Color Theme** | **Light editorial muted palette** by default (warm off-white/stone ocean, muted neutral-gray unvisited land, refined highlight accent for visited countries). |
| **Country & Territory Granularity** | **Broader ISO countries & major territories (~240 independently selectable entities)** so places like Greenland, Hong Kong, Puerto Rico, Taiwan, and French Polynesia highlight independently. |
| **On-Canvas Minimal Controls** | Minimal floating corner controls: **zoom/pan + reset**, **quiet visited counter**, **collapsible country search**, **"All Trips" toggle**, and **panel-mode switcher**. |
| **Phase 1 Export / Import Backup** | Added in Phase 1 post-MVP polish as JSON export/import in Settings; retained alongside Phase 2 cloud sync for user data portability. |
| **Phase 2 Auth & Cloud Stack** | **Firebase Auth + Cloud Firestore (Spark free tier)** — zero backend server, never pauses on inactivity, works directly from GitHub Pages with strict per-user Security Rules. |
| **Phase 2 Sign-In Provider** | **Google Sign-In only** (1-click popup; automatic avatar + name/initial; zero password/email management). |
| **Phase 2 Top-Right HUD** | Signed out: **`[All Trips \| Sign in \| ⚙]`**. Signed in: **`[All Trips \| Avatar]`** (circular user photo or initial; clicking opens Settings). |
| **Phase 2 Conflict Resolution** | Silent upload when `0` cloud trips; silent load when `0` local trips; **Interactive Conflict Dialog** (**Merge both** / **Keep cloud trips** / **Replace cloud with local**) whenever both local and cloud trips exist. |
| **Phase 2 Sign-Out Behavior** | **Clear local trip cache on sign-out** to protect shared devices and prevent false conflict prompts on next login. |
| **Phase 2 Settings Sync Split** | Two explicit sections in Settings: **Synced Settings** (`mapProjection`, `showAntarctica` in Firestore) and **This Device** (`panelMode` in `localStorage`). |
| **Phase 2 Sync Strategy** | **Firestore offline persistence + live `onSnapshot` sync** with quiet sync status badge (`Synced`, `Syncing…`, `Offline`) in Settings. |
| **Phase 2 Account Controls** | Account card at top of Settings with **Sign out** and red-confirmed **Delete account & cloud data**. |
