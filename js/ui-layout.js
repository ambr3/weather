Object.assign(UI, {
  SECTIONS: [
    ['hourly', 'Later today'],
    ['forecast', 'Next days'],
    ['graphs', 'Graphs'],
    ['details', 'Details'],
    ['wind', 'Wind'],
    ['sky', 'Sun & Moon'],
    ['seasonal', 'Looking Ahead'],
    ['waves', 'Waves & Swell'],
    ['history', 'History'],
  ],

  // Stored as "hourly,-wind,..." where a leading minus hides the section.
  readSections(raw) {
    const known = this.SECTIONS.map(([id]) => id);
    const list = [];
    // Earlier defaults kept Waves above Sun & Moon, or Looking Ahead near the bottom.
    if (String(raw || '') === 'hourly,forecast,graphs,details,wind,waves,history,seasonal,sky') raw = '';
    if (String(raw || '') === 'hourly,forecast,seasonal,graphs,details,wind,waves,sky,history') raw = '';
    if (String(raw || '') === 'hourly,forecast,seasonal,graphs,details,wind,sky,waves,history') raw = '';
    for (const part of String(raw || '').split(',')) {
      const off = part.startsWith('-');
      const id = off ? part.slice(1) : part;
      if (known.includes(id) && !list.some((s) => s.id === id)) list.push({ id, off });
    }
    for (const id of known) if (!list.some((s) => s.id === id)) list.push({ id, off: false });
    if (list.every((s) => s.off)) list[0].off = false;
    return list;
  },

  writeSections(list) {
    return list.map((s) => (s.off ? '-' : '') + s.id).join(',');
  },

  applySections(list) {
    const content = this.$('weatherContent');
    if (!content) return;
    for (const s of list) {
      const el = content.querySelector(`[data-section="${s.id}"]`);
      if (!el) continue;
      if (s.id === 'hourly') {
        el.classList.remove('section--off');
        el.classList.toggle('hourly-section--later-off', s.off);
      } else {
        el.classList.toggle('section--off', s.off);
      }
      content.append(el);
    }
    this._hourlyOff = false;
    const upd = this.$('lastUpdated');
    if (upd) upd.classList.toggle('hidden', !this._hourlyOff || !upd.textContent);
    const host = this.$('sectionsList');
    if (!host) return;
    const shown = list.filter((s) => !s.off).length;
    host.innerHTML = list.map((s, i) => {
      const name = this._esc(this.SECTIONS.find(([id]) => id === s.id)[1]);
      const arrow = (by, label, d, end) => `<button type="button" class="sections__move" data-section-move="${by}" data-section-id="${s.id}" aria-label="Move ${name} ${label}"${end ? ' disabled' : ''}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>
        </button>`;
      return `<div class="sections__row${s.off ? ' is-off' : ''}">
        <span class="sections__name">${name}</span>
        ${arrow(-1, 'up', 'M12 19V5M6 11l6-6 6 6', i === 0)}
        ${arrow(1, 'down', 'M12 5v14M6 13l6 6 6-6', i === list.length - 1)}
        <button type="button" class="units-menu__btn sections__toggle" data-section-toggle="${s.id}" aria-pressed="${!s.off}" aria-label="Show ${name}"${!s.off && shown === 1 ? ' disabled' : ''}>${s.off ? 'Off' : 'On'}</button>
      </div>`;
    }).join('');
  },

  renderPlaces(places, current) {
    const host = this.$('savedPlaces');
    const btn = this.$('placesBtn');
    const section = this.$('savedPlacesSection');
    if (!host || !btn) return;
    const same = (p) => !!current && p.lat === current.lat && p.lon === current.lon;
    const saved = places.some(same);
    const rows = places.map((p, i) => {
      const on = same(p);
      const name = this._esc(p.name);
      const country = this._esc(p.country);
      const full = country ? `${name}, ${country}` : name;
      return `<div class="places__item${on ? ' is-active' : ''}">
        <button type="button" class="places__pick" data-place="${i}" aria-label="${full}"${on ? ' aria-current="true"' : ''}>
          <span class="places__name">${name}</span>${country ? `<span class="places__country">${country}</span>` : ''}
        </button>
        <button type="button" class="places__remove" data-place-remove="${i}" aria-label="Remove ${full} from saved places">&times;</button>
      </div>`;
    }).join('');
    let foot = '';
    if (current && !saved) {
      foot = places.length < 5
        ? `<button type="button" class="places__add" data-place-add>+ Save ${this._esc(current.name)}</button>`
        : '<p class="places__note">5 places saved. Remove one to add another.</p>';
    }
    host.innerHTML = `<p class="places__title">Saved places</p>${rows}${foot}`;
    const show = places.length > 0 || !!current;
    if (section) section.classList.toggle('hidden', !show);
    if (!show) host.classList.add('hidden');
    else if (!this.$('settingsDropdown')?.classList.contains('hidden')) host.classList.remove('hidden');
  },

  setPlacesOpen(open) {
    const host = this.$('savedPlaces');
    const btn = this.$('placesBtn');
    const dd = this.$('settingsDropdown');
    const section = this.$('savedPlacesSection');
    if (!host || !btn || !dd) return;
    const showPlaces = !!open && section && !section.classList.contains('hidden');
    host.classList.toggle('hidden', !showPlaces);
    dd.classList.toggle('hidden', !open);
    btn.setAttribute('aria-expanded', String(!!open));
    if (!open && typeof App !== 'undefined') App._setSectionsOpen(false);
  },
});
