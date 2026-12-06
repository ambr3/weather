# Changelog

All notable changes to **Seclusa Weather**.

## Unreleased

## 0.9.14 — 2026-12-06

- Hardened security, privacy, and service worker isolation: weather-namespaced localStorage keys (`seclusa.weather.settings`, `seclusa.weather.data`), strict SW scope & cacheable-response guards, `credentials: 'omit'` + 2-decimal coordinate rounding in `api.js`, full frame-bust DOM clearing, HTML attribute escaping in `UI._esc`, `Intl.DateTimeFormat` timezone validation, 512 KiB storage size cap, and offline-safe `Erase my data`.
- Fixed midnight `hourKey`/`rollHour24` date rollover, DST midday date parsing, stale-cache today indexing across Current/Details/Forecast/Graphs, snowfall labeling in hourly hero & day drawers, `#tempGrad` SVG gradient stops & smooth curve clamping, first-visit SW reload loop, async search/unit/background-refresh races, pull-to-refresh idle visibility & offline handling, light/dark contrast tweaks, keyboard-accessible Pressure unit toggle, and dark-mode `offline.html`.
- Removed unused `_headers`, `.htaccess`, and stray flowchart draft files; fixed `assets/fonts/OFL-DM-SANS.txt` copyright header and expanded smoke checks.

## 0.9.13 — 2026-12-06

- Consolidated Theme, Units, and Help into a single Settings menu beside the app name; active city now lives in the search bar with Updated and local time side-by-side underneath.
- Replaced the Forecast day popup modal with inline expandable day drawers (`Feels like`, `Rainfall`/`Snowfall`, `UV high`, `Rise`, `Set`, `Daylight`, `Sun`) and added small `Day` / `Night` labels under forecast temps.
- Added layered translucent card surfaces, condition-reactive Hourly hero glow + subtle hero icon animations, interactive hover/tap-to-inspect chart scrubbers, and compact SVG gauges for Humidity, UV, Pressure, and AQI.

## 0.9.12 — 2026-12-06

- Removed the hourly popup modal and moved all 10 hourly detail stats inline into the top of the Hourly Forecast card; tapping any hour updates the panel in place with a Back to Now reset.
- Removed the unlabeled daily high/low beside the live temperature in the Hourly Forecast header.
- Removed the orange border, top bar, and glow from the Forecast day modal in favour of neutral card/border styling.
- Added `1 day`, `7 days`, and `14 days` range switching to Temp, Precip, and Solar graphs, fixed overlapping x-axis labels, and fixed legend swatch colours.
- Clocks now roll past Summer/Winter change dates forward to the next upcoming change and list the soonest change first.

## 0.9.11 — 2026-11-30

- A city pick or Use my location can no longer be replaced by an in-flight search.
- Wall-clock times stay on the city's clock through a spring-forward gap on this device.
- The day card's rainfall or snowfall is the sunrise-to-sunset total, or dusk-to-dawn after sunset.
- A slow first load waits for the page instead of showing the offline screen. The chart redraws from its own data.
- Removed unused Store and Theme exports, the unused toolbar id, the unused daily rain total, and the unused dark phone screenshot.

## 0.9.10 — 2026-11-30

- Removed dead JS helpers, unused CSS rules/keyframes, unused SVG filter defs, and unused Open-Meteo API request fields.
- Removed 8 unused legacy `icon-*` assets and dropped them from the service worker precache list.
- Updated the How-to-use help note to reference the Details card.

## 0.9.9 — 2026-11-30

- Simplified README in plain English and added hobbyist/AI disclaimer.

## 0.9.8 — 2026-11-30

- Removed the standalone Now card; Hourly Forecast now leads with a compact Now band on top, upcoming hours below, and a tap-to-enlarge hint.
- Moved the active place heading beside the search bar on wide/landscape screens and centred beneath it in portrait.
- After sunset, Today's forecast row, icon, chance, and enlarged summary switch to dusk-to-dawn (sunset to next sunrise).
- Styled enlarged hourly and day modals in Seclusa orange.
- Simplified the Theme menu to System, Light, and Dark only (removed Sky background colour swatches and custom colour picker).

## 0.9.7 — 2026-11-27

