// Skip That: sidebar panel to see and manage skips, grouped by automation category.

const STRINGS = {
  en: {
    search: "Search automations",
    all: "All",
    pending: "Skip pending",
    off: "Disabled",
    active: "On",
    disabled: "Disabled",
    skipped: "Next run skipped",
    skip: "Skip next run",
    cancel: "Skip on",
    cancelHint: "Next run will be skipped. Click to cancel.",
    open: "Open automation",
    uncategorized: "Uncategorized",
    lastRun: "Last run",
    never: "never",
    armed: "armed",
    expandAll: "Expand all",
    collapseAll: "Collapse all",
    none: "No automations match.",
    notLoaded: "Skip That is not set up. Add it under Settings > Devices & services.",
    offHint: "The automation is disabled, so there is no next run to skip.",
    nPending: (n) => `${n} pending`,
    nOff: (n) => `${n} disabled`,
  },
  he: {
    search: "חיפוש אוטומציה",
    all: "הכל",
    pending: "דילוג ממתין",
    off: "מושבתות",
    active: "פעילה",
    disabled: "מושבתת",
    skipped: "ההפעלה הבאה תדולג",
    skip: "דלג על ההפעלה הבאה",
    cancel: "דילוג פעיל",
    cancelHint: "ההפעלה הבאה תדולג. לחץ כדי לבטל.",
    open: "פתח אוטומציה",
    uncategorized: "ללא קטגוריה",
    lastRun: "הפעלה אחרונה",
    never: "אף פעם",
    armed: "הופעל",
    expandAll: "פתח הכל",
    collapseAll: "סגור הכל",
    none: "אין אוטומציות שמתאימות.",
    notLoaded: "Skip That לא מוגדר. הוסף אותו בהגדרות > מכשירים ושירותים.",
    offHint: "האוטומציה מושבתת, אז אין הפעלה הבאה לדלג עליה.",
    nPending: (n) => `${n} ממתינות`,
    nOff: (n) => `${n} מושבתות`,
  },
};

const COLLAPSED_KEY = "skip-that-collapsed";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

class SkipThatPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._data = null;
    this._filter = "all";
    this._search = "";
    this._sig = "";
    this._busy = new Set();
    try {
      this._collapsed = new Set(JSON.parse(localStorage.getItem(COLLAPSED_KEY) || "[]"));
    } catch (e) {
      this._collapsed = new Set();
    }
    this._built = false;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._built) this._build();
    this._subscribe();
    if (this._menu) {
      this._menu.hass = hass;
      this._menu.narrow = this._narrow;
    }
    this._maybeRender();
  }

  get hass() {
    return this._hass;
  }

  set narrow(v) {
    this._narrow = v;
    if (this._menu) this._menu.narrow = v;
    this.toggleAttribute("narrow", !!v);
  }

  set panel(p) {
    this._panel = p;
  }

  set route(r) {
    this._route = r;
  }

  connectedCallback() {
    if (this._hass) this._subscribe();
    this._tick = setInterval(() => this._render(true), 60000);
  }

  disconnectedCallback() {
    clearInterval(this._tick);
    if (this._unsubP) {
      this._unsubP.then((u) => u && u()).catch(() => {});
      this._unsubP = null;
    }
  }

  get _t() {
    const lang = (this._hass?.locale?.language || this._hass?.language || "en").split("-")[0];
    return STRINGS[lang] || STRINGS.en;
  }

  _subscribe() {
    if (this._unsubP || !this._hass?.connection) return;
    this._unsubP = this._hass.connection
      .subscribeMessage((data) => {
        this._data = data;
        this._render(true);
      }, { type: "skip_that/subscribe" })
      .catch((err) => {
        this._unsubP = null;
        this._error = err?.message || String(err);
        this._render(true);
      });
  }

  _build() {
    this._built = true;
    const t = this._t;
    this.shadowRoot.innerHTML = `
      <style>${STYLE}</style>
      <div class="header">
        <ha-menu-button></ha-menu-button>
        <ha-icon class="logo" icon="skipthat:skip"></ha-icon>
        <div class="title">Skip That</div>
      </div>
      <div class="content">
        <div class="toolbar">
          <div class="search">
            <ha-icon icon="mdi:magnify"></ha-icon>
            <input type="search" placeholder="${esc(t.search)}" />
          </div>
          <div class="chips" role="tablist"></div>
          <button class="link" id="toggle-all"></button>
        </div>
        <div id="list"></div>
      </div>`;
    this._menu = this.shadowRoot.querySelector("ha-menu-button");
    this._menu.hass = this._hass;
    this._menu.narrow = this._narrow;
    const input = this.shadowRoot.querySelector("input");
    input.addEventListener("input", () => {
      this._search = input.value.trim().toLowerCase();
      this._render(true);
    });
    this.shadowRoot.querySelector(".chips").addEventListener("click", (ev) => {
      const chip = ev.target.closest("[data-filter]");
      if (!chip) return;
      this._filter = chip.dataset.filter;
      this._render(true);
    });
    this.shadowRoot.querySelector("#toggle-all").addEventListener("click", () => {
      const groups = this._groups().map((g) => g.key);
      const allOpen = groups.every((k) => !this._collapsed.has(k));
      this._collapsed = allOpen ? new Set(groups) : new Set();
      this._saveCollapsed();
      this._render(true);
    });
    this.shadowRoot.querySelector("#list").addEventListener("click", (ev) => this._onListClick(ev));
  }

  _saveCollapsed() {
    try {
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...this._collapsed]));
    } catch (e) {
      /* storage may be unavailable */
    }
  }

  _automations() {
    const hass = this._hass;
    const extra = this._data?.automations || {};
    return Object.keys(hass.states)
      .filter((id) => id.startsWith("automation."))
      .map((id) => {
        const st = hass.states[id];
        const info = extra[id] || {};
        return {
          id,
          name: st.attributes.friendly_name || id,
          on: st.state === "on",
          state: st.state,
          configId: st.attributes.id,
          lastTriggered: st.attributes.last_triggered,
          category: info.category || null,
          categoryIcon: info.category_icon || null,
          armedAt: info.armed_at || null,
          armed: "armed_at" in info,
        };
      });
  }

  _groups() {
    const t = this._t;
    const map = new Map();
    for (const a of this._automations()) {
      const key = a.category || "";
      if (!map.has(key)) map.set(key, { key, name: a.category || t.uncategorized, icon: a.categoryIcon, items: [] });
      map.get(key).items.push(a);
    }
    const lang = this._hass?.language || "en";
    const groups = [...map.values()].sort((a, b) => {
      if (!a.key) return 1;
      if (!b.key) return -1;
      return a.name.localeCompare(b.name, lang);
    });
    const rank = (a) => (a.armed ? 0 : a.on ? 1 : 2);
    for (const g of groups) g.items.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, lang));
    return groups;
  }

  _matches(a) {
    if (this._filter === "pending" && !a.armed) return false;
    if (this._filter === "off" && (a.on || a.armed)) return false;
    if (this._search && !a.name.toLowerCase().includes(this._search) && !a.id.includes(this._search)) return false;
    return true;
  }

  _maybeRender() {
    const s = this._hass.states;
    let sig = "";
    for (const id in s) {
      if (id.startsWith("automation.")) {
        const st = s[id];
        sig += `${id}|${st.state}|${st.attributes.friendly_name}|${st.attributes.last_triggered};`;
      }
    }
    if (sig !== this._sig) {
      this._sig = sig;
      this._render(true);
    }
  }

  _ago(iso) {
    if (!iso) return this._t.never;
    const diff = (new Date(iso).getTime() - Date.now()) / 1000;
    const rtf = new Intl.RelativeTimeFormat(this._hass?.locale?.language || this._hass?.language || "en", { numeric: "auto" });
    const abs = Math.abs(diff);
    if (abs < 60) return rtf.format(Math.round(diff), "second");
    if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
    if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
    if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), "day");
    if (abs < 86400 * 365) return rtf.format(Math.round(diff / (86400 * 30)), "month");
    return rtf.format(Math.round(diff / (86400 * 365)), "year");
  }

  _render(force) {
    if (!this._built || !this._hass || !force) return;
    const t = this._t;
    this.toggleAttribute("rtl", getComputedStyle(this).direction === "rtl");
    const all = this._automations();
    const counts = {
      all: all.length,
      pending: all.filter((a) => a.armed).length,
      off: all.filter((a) => !a.on && !a.armed).length,
    };
    this.shadowRoot.querySelector(".chips").innerHTML = ["all", "pending", "off"]
      .map(
        (f) => `<button class="chip ${this._filter === f ? "selected" : ""} chip-${f}" data-filter="${f}" role="tab" aria-selected="${this._filter === f}">
          ${esc(t[f])}<span class="count">${counts[f]}</span></button>`
      )
      .join("");

    const list = this.shadowRoot.querySelector("#list");
    if (this._error || (this._data && !this._data.loaded)) {
      list.innerHTML = `<div class="empty">${esc(this._error || t.notLoaded)}</div>`;
      return;
    }

    const filtering = this._filter !== "all" || !!this._search;
    const groups = this._groups();
    const allOpen = groups.every((g) => !this._collapsed.has(g.key));
    this.shadowRoot.querySelector("#toggle-all").textContent = allOpen ? t.collapseAll : t.expandAll;

    let html = "";
    for (const g of groups) {
      const items = g.items.filter((a) => this._matches(a));
      if (!items.length) continue;
      const pending = g.items.filter((a) => a.armed).length;
      const off = g.items.filter((a) => !a.on && !a.armed).length;
      const open = filtering || !this._collapsed.has(g.key);
      html += `
        <section class="group ${open ? "open" : ""}">
          <button class="group-head" data-group="${esc(g.key)}" aria-expanded="${open}">
            <ha-icon class="chev" icon="mdi:chevron-down"></ha-icon>
            <ha-icon class="cat-icon" icon="${esc(g.icon || (g.key ? "mdi:tag-outline" : "mdi:tag-off-outline"))}"></ha-icon>
            <span class="group-name">${esc(g.name)}</span>
            <span class="group-count">${g.items.length}</span>
            <span class="spacer"></span>
            ${pending ? `<span class="badge pending">${esc(t.nPending(pending))}</span>` : ""}
            ${off ? `<span class="badge off">${esc(t.nOff(off))}</span>` : ""}
          </button>
          ${open ? `<div class="rows">${items.map((a) => this._row(a)).join("")}</div>` : ""}
        </section>`;
    }
    list.innerHTML = html || `<div class="empty">${esc(t.none)}</div>`;
  }

  _row(a) {
    const t = this._t;
    const busy = this._busy.has(a.id);
    let status, cls;
    if (a.armed) {
      status = `${t.skipped} · ${t.armed} ${this._ago(a.armedAt)}`;
      cls = "armed";
    } else if (a.on) {
      status = `${t.lastRun}: ${this._ago(a.lastTriggered)}`;
      cls = "on";
    } else {
      status = `${t.lastRun}: ${this._ago(a.lastTriggered)}`;
      cls = "disabled";
    }
    const canOpen = a.configId && this._hass.user?.is_admin;
    const action = !a.armed && !a.on
      ? `<span class="btn off" role="img" title="${esc(t.offHint)}" aria-label="${esc(t.disabled)}">
           <ha-icon icon="mdi:cancel"></ha-icon></span>`
      : a.armed
      ? `<button class="btn cancel" data-action="cancel" data-id="${esc(a.id)}" ${busy ? "disabled" : ""}
           title="${esc(t.cancelHint)}" aria-pressed="true">
           <ha-icon icon="skipthat:skip"></ha-icon><span>${esc(t.cancel)}</span></button>`
      : `<button class="btn skip" data-action="skip" data-id="${esc(a.id)}" ${busy ? "disabled" : ""}
           title="${esc(t.skip)}" aria-pressed="false">
           <ha-icon icon="skipthat:skip"></ha-icon><span>${esc(t.skip)}</span></button>`;
    return `
      <div class="row ${cls}">
        <div class="info">
          <div class="name">${esc(a.name)}</div>
          <div class="status">${cls === "armed" ? `<span class="dot"></span>` : ""}${esc(status)}</div>
        </div>
        <div class="actions">
          ${action}
          ${
            canOpen
              ? `<button class="icon-btn" data-action="open" data-config="${esc(a.configId)}" title="${esc(t.open)}" aria-label="${esc(t.open)}">
                   <ha-icon icon="mdi:open-in-new"></ha-icon></button>`
              : ""
          }
        </div>
      </div>`;
  }

  async _onListClick(ev) {
    const head = ev.target.closest("[data-group]");
    if (head) {
      const key = head.dataset.group;
      if (this._collapsed.has(key)) this._collapsed.delete(key);
      else this._collapsed.add(key);
      this._saveCollapsed();
      this._render(true);
      return;
    }
    const btn = ev.target.closest("[data-action]");
    if (!btn || btn.disabled) return;
    const action = btn.dataset.action;
    if (action === "open") {
      history.pushState(null, "", `/config/automation/edit/${encodeURIComponent(btn.dataset.config)}`);
      window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
      return;
    }
    const id = btn.dataset.id;
    this._busy.add(id);
    this._render(true);
    try {
      await this._hass.callService("skip_that", action, { entity_id: id });
    } catch (err) {
      this.dispatchEvent(
        new CustomEvent("hass-notification", { detail: { message: err?.message || String(err) }, bubbles: true, composed: true })
      );
    } finally {
      this._busy.delete(id);
      this._render(true);
    }
  }
}

