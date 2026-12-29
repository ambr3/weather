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
    const modeLabel = this._chartModeLabel(mode);
    const rangeAria = this._chartRangeAria(range);
    container.classList.remove('hidden');
    const chartHead = this.$('hourlyChartHead');
    if (chartHead) chartHead.classList.remove('hidden');
    this._bindChartSwipe(container);

    const W = Math.max(320, container.clientWidth || 600);
    const H = 320;
    const padR = 18, padT = 30, padB = 72;
    const ih = H - padT - padB;
    let padL = 58;

    const icon = (d) => `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
    const fixed = mode === 'soon' || mode === 'days';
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
        ${fixed ? ''
          : menu('range', 'Time range', range, this.CHART_RANGES.map((x) => [x, this._chartRangeShort(x)]))}
      </div>`;

    const empty = () => {
      this._chartState = null;
      this._chartScrubIdx = null;
      this._chartScrubLocked = false;
      container.innerHTML = `
        ${controlsMarkup}
        <div class="hourly-chart__readout" aria-hidden="true"><span class="hourly-chart__readout-idle">&nbsp;</span></div>
        <svg viewBox="0 0 ${W} ${H}" class="hourly-chart__svg hourly-chart__empty" role="img" aria-label="No data available for this chart">
          <text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="16" font-weight="600" fill="currentColor">No data available for this chart.</text>
        </svg>
        <div class="hourly-chart__legend" aria-hidden="true"><span class="hourly-chart__legend-item">&nbsp;</span></div>
        <div class="hourly-chart__hint"><span class="forecast-card__pagerlabel is-back is-forward"><span class="forecast-card__pagerlead">Swipe to change chart</span><span class="swipe-arrow" aria-hidden="true"><svg class="swipe-arrow__head swipe-arrow__head--left" viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3L3 8l5 5M17 3l-5 5 5 5"/></svg><span></span><svg class="swipe-arrow__head swipe-arrow__head--right" viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l5 5-5 5M12 3l5 5-5 5"/></svg></span></span></div>`;
    };

    const suffixTemp = units === 'imperial' ? '°F' : '°C';
    let points = 0;
    let labels = [];
    let scrubTitles = [];
    let isHourly = range === '1d' && !fixed;
    let times1d = [];
    let cfg = null;

    if (mode === 'soon') {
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
      cfg = {
        min: 0, max: Math.max(inch ? 0.04 : 0.8, Math.ceil(Math.max(...vals) / (inch ? 0.04 : 0.4)) * (inch ? 0.04 : 0.4)), suffix: '',
        values: vals, color: '#5b9cf5', cells: true, tick: show,
        idle: peak < 0.05 ? 'No rain expected' : firstWet === 0 ? 'Rain now' : `Rain in about ${firstWet * 15} minutes`,
        scrubPrimary: (v) => `${show(v)} ${unit}`,
        legend: [{ label: `Rain every 15 minutes (${unit})`, swatch: 'rain' }],
      };
    } else if (mode === 'days') {
      const days = dailyData?.time?.length ? this._outlookDays(dailyData, hourly) : [];
      if (!days.length) { empty(); return; }
      points = days.length;
      const fmt = (date, o) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });
      labels = days.map((d, i) => (i === 0 ? 'Today' : fmt(d.date, { weekday: 'short', day: 'numeric' })));
      scrubTitles = days.map((d, i) => (i === 0 ? 'Today' : fmt(d.date, { weekday: 'short', day: 'numeric', month: 'short' })));
      cfg = {
        values: days.map((d) => Math.max(d.high, d.low)),
        second: days.map((d) => Math.min(d.high, d.low)),
        suffix: '°', color: '#fff', cells: true, bands: true,
        scrubPrimary: (v) => `High ${Math.round(v)}${suffixTemp}`,
        scrubSecondary: (v) => `Low ${Math.round(v)}${suffixTemp}`,
        legend: [{ label: `High and low (${suffixTemp})`, swatch: 'days' }],
      };
    } else if (isHourly) {
      if (!hourly || !hourly.time || !hourly.time.length) { empty(); return; }
      const startIdx = this._hourlyStartIdx(hourly);
      const count = 24;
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
          values: vals, suffix: '°', color: '#fff',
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
          values: highs, suffix: '°', color: '#fff',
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
    if (cfg.min == null && cfg.max == null && maxT - minT < 4) {
      const mid = (minT + maxT) / 2;
      minT = Math.floor(mid - 2);
      maxT = minT + 4;
    } else if (cfg.min != null && cfg.max == null && maxT - minT < 4) {
      maxT = minT + 4;
    }
    const span = Math.max(1, maxT - minT);

    // Grow left padding so the widest y-axis label (e.g. "100%") isn't clipped.
    if (cfg.values) {
      try {
        const ctx = this._getMeasureCtx();
        const ticks = 4;
        for (let i = 0; i <= ticks; i++) {
          const t = Math.round(minT + (span * i) / ticks);
          padL = Math.max(padL, ctx.measureText(`${cfg.tick ? cfg.tick(minT + (span * i) / ticks) : t}${cfg.suffix}`).width + 16);
        }
      } catch (e) { /* measurement is best-effort */ }
    }
    const iw = W - padL - padR;

    const y = (t) => padT + ih - ((t - minT) / span) * ih;
    const x = (i) => (points > 1 ? padL + (i / (points - 1)) * iw : padL + iw / 2);

    // For the bar ("cells") view the band indents by half a bar width on each
    // side so the first/last bars sit full-size and never touch the y-axis.
    let cellsPos = null;
    if (cfg.cells) {
      const cw = iw / points;
      const gap = Math.min(10, cw * 0.24);
      const bw = cfg.bands ? Math.max(4, Math.min(16, cw * 0.5)) : Math.max(2, cw - gap);
      cellsPos = {
        bw,
        rx: Math.min(8, bw / 2),
        pos: (i) => (points > 1
          ? padL + bw / 2 + (i / (points - 1)) * (iw - bw)
          : padL + iw / 2),
      };
    }
    const pos = (i) => (cellsPos ? cellsPos.pos(i) : x(i));

    let grid = '';
    const ticks = 4;
    for (let i = 0; i <= ticks; i++) {
      const t = minT + (span * i) / ticks;
      const yy = y(t).toFixed(1);
      grid += `<line x1="${padL}" y1="${yy}" x2="${W - padR}" y2="${yy}" stroke="currentColor" stroke-opacity="0.12"/>
               <text x="${padL - 12}" y="${+yy + 6}" text-anchor="end" font-size="18" font-weight="600" fill="currentColor" fill-opacity="0.9">${cfg.tick ? cfg.tick(t) : Math.round(t)}${cfg.suffix}</text>`;
    }

    let xlabels = '';
    const drawnBoxes = [];
    const xLabelSize = 12;
    const xLabelY = H - 6;
    const tryAddXLabel = (px, txt) => {
      const text = String(txt || '');
      if (!text) return false;
      // Vertical labels: collision is the narrow glyph width around each tick.
      const halfW = xLabelSize * 0.55;
      const left = px - halfW;
      const right = px + halfW;
      const pad = 3;
      if (drawnBoxes.some(([l, r]) => !(right + pad <= l || left >= r + pad))) return false;
      drawnBoxes.push([left, right]);
      xlabels += `<text x="${px.toFixed(1)}" y="${xLabelY}" text-anchor="start" dominant-baseline="middle" transform="rotate(-90 ${px.toFixed(1)} ${xLabelY})" font-size="${xLabelSize}" font-weight="600" fill="currentColor" fill-opacity="0.9">${this._esc(text)}</text>`;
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
    const band = (i) => {
      const top = y(cfg.values[i]);
      const h = Math.max(cellsPos.bw, y(cfg.second[i]) - top);
      return { top: Math.min(top, padT + ih - h), h };
    };
    if (cfg.bands) {
      cfg.values.forEach((hi, i) => {
        const lo = cfg.second[i];
        const { top, h } = band(i);
        const x0 = (cellsPos.pos(i) - cellsPos.bw / 2).toFixed(1);
        defs += `<linearGradient id="chartBand${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${Utils.getTempColor(hi, units)}"/><stop offset="1" stop-color="${Utils.getTempColor(lo, units)}"/></linearGradient>`;
        cells += `<rect x="${x0}" y="${padT}" width="${cellsPos.bw.toFixed(1)}" height="${ih}" rx="${cellsPos.rx}" fill="currentColor" fill-opacity="0.07"/>
          <rect x="${x0}" y="${top.toFixed(1)}" width="${cellsPos.bw.toFixed(1)}" height="${h.toFixed(1)}" rx="${cellsPos.rx}" fill="url(#chartBand${i})"/>`;
      });
    } else if (cfg.cells) {
      const baseY = padT + ih;
      const scale = (t) => (t - minT) / span;
      defs = `<linearGradient id="chartBarGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${cfg.color}" stop-opacity="0.95"/>
          <stop offset="100%" stop-color="${cfg.color}" stop-opacity="0.35"/>
        </linearGradient>`;
      cfg.values.forEach((t, i) => {
        if (!Number.isFinite(t)) return;
        const h = Math.max(2, scale(t) * ih);
        const x0 = (cellsPos.pos(i) - cellsPos.bw / 2).toFixed(1);
        const y0 = (baseY - h).toFixed(1);
        cells += `<rect x="${x0}" y="${y0}" width="${cellsPos.bw.toFixed(1)}" height="${h.toFixed(1)}" rx="${cellsPos.rx}" fill="url(#chartBarGrad)" stroke="rgba(255,255,255,0.55)" stroke-width="1.1"/>`;
      });
      cells += `<rect x="${padL}" y="${(baseY - 1).toFixed(1)}" width="${iw.toFixed(1)}" height="1" fill="currentColor" fill-opacity="0.15"/>`;
    } else if (cfg.values) {
      // Sparse series may contain null/NaN entries; drop them so paths never get invalid coords.
      const seriesPts = (arr) => arr
        .map((t, i) => (Number.isFinite(t) ? [x(i), y(t)] : null))
        .filter(Boolean);
      const clampY = (vy) => Math.max(padT, Math.min(padT + ih, vy));
      const smoothD = (pts) => {
        if (!pts.length) return '';
        if (pts.length === 1) return `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
        let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
        for (let i = 0; i < pts.length - 1; i++) {
          const p0 = pts[i - 1] || pts[i];
          const p1 = pts[i];
          const p2 = pts[i + 1];
          const p3 = pts[i + 2] || p2;
          const cp1x = p1[0] + (p2[0] - p0[0]) / 6;
          const cp1y = clampY(p1[1] + (p2[1] - p0[1]) / 6);
          const cp2x = p2[0] - (p3[0] - p1[0]) / 6;
          const cp2y = clampY(p2[1] - (p3[1] - p1[1]) / 6);
          d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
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
      defs = `<linearGradient id="chartAreaGrad" gradientUnits="userSpaceOnUse" x1="0" y1="${padT}" x2="0" y2="${padT + ih}">
          <stop offset="0%" stop-color="${cfg.color}" stop-opacity="0.42"/>
          <stop offset="70%" stop-color="${cfg.color}" stop-opacity="0.12"/>
          <stop offset="100%" stop-color="${cfg.color}" stop-opacity="0"/>
        </linearGradient>`;
      if (mainD) {
        line = `
          ${areaD ? `<path d="${areaD}" fill="url(#chartAreaGrad)"/>` : ''}
          <path d="${mainD}" fill="none" stroke="${stroke}" stroke-width="12" stroke-opacity="0.18" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="${mainD}" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="${mainD}" fill="none" stroke="${stroke}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>`;
      }
      dots = cfg.values.map((t, i) => {
        if (!Number.isFinite(t)) return '';
        const fill = cfg.color;
        const cx = x(i).toFixed(1);
        const cy = y(t).toFixed(1);
        return `<circle cx="${cx}" cy="${cy}" r="6.2" fill="${fill}" fill-opacity="0.22"/>
                <circle cx="${cx}" cy="${cy}" r="4.2" fill="${fill}" stroke="rgba(255,255,255,0.95)" stroke-width="1.6"/>
                <circle cx="${cx}" cy="${cy}" r="1.5" fill="rgba(255,255,255,0.95)"/>`;
      }).join('');
      if (cfg.second && cfg.second.length) {
        const dpPts = seriesPts(cfg.second);
        const dpD = smoothD(dpPts);
        if (dpD) {
          line += `
            <path d="${dpD}" fill="none" stroke="#26C6DA" stroke-width="7" stroke-opacity="0.2" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="${dpD}" fill="none" stroke="#26C6DA" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="6 4"/>`;
        }
        dots += cfg.second.map((t, i) => {
          if (!Number.isFinite(t)) return '';
          const cx = x(i).toFixed(1);
          const cy = y(t).toFixed(1);
          return `<circle cx="${cx}" cy="${cy}" r="3.4" fill="#26C6DA" stroke="rgba(255,255,255,0.92)" stroke-width="1.2"/>
                  <circle cx="${cx}" cy="${cy}" r="1.1" fill="rgba(255,255,255,0.95)"/>`;
        }).join('');
      }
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
      const barH = cfg.bands ? band(i).h : (cfg.cells && has1) ? Math.max(2, ((v1 - minT) / span) * ih) : 0;
      const color1 = has1 ? cfg.color : '#26C6DA';
      scrubItems.push({
        x: px,
        y1,
        y2,
        barX: cellsPos ? px - cellsPos.bw / 2 : 0,
        barY: cfg.bands ? band(i).top : cfg.cells ? baseYNum - barH : 0,
        barW: cellsPos ? cellsPos.bw : 0,
        barH,
        barRx: cellsPos ? cellsPos.rx : 0,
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

    container.innerHTML = `
      ${controlsMarkup}
      <div class="hourly-chart__readout" aria-live="polite">
        <span class="hourly-chart__readout-idle">${this._esc(this._chartState.idle)}</span>
      </div>
      <svg viewBox="0 0 ${W} ${H}" class="hourly-chart__svg" role="img"
           aria-label="${this._esc(fixed ? `${modeLabel} chart` : `${rangeAria} ${modeLabel} chart`)}">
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
      ${cfg.legend && cfg.legend.length ? `
        <div class="hourly-chart__legend">
          ${cfg.legend.map((l) => `<span class="hourly-chart__legend-item"><span class="hourly-chart__legend-swatch hourly-chart__legend-swatch--${l.swatch}"></span>${l.label}</span>`).join('')}
        </div>` : ''}
      <div class="hourly-chart__hint"><span class="forecast-card__pagerlabel is-back is-forward"><span class="forecast-card__pagerlead">Swipe to change chart</span><span class="swipe-arrow" aria-hidden="true"><svg class="swipe-arrow__head swipe-arrow__head--left" viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3L3 8l5 5M17 3l-5 5 5 5"/></svg><span></span><svg class="swipe-arrow__head swipe-arrow__head--right" viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l5 5-5 5M12 3l5 5-5 5"/></svg></span></span></div>`;
  },

  setChartMode(mode) {
    this._chartMode = this.CHART_MODES.includes(mode) ? mode : 'temp';
  },

  setChartRange(range) {
    this._chartRange = this.CHART_RANGES.includes(range) ? range : '1d';
  },

  _chartModeShort(mode) {
    return { temp: 'Temperature', rain: 'Rain chance', solar: 'Solar', soon: 'Rain next 2 hours', days: '14-day temperatures' }[mode] || 'Temperature';
  },

  _chartModeLabel(mode) {
    if (mode === 'soon' || mode === 'days') return this._chartModeShort(mode);
    return mode === 'rain' ? 'Chance of precipitation'
      : mode === 'solar' ? 'Solar'
      : 'Temperature & dew point';
  },

  _chartRangeShort(range) {
    return range === '7d' ? '7 days'
      : range === '14d' ? '14 days'
      : '1 day';
  },

  _chartRangeAria(range) {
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

    container.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      if (e.target.closest('.hourly-chart__controls')) return;
      down = true; startX = e.clientX; startY = e.clientY; dx = 0; dy = 0; peakX = 0; axis = null; this._chartDragged = false;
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
      if (axis === 'x') e.preventDefault();
    });
    container.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'touch' && !down && !this._chartScrubLocked) this._clearChartScrub(container);
    });
    const finishPointer = (e) => {
      if (!down || e.pointerType === 'touch') return;
      down = false;
      if (axis === 'x' && Math.abs(peakX) > 55) { this._cycleChart(peakX < 0 ? 1 : -1); markDragged(); }
      axis = null;
    };
    window.addEventListener('pointerup', finishPointer);
    window.addEventListener('pointercancel', () => { down = false; axis = null; });

    container.addEventListener('touchstart', (e) => {
      if (e.target.closest('.hourly-chart__controls')) return;
      const t = e.touches[0];
      if (!t) return;
      down = true; startX = t.clientX; startY = t.clientY; dx = 0; dy = 0; peakX = 0; axis = null; this._chartDragged = false;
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
      if (axis === 'x') e.preventDefault();
    }, { passive: false });
    container.addEventListener('touchend', () => {
      if (!down) return;
      down = false;
      if (axis === 'x' && Math.abs(peakX) > 55) { this._cycleChart(peakX < 0 ? 1 : -1); markDragged(); }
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