- Day icons, day-row percentages, the small rain/drizzle word, and enlarged day summaries now use the hours from sunrise up to sunset (with night hours staying on the hourly strip, and an after-sunset fallback for today).
- The Now card uses its own picture and chance from the current hour through tonight, and collapses evening plus overnight into "tonight".
- Day and Now summaries name what every percentage is a chance of, keeping drizzle as drizzle and using plain phrasing.

## 0.9.6 — 2026-11-25

- Day cards and the Now card say the day's picture in plain language. A high chance on a clear or cloudy day says whether those hours stay dry, bring drizzle, or are split between the two.

## 0.9.5 — 2026-11-25

- A high chance with a clear or cloudy day icon says the picture is on the most hours, then when that chance falls, and whether those hours are dry or show drizzle, rain, snow, or thunder. The Now card uses the same split. "All day" is only when every hour is that picture.

## 0.9.4 — 2026-11-25

- Chance timing on the Now card and the day card runs in clock order: early morning, morning, midday, afternoon, evening. Tonight is only the hours after midnight still ahead.

## 0.9.3 — 2026-11-25

- A day card opens with a short summary: the day's sky, the same chance as the row, and when that chance falls.
- The forecast footer says to tap a day for more, under the swipe mark.

## 0.9.2 — 2026-11-25

- Forecast rows stay inside the card width on narrow and zoomed mobile screens (110%+ zoom) so the low-temperature column is never pushed off-screen.

## 0.9.1 — 2026-11-24

- Empty chart views keep the "Swipe to change chart" mark, matching charts with data.
- Removed unused CSS left over from the old Now-card extra row.

## 0.9.0 — 2026-11-24

- The wind compass leads with the speed and where the wind is from. Today's wind is a short grid.
- The Now card shows the high and low beside the temperature. Humidity, wind, pressure and the rest stay on Details.
- Forecast highs read brighter than lows, and the chance sits in its own column. Today, the current hour, and the selected chart use the same orange.
- The Open-Meteo credit stays in the header next to the forecast. The licence link is the real licence page. Swipe marks stay on the forecast, hourly strip, and chart.

## 0.8.4 — 2026-11-24

- The daily icon is whichever icon is on the most hours of that calendar day, including before sunrise. Tomorrow morning stays on tomorrow. The word matches that icon, and a cloud hour is not called rain.
- The Now sentence, the day chance, and the conditions line only name rain, snow, or thunder for hours that show that icon. A later day with hourly stamps does not fall back to the daily chance maximum. The 24-hour chart says chance of precipitation, not rain.

## 0.8.3 — 2026-11-19

- Rain, drizzle, snow, and thunder show only when the chance is at least 50% and some precipitation is forecast. Below that the sky stays cloud or sun, and the percentage is still shown. One wet hour no longer renames the day. The Now chance is this hour.
- The Now card states today's outlook in a sentence, including whether rain is this morning, this afternoon, tonight, or all day. The day detail no longer repeats that sentence.
- Tonight's chance includes the hours after midnight still on the hourly strip, and the sentence uses that same upcoming rain, snow, or sky.

## 0.8.2 — 2026-11-17

- Daily High/Low uses daytime high and the coming overnight low (sunset→next sunrise), not Open-Meteo’s midnight-to-midnight min. Incomplete overnight coverage (e.g. last forecast day) keeps the API pair so lows are not evening-only.

## 0.8.1 — 2026-11-14

- iPhone/iPad home-screen status bar is solid black instead of see-through (stops the top blur).

## 0.8.0 — 2026-11-10


- Day and hour conditions keep Open-Meteo's own weather codes when rain or snow is real; drizzle is not renamed to rain.
- Rain chance is shown as Open-Meteo's daily or hourly figure, including days with no rain total.
- UV next to current weather is this hour; the day's high is labeled separately.
- Temperature graph starts from the live reading.
- Now-hour chip no longer uses a curved inset accent (looked like a smile); hourly strip inset no longer clips at the card edge.

## 0.7.23 — 2026-11-07

- Theme colour swatches spread across the menu instead of leaving a gap on the right.

## 0.7.22 — 2026-11-06

- Orange ruled lines faded further (shared theme).
- Hourly forecast keeps only the hours near the screen in the page.
- Solid background colours are defined once, in the shared theme.
- The opening “search for a city” line is no longer shown as an error.

