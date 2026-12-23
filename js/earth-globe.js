const EarthGlobe = {
  _size: 240,
  _dayData: null,
  _nightData: null,
  _texW: 0,
  _texH: 0,
  _loading: false,
  _retryAt: 0,
  _pending: null,
  _mask: null,

  _loadTextures() {
    if (this._loading || Date.now() < this._retryAt) return;
    this._loading = true;
    const load = (src) => new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = 1280;
          c.height = 640;
          const ctx = c.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, c.width, c.height);
          resolve(ctx.getImageData(0, 0, c.width, c.height).data);
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
    Promise.all([
      this._dayData || load('./assets/icons/earth-map-day.jpg'),
      this._nightData || load('./assets/icons/earth-map-night.jpg'),
    ]).then(([day, night]) => {
      this._dayData = day;
      this._nightData = night;
      this._texW = 1280;
      this._texH = 640;
      this._retryAt = Date.now() + 5 * 60000;
      this._loading = false;
      const p = this._pending;
      this._pending = null;
      if (p?.canvas.isConnected) this.render(p.canvas, p.basis, p.sun, p.message);
    });
  },

  _ensureMask() {
    if (this._mask) return this._mask;
    const S = this._size;
    const cx = S * 0.5;
    const cy = S * 0.5;
    const R = S * 0.49;
    const count = S * S;
    const nx = new Float32Array(count);
    const ny = new Float32Array(count);
    const nz = new Float32Array(count);
    const inside = new Uint8Array(count);
    const aa = new Float32Array(count);
    const rim = new Float64Array(count);

    for (let py = 0; py < S; py++) {
      const dy = (cy - (py + 0.5)) / R;
      for (let px = 0; px < S; px++) {
        const dx = ((px + 0.5) - cx) / R;
        const r2 = dx * dx + dy * dy;
        const idx = py * S + px;
        if (r2 <= 1.0) {
          inside[idx] = 1;
          nx[idx] = dx;
          ny[idx] = dy;
          nz[idx] = Math.sqrt(Math.max(0, 1.0 - r2));
          rim[idx] = Math.pow(1 - nz[idx], 2.8);
          const dist = Math.sqrt(r2);
          const edge = (1.0 - dist) * R;
          aa[idx] = edge >= 1.0 ? 1.0 : Math.max(0, edge);
        }
      }
    }
    this._mask = { S, cx, cy, R, nx, ny, nz, inside, aa, rim };
    return this._mask;
  },

  basis(latDeg, lonDeg) {
    const deg = Math.PI / 180;
    // Look a little toward the equator so the place and the Sun's path both show.
    const placeLat = latDeg * deg;
    const lat0 = placeLat * 0.45;
    const lon0 = lonDeg * deg;
    const cLat = Math.cos(lat0);
    const sLat = Math.sin(lat0);
    const cLon = Math.cos(lon0);
    const sLon = Math.sin(lon0);
    return {
      placeLat, lon0,
      // Viewer unit vector (out of globe center toward camera)
      vx: cLat * cLon, vy: cLat * sLon, vz: sLat,
      // East unit vector (right on screen)
      ex: -sLon, ey: cLon, ez: 0,
      // North unit vector (up on screen)
      nx: -sLat * cLon, ny: -sLat * sLon, nz: cLat,
    };
  },

  ringPosition(b, [x, y, z], radius) {
    const dx = x * b.ex + y * b.ey + z * b.ez;
    const dy = x * b.nx + y * b.ny + z * b.nz;
    const length = Math.hypot(dx, dy);
    // Head-on (or exactly behind Earth) there is no meaningful ring bearing.
    // Fade before the bearing is ill-conditioned; the globe lighting still updates.
    if (length <= 0.12) return { x: 50, y: 50, opacity: 0 };
    return { x: 50 + dx / length * radius, y: 50 - dy / length * radius, opacity: Math.min(1, (length - 0.12) / 0.16) };
  },

  moonLightAngle(b, [x, y, z], light) {
    // At the Moon, project the chart's up direction onto the disk tangent plane.
    const up = b.nx * x + b.ny * y + b.nz * z;
    const north = [b.nx - up * x, b.ny - up * y, b.nz - up * z];
    if (Math.hypot(...north) < 1e-6) return 0;
    const right = [north[1] * z - north[2] * y, north[2] * x - north[0] * z, north[0] * y - north[1] * x];
    const along = (v) => v.reduce((sum, component, i) => sum + component * light[i], 0);
    return -Math.atan2(along(north), along(right)) * 180 / Math.PI;
  },

  _surface(m, b, tw, th) {
    if (this._surfaceFor === b && this._surfaceTex === tw) return this._surfaceCache;
    const total = m.S * m.S;
    const p = new Float64Array(total * 3);
    const tex = new Int32Array(total);
    const inv2Pi = 1 / (2 * Math.PI);
    const invPi = 1 / Math.PI;
    for (let i = 0; i < total; i++) {
      if (!m.inside[i]) continue;
      const vx = m.nx[i];
      const vy = m.ny[i];
      const vz = m.nz[i];
      const px = vx * b.ex + vy * b.nx + vz * b.vx;
      const py = vx * b.ey + vy * b.ny + vz * b.vy;
      const pz = vx * b.ez + vy * b.nz + vz * b.vz;
      p[i * 3] = px;
      p[i * 3 + 1] = py;
      p[i * 3 + 2] = pz;
      const lat = Math.asin(pz < -1 ? -1 : (pz > 1 ? 1 : pz));
      const lon = Math.atan2(py, px);
      let u = Math.floor((lon * inv2Pi + 0.5) * tw);
      if (u < 0) u += tw;
      else if (u >= tw) u -= tw;
      let v = Math.floor((0.5 - lat * invPi) * th);
      if (v < 0) v = 0;
      else if (v >= th) v = th - 1;
      tex[i] = (v * tw + u) * 4;
    }
    this._surfaceFor = b;
    this._surfaceTex = tw;
    this._surfaceCache = { p, tex };
    return this._surfaceCache;
  },

  render(canvas, b, sun, message) {
    if (!canvas || !b || !sun) return;
    if (!this._dayData || !this._nightData) {
      if (this._loading || Date.now() >= this._retryAt) {
        this._pending = { canvas, basis: b, sun, message };
        this._loadTextures();
      }
    }

    const m = this._ensureMask();
    const S = m.S;
    if (canvas.width !== S || canvas.height !== S) {
      canvas.width = S;
      canvas.height = S;
    }
    const ctx = canvas.getContext('2d');
    let note = '';
    if (!ctx) note = 'Earth image unavailable';
    else if (!this._dayData && !this._nightData) note = this._loading && !this._retryAt ? 'Loading Earth images…' : 'Earth images unavailable · showing lighting only';
    else if (!this._dayData) note = 'Using night imagery only';
    else if (!this._nightData) note = 'Night lights unavailable';
    if (message && message.textContent !== note) message.textContent = note;
    if (!ctx) return;

    const [sx, sy, sz] = sun;
    const day = this._dayData || this._nightData;
    const night = this._nightData || this._dayData;
    const hasNight = !!this._nightData;
    const surface = this._surface(m, b, this._texW || 1280, this._texH || 640);

    const img = ctx.createImageData(S, S);
    const out = img.data;
    const total = S * S;

    for (let i = 0; i < total; i++) {
      if (!m.inside[i]) continue;
      const tidx = surface.tex[i];
      const dot = surface.p[i * 3] * sx + surface.p[i * 3 + 1] * sy + surface.p[i * 3 + 2] * sz;

      // True hemisphere boundary at dot = 0, with a narrow twilight blend.
      let t = (dot + 0.06) / 0.12;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      t = t * t * (3 - 2 * t);

      const shade = dot > 0 ? (0.34 + 0.66 * Math.pow(dot, 0.55)) : 0.34;
      const dr = (day ? day[tidx] : 51) * shade;
      const dg = (day ? day[tidx + 1] : 104) * shade;
      const db = (day ? day[tidx + 2] : 156) * shade;

      const nr = night ? night[tidx] * (hasNight ? 1.18 : 0.12) : 6;
      const ng = night ? night[tidx + 1] * (hasNight ? 1.15 : 0.16) : 10;
      const nb = night ? night[tidx + 2] * (hasNight ? 1.22 : 0.28) : 22;

      let r = dr * t + nr * (1 - t);
      let g = dg * t + ng * (1 - t);
      let bl = db * t + nb * (1 - t);

      // Subtle warm glow right along the sunrise/sunset terminator
      const td = (dot - 0.01) / 0.075;
      if (td > -3 && td < 3) {
        const twGlow = Math.exp(-td * td) * 0.24;
        r += 235 * twGlow;
        g += 135 * twGlow;
        bl += 55 * twGlow;
      }

      // Blue atmospheric limb on the sunlit edge
      const rim = m.rim[i];
      if (rim > 0.02) {
        let rimLit = (dot + 0.2) / 0.55;
        if (rimLit < 0) rimLit = 0;
        else if (rimLit > 1) rimLit = 1;
        const glow = rim * (0.12 + 0.45 * rimLit);
        r += 75 * glow;
        g += 145 * glow;
        bl += 245 * glow;
      }

      const o = i * 4;
      out[o] = r > 255 ? 255 : r;
      out[o + 1] = g > 255 ? 255 : g;
      out[o + 2] = bl > 255 ? 255 : bl;
      out[o + 3] = Math.round(m.aa[i] * 255);
    }

    ctx.putImageData(img, 0, 0);

    // Faint curved equator on the visible hemisphere
    ctx.save();
    ctx.beginPath();
    ctx.arc(m.cx, m.cy, m.R - 0.5, 0, Math.PI * 2);
    ctx.clip();

    ctx.beginPath();
    let started = false;
    for (let k = -90; k <= 90; k += 2) {
      const lon = b.lon0 + (k * Math.PI) / 180;
      const ex = Math.cos(lon);
      const ey = Math.sin(lon);
      const vz = ex * b.vx + ey * b.vy;
      if (vz < 0) {
        started = false;
        continue;
      }
      const vx = ex * b.ex + ey * b.ey;
      const vy = ex * b.nx + ey * b.ny;
      const sx = m.cx + vx * m.R;
      const sy = m.cy - vy * m.R;
      if (!started) {
        ctx.moveTo(sx, sy);
        started = true;
      } else {
        ctx.lineTo(sx, sy);
      }
    }
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = 'rgba(255, 224, 168, 0.48)';
    ctx.stroke();

    // Sun's own path: the line of latitude it passes overhead today
    const project = (latR, lonR) => {
      const px = Math.cos(latR) * Math.cos(lonR);
      const py = Math.cos(latR) * Math.sin(lonR);
      const pz = Math.sin(latR);
      const vz = px * b.vx + py * b.vy + pz * b.vz;
      if (vz < 0) return null;
      return {
        x: m.cx + (px * b.ex + py * b.ey + pz * b.ez) * m.R,
        y: m.cy - (px * b.nx + py * b.ny + pz * b.nz) * m.R,
      };
    };
    ctx.beginPath();
    started = false;
    const dec = Math.asin(Math.max(-1, Math.min(1, sz)));
    for (let k = -180; k <= 180; k += 2) {
      const p = project(dec, b.lon0 + (k * Math.PI) / 180);
      if (!p) { started = false; continue; }
      if (!started) { ctx.moveTo(p.x, p.y); started = true; } else { ctx.lineTo(p.x, p.y); }
    }
    ctx.setLineDash([]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(10, 10, 10, 0.35)';
    ctx.stroke();
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(255, 200, 90, 0.95)';
    ctx.stroke();

    // Where the Sun is directly overhead right now
    const sub = project(dec, Math.atan2(sy, sx));
    if (sub) {
      ctx.setLineDash([]);
      const glow = ctx.createRadialGradient(sub.x, sub.y, 0, sub.x, sub.y, 11);
      glow.addColorStop(0, 'rgba(255, 230, 150, 0.95)');
      glow.addColorStop(0.4, 'rgba(255, 190, 70, 0.55)');
      glow.addColorStop(1, 'rgba(255, 160, 40, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(sub.x, sub.y, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sub.x, sub.y, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#ffd93d';
      ctx.fill();
    }

    // Selected place
    const here = project(b.placeLat, b.lon0);
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(here.x, here.y, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(10, 10, 10, 0.75)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(here.x, here.y, 2.7, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
  },
};
