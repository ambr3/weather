Object.assign(UI, {
  renderHourlyChart(hourly, units, daily) {
    this._chartHourly = hourly;
    this._chartUnits = units;
    if (daily) this._chartDaily = daily;
    const dailyData = daily || this._chartDaily || this._forecastDaily;
    const container = this.$('hourlyChart');
    if (!container || (!hourly && !dailyData)) return;

    const mode = this._chartMode;
    const range = this._chartRange || '1d';
    const soon = mode === 'rain' && range === '2h';
    const modeLabel = soon ? 'Rain'
      : mode === 'temp' && (range === '7d' || range === '14d') ? 'High and low temperature'
      : this._chartModeLabel(mode);
    const rangeAria = this._chartRangeAria(range);
    container.classList.remove('hidden');
    this._bindChartSwipe(container);

    const viewW = Math.max(320, container.clientWidth || 600);
    let W = viewW;
    const H = 320;
    const padR = 14, padT = 24;
    let padB = 70;
    let ih = H - padT - padB;
    let padL = 40;

    const icon = (d) => `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
    const menu = (kind, label, current, options) => {
      const now = options.find(([v]) => v === current) || options[0];
      return `<div class="hourly-chart__menu hourly-chart__menu--${kind}">
          <button type="button" class="hourly-chart__pick" data-chart-menu="${kind}" aria-haspopup="true" aria-expanded="false" aria-controls="chartMenu-${kind}" aria-label="${label}: ${now[1]}">${now[1]}${icon('M6 9l6 6 6-6')}</button>
          <div class="hourly-chart__list hidden" id="chartMenu-${kind}" role="group" aria-label="${label}">
            ${options.map(([v, t]) => `<button type="button" class="hourly-chart__option" data-chart-pick="${kind}" data-value="${v}" aria-pressed="${v === now[0]}">${t}</button>`).join('')}
          </div>
        </div>`;
    };
    const controlsMarkup = `
      <div class="hourly-chart__controls">
        ${menu('mode', 'Chart type', mode, this.CHART_MODES.map((m) => [m, this._chartModeShort(m)]))}
        ${menu('range', 'Time range', range, this.CHART_RANGES.map((x) => [x, this._chartRangeShort(x)]))}
      </div>`;

    const empty = () => {
      this._chartState = null;
      this._chartScrubIdx = null;
      this._chartScrubLocked = false;
      Utils.dynCSS.del('chartScrollShift');
      container.innerHTML = `
        <h2 class="hourly-later__title">Graphs</h2>
        ${controlsMarkup}
        <div class="hourly-chart__readout" aria-hidden="true"><span class="hourly-chart__readout-idle">&nbsp;</span></div>
        <svg viewBox="0 0 ${viewW} ${H}" class="hourly-chart__svg hourly-chart__empty" role="img" aria-label="No data available for this chart">
          <text x="${viewW / 2}" y="${H / 2}" text-anchor="middle" font-size="16" font-weight="600" fill="currentColor">No data available for this chart.</text>
        </svg>
        <div class="hourly-chart__legend" aria-hidden="true"><span class="hourly-chart__legend-item">&nbsp;</span></div>
        <div class="hourly-chart__hint"><span class="forecast-card__pagerlabel is-back is-forward"><span class="forecast-card__pagerlead">Swipe to change chart</span><span class="swipe-arrow" aria-hidden="true"><svg class="swipe-arrow__head swipe-arrow__head--left" viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3L3 8l5 5M17 3l-5 5 5 5"/></svg><span></span><svg class="swipe-arrow__head swipe-arrow__head--right" viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l5 5-5 5M12 3l5 5-5 5"/></svg></span></span></div>`;
    };

    const suffixTemp = units === 'imperial' ? '°F' : '°C';
    let points = 0;
    let labels = [];
    let scrubTitles = [];
    let isHourly = (range === '1d' || range === '2h') && !soon;
    let times1d = [];
    let cfg = null;

    if (soon) {
      this._outlookSlot = this._outlookSlotAt(Date.now());
      const rain = this._chartWeather ? this._rainSoon(this._chartWeather, units) : null;
      if (!rain) { empty(); return; }
      const inch = units === 'imperial';
      const vals = rain.map((v) => (inch ? v / 25.4 : v));
      const unit = inch ? 'in' : 'mm';
      const show = (v) => `${Number(v.toFixed(inch ? 2 : 1))}`;
      const peak = Math.max(...rain);
      const firstWet = rain.findIndex((v) => v >= 0.05);
      points = vals.length;
      labels = vals.map((_, i) => (i === 0 ? 'Now' : `${i * 15} min`));
      scrubTitles = vals.map((_, i) => (i === 0 ? 'Now' : `In ${i * 15} min`));
      const peakVal = Math.max(...vals);
      const rainStep = (inch ? [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1] : [0.2, 0.5, 1, 2, 5, 10, 20, 50])
        .find((v) => v * 4 >= peakVal) || Math.ceil(peakVal / 4);
      const rainTop = rainStep * 4;
      cfg = {
        min: 0, max: rainTop, suffix: '',
        values: vals, color: '#38BDF8', cells: true, tick: show,
        idle: peak < 0.05 ? 'No rain expected' : firstWet === 0 ? 'Rain now' : `Rain in about ${firstWet * 15} minutes`,
        scrubPrimary: (v) => `${show(v)} ${unit}`,
        legend: [{ label: `Rain every 15 minutes (${unit})`, swatch: 'rain' }],
      };
    } else if (isHourly) {
      if (!hourly || !hourly.time || !hourly.time.length) { empty(); return; }
      const startIdx = this._hourlyStartIdx(hourly);
      const count = range === '2h' ? 3 : 24;
      times1d = hourly.time.slice(startIdx, startIdx + count);
      if (!times1d.length) { empty(); return; }
      points = times1d.length;
      labels = times1d.map((t) => Utils.formatHourShort(t, this._tz));
      scrubTitles = times1d.map((t, i) => (i === 0 ? 'Now' : Utils.formatTime(t, this._tz)));
      const slice = (key) => hourly[key] ? hourly[key].slice(startIdx, startIdx + count) : null;

      if (mode === 'rain') {
        const pops = slice('precipitation_probability');
        if (!pops) { empty(); return; }
        cfg = {
          min: 0, max: 100, suffix: '%',
          values: pops.map((p) => (p == null || !Number.isFinite(Number(p)) ? null : Number(p))),
          color: '#38BDF8', cells: true,
          scrubPrimary: (v) => `${Math.round(v)}% chance`,
          legend: [{ label: 'Chance of precipitation', swatch: 'rain' }],
        };
      } else if (mode === 'solar') {
        const raw = slice('shortwave_radiation');
        if (!raw) { empty(); return; }
        const fullSun = 1000;
        const vals = raw.map((v) => v == null ? null : Math.max(0, Math.min(100, Math.round((v / fullSun) * 100))));
        cfg = {
          min: 0, max: 100, values: vals, color: '#FACC15', suffix: '%',
          scrubPrimary: (v) => `${Math.round(v)}% solar`,
          legend: [{ label: 'Solar radiation (%)', swatch: 'solar' }],
        };
      } else {
        const vals = slice('temperature_2m');
        if (!vals) { empty(); return; }
        const dew = slice('dew_point_2m') || [];
        const cur = this._current;
        if (cur && vals.length) {
          if (cur.temperature_2m != null) vals[0] = cur.temperature_2m;
          if (dew.length && cur.dew_point_2m != null) dew[0] = cur.dew_point_2m;
        }
        cfg = {
          values: vals, suffix: '°', color: '#d0d8de',
          second: dew,
          scrubPrimary: (v) => `${Math.round(v)}${suffixTemp}`,
          scrubSecondary: (v) => `Dew ${Math.round(v)}${suffixTemp}`,
          legend: [
            { label: `Temperature (${suffixTemp})`, swatch: 'temp' },
            { label: `Dew point (${suffixTemp})`, swatch: 'dew' },
          ],
        };
      }
    } else {
      if (!dailyData || !dailyData.time || !dailyData.time.length) { empty(); return; }
      const dayCount = Math.min(range === '7d' ? 7 : 14, dailyData.time.length);
      const dates = dailyData.time.slice(0, dayCount);
      if (!dates.length) { empty(); return; }
      points = dates.length;
      const todayKey = this._todayDateKey();
      labels = dates.map((date) => {
        if (date === todayKey) return 'Today';
        const d = Utils.parseLocal(date + 'T12:00:00', this._tz);
        if (range === '7d') {
          return d.toLocaleDateString('en-US', { timeZone: this._tz || undefined, weekday: 'short' });
        }
        return d.toLocaleDateString('en-US', { timeZone: this._tz || undefined, month: 'short', day: 'numeric' });
      });
      scrubTitles = dates.map((date) => {
        if (date === todayKey) return 'Today';
        const d = Utils.parseLocal(date + 'T12:00:00', this._tz);
        return d.toLocaleDateString('en-US', { timeZone: this._tz || undefined, weekday: 'short', month: 'short', day: 'numeric' });
      });

      if (mode === 'rain') {
        const hasHourlyProb = !!(hourly && Array.isArray(hourly.precipitation_probability));
        const hasDailyProb = !!(dailyData.precipitation_probability_max && dailyData.precipitation_probability_max.length);
        if (!hasHourlyProb && !hasDailyProb) { empty(); return; }
        const pops = dates.map((date) => this.meaningfulDayPop(date, dailyData, hourly));
        cfg = {
          min: 0, max: 100, suffix: '%',
          values: pops,
          color: '#38BDF8', cells: true,
          scrubPrimary: (v) => `${Math.round(v)}% chance`,
          legend: [{ label: 'Daily chance of precipitation', swatch: 'rain' }],
        };
      } else if (mode === 'solar') {
        const peakByDate = new Map();
        if (hourly && Array.isArray(hourly.time) && Array.isArray(hourly.shortwave_radiation)) {
          for (let k = 0; k < hourly.time.length; k++) {
            const v = hourly.shortwave_radiation[k];
            if (v == null || !Number.isFinite(Number(v))) continue;
            const key = String(hourly.time[k]).slice(0, 10);
            const curMax = peakByDate.get(key);
            const n = Number(v);
            if (curMax == null || n > curMax) peakByDate.set(key, n);
          }
        }
        const fullSun = 1000;
        const pctVals = dates.map((date) => {
          if (!peakByDate.has(date)) return null;
          return Math.max(0, Math.min(100, Math.round((peakByDate.get(date) / fullSun) * 100)));
        });
        if (pctVals.some((v) => Number.isFinite(v))) {
          cfg = {
            min: 0, max: 100, values: pctVals, color: '#FACC15', suffix: '%',
            scrubPrimary: (v) => `Peak ${Math.round(v)}% solar`,
            legend: [{ label: 'Peak solar radiation (%)', swatch: 'solar' }],
          };
        } else if (dailyData.shortwave_radiation_sum && dailyData.shortwave_radiation_sum.length) {
          const sumVals = dates.map((_, i) => {
            const v = dailyData.shortwave_radiation_sum[i];
            return v != null && Number.isFinite(Number(v)) ? Math.round(Number(v) * 10) / 10 : null;
          });
          cfg = {
            min: 0, values: sumVals, color: '#FACC15', suffix: ' MJ/m²',
            scrubPrimary: (v) => `${v} MJ/m²`,
            legend: [{ label: 'Solar radiation (MJ/m²)', swatch: 'solar' }],
          };
        } else {
          empty();
          return;
        }
      } else {
        const highs = [];
        const lows = [];
        for (let i = 0; i < dayCount; i++) {
          const pair = Utils.dayNightTemps(dailyData, hourly, i, this._tz);
          highs.push(pair.high);
          lows.push(pair.low);
        }
        cfg = {
          values: highs, suffix: '°', color: '#d0d8de',
          second: lows,
          scrubPrimary: (v) => `High ${Math.round(v)}${suffixTemp}`,
          scrubSecondary: (v) => `Low ${Math.round(v)}${suffixTemp}`,
          legend: [
            { label: `High (${suffixTemp})`, swatch: 'temp' },
            { label: `Low (${suffixTemp})`, swatch: 'dew' },
          ],
        };
      }
    }

    const finite = (arr) => arr.filter((v) => Number.isFinite(v));
    const primary = finite(cfg.values || []);
    const secondary = cfg.second ? finite(cfg.second) : [];
    if (!primary.length && !secondary.length) { empty(); return; }
    let minT = cfg.min != null ? cfg.min : Math.min(...primary, ...secondary);
    let maxT = cfg.max != null ? cfg.max : Math.max(...primary, ...secondary);
    let ticks = 4;
    if (cfg.max == null) {
      // Evenly spaced whole-number steps on the side scale.
      const lo = cfg.min != null ? minT : Math.floor(minT);
      const hi = Math.max(lo + 4, Math.ceil(maxT));
      let best = null;
      for (const step of [1, 2, 3, 4, 5, 10, 15, 20, 25, 30, 40, 50, 100, 200, 500]) {
        const a = cfg.min != null ? cfg.min : Math.floor(lo / step) * step;
        const n = Math.max(2, Math.ceil((hi - a) / step));
        if (n > 6) continue;
        const score = (n * step - (hi - lo)) / (hi - lo) + Math.max(0, n - 4) * 0.05 + Math.max(0, 3 - n) * 0.2;
        if (!best || score < best.score) best = { a, n, step, score };
      }
      if (best) {
        minT = best.a;
        maxT = best.a + best.n * best.step;
        ticks = best.n;
      }
    }
    const span = maxT > minT ? maxT - minT : 1;

    // Grow left padding so the widest y-axis label (e.g. "100%") isn't clipped.
    if (cfg.values) {
      try {
        const ctx = this._getMeasureCtx();
        for (let i = 0; i <= ticks; i++) {
          const t = Math.round(minT + (span * i) / ticks);
          padL = Math.max(padL, ctx.measureText(`${cfg.tick ? cfg.tick(minT + (span * i) / ticks) : t}${cfg.suffix}`).width + 14);
        }
      } catch (e) { /* measurement is best-effort */ }
    }
    const step = soon || cfg.cells ? 22 : isHourly ? 22 : 32;
    const needW = Math.ceil(padL + padR + Math.max(points - 1, 1) * step + (cfg.cells ? step : 0));
    const scroll = needW > viewW;
    if (scroll) W = needW;
    const iw = W - padL - padR;

    let flatLabels = false;
    let maxLabelW = 0;
    try {
      const ctx = this._getMeasureCtx();
      for (const text of labels) if (text) maxLabelW = Math.max(maxLabelW, ctx.measureText(String(text)).width);
    } catch (e) { maxLabelW = 36; }
    const tickGap = points > 1 ? iw / (points - 1) : iw;
    flatLabels = tickGap >= maxLabelW + 12;
    if (flatLabels) {
      padB = 36;
      ih = H - padT - padB;
    }

    const y = (t) => padT + ih - ((t - minT) / span) * ih;
    const x = (i) => (points > 1 ? padL + (i / (points - 1)) * iw : padL + iw / 2);

    // For the bar ("cells") view the band indents by half a bar width on each
    // side so the first/last bars sit full-size and never touch the y-axis.
    let cellsPos = null;
    if (cfg.cells) {
      const cw = iw / points;
      const gap = Math.min(14, cw * 0.3);
      const bw = Math.max(2, Math.min(36, cw - gap));
      cellsPos = {
        bw,
        rx: Math.min(6, bw / 2),
        pos: (i) => (points > 1
          ? padL + bw / 2 + (i / (points - 1)) * (iw - bw)
          : padL + iw / 2),
      };
    }
    const pos = (i) => (cellsPos ? cellsPos.pos(i) : x(i));

    let grid = '';
    let yAxis = '';
    for (let i = 0; i <= ticks; i++) {
      const t = minT + (span * i) / ticks;
      const yy = y(t).toFixed(1);
      const label = `<text x="${padL - 10}" y="${+yy + 5}" text-anchor="end" font-size="14" font-weight="600" fill="currentColor" fill-opacity="0.72">${cfg.tick ? cfg.tick(t) : Math.round(t)}${cfg.suffix}</text>`;
      grid += `<line x1="${padL}" y1="${yy}" x2="${W - padR}" y2="${yy}" stroke="currentColor" stroke-opacity="${i === 0 ? 0.2 : 0.08}"/>`;
      if (scroll) yAxis += label;
      else grid += label;
    }

    let xlabels = '';
    const drawnBoxes = [];
    const xLabelSize = 12;
    const xLabelY = H - 6;
    const tryAddXLabel = (px, txt) => {
      const text = String(txt || '');
      if (!text) return false;
      let halfW = xLabelSize * 0.55;
      if (flatLabels) {
        halfW = Math.max(halfW, maxLabelW / 2);
        try { halfW = Math.max(xLabelSize * 0.55, this._getMeasureCtx().measureText(text).width / 2); } catch (e) { /* keep estimate */ }
      }
      let left = px - halfW;
      let right = px + halfW;
      let labelX = px;
      let anchor = 'middle';
      if (flatLabels) {
        if (left < 4) {
          left = 4;
          right = 4 + halfW * 2;
          labelX = 4;
          anchor = 'start';
        } else if (right > W - 4) {
          right = W - 4;
          left = right - halfW * 2;
          labelX = W - 4;
          anchor = 'end';
        }
      }
      const pad = 3;
      if (drawnBoxes.some(([l, r]) => !(right + pad <= l || left >= r + pad))) return false;
      drawnBoxes.push([left, right]);
      if (flatLabels) {
        xlabels += `<text x="${labelX.toFixed(1)}" y="${H - 14}" text-anchor="${anchor}" font-size="${xLabelSize}" font-weight="600" fill="currentColor" fill-opacity="0.72">${this._esc(text)}</text>`;
      } else {
        xlabels += `<text x="${px.toFixed(1)}" y="${xLabelY}" text-anchor="start" dominant-baseline="middle" transform="rotate(-90 ${px.toFixed(1)} ${xLabelY})" font-size="${xLabelSize}" font-weight="600" fill="currentColor" fill-opacity="0.72">${this._esc(text)}</text>`;
      }
      return true;
    };
    if (isHourly) {
      const minGap = 22;
      const labelStep = [1, 2, 3, 4, 6, 8, 12].find((s) => (iw * s) / Math.max(1, points - 1) >= minGap) || 12;
      for (let i = 0; i < points; i += labelStep) {
        tryAddXLabel(pos(i), labels[i]);
      }
      if (labelStep > 1) {
        let midnightIdx = -1;
        for (let i = 1; i < times1d.length; i++) {
          if (String(times1d[i] || '').slice(11, 13) === '00') { midnightIdx = i; break; }
        }
        if (midnightIdx > 0 && midnightIdx % labelStep !== 0) {
          tryAddXLabel(pos(midnightIdx), labels[midnightIdx]);
        }
      }
    } else {
      const minGap = 18;
      const denom = Math.max(1, points - 1);
      const labelStep = [1, 2, 3, 4, 5, 7].find((s) => (iw * s) / denom >= minGap) || 7;
      for (let i = 0; i < points; i += labelStep) {
        tryAddXLabel(pos(i), labels[i]);
      }
    }

    let line = '', dots = '', cells = '', defs = '';
    if (cfg.cells) {
      const baseY = padT + ih;
      const scale = (t) => (t - minT) / span;
      defs = `<linearGradient id="chartBarGrad" gradientUnits="userSpaceOnUse" x1="0" y1="${padT}" x2="0" y2="${baseY}">
          <stop offset="0%" stop-color="${cfg.color}" stop-opacity="1"/>
          <stop offset="100%" stop-color="${cfg.color}" stop-opacity="0.6"/>
        </linearGradient>`;
      cfg.values.forEach((t, i) => {
        if (!Number.isFinite(t)) return;
        const h = Math.max(2, scale(t) * ih);
        const x0 = (cellsPos.pos(i) - cellsPos.bw / 2).toFixed(1);
        const y0 = (baseY - h).toFixed(1);
        cells += `<rect x="${x0}" y="${y0}" width="${cellsPos.bw.toFixed(1)}" height="${h.toFixed(1)}" rx="${Math.min(cellsPos.rx, h / 2).toFixed(1)}" fill="url(#chartBarGrad)"/>`;
      });
    } else if (cfg.values) {
      // Sparse series may contain null/NaN entries; drop them so paths never get invalid coords.
      const seriesPts = (arr) => arr
        .map((t, i) => (Number.isFinite(t) ? [x(i), y(t)] : null))
        .filter(Boolean);
      // Smooth curve that never bends past the real values.
      const smoothD = (pts) => {
        if (!pts.length) return '';
        let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
        const n = pts.length;
        if (n < 2) return d;
        const dx = [];
        const m = [];
        for (let i = 0; i < n - 1; i++) {
          dx.push(pts[i + 1][0] - pts[i][0]);
          m.push((pts[i + 1][1] - pts[i][1]) / dx[i]);
        }
        const t = [m[0]];
        for (let i = 1; i < n - 1; i++) {
          const a = m[i - 1], b = m[i];
          const p = (a * dx[i] + b * dx[i - 1]) / (dx[i - 1] + dx[i]);
          t.push(a * b <= 0 ? 0 : Math.sign(a) * Math.min(2 * Math.abs(a), 2 * Math.abs(b), Math.abs(p)));
        }
        t.push(m[n - 2]);
        for (let i = 0; i < n - 1; i++) {
          const h = dx[i] / 3;
          const [x0, y0] = pts[i];
          const [x1, y1] = pts[i + 1];
          d += ` C ${(x0 + h).toFixed(1)} ${(y0 + t[i] * h).toFixed(1)}, ${(x1 - h).toFixed(1)} ${(y1 - t[i + 1] * h).toFixed(1)}, ${x1.toFixed(1)} ${y1.toFixed(1)}`;
        }
        return d;
      };
      const mainPts = seriesPts(cfg.values);
      const mainD = smoothD(mainPts);
      const baseY = (padT + ih).toFixed(1);
      const areaD = mainPts.length > 1
        ? `${mainD} L ${mainPts[mainPts.length - 1][0].toFixed(1)} ${baseY} L ${mainPts[0][0].toFixed(1)} ${baseY} Z`
        : '';
      const stroke = cfg.color;
      const top = mainPts.length ? Math.min(...mainPts.map((p) => p[1])) : padT;
      defs = `<linearGradient id="chartAreaGrad" gradientUnits="userSpaceOnUse" x1="0" y1="${Math.min(top, padT + ih - 1).toFixed(1)}" x2="0" y2="${baseY}">
          <stop offset="0%" stop-color="${stroke}" stop-opacity="0.26"/>
          <stop offset="60%" stop-color="${stroke}" stop-opacity="0.07"/>
          <stop offset="100%" stop-color="${stroke}" stop-opacity="0"/>
        </linearGradient>`;
      const dot = ([cx, cy], fill, r) => `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" fill="${fill}" stroke="#1c1c1e" stroke-width="2"/>`;
      const marks = (pts, fill, r) => {
        if (!pts.length) return '';
        if (pts.length <= 7) return pts.map((p) => dot(p, fill, r)).join('');
        // Small ticks show each day when the points sit far apart.
        const small = !isHourly && fill === stroke
          ? pts.slice(1).map(([cx, cy]) => `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="2.6" fill="${fill}"/>`).join('')
          : '';
        return small + dot(pts[0], fill, r + 0.6);
      };
      if (areaD) line += `<path d="${areaD}" fill="url(#chartAreaGrad)"/>`;
      if (cfg.second && cfg.second.length) {
        const dpPts = seriesPts(cfg.second);
        const dpD = smoothD(dpPts);
        if (dpD) {
          line += `<path d="${dpD}" fill="none" stroke="#26C6DA" stroke-width="2.2" stroke-opacity="0.95" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="5 5"/>`;
        }
        dots += marks(dpPts, '#26C6DA', 3.2);
      }
      if (mainD) {
        line += `
          <path d="${mainD}" fill="none" stroke="${stroke}" stroke-width="8" stroke-opacity="0.1" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="${mainD}" fill="none" stroke="${stroke}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`;
      }
      dots += marks(mainPts, stroke, 3.8);
    }

    const scrubItems = [];
    const baseYNum = padT + ih;
    for (let i = 0; i < points; i++) {
      const v1 = cfg.values ? cfg.values[i] : null;
      const v2 = cfg.second ? cfg.second[i] : null;
      const has1 = Number.isFinite(v1);
      const has2 = Number.isFinite(v2);
      if (!has1 && !has2) continue;
      const px = pos(i);
      const y1 = has1 ? y(v1) : null;
      const y2 = has2 ? y(v2) : null;
      const barH = (cfg.cells && has1) ? Math.max(2, ((v1 - minT) / span) * ih) : 0;
      const color1 = has1 ? cfg.color : '#26C6DA';
      scrubItems.push({
        x: px,
        y1,
        y2,
        barX: cellsPos ? px - cellsPos.bw / 2 : 0,
        barY: cfg.cells ? baseYNum - barH : 0,
        barW: cellsPos ? cellsPos.bw : 0,
        barH,
        barRx: cellsPos ? Math.min(cellsPos.rx, barH / 2) : 0,
        color1,
        title: scrubTitles[i] || labels[i] || '',
        primary: has1 && cfg.scrubPrimary ? cfg.scrubPrimary(v1) : '',
        secondary: has2 && cfg.scrubSecondary ? cfg.scrubSecondary(v2) : '',
      });
    }
    this._chartState = {
      W,
      isCells: !!cfg.cells,
      idle: cfg.idle || 'Hover or tap chart to inspect',
      items: scrubItems,
    };
    this._chartScrubIdx = null;
    this._chartScrubLocked = false;
    if (scroll) Utils.dynCSS.set('chartScrollShift', `.hourly-chart__scroll .hourly-chart__svg{margin-left:-${padL}px}`);
    else Utils.dynCSS.del('chartScrollShift');

    container.innerHTML = `
      <h2 class="hourly-later__title">Graphs</h2>
      ${controlsMarkup}
      <div class="hourly-chart__readout" aria-live="polite">
        <span class="hourly-chart__readout-idle">${this._esc(this._chartState.idle)}</span>
      </div>
      ${scroll ? `<div class="hourly-chart__frame"><svg viewBox="0 0 ${padL} ${H}" class="hourly-chart__axis" width="${padL}" height="${H}" aria-hidden="true">${yAxis}</svg><div class="hourly-chart__scroll">` : ''}
      <svg viewBox="0 0 ${W} ${H}" class="hourly-chart__svg" role="img"
           ${scroll ? `width="${W}" height="${H}"` : ''}
           aria-label="${this._esc(`${rangeAria} ${modeLabel} chart`)}">
        <defs>${defs}</defs>
        ${grid}
        ${xlabels}
        ${cells}
        ${line}
        ${dots}
        <g class="hourly-chart__scrub hidden" aria-hidden="true">
          <line class="hourly-chart__scrub-line" x1="0" y1="${padT}" x2="0" y2="${padT + ih}"/>
          <rect class="hourly-chart__scrub-bar hidden" x="0" y="0" width="0" height="0" rx="0"/>
          <circle class="hourly-chart__scrub-halo hidden" cx="0" cy="0" r="10"/>
          <circle class="hourly-chart__scrub-dot hidden" cx="0" cy="0" r="5.5"/>
          <circle class="hourly-chart__scrub-dot2 hidden" cx="0" cy="0" r="4.5"/>
        </g>
      </svg>
      ${scroll ? '</div></div>' : ''}
      ${cfg.legend && cfg.legend.length ? `
        <div class="hourly-chart__legend">
          ${cfg.legend.map((l) => `<span class="hourly-chart__legend-item"><span class="hourly-chart__legend-swatch hourly-chart__legend-swatch--${l.swatch}"></span>${l.label}</span>`).join('')}
        </div>` : ''}
      <div class="hourly-chart__hint"><span class="forecast-card__pagerlabel is-back is-forward"><span class="forecast-card__pagerlead">${scroll ? 'Swipe to scroll the graph' : 'Swipe to change chart'}</span><span class="swipe-arrow" aria-hidden="true"><svg class="swipe-arrow__head swipe-arrow__head--left" viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3L3 8l5 5M17 3l-5 5 5 5"/></svg><span></span><svg class="swipe-arrow__head swipe-arrow__head--right" viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l5 5-5 5M12 3l5 5-5 5"/></svg></span></span></div>`;
  },

  setChartMode(mode) {
    this._chartMode = this.CHART_MODES.includes(mode) ? mode : 'temp';
  },

  setChartRange(range) {
    this._chartRange = this.CHART_RANGES.includes(range) ? range : '1d';
  },

  _chartModeShort(mode) {
    return { temp: 'Temperature', rain: 'Rain chance', solar: 'Solar' }[mode] || 'Temperature';
  },

  _chartModeLabel(mode) {
    return mode === 'rain' ? 'Chance of precipitation'
      : mode === 'solar' ? 'Solar'
      : 'Temperature & dew point';
  },

  _chartRangeShort(range) {
    if (range === '2h') return '2 hours';
    return range === '7d' ? '7 days'
      : range === '14d' ? '14 days'
      : '1 day';
  },

  _chartRangeAria(range) {
    if (range === '2h') return '2-hour';
    return range === '7d' ? '7-day'
      : range === '14d' ? '14-day'
      : '24-hour';
  },

  _setMode(mode) {
    this.setChartMode(mode);
    Utils.safeSet('chartMode', this._chartMode);
    if (this._chartHourly || this._chartDaily) {
      this.renderHourlyChart(this._chartHourly, this._chartUnits, this._chartDaily);
    }
  },

  _setRange(range) {
    this.setChartRange(range);
    Utils.safeSet('chartRange', this._chartRange);
    if (this._chartHourly || this._chartDaily) {
      this.renderHourlyChart(this._chartHourly, this._chartUnits, this._chartDaily);
    }
  },

  _cycleChart(dir) {
    const order = this.CHART_MODES;
    const i = order.indexOf(this._chartMode);
    this._setMode(order[(i + dir + order.length) % order.length]);
  },

  _nearestChartItem(container, clientX) {
    const state = this._chartState;
    if (!state || !state.items || !state.items.length) return -1;
    const svg = container.querySelector('.hourly-chart__svg');
    if (!svg) return -1;
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return -1;
    const vx = ((clientX - rect.left) / rect.width) * state.W;
    let best = 0;
    let bestDist = Infinity;
    for (let k = 0; k < state.items.length; k++) {
      const dist = Math.abs(state.items[k].x - vx);
      if (dist < bestDist) { bestDist = dist; best = k; }
    }
    return best;
  },

  _setChartScrub(container, itemIdx) {
    const state = this._chartState;
    if (!state || !state.items || itemIdx < 0 || itemIdx >= state.items.length) {
      this._clearChartScrub(container);
      return;
    }
    const item = state.items[itemIdx];
    this._chartScrubIdx = itemIdx;

    const scrubG = container.querySelector('.hourly-chart__scrub');
    const lineEl = container.querySelector('.hourly-chart__scrub-line');
    const barEl = container.querySelector('.hourly-chart__scrub-bar');
    const haloEl = container.querySelector('.hourly-chart__scrub-halo');
    const dotEl = container.querySelector('.hourly-chart__scrub-dot');
    const dot2El = container.querySelector('.hourly-chart__scrub-dot2');
    if (scrubG) scrubG.classList.remove('hidden');
    if (lineEl) {
      lineEl.setAttribute('x1', item.x.toFixed(1));
      lineEl.setAttribute('x2', item.x.toFixed(1));
    }
    if (state.isCells) {
      if (haloEl) haloEl.classList.add('hidden');
      if (dotEl) dotEl.classList.add('hidden');
      if (dot2El) dot2El.classList.add('hidden');
      if (barEl) {
        barEl.setAttribute('x', item.barX.toFixed(1));
        barEl.setAttribute('y', item.barY.toFixed(1));
        barEl.setAttribute('width', item.barW.toFixed(1));
        barEl.setAttribute('height', item.barH.toFixed(1));
        barEl.setAttribute('rx', String(item.barRx));
        barEl.classList.remove('hidden');
      }
    } else {
      if (barEl) barEl.classList.add('hidden');
      if (item.y1 != null && haloEl && dotEl) {
        haloEl.setAttribute('cx', item.x.toFixed(1));
        haloEl.setAttribute('cy', item.y1.toFixed(1));
        haloEl.setAttribute('fill', item.color1);
        haloEl.classList.remove('hidden');
        dotEl.setAttribute('cx', item.x.toFixed(1));
        dotEl.setAttribute('cy', item.y1.toFixed(1));
        dotEl.setAttribute('fill', item.color1);
        dotEl.classList.remove('hidden');
      } else {
        if (haloEl) haloEl.classList.add('hidden');
        if (dotEl) dotEl.classList.add('hidden');
      }
      if (dot2El) {
        if (item.y2 != null) {
          dot2El.setAttribute('cx', item.x.toFixed(1));
          dot2El.setAttribute('cy', item.y2.toFixed(1));
          dot2El.classList.remove('hidden');
        } else {
          dot2El.classList.add('hidden');
        }
      }
    }

    const readout = container.querySelector('.hourly-chart__readout');
    if (readout) {
      readout.classList.add('is-active');
      readout.innerHTML = `<span class="hourly-chart__readout-time">${this._esc(item.title)}</span>${item.primary ? `<span class="hourly-chart__readout-val">${this._esc(item.primary)}</span>` : ''}${item.secondary ? `<span class="hourly-chart__readout-sub">${this._esc(item.secondary)}</span>` : ''}`;
    }
  },

  _clearChartScrub(container) {
    this._chartScrubIdx = null;
    this._chartScrubLocked = false;
    const scrubG = container.querySelector('.hourly-chart__scrub');
    if (scrubG) scrubG.classList.add('hidden');
    const readout = container.querySelector('.hourly-chart__readout');
    if (readout) {
      readout.classList.remove('is-active');
      readout.innerHTML = `<span class="hourly-chart__readout-idle">${this._esc(this._chartState?.idle || 'Hover or tap chart to inspect')}</span>`;
    }
  },

  _closeChartMenus(container) {
    container.querySelectorAll('[data-chart-menu][aria-expanded="true"]').forEach((btn) => {
      btn.setAttribute('aria-expanded', 'false');
      btn.nextElementSibling.classList.add('hidden');
    });
  },

  _bindChartSwipe(container) {
    if (this._chartSwipeBound || !container) return;
    this._chartSwipeBound = true;

    container.tabIndex = 0;
    container.setAttribute('aria-label', 'Weather graph — swipe or use arrow keys to change metric');

    const markDragged = () => {
      this._chartDragged = true;
      setTimeout(() => { this._chartDragged = false; }, 0);
    };

    container.addEventListener('click', (e) => {
      const opener = e.target.closest('[data-chart-menu]');
      if (opener) {
        this._chartDragged = false;
        const open = opener.getAttribute('aria-expanded') !== 'true';
        this._closeChartMenus(container);
        if (open) {
          opener.setAttribute('aria-expanded', 'true');
          const list = opener.nextElementSibling;
          list.classList.remove('hidden');
          if (e.detail === 0) list.querySelector('[aria-pressed="true"]')?.focus();
        }
        return;
      }
      const option = e.target.closest('[data-chart-pick]');
      if (option) {
        this._chartDragged = false;
        const kind = option.dataset.chartPick;
        if (kind === 'range') this._setRange(option.dataset.value);
        else this._setMode(option.dataset.value);
        if (e.detail === 0) container.querySelector(`[data-chart-menu="${kind}"]`)?.focus();
        return;
      }
      if (this._chartDragged) { this._chartDragged = false; return; }
      if (e.target.closest('.hourly-chart__svg')) {
        const idx = this._nearestChartItem(container, e.clientX);
        if (idx >= 0) {
          if (this._chartScrubLocked && this._chartScrubIdx === idx) {
            this._clearChartScrub(container);
          } else {
            this._chartScrubLocked = true;
            this._setChartScrub(container, idx);
          }
        }
      } else if (this._chartScrubIdx != null) {
        this._clearChartScrub(container);
      }
    });

    let startX = null, startY = null, dx = 0, dy = 0, peakX = 0, down = false, axis = null;
    let panLeft = 0;
    const plotScroller = () => container.querySelector('.hourly-chart__scroll');
    const plotScrolls = () => {
      const scroller = plotScroller();
      return !!(scroller && scroller.scrollWidth > scroller.clientWidth + 2);
    };

    container.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      if (e.target.closest('.hourly-chart__controls')) return;
      down = true; startX = e.clientX; startY = e.clientY; dx = 0; dy = 0; peakX = 0; axis = null; this._chartDragged = false;
      panLeft = plotScroller()?.scrollLeft || 0;
    });
    container.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      if (down && (e.buttons & 1) === 0) { down = false; axis = null; }
      if (!down) {
        if (this._chartScrubLocked) return;
        if (e.target.closest('.hourly-chart__svg')) {
          const idx = this._nearestChartItem(container, e.clientX);
          if (idx >= 0) this._setChartScrub(container, idx);
        } else if (this._chartScrubIdx != null) {
          this._clearChartScrub(container);
        }
        return;
      }
      dx = e.clientX - startX; dy = e.clientY - startY;
      if (Math.abs(dx) > Math.abs(peakX)) peakX = dx;
      if (axis === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
        axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y';
      }
      if (axis === 'x') {
        e.preventDefault();
        if (plotScrolls()) {
          plotScroller().scrollLeft = panLeft - dx;
          if (Math.abs(dx) > 4) this._chartDragged = true;
        }
      }
    });
    container.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'touch' && !down && !this._chartScrubLocked) this._clearChartScrub(container);
    });
    const finishPointer = (e) => {
      if (!down || e.pointerType === 'touch') return;
      down = false;
      if (axis === 'x' && Math.abs(peakX) > 55) {
        if (plotScrolls()) markDragged();
        else { this._cycleChart(peakX < 0 ? 1 : -1); markDragged(); }
      }
      axis = null;
    };
    window.addEventListener('pointerup', finishPointer);
    window.addEventListener('pointercancel', () => { down = false; axis = null; });

    container.addEventListener('touchstart', (e) => {
      if (e.target.closest('.hourly-chart__controls')) return;
      const t = e.touches[0];
      if (!t) return;
      down = true; startX = t.clientX; startY = t.clientY; dx = 0; dy = 0; peakX = 0; axis = null; this._chartDragged = false;
      panLeft = plotScroller()?.scrollLeft || 0;
    }, { passive: true });
    container.addEventListener('touchmove', (e) => {
      if (!down) return;
      const t = e.touches[0];
      if (!t) return;
      dx = t.clientX - startX; dy = t.clientY - startY;
      if (Math.abs(dx) > Math.abs(peakX)) peakX = dx;
      if (axis === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
        axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y';
      }
      if (axis === 'x') {
        e.preventDefault();
        if (plotScrolls()) {
          plotScroller().scrollLeft = panLeft - dx;
          if (Math.abs(dx) > 4) this._chartDragged = true;
        }
      }
    }, { passive: false });
    container.addEventListener('touchend', () => {
      if (!down) return;
      down = false;
      if (axis === 'x' && Math.abs(peakX) > 55) {
        if (plotScrolls()) markDragged();
        else { this._cycleChart(peakX < 0 ? 1 : -1); markDragged(); }
      }
      axis = null;
    });
    container.addEventListener('touchcancel', () => { down = false; axis = null; });

    document.addEventListener('click', (e) => {
      if (!e.target.closest?.('.hourly-chart__menu')) this._closeChartMenus(container);
    });
    container.addEventListener('focusout', (e) => {
      if (e.relatedTarget && !e.relatedTarget.closest('.hourly-chart__menu')) this._closeChartMenus(container);
    });

    container.addEventListener('keydown', (e) => {
      const menu = e.target.closest('.hourly-chart__menu');
      const opener = menu?.querySelector('[data-chart-menu]');
      if (opener?.getAttribute('aria-expanded') === 'true') {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          this._closeChartMenus(container);
          opener.focus();
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const opts = [...menu.querySelectorAll('[data-chart-pick]')];
          const at = opts.indexOf(e.target);
          const next = at < 0 ? 0 : (at + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length;
          opts[next].focus();
        }
        return;
      }
      if (e.key === 'ArrowLeft') { e.preventDefault(); this._cycleChart(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); this._cycleChart(1); }
    });
  },
});