## 0.7.21 — 2026-11-03

- Theme sky palette: teal, orange, and purple swatches (2×6 grid with lines / black / white / custom).

## 0.7.20 — 2026-11-03

- Theme menu stays on-screen in mobile portrait (no longer clipped off the left edge).
- Locate errors no longer wipe a newer successful search/load.
- Local time parse refined across DST spring-forward mornings.
- Service worker: wait for asset cache writes; slightly longer network timeout; reload on controller change.
- Weather-cache unit fields validated; duration formatter rejects non-finite values.

## 0.7.19 — 2026-11-03

- Orange lines sky fills the page again (opaque body no longer covers `body::before`); line/wash strength kept quiet now that the full page paints.
- Startup cache no longer overwrites unit prefs with stale kmh/km from an old snapshot.

## 0.7.18 — 2026-11-03

- Sky colour picks apply to Day and Night until you set them apart (factory night-black no longer hides a Day colour after sunset).
- Theme menu opens on the live Day/Night sky slot so the swatch you tap is the one on screen.

## 0.7.17 — 2026-11-03

- Live clock keeps night mode when sun times are missing (falls back to API `is_day` instead of forcing day).
- Boot restores the last day/night sky slot so the night background paints before weather loads.
- Moon orb falls back to tomorrow’s rise when Open-Meteo omits both of today’s rise and set.

## 0.7.16 — 2026-11-03

- Custom sky colour updates stick (`window.Utils` is exposed so live picks actually paint; was stuck on the boot/default blue).

## 0.7.15 — 2026-11-03

- Solid sky backgrounds use contrasting cards/type (light frosted cards on colour/white; dark cards only on near-black) so Dark mode no longer leaves white labels on a white page.

## 0.7.14 — 2026-11-03

- Moon orb returns when Open-Meteo omits moonrise or moonset for the calendar day.

## 0.7.13 — 2026-11-03

- Fix sky background colours not applying (legacy swatch migration + live preview).
- Theme toolbar pill always labelled Theme (not Dark/Light).
- Day/Night colour picks preview immediately; sun period still switches them live.
- Footer Open source link points at the GitHub repo.
- Compact centred toolbar; larger brand card; Remember control removed (3-day last-used memory).

## 0.7.12 — 2026-11-02

- Mobile portrait header: keep settings clear of the title (clip/ellipsis, hide motto on narrow screens).

## 0.7.11 — 2026-11-02

- Portrait header: keep settings top-right beside the app name; Open-Meteo credit stays on the row below.

## 0.7.10 — 2026-11-02

- Sky-tinted grid and surfaces: day baby-blue / night black (light) or white (dark), shared across page, shell, and cards.
- Header and footer as elevated shell cards; settings squircle moved into the header.
- Drop fixed-layer `drop-shadow` so the grid no longer flickers while scrolling.
- Default units: °C, mph, miles.

## 0.7.9 — 2026-11-02

- Align `Permissions-Policy` metas with header samples (`browsing-topics=()`).
- Drop HSTS `preload` from `_headers` / `.htaccess` (keep long `max-age` + `includeSubDomains`).
- Fold phantom 0.7.7 notes into 0.7.8; smoke guards Permissions-Policy parity and no-HSTS-preload.

## 0.7.8 — 2026-11-02

- README: accept Observatory **B** on GitHub Pages (missing XFO/XCTO are server-header limits, not app holes); link the scan PDF.
- Harden HTTP header files and CSP metas (`default-src 'none'`, XCTO, XFO, COOP/CORP, HSTS). Keep `_headers` / `.htaccess` for hosts that honour them; no Cloudflare / A+ chase. GitHub Pages still cannot emit them, so live Observatory stays ~B.

## 0.7.6 — 2026-11-02

- Background grid: blue in light mode, cool grey in dark mode (replaces the warm orange lines). Cache bump so installs pick up the new colours.

## 0.7.5 — 2026-11-02

- First pass at blue/grey grid colours (superseded by 0.7.6 cache bump).

## 0.7.4 — 2026-11-02