const STYLE = `
  :host {
    display: block;
    min-height: 100vh;
    background: var(--primary-background-color);
    color: var(--primary-text-color);
    font-family: var(--paper-font-body1_-_font-family, Roboto, sans-serif);
    --st-armed: var(--orange-color, #ff9800);
    --st-off: var(--disabled-text-color, #9e9e9e);
    --st-on: var(--success-color, #43a047);
  }
  .header {
    display: flex; align-items: center; gap: 8px;
    height: var(--header-height, 56px); padding-inline: 4px 16px;
    background: var(--app-header-background-color, var(--primary-color));
    color: var(--app-header-text-color, var(--text-primary-color, #fff));
    border-bottom: var(--app-header-border-bottom, none);
    position: sticky; top: 0; z-index: 2;
  }
  .logo { --mdc-icon-size: 26px; margin-inline-start: 4px; }
  .title { font-size: 20px; font-weight: 400; }
  .content { max-width: 920px; margin: 0 auto; padding: 16px; box-sizing: border-box; }
  .toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-bottom: 14px; }
  .search {
    flex: 1 1 240px; display: flex; align-items: center; gap: 6px;
    background: var(--card-background-color); border: 1px solid var(--divider-color);
    border-radius: 24px; padding: 0 14px; height: 42px;
  }
  .search ha-icon { color: var(--secondary-text-color); --mdc-icon-size: 20px; }
  .search input {
    flex: 1; border: 0; outline: 0; background: transparent; color: inherit; font: inherit; font-size: 15px; min-width: 0;
  }
  .chips { display: flex; gap: 6px; flex-wrap: wrap; }
  .chip {
    display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 12px;
    border-radius: 17px; border: 1px solid var(--divider-color); background: var(--card-background-color);
    color: var(--primary-text-color); font: inherit; font-size: 14px; cursor: pointer;
  }
  .chip .count {
    min-width: 20px; padding: 0 6px; height: 20px; line-height: 20px; border-radius: 10px; font-size: 12px;
    background: var(--secondary-background-color); text-align: center;
  }
  .chip.selected { background: var(--primary-color); border-color: var(--primary-color); color: var(--text-primary-color, #fff); }
  .chip.selected .count { background: rgba(255,255,255,.25); }
  .chip-pending:not(.selected) .count { background: color-mix(in srgb, var(--st-armed) 30%, transparent); }
  .link { border: 0; background: none; color: var(--primary-color); font: inherit; font-size: 14px; cursor: pointer; padding: 6px; }
  .group {
    background: var(--card-background-color); border-radius: var(--ha-card-border-radius, 12px);
    border: 1px solid var(--divider-color); margin-bottom: 12px; overflow: hidden;
    box-shadow: var(--ha-card-box-shadow, none);
  }
  .group-head {
    width: 100%; display: flex; align-items: center; gap: 10px; padding: 12px 14px;
    border: 0; background: none; color: inherit; font: inherit; cursor: pointer; text-align: start;
  }
  .group-head:hover { background: var(--secondary-background-color); }
  .chev { transition: transform .15s; color: var(--secondary-text-color); }
  .group:not(.open) .chev { transform: rotate(var(--st-chev, -90deg)); }
  :host([rtl]) .group:not(.open) .chev { --st-chev: 90deg; }
  .cat-icon { color: var(--primary-color); }
  .group-name { font-size: 16px; font-weight: 500; }
  .group-count { color: var(--secondary-text-color); font-size: 14px; }
  .spacer { flex: 1; }
  .badge { font-size: 12px; padding: 3px 9px; border-radius: 12px; white-space: nowrap; }
  .badge.pending { background: color-mix(in srgb, var(--st-armed) 25%, transparent); color: var(--primary-text-color); }
  .badge.off { background: var(--secondary-background-color); color: var(--secondary-text-color); }
  .rows { border-top: 1px solid var(--divider-color); }
  .row { display: flex; align-items: center; gap: 12px; padding: 10px 14px; border-top: 1px solid var(--divider-color); }
  .row:first-child { border-top: 0; }
  .row.armed { background: color-mix(in srgb, var(--st-armed) 10%, transparent); }
  .row.disabled .name { opacity: .5; }
  .info { flex: 1; min-width: 0; }
  .name { font-size: 15px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .status { font-size: 13px; color: var(--secondary-text-color); display: flex; align-items: center; gap: 6px; margin-top: 2px; }
  .dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--st-on); }
  .row.armed .dot { background: var(--st-armed); }
  .row.disabled .dot { background: var(--st-off); }
  .actions { display: flex; align-items: center; gap: 4px; flex: none; }
  .btn {
    display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 14px; border-radius: 17px;
    font: inherit; font-size: 14px; cursor: pointer; border: 1px solid transparent; white-space: nowrap;
  }
  .btn ha-icon { --mdc-icon-size: 22px; }
  .btn.skip { background: var(--primary-color); color: var(--text-primary-color, #fff); }
  .btn.cancel { background: var(--st-armed); color: #fff; box-shadow: inset 0 2px 4px rgba(0,0,0,.25); }
  .btn:disabled { background: var(--secondary-background-color); color: var(--disabled-text-color); border-color: transparent; cursor: default; }
  .btn.off {
    padding: 0; width: 34px; justify-content: center; cursor: help;
    background: var(--secondary-background-color); color: var(--disabled-text-color);
  }
  .icon-btn {
    width: 38px; height: 38px; border-radius: 50%; border: 0; background: none; color: var(--secondary-text-color);
    cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
  }
  .icon-btn:hover { background: var(--secondary-background-color); }
  .empty { text-align: center; color: var(--secondary-text-color); padding: 48px 16px; }
  :host([narrow]) .content { padding: 10px; }
  :host([narrow]) .btn span { display: none; }
  :host([narrow]) .btn { padding: 0 10px; }
  :host([narrow]) .badge { display: none; }
`;

customElements.get("skip-that-panel") || customElements.define("skip-that-panel", SkipThatPanel);
