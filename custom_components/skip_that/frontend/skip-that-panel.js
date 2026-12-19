// Skip That: sidebar panel to see and manage skips, grouped by automation category.

const STRINGS = {
  en: {
    search: "Search automations",
    clearSearch: "Clear search",
    filter: "Filter",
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
    loading: "Loading automations…",
    noAutomations: "No automations yet.",
    noResults: (q) => `No results for "${q}".`,
    noFilterResults: "No automations match this filter.",
    reset: "Clear search and filter",
    notLoaded: "Skip That is not set up. Add it under Settings > Devices & services.",
    offHint: "The automation is disabled, so there is no next run to skip.",
    nPending: (n) => `${n} pending`,
    nOff: (n) => `${n} disabled`,
    skipAll: (n) => `Skip ${n}`,
    skipAllHint: "Skip the next run of every active automation shown in this group",
    confirmAll: (n) => `Confirm: skip ${n}`,
  },
  he: {
    search: "חיפוש אוטומציה",
    clearSearch: "נקה חיפוש",
    filter: "סינון",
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
    loading: "טוען אוטומציות…",
    noAutomations: "עדיין אין אוטומציות.",
    noResults: (q) => `אין תוצאות ל"${q}".`,
    noFilterResults: "אין אוטומציות שמתאימות לסינון הזה.",
    reset: "נקה חיפוש וסינון",
    notLoaded: "Skip That לא מוגדר. הוסף אותו בהגדרות > מכשירים ושירותים.",
    offHint: "האוטומציה מושבתת, אז אין הפעלה הבאה לדלג עליה.",
    nPending: (n) => `${n} ממתינות`,
    nOff: (n) => `${n} מושבתות`,
    skipAll: (n) => `דלג על ${n}`,
    skipAllHint: "דילוג על ההפעלה הבאה של כל האוטומציות הפעילות שמוצגות בקבוצה",
    confirmAll: (n) => `לאשר דילוג על ${n}`,
  },
};

const COLLAPSED_KEY = "skip-that-collapsed";
const CONFIRM_MS = 4000;
const LOST_FOCUS_MS = 3000;

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Attributes that identify a focusable control across re-renders.
const FOCUS_KEYS = ["id", "groupKey", "group", "filter", "config"];
const attrName = (k) => "data-" + k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());

class SkipThatPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._data = null;
    this._filter = "all";
    this._search = "";
    this._searchRaw = "";
    this._sig = "";
    this._busy = new Set();
    this._confirm = null;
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
    clearTimeout(this._confirmTimer);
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
            <ha-icon icon="mdi:magnify" aria-hidden="true"></ha-icon>
            <input type="search" placeholder="${esc(t.search)}" aria-label="${esc(t.search)}" />
            <button type="button" class="clear" aria-label="${esc(t.clearSearch)}" title="${esc(t.clearSearch)}" hidden>
              <ha-icon icon="mdi:close"></ha-icon></button>
          </div>
          <div class="chips" role="group" aria-label="${esc(t.filter)}"></div>
          <button type="button" class="link" id="toggle-all"></button>
        </div>
        <div id="list"></div>
        <div class="sr-only" aria-live="polite" id="live"></div>
      </div>`;
    this._menu = this.shadowRoot.querySelector("ha-menu-button");
    this._menu.hass = this._hass;
    this._menu.narrow = this._narrow;
    const input = (this._input = this.shadowRoot.querySelector("input"));
    this._clear = this.shadowRoot.querySelector(".clear");
    input.addEventListener("input", () => this._setSearch(input.value));
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && input.value) {
        ev.preventDefault();
        this._setSearch("");
      }
    });
    this._clear.addEventListener("click", () => {
      this._setSearch("");
      input.focus();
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

  _setSearch(value) {
    this._input.value = value;
    this._searchRaw = value.trim();
    this._search = this._searchRaw.toLowerCase();
    this._clear.hidden = !value;
    this._render(true);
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

  // Active automations in a group that are shown now and can be skipped.
  _skippable(group) {
    return group.items.filter((a) => this._matches(a) && a.on && !a.armed);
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

  // Remember which control has focus, so a re-render can put it back.
  _focusSelector() {
    const el = this.shadowRoot.activeElement;
    if (!el || !el.dataset) return null;
    for (const k of FOCUS_KEYS) {
      if (k in el.dataset) return `[${attrName(k)}="${CSS.escape(el.dataset[k])}"]`;
    }
    return null;
  }

  _restoreFocus(selector) {
    if (!selector || this.shadowRoot.activeElement) return;
    this.shadowRoot.querySelector(selector)?.focus({ preventScroll: true });
  }

  _render(force) {
    if (!this._built || !this._hass || !force) return;
    // If the focused control vanished in an earlier render, try again now,
    // unless focus has since moved somewhere else on the page.
    const idle = !document.activeElement || document.activeElement === document.body;
    const recent = this._lostFocus && Date.now() - this._lostAt < LOST_FOCUS_MS;
    const focus = this._focusSelector() || (idle && recent && !this.shadowRoot.activeElement ? this._lostFocus : null);
    this._renderContent();
    this._restoreFocus(focus);
    if (focus && !this.shadowRoot.activeElement) {
      if (focus !== this._lostFocus) this._lostAt = Date.now();
      this._lostFocus = focus;
    } else {
      this._lostFocus = null;
    }
  }

  _renderContent() {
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
        (f) => `<button type="button" class="chip ${this._filter === f ? "selected" : ""} chip-${f}" data-filter="${f}" aria-pressed="${this._filter === f}">
          ${esc(t[f])}<span class="count">${counts[f]}</span></button>`
      )
      .join("");

    const list = this.shadowRoot.querySelector("#list");
    const toggleAll = this.shadowRoot.querySelector("#toggle-all");
    toggleAll.hidden = !this._data?.loaded || !!this._error;
    if (this._error || (this._data && !this._data.loaded)) {
      list.removeAttribute("aria-busy");
      list.innerHTML = `<div class="empty">${esc(this._error || t.notLoaded)}</div>`;
      return;
    }
    if (!this._data) {
      list.setAttribute("aria-busy", "true");
      list.innerHTML = this._skeleton();
      return;
    }
    list.removeAttribute("aria-busy");

    const filtering = this._filter !== "all" || !!this._search;
    const groups = this._groups();
    const allOpen = groups.every((g) => !this._collapsed.has(g.key));
    toggleAll.textContent = allOpen ? t.collapseAll : t.expandAll;

    let html = "";
    for (const g of groups) {
      const items = g.items.filter((a) => this._matches(a));
      if (!items.length) continue;
      const pending = g.items.filter((a) => a.armed).length;
      const off = g.items.filter((a) => !a.on && !a.armed).length;
      const open = filtering || !this._collapsed.has(g.key);
      html += `
        <section class="group ${open ? "open" : ""}">
          <div class="group-head">
            <button type="button" class="group-toggle" data-group="${esc(g.key)}" aria-expanded="${open}">
              <ha-icon class="chev" icon="mdi:chevron-down"></ha-icon>
              <ha-icon class="cat-icon" icon="${esc(g.icon || (g.key ? "mdi:tag-outline" : "mdi:tag-off-outline"))}"></ha-icon>
              <span class="group-name">${esc(g.name)}</span>
              <span class="group-count">${g.items.length}</span>
              <span class="spacer"></span>
              ${pending ? `<span class="badge pending">${esc(t.nPending(pending))}</span>` : ""}
              ${off ? `<span class="badge off">${esc(t.nOff(off))}</span>` : ""}
            </button>
            ${this._skipAllButton(g)}
          </div>
          ${open ? `<div class="rows">${items.map((a) => this._row(a)).join("")}</div>` : ""}
        </section>`;
    }
    if (!html) html = this._empty(all.length, filtering);
    list.innerHTML = html;
  }

  _skipAllButton(g) {
    const t = this._t;
    const n = this._skippable(g).length;
    if (!n) return "";
    const confirming = this._confirm === g.key;
    const busy = this._busy.has(`group:${g.key}`);
    const label = confirming ? t.confirmAll(n) : t.skipAll(n);
    return `<button type="button" class="btn skip-all ${confirming ? "confirm" : ""}" data-action="skip-all"
        data-group-key="${esc(g.key)}" title="${esc(t.skipAllHint)}" aria-label="${esc(label)}"
        ${busy ? 'aria-disabled="true"' : ""}>
        <ha-icon icon="skipthat:skip"></ha-icon><span>${esc(label)}</span></button>`;
  }

  _skeleton() {
    const t = this._t;
    const bar = (w, h = 12) => `<span class="sk" style="width:${w};height:${h}px"></span>`;
    const row = (w) => `<div class="row"><div class="info">${bar(w, 14)}${bar("30%", 11)}</div>${bar("120px", 34)}</div>`;
    const group = (w, rows) => `
      <section class="group open skeleton" aria-hidden="true">
        <div class="group-head"><div class="group-toggle">${bar("22px", 22)}${bar(w, 16)}</div></div>
        <div class="rows">${rows.map(row).join("")}</div>
      </section>`;
    return `<div class="sr-only">${esc(t.loading)}</div>${group("140px", ["55%", "40%", "48%"])}${group("110px", ["45%", "60%"])}`;
  }

  _empty(total, filtering) {
    const t = this._t;
    if (!total || !filtering) return `<div class="empty">${esc(t.noAutomations)}</div>`;
    const msg = this._searchRaw ? t.noResults(this._searchRaw) : t.noFilterResults;
    return `<div class="empty">
        <ha-icon class="empty-icon" icon="mdi:magnify-close"></ha-icon>
        <div>${esc(msg)}</div>
        <button type="button" class="btn skip" data-action="reset">${esc(t.reset)}</button>
      </div>`;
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
    const busyAttr = busy ? 'aria-disabled="true"' : "";
    // While a call is running the automation can look "off" for a moment
    // (turned off, skip not reported yet): keep its button in place meanwhile.
    const action = !a.armed && !a.on && !busy
      ? `<span class="btn off" role="img" title="${esc(t.offHint)}" aria-label="${esc(t.disabled)}">
           <ha-icon icon="mdi:cancel"></ha-icon></span>`
      : a.armed
      ? `<button type="button" class="btn cancel" data-action="cancel" data-id="${esc(a.id)}" ${busyAttr}
           title="${esc(t.cancelHint)}" aria-label="${esc(t.cancel)}" aria-pressed="true">
           <ha-icon icon="skipthat:skip"></ha-icon><span>${esc(t.cancel)}</span></button>`
      : `<button type="button" class="btn skip" data-action="skip" data-id="${esc(a.id)}" ${busyAttr}
           title="${esc(t.skip)}" aria-label="${esc(t.skip)}" aria-pressed="false">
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
              ? `<button type="button" class="icon-btn" data-action="open" data-config="${esc(a.configId)}" title="${esc(t.open)}" aria-label="${esc(t.open)}">
                   <ha-icon icon="mdi:open-in-new"></ha-icon></button>`
              : ""
          }
        </div>
      </div>`;
  }

  _notify(err) {
    this.dispatchEvent(
      new CustomEvent("hass-notification", { detail: { message: err?.message || String(err) }, bubbles: true, composed: true })
    );
  }

  _setConfirm(key) {
    clearTimeout(this._confirmTimer);
    this._confirm = key;
    if (key !== null) {
      this._confirmTimer = setTimeout(() => this._setConfirm(null), CONFIRM_MS);
    }
    this._render(true);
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
    if (!btn || btn.getAttribute("aria-disabled") === "true") return;
    const action = btn.dataset.action;
    if (action === "open") {
      history.pushState(null, "", `/config/automation/edit/${encodeURIComponent(btn.dataset.config)}`);
      window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
      return;
    }
    if (action === "reset") {
      this._filter = "all";
      this._setSearch("");
      this._input.focus();
      return;
    }
    if (action === "skip-all") {
      await this._skipAll(btn.dataset.groupKey);
      return;
    }
    const id = btn.dataset.id;
    this._busy.add(id);
    this._render(true);
    try {
      await this._hass.callService("skip_that", action, { entity_id: id });
    } catch (err) {
      this._notify(err);
    } finally {
      this._busy.delete(id);
      this._render(true);
    }
  }

  // First click asks to confirm, second click (within a few seconds) skips them all.
  async _skipAll(key) {
    const t = this._t;
    const group = this._groups().find((g) => g.key === key);
    const ids = group ? this._skippable(group).map((a) => a.id) : [];
    if (!ids.length) return;
    if (this._confirm !== key) {
      this.shadowRoot.querySelector("#live").textContent = t.confirmAll(ids.length);
      this._setConfirm(key);
      return;
    }
    const busyKey = `group:${key}`;
    clearTimeout(this._confirmTimer);
    this._confirm = null;
    this._busy.add(busyKey);
    ids.forEach((id) => this._busy.add(id));
    this._render(true);
    try {
      await this._hass.callService("skip_that", "skip", { entity_id: ids });
    } catch (err) {
      this._notify(err);
    } finally {
      this._busy.delete(busyKey);
      ids.forEach((id) => this._busy.delete(id));
      this._render(true);
      // The button is gone once the whole group is skipped: land on the group header.
      if (!this.shadowRoot.activeElement && document.activeElement === document.body) {
        this._lostFocus = null;
        this.shadowRoot.querySelector(`[data-group="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
      }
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
    --st-focus: var(--primary-color, #03a9f4);
  }
  .sr-only {
    position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
    overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
  }
  button:focus-visible { outline: 2px solid var(--st-focus); outline-offset: 2px; }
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
    border-radius: 24px; padding: 0 6px 0 14px; height: 44px; box-sizing: border-box;
  }
  :host([rtl]) .search { padding: 0 14px 0 6px; }
  .search:focus-within { border-color: var(--st-focus); box-shadow: 0 0 0 1px var(--st-focus); }
  .search > ha-icon { color: var(--secondary-text-color); --mdc-icon-size: 20px; }
  .search input {
    flex: 1; border: 0; outline: 0; background: transparent; color: inherit; font: inherit; font-size: 16px; min-width: 0;
  }
  .search input::-webkit-search-cancel-button { display: none; }
  .clear {
    width: 32px; height: 32px; border-radius: 50%; border: 0; background: none; color: var(--secondary-text-color);
    cursor: pointer; display: inline-flex; align-items: center; justify-content: center; flex: none;
    --mdc-icon-size: 18px;
  }
  .clear[hidden] { display: none; }
  .clear:hover { background: var(--secondary-background-color); }
  .chips { display: flex; gap: 6px; flex-wrap: wrap; }
  .chip {
    display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 14px;
    border-radius: 18px; border: 1px solid var(--divider-color); background: var(--card-background-color);
    color: var(--primary-text-color); font: inherit; font-size: 14px; cursor: pointer;
  }
  .chip .count {
    min-width: 20px; padding: 0 6px; height: 20px; line-height: 20px; border-radius: 10px; font-size: 12px;
    background: var(--secondary-background-color); text-align: center;
  }
  .chip.selected { background: var(--primary-color); border-color: var(--primary-color); color: var(--text-primary-color, #fff); }
  .chip.selected .count { background: rgba(255,255,255,.25); }
  .chip-pending:not(.selected) .count { background: color-mix(in srgb, var(--st-armed) 30%, transparent); }
  .link[hidden] { display: none; }
  .link { border: 0; background: none; color: var(--primary-color); font: inherit; font-size: 14px; cursor: pointer; padding: 10px 8px; border-radius: 8px; }
  .group {
    background: var(--card-background-color); border-radius: var(--ha-card-border-radius, 12px);
    border: 1px solid var(--divider-color); margin-bottom: 12px; overflow: hidden;
    box-shadow: var(--ha-card-box-shadow, none);
  }
  .group-head { display: flex; align-items: center; }
  .group-toggle {
    flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; padding: 12px 14px; min-height: 52px; box-sizing: border-box;
    border: 0; background: none; color: inherit; font: inherit; cursor: pointer; text-align: start;
  }
  button.group-toggle:hover { background: var(--secondary-background-color); }
  .group-toggle:focus-visible { outline-offset: -2px; border-radius: var(--ha-card-border-radius, 12px); }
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
  .status { font-size: 14px; color: var(--secondary-text-color); display: flex; align-items: center; gap: 6px; margin-top: 2px; }
  .dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--st-on); }
  .row.armed .dot { background: var(--st-armed); }
  .row.disabled .dot { background: var(--st-off); }
  .actions { display: flex; align-items: center; gap: 8px; flex: none; }
  .btn {
    display: inline-flex; align-items: center; gap: 6px; height: 40px; padding: 0 16px; border-radius: 20px; box-sizing: border-box;
    font: inherit; font-size: 14px; cursor: pointer; border: 1px solid transparent; white-space: nowrap;
  }
  .btn ha-icon { --mdc-icon-size: 22px; }
  .btn.skip { background: var(--primary-color); color: var(--text-primary-color, #fff); }
  .btn.cancel { background: var(--st-armed); color: #fff; box-shadow: inset 0 2px 4px rgba(0,0,0,.25); }
  .btn[aria-disabled="true"] { background: var(--secondary-background-color); color: var(--disabled-text-color); border-color: transparent; box-shadow: none; cursor: progress; }
  .btn.off {
    padding: 0; width: 40px; justify-content: center; cursor: help;
    background: var(--secondary-background-color); color: var(--disabled-text-color);
  }
  .btn.skip-all {
    height: 36px; padding: 0 12px; margin-inline-end: 12px; flex: none;
    background: none; border-color: var(--divider-color); color: var(--primary-color);
  }
  .btn.skip-all ha-icon { --mdc-icon-size: 20px; }
  .btn.skip-all:hover { background: var(--secondary-background-color); }
  .btn.skip-all.confirm { background: var(--primary-color); border-color: var(--primary-color); color: var(--text-primary-color, #fff); }
  .icon-btn {
    width: 40px; height: 40px; border-radius: 50%; border: 0; background: none; color: var(--secondary-text-color);
    cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
  }
  .icon-btn:hover { background: var(--secondary-background-color); }
  .empty {
    display: flex; flex-direction: column; align-items: center; gap: 14px;
    text-align: center; color: var(--secondary-text-color); padding: 48px 16px; font-size: 15px;
  }
  .empty-icon { --mdc-icon-size: 40px; opacity: .6; }
  .sk { display: block; border-radius: 6px; background: var(--secondary-background-color); }
  .skeleton .info { display: flex; flex-direction: column; gap: 8px; }
  .skeleton .row > .sk { border-radius: 17px; }
  @media (prefers-reduced-motion: no-preference) {
    .sk { animation: st-pulse 1.4s ease-in-out infinite; }
  }
  @keyframes st-pulse { 50% { opacity: .45; } }
  :host([narrow]) .content { padding: 10px; }
  :host([narrow]) .btn span { display: none; }
  :host([narrow]) .btn.confirm span { display: inline; }
  :host([narrow]) .btn { height: 44px; padding: 0 12px; border-radius: 22px; }
  :host([narrow]) .btn.off { width: 44px; padding: 0; }
  :host([narrow]) .btn.skip-all { height: 40px; }
  :host([narrow]) .icon-btn { width: 44px; height: 44px; }
  :host([narrow]) .badge { display: none; }
`;

customElements.get("skip-that-panel") || customElements.define("skip-that-panel", SkipThatPanel);