- Fixed search-bar location button (duplicate `locationBtn` id left it unbound).
- Restored Cloudflare `_headers` (CSP with Open-Meteo hosts, `frame-ancestors`, `X-Frame-Options`).
- Aligned service-worker cache/version with the app (`v0.7.4`); precache now includes `seclusa-base.css` and the split UI scripts.
- Forecast detail modal restores focus to the control that opened it.
- Unit/prefs and forecast snapshot now live in `Store` (`seclusa.settings` / `seclusa.data`), with one-time migrate from the old flat keys.
- Split `ui.js` into `ui.js` + `ui-current` / `ui-details` / `ui-forecast` / `ui-modal` / `ui-chart`.
- Footer open-source link points at `LICENSE` (works when this folder is its own Pages site).
- `test.sh` sources the shared toolchain so `node` is on `PATH`.

## 0.7.3 — 2026-10-27

- Incomplete version stamp: footer/manifest/`?v=` moved to 0.7.3 while the service worker stayed on 0.7.2. Superseded by 0.7.4.

## 0.7.1 — 2026-10-27

- New black-and-white theme shared with the other Seclusa apps. Light, dark or system.
- Privacy: coordinates are rounded to about 1 km, and the saved place and forecast last 3 days.
- New "Remember" switch in settings. Turning it off stops the app saving your last place and clears it.
- Stricter security headers and service-worker caching.
- Help text and README updated for the above.

## 0.6.18 — 2026-10-26

### Changed
- UI rewrite: adopted seclusa-base.css theme (black and white with orange accent). Simplified colors, kept layout and all working engines.

### Version / SW cache **0.6.18**

## 0.6.17 — 2026-10-26

### Changed
- Minor: slightly more visible settings pill background.

### Version / SW cache **0.6.17**

## 0.6.16 — 2026-10-26

### Changed
- Performance: removed backdrop-filter, text-shadow, box-shadow blur, SVG glow filters, and entrance animations that caused checkerboarding on Android Chrome during fast scroll. Added compositor layer promotion (translateZ) to cards.
- Visual: larger and bolder settings bar icons (20px, 2.5 stroke), bolder base font weight, theme toggle now shows sun/moon icon.
- Polish: subtle linear gradient background restored, moderate shadow depth.

### Version / SW cache **0.6.16**

## 0.6.15 — 2026-10-26

### Changed
- Bug fixes: search no longer hangs on "Fetching weather..."; failed requests no longer show the previous city's forecast; detail modal no longer reopens itself; auto-refresh no longer closes an open modal; dates and times use the place's timezone; night theme matches day; auto-refresh restarts when coming back online; location errors report the right cause.
- Test scripts: precache check now covers every entry; http:// scan now covers real files; added regression guards.

### Version / SW cache **0.6.15**

## 0.6.14 — 2026-10-26

### Changed
- Version bump for site ship.

### Version / SW cache **0.6.14**

## 0.6.13 — 2026-10-26

### Changed
- Service worker: cache misses now return a real error response instead of undefined/null; added 4s network timeout for faster offline fallback
- Service worker: CACHE_NAME derived from VERSION; manifest.json versioned in precache list; skipWaiting moved into install chain
- Manifest: added lang and screenshots entries
- Smoke checks: verify manifest version and derived CACHE_NAME

### Version / SW cache **0.6.13**

## 0.6.12 — 2026-10-24

### Changed
- Settings pill: theme now shows Light/Dark; pill font and pop animation
- Version / SW cache **0.6.12**

## 0.6.11 — 2026-10-24

### Changed
- Current weather card: added humidity, wind, gusts, visibility, pressure, dew
  point, UV and cloud cover; removed sun/moon rise and set times
- Settings pill: combined header controls into one pill with pill-style items;
  fixed mobile alignment
- Scroll flicker fixed; rain description adjusted

### Changed
- Version / SW cache **0.6.11**

## 0.6.10 — 2026-10-24

### Fixed
- Scroll: no more brief black/white flash when scrolling (page background now
  matches the app background)
- Earth arc: removed the “Day” / “Night” wording from the orbit marks
- Forecast icons: drizzle-coded slots with real precipitation (or a high rain
  chance) now show the rain icon instead of drizzle

### Changed
- Version / SW cache **0.6.10**

## 0.6.9 — 2026-10-17

### Fixed
- Forecast refresh: no silent no-op when coords only live on the current view; refresh button spins while loading
- Service worker: network-first for app assets (cache-first could stick Refresh / deploys on stale shell)

