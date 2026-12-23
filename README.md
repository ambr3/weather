# Seclusa Weather

A private weather PWA — no tracking, no ads, no cookies.

- Open: https://ambr3.github.io/weather/
- Data: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0)
- Licence: [GPL-3.0](LICENSE)

## What goes online

- Pressing Search sends the city name to Open-Meteo’s geocoding service. Typing alone sends nothing. If names match several places, choose one before its weather is requested.
- Open-Meteo receives the chosen place’s coordinates, rounded to two decimal places, for forecast and air quality. Manual refresh sends those coordinates again. Weather never asks for device location.
- Auto-refresh is off by default. Turning it on allows updates for the saved place while Weather is visible, including on reopen. Changing units does not call Open-Meteo.
- Weather keeps one forecast and place in browser storage, for up to three days after the last successful search or manual refresh. It checks expiry while open and when it next opens. Automatic updates do not extend the deadline.
- **Settings → Help → Erase my data** clears Weather’s saved forecast and settings. It leaves the offline app files and any legacy shared browser keys untouched so other Seclusa apps are not affected. Weather will not re-import those old keys after erasure.

## Hosting and updates

The app and offline page use a meta Content Security Policy. Full framing protection and a permissions policy require HTTP response headers. On a host that supports custom headers, send `Content-Security-Policy: frame-ancestors 'none'`, `X-Frame-Options: DENY`, `Permissions-Policy: geolocation=(), camera=(), microphone=()`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: no-referrer`. The JavaScript framed-page guard is a fallback, not an equivalent. Apps under the same GitHub Pages hostname share a browser origin; storage namespacing prevents accidental collisions, not access by other same-origin code.

The service worker installs an entire offline shell before activating. Release together: update the worker cache version and all asset version references in both HTML pages, then publish the complete folder. Serve `index.html` and `sw.js` with revalidation where the host permits it.

## Sun & Moon globe

The globe uses bundled [NASA Blue Marble](https://visibleearth.nasa.gov/collection/1484/blue-marble) and [NASA Black Marble](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/) imagery. These are satellite composites, not live clouds or lights. The Sun and Moon are calculated offline from the selected place and time. Rise and set use a level sea-level horizon and standard atmospheric refraction; hills, height and actual air conditions can change what you see.

Run the globe's numerical and edge-case tests with `node --test tests/earth-sky.test.cjs`. The tests use fixed [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/) reference positions and do not call the network.

## Disclaimer

These projects are built by a hobbyist with AI coding tools, mainly Cursor. I review the code as well as I can, but I'm not a professional software developer, and the code has not been independently security audited.

I've kept these apps static, with no server-side code, to limit the risk. Even so, use them at your own risk. I'd avoid relying on them for anything that handles sensitive data or needs strong security.

The code is open source, so anyone is welcome to read, improve, or fix it. If you spot a security issue or a bug, please open an issue or a pull request.
