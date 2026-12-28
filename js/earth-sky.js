// Sun & Moon ephemeris for the globe. Meeus, Astronomical Algorithms (2nd ed.),
// ch. 22, 25 and 47. Lunar longitude, latitude and distance use tables 47.A/B.
const EarthSky = (() => {
  const RAD = Math.PI / 180;
  const TAU = 2 * Math.PI;
  const DAY = 86400000;
  const AU = 149597870.7;
  const REFRACTION = 34 / 60 * RAD; // Standard sea-level horizon; not local terrain.
  const { sin, cos, asin, atan2, hypot } = Math;
  const angle = (degrees) => (degrees % 360) * RAD;
  const positive = (radians) => (radians + TAU) % TAU;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (v) => {
    const length = hypot(...v);
    return v.map((x) => x / length);
  };
  // Multipliers of D, M, M′, F; longitude in millionths of a degree,
  // distance in thousandths of a kilometre.
  const LONGITUDE = [
    [0,0,1,0,6288774,-20905355], [2,0,-1,0,1274027,-3699111], [2,0,0,0,658314,-2955968],
    [0,0,2,0,213618,-569925], [0,1,0,0,-185116,48888], [0,0,0,2,-114332,-3149],
    [2,0,-2,0,58793,246158], [2,-1,-1,0,57066,-152138], [2,0,1,0,53322,-170733],
    [2,-1,0,0,45758,-204586], [0,1,-1,0,-40923,-129620], [1,0,0,0,-34720,108743],
    [0,1,1,0,-30383,104755], [2,0,0,-2,15327,10321], [0,0,1,2,-12528,0],
    [0,0,1,-2,10980,79661], [4,0,-1,0,10675,-34782], [0,0,3,0,10034,-23210],
    [4,0,-2,0,8548,-21636], [2,1,-1,0,-7888,24208], [2,1,0,0,-6766,30824],
    [1,0,-1,0,-5163,-8379], [1,1,0,0,4987,-16675], [2,-1,1,0,4036,-12831],
    [2,0,2,0,3994,-10445], [4,0,0,0,3861,-11650], [2,0,-3,0,3665,14403],
    [0,1,-2,0,-2689,-7003], [2,0,-1,2,-2602,0], [2,-1,-2,0,2390,10056],
    [1,0,1,0,-2348,6322], [2,-2,0,0,2236,-9884], [0,1,2,0,-2120,5751],
    [0,2,0,0,-2069,0], [2,-2,-1,0,2048,-4950], [2,0,1,-2,-1773,4130],
    [2,0,0,2,-1595,0], [4,-1,-1,0,1215,-3958], [0,0,2,2,-1110,0],
    [3,0,-1,0,-892,3258], [2,1,1,0,-810,2616], [4,-1,-2,0,759,-1897],
    [0,2,-1,0,-713,-2117], [2,2,-1,0,-700,2354], [2,1,-2,0,691,0],
    [2,-1,0,-2,596,0], [4,0,1,0,549,-1423], [0,0,4,0,537,-1117],
    [4,-1,0,0,520,-1571], [1,0,-2,0,-487,-1739], [2,1,0,-2,-399,0],
    [0,0,2,-2,-381,-4421], [1,1,1,0,351,0], [3,0,-2,0,-340,0],
    [4,0,-3,0,330,0], [2,-1,2,0,327,0], [0,2,1,0,-323,1165],
    [1,1,-1,0,299,0], [2,0,3,0,294,0], [2,0,-1,-2,0,8752],
  ];
  const LATITUDE = [
    [0,0,0,1,5128122], [0,0,1,1,280602], [0,0,1,-1,277693], [2,0,0,-1,173237],
    [2,0,-1,1,55413], [2,0,-1,-1,46271], [2,0,0,1,32573], [0,0,2,1,17198],
    [2,0,1,-1,9266], [0,0,2,-1,8822], [2,-1,0,-1,8216], [2,0,-2,-1,4324],
    [2,0,1,1,4200], [2,1,0,-1,-3359], [2,-1,-1,1,2463], [2,-1,0,1,2211],
    [2,-1,-1,-1,2065], [0,1,-1,-1,-1870], [4,0,-1,-1,1828], [0,1,0,1,-1794],
    [0,0,0,3,-1749], [0,1,-1,1,-1565], [1,0,0,1,-1491], [0,1,1,1,-1475],
    [0,1,1,-1,-1410], [0,1,0,-1,-1344], [1,0,0,-1,-1335], [0,0,3,1,1107],
    [4,0,0,-1,1021], [4,0,-1,1,833], [0,0,1,-3,777], [4,0,-2,1,671],
    [2,0,0,-3,607], [2,0,2,-1,596], [2,-1,1,-1,491], [2,0,-2,1,-451],
    [0,0,3,-1,439], [2,0,2,1,422], [2,0,-3,-1,421], [2,1,-1,1,-366],
    [2,1,0,1,-351], [4,0,0,1,331], [2,-1,1,1,315], [2,-2,0,-1,302],
    [0,0,1,3,-283], [2,1,1,-1,-229], [1,1,0,-1,223], [1,1,0,1,223],
    [0,1,-2,-1,-220], [2,1,-1,-1,-220], [1,0,1,1,-185], [2,-1,-2,-1,181],
    [0,1,2,1,-177], [4,0,-2,-1,176], [4,-1,-1,-1,166], [1,0,1,-1,-164],
    [4,0,1,-1,132], [1,0,-1,-1,-119], [4,-1,0,-1,115], [2,-2,0,1,107],
  ];

  function vectors(ms, sunOnly = false) {
    const days = (ms - 946728000000) / DAY; // J2000 noon UTC
    // TT−UTC has been 69.184 s since 2017. UTC approximates UT1 for sidereal time.
    const t = (days + 69.184 / 86400) / 36525;
    const l0 = angle(280.46646 + t * (36000.76983 + t * 0.0003032));
    const m = angle(357.5291092 + t * (35999.0502909 + t * (-0.0001536 + t / 24490000)));
    const moonMean = angle(218.3164477 + t * (481267.88123421 + t * (-0.0015786 + t * (1 / 538841 - t / 65194000))));
    const d = angle(297.8501921 + t * (445267.1114034 + t * (-0.0018819 + t * (1 / 545868 - t / 113065000))));
    const mp = angle(134.9633964 + t * (477198.8675055 + t * (0.0087414 + t * (1 / 69699 - t / 14712000))));
    const f = angle(93.272095 + t * (483202.0175233 + t * (-0.0036539 + t * (-1 / 3526000 + t / 863310000))));
    const o = angle(125.04452 + t * (-1934.136261 + t * 0.0020708));
    const nutLon = (-17.20 * sin(o) - 1.32 * sin(2 * l0) - 0.23 * sin(2 * moonMean) + 0.21 * sin(2 * o)) / 3600 * RAD;
    const obl = angle(23.4392911111 + t * (-0.0130041667 + t * (-0.0000001639 + t * 0.0000005036)))
      + (9.20 * cos(o) + 0.57 * cos(2 * l0) + 0.10 * cos(2 * moonMean) - 0.09 * cos(2 * o)) / 3600 * RAD;
    const sidereal = angle(280.46061837 + 360.98564736629 * days + t * t * (0.000387933 - t / 38710000)) + nutLon * cos(obl);
    const equation = RAD * ((1.914602 - t * (0.004817 + 0.000014 * t)) * sin(m)
      + (0.019993 - 0.000101 * t) * sin(2 * m) + 0.000289 * sin(3 * m));
    const eccentricity = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
    const solarDistance = AU * 1.000001018 * (1 - eccentricity ** 2) / (1 + eccentricity * cos(m + equation));
    const solarLon = l0 + equation + nutLon - (20.4898 / 3600 * RAD) * AU / solarDistance;
    const earthFixed = (lon, lat, distance) => {
      const x = cos(lat) * cos(lon);
      const y = cos(lat) * sin(lon) * cos(obl) - sin(lat) * sin(obl);
      const z = cos(lat) * sin(lon) * sin(obl) + sin(lat) * cos(obl);
      return [cos(sidereal) * x + sin(sidereal) * y, cos(sidereal) * y - sin(sidereal) * x, z]
        .map((component) => component * distance);
    };
    if (sunOnly) return { sun: earthFixed(solarLon, 0, solarDistance) };
    const e = 1 - t * (0.002516 + t * 0.0000074);
    const a1 = angle(119.75 + 131.849 * t), a2 = angle(53.09 + 479264.290 * t);
    const a3 = angle(313.45 + 481266.484 * t);
    let lonCorrection = 3958 * sin(a1) + 1962 * sin(moonMean - f) + 318 * sin(a2);
    let latCorrection = -2235 * sin(moonMean) + 382 * sin(a3) + 175 * (sin(a1 - f) + sin(a1 + f))
      + 127 * sin(moonMean - mp) - 115 * sin(moonMean + mp);
    let distanceCorrection = 0;
    for (const [kd, km, kp, kf, longitude, distance] of LONGITUDE) {
      const a = kd * d + km * m + kp * mp + kf * f;
      const scale = e ** Math.abs(km);
      lonCorrection += longitude * scale * sin(a);
      distanceCorrection += distance * scale * cos(a);
    }
    for (const [kd, km, kp, kf, latitude] of LATITUDE) {
      latCorrection += latitude * e ** Math.abs(km) * sin(kd * d + km * m + kp * mp + kf * f);
    }
    const lunarLon = moonMean + lonCorrection * 1e-6 * RAD + nutLon;
    const lunarLat = latCorrection * 1e-6 * RAD;
    const lunarDistance = 385000.56 + distanceCorrection / 1000;
    return {
      sun: earthFixed(solarLon, 0, solarDistance),
      moon: earthFixed(lunarLon, lunarLat, lunarDistance),
      cycle: positive((lunarLon - solarLon) % TAU) / TAU,
    };
  }

  function at(ms, latitude, longitude) {
    const { sun, moon, cycle } = vectors(ms);
    const lat = latitude * RAD, lon = longitude * RAD;
    const east = [-sin(lon), cos(lon), 0];
    const north = [-sin(lat) * cos(lon), -sin(lat) * sin(lon), cos(lat)];
    const up = [cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat)];
    // Subtract the observer on the WGS84 ellipsoid: lunar parallax can exceed a degree.
    const e2 = 0.00669437999014;
    const r = 6378.137 / Math.sqrt(1 - e2 * sin(lat) ** 2);
    const observer = [r * up[0], r * up[1], r * (1 - e2) * up[2]];
    const fromObserver = (v) => v.map((x, i) => x - observer[i]);
    const localSun = fromObserver(sun), localMoon = fromObserver(moon);
    const body = (geocentric, local, radius) => {
      const direction = unit(geocentric);
      const directionLocal = unit(local);
      const altitude = asin(Math.max(-1, Math.min(1, dot(directionLocal, up))));
      return {
        direction,
        altitude,
        azimuth: positive(atan2(dot(directionLocal, east), dot(directionLocal, north))),
        horizon: altitude + REFRACTION + asin(radius / hypot(...local)),
      };
    };
    const sunFromMoon = unit(sun.map((x, i) => x - moon[i]));
    const moonIllumination = (1 - dot(sunFromMoon, unit(localMoon))) / 2;
    return {
      sun: body(sun, localSun, 695700),
      moon: body(moon, localMoon, 1737.4),
      moonIllumination,
      sunFromMoon,
      cycle,
    };
  }

  const hasLocation = (lat, lon) => Number.isFinite(lat) && Math.abs(lat) <= 90
    && Number.isFinite(lon) && Math.abs(lon) <= 180;

  function calendar(tz) {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
    });
    const key = (ms) => {
      const fields = {};
      for (const { type, value } of formatter.formatToParts(ms)) fields[type] = value;
      return `${fields.year}-${fields.month}-${fields.day}`;
    };
    const firstInstant = (date) => {
      const nominal = Date.parse(date + 'T00:00:00Z');
      let a = nominal - DAY, b = nominal + DAY;
      while (b - a > 1) {
        const mid = Math.floor((a + b) / 2);
        if (key(mid) < date) a = mid;
        else b = mid;
      }
      return b;
    };
    const bounds = (date) => {
      const next = new Date(Date.parse(date + 'T00:00:00Z') + DAY).toISOString().slice(0, 10);
      return [firstInstant(date), firstInstant(next)];
    };
    return { key, bounds, firstInstant };
  }

  function events(start, end, horizonAt) {
    const step = 10 * 60000;
    const points = [];
    for (let t = start - step; t <= end + step; t += step) points.push([t, horizonAt(t)]);
    const inside = [[start, horizonAt(start)], [end, horizonAt(end)]];
    // Refine extrema as well as crossings: near the poles a grazing pass can
    // rise and set between two grid points, or straddle local midnight.
    for (let i = 1; i < points.length - 1; i++) {
      const [t, y] = points[i];
      if (t > start && t < end) inside.push(points[i]);
      const before = points[i - 1][1], after = points[i + 1][1];
      const sign = y > before && y > after ? 1 : y < before && y < after ? -1 : 0;
      if (!sign) continue;
      let l = t - step, r = t + step;
      while (r - l > 1000) {
        const m1 = (2 * l + r) / 3, m2 = (l + 2 * r) / 3;
        if (sign * horizonAt(m1) < sign * horizonAt(m2)) l = m1;
        else r = m2;
      }
      const mid = (l + r) / 2;
      if (mid > start && mid < end) inside.push([mid, horizonAt(mid)]);
    }
    inside.sort((a, b) => a[0] - b[0]);
    const rises = [], sets = [];
    let above = inside[0][1] >= 0;
    let last = start, duration = 0;
    for (let i = 1; i < inside.length; i++) {
      const next = inside[i][1] >= 0;
      if (next === above) continue;
      let a = inside[i - 1][0], b = inside[i][0];
      while (b - a > 500) {
        const mid = (a + b) / 2;
        if ((horizonAt(mid) >= 0) === above) a = mid;
        else b = mid;
      }
      const crossing = Math.round((a + b) / 2);
      if (above) duration += crossing - last;
      if (crossing < end) (next ? rises : sets).push(crossing);
      above = next;
      last = crossing;
    }
    if (above) duration += end - last;
    return { rises, sets, seconds: duration / 1000, allDay: !rises.length && !sets.length ? (above ? 'above' : 'below') : null };
  }

  // Same Sun horizon as at(), without the lunar tables.
  function sunObserver(latitude, longitude) {
    const lat = latitude * RAD, lon = longitude * RAD;
    const up = [cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat)];
    const e2 = 0.00669437999014;
    const r = 6378.137 / Math.sqrt(1 - e2 * sin(lat) ** 2);
    const ox = r * up[0], oy = r * up[1], oz = r * (1 - e2) * up[2];
    const horizon = (ms) => {
      const { sun } = vectors(ms, true);
      const x = sun[0] - ox, y = sun[1] - oy, z = sun[2] - oz;
      const distance = hypot(x, y, z);
      const altitude = asin(Math.max(-1, Math.min(1, (x * up[0] + y * up[1] + z * up[2]) / distance)));
      return altitude + REFRACTION + asin(695700 / distance);
    };
    // Time of the solar transit nearest ms.
    const transit = (ms) => {
      let t = ms;
      for (let i = 0; i < 2; i++) {
        const { sun } = vectors(t, true);
        const hourAngle = ((lon - atan2(sun[1], sun[0]) + 3 * Math.PI) % TAU) - Math.PI;
        t -= hourAngle / TAU * DAY;
      }
      return t;
    };
    return { horizon, transit };
  }

  function crossing(a, b, horizonAt) {
    const above = horizonAt(a) >= 0;
    while (b - a > 500) {
      const mid = (a + b) / 2;
      if ((horizonAt(mid) >= 0) === above) a = mid;
      else b = mid;
    }
    return Math.round((a + b) / 2);
  }

  // One local day of sunlight. Ordinary days need only two crossings;
  // polar, grazing and midnight-crossing days use the full events() search.
  function sunDay(start, end, observer) {
    const { horizon } = observer;
    const margin = 3 * RAD;
    let noon = observer.transit((start + end) / 2);
    if (noon < start) noon += DAY;
    if (noon >= end) noon -= DAY;
    const before = noon - DAY / 2, after = noon + DAY / 2;
    const high = horizon(noon), lowA = horizon(before), lowB = horizon(after);
    if (high < -margin && lowA < -margin && lowB < -margin) {
      return { rises: [], sets: [], seconds: 0, allDay: 'below', spans: [] };
    }
    if (high > margin && lowA > margin && lowB > margin) {
      return { rises: [], sets: [], seconds: (end - start) / 1000, allDay: 'above', spans: [[start, end]] };
    }
    if (high > margin && lowA < -margin && lowB < -margin && horizon(start) < 0 && horizon(end) < 0) {
      const rise = crossing(before, noon, horizon);
      const set = crossing(noon, after, horizon);
      if (rise >= start && set < end) {
        return { rises: [rise], sets: [set], seconds: (set - rise) / 1000, allDay: null, spans: [[rise, set]] };
      }
    }
    const found = events(start, end, horizon);
    const marks = [...found.rises.map((t) => [t, true]), ...found.sets.map((t) => [t, false])]
      .sort((a, b) => a[0] - b[0]);
    const spans = [];
    let above = horizon(start) >= 0, from = start;
    for (const [t, rising] of marks) {
      if (rising) from = t;
      else if (above) spans.push([from, t]);
      above = rising;
    }
    if (above) spans.push([from, end]);
    return { ...found, spans };
  }

  // Every local day of a calendar year, worked out a batch at a time.
  function daylightYear(year, latitude, longitude, tz) {
    const observer = sunObserver(latitude, longitude);
    const { key, firstInstant } = calendar(tz);
    const wall = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    const offset = (ms) => {
      const f = {};
      for (const { type, value } of wall.formatToParts(ms)) f[type] = Number(value);
      const whole = Math.floor(ms / 1000) * 1000;
      return Date.UTC(f.year, f.month - 1, f.day, f.hour % 24, f.minute, f.second) - whole;
    };
    const first = Date.UTC(year, 0, 1);
    const count = Math.round((Date.UTC(year + 1, 0, 1) - first) / DAY);
    const dateAt = (i) => new Date(first + i * DAY).toISOString().slice(0, 10);
    const startOf = (i, near) => {
      const date = dateAt(i);
      const guess = first + i * DAY - offset(near);
      return key(guess) === date && key(guess - 1) < date ? guess : firstInstant(date);
    };
    const days = [];
    let start = firstInstant(dateAt(0));
    const step = (n = count) => {
      for (let k = 0; k < n && days.length < count; k++) {
        const i = days.length;
        const end = startOf(i + 1, start);
        days.push({ key: dateAt(i), start, end, ...sunDay(start, end, observer) });
        start = end;
      }
      return days.length === count;
    };
    // Minutes past local midnight on the wall clock.
    const clock = (ms) => {
      const local = ms + offset(ms);
      return (((local % DAY) + DAY) % DAY) / 60000;
    };
    // Length of the day before 1 January, for the first day's change.
    const before = () => sunDay(firstInstant(dateAt(-1)), days[0].start, observer).seconds;
    return { year, count, days, step, clock, before };
  }

  return { at, events, calendar, hasLocation, sunObserver, sunDay, daylightYear, RAD };
})();