### Changed
- Version / SW cache **0.6.9**

## 0.6.8 — 2026-10-16

### Fixed
- PWA install icon: manifest uses only opaque sheet PNGs (`pwa-*.png`); removed SVG icon entries that rendered black on install
- Install splash `background_color` set to white to match sheet icons

### Changed
- Version / SW cache **0.6.8**

## 0.6.7 — 2026-10-16

### Changed
- Splash and header logo use the white+black sheet icon (no old yellow sun SVG)
- CSP meta: drop ignored `frame-ancestors` (headers keep clickjacking defense)
- SW activate / erase-data only touch `seclusaweather-*` caches; fetch uses scoped match
- Version / SW cache **0.6.7**

### Added
- README screenshots from the live site (phone light/dark + desktop)

### Changed
- Shortened README to match Seclusa Solitaire style
- Cropped README screenshots; show on one row with no gaps between images
- README “A note from me” links to the Seclusa about page
- CSP meta aligned with `_headers` (`connect-src 'self'`, `worker-src`, `manifest-src`)
- Version **0.6.5**

### Fixed
- Saved place (`lastLat`/`lastLon`) now expires with the same 7-day TTL as weatherCache

### Added
- Hourly day tabs (Today / Tomorrow / weekday) with swipe sync; “Swipe hours” above the tabs, “Swipe days” below; tap a tab or in-strip day marker to jump.
- Earth arc N / E / S / W marks; they swap places with the night disc flip (text stays upright).

### Fixed
- On-device `weatherCache` now expires after 7 days and rejects oversized / malformed AQ payloads (matches privacy claim).
- Service worker same-origin cache write uses `URL.origin` (not string prefix).
- Stored units / wind / chart / city / lat-lon preferences validated on load.
- `getUVLevel` / `getAQILevel` / `formatVisibility` reject null/NaN instead of treating them as valid.
- README self-cleaning cache row corrected (no SW API cache; localStorage TTL).

## 0.6.4 — 2026-09-29

### Fixed
- Service worker no longer intercepts Open-Meteo requests (was synthesizing 503 offline JSON and breaking search/refresh on the hosted site). Offline forecasts stay in `localStorage` only.

### Changed
- Shipping version / SW cache **0.6.4**.

## 0.6.3 — 2026-09-29

### Fixed
- Silent refresh no longer cancels in-flight search/locate (`_userBusy` + no shared seq bump).
- Service worker: geocoding is network-only (no search-history cache); prune clears legacy geocode entries; activate prune timer is not duplicated.
- Offline page styles moved out of inline `<style>` (CSP `style-src 'self'`).
- Weather cache load validates `current` / hourly+daily `time[]` shapes before use.

### Changed
- Fresh install / after erase: no silent London default — empty start until search or locate.
- Dropped Open-Meteo `preconnect` on first paint (contact only when fetching).
- Escape more summary/celestial/hourly text sinks into `innerHTML`.
- Hourly forecast is a Now→forward horizontal strip (time, icon, temp, rain%) with in-flow day markers.
- Night earth flip only rotates the disc paint; sun/moon keep the same orbit path.
- Shipping version / SW cache **0.6.3**.

## 0.6.2 — 2026-09-28

### Added
- Local summer/winter clock-change dates under Sun & Moon (browser `Intl` tzdata only; no network).

### Changed
- Sun / Moon / Clocks in mobile-first stacked panels with soft squircles; 2-col Sun/Moon from 640px.
- Clearer Rise–set / UV / Solar / Summer / Winter labels; orbit mark Noon → Day.
- Open-source footer link points at the same-origin OSS page.

## 0.6.1 — 2026-09-28

### Changed
- Hourly day pages (swipe L/R), full Today, compact cells, equal-height pages, stacked mobile pager.
- Section titles outside pills (Forecast, Hourly, Graphs, Details, Wind, Sun & Moon).
- Shared Open-Meteo `dayOutlook` / `hourIcon`; rain % and icons gated on real precip.
- Earth night flip (dark + stars on top); Wind as its own section.

### Removed
- 24h / All hourly tabs.

## 0.6.0 — 2026-09-27

### Changed
- Local fonts (DM Sans / Sora); UI polish; CSP without `unsafe-inline`.
