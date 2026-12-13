/* Rempart — noyau de l'interface : état, appels au bot, composants réutilisables. */
(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const I = (n, c) => window.Icon(n, c);

  /** Crée un élément à partir de HTML. */
  function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
  function frag(html) { const t = document.createElement('template'); t.innerHTML = html; return t.content; }
  function clone(v) { return v === undefined ? v : JSON.parse(JSON.stringify(v)); }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function get(o, path) { return path.split('.').reduce((x, k) => (x == null ? x : x[k]), o); }
  function set(o, path, v) { const ks = path.split('.'); const last = ks.pop(); const t = ks.reduce((x, k) => (x[k] = x[k] || {}), o); t[last] = v; }
  function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
  const initials = n => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => [...w][0]).join('').toUpperCase() || '?';

  /* ───────── Formats ───────── */
  const nf = new Intl.NumberFormat('fr-FR');
  const num = n => nf.format(Math.round(Number(n) || 0));
  const compact = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' M' : n >= 1e4 ? (n / 1e3).toFixed(1).replace('.', ',') + ' k' : num(n);
  function ago(t) {
    if (!t) return '—';
    const s = Math.round((Date.now() - t) / 1000);
    if (s < 0) return 'dans ' + dur(-s * 1000);
    if (s < 45) return 'à l’instant';
    if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
    if (s < 86400) return `il y a ${Math.round(s / 3600)} h`;
    if (s < 86400 * 30) return `il y a ${Math.round(s / 86400)} j`;
    return date(t);
  }
  function dur(ms) {
    const s = Math.round(ms / 1000);
    if (s < 60) return s + ' s';
    if (s < 3600) return Math.round(s / 60) + ' min';
    if (s < 86400) { const hh = Math.floor(s / 3600), mm = Math.round((s % 3600) / 60); return hh + ' h' + (mm ? ' ' + mm : ''); }
    const d = Math.floor(s / 86400), hh = Math.round((s % 86400) / 3600);
    return d + ' j' + (hh ? ' ' + hh + ' h' : '');
  }
  const date = t => t ? new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
  const dateTime = t => t ? new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
  const time = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  function localInput(t) { const d = new Date(t - new Date(t).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); }

  /* ───────── État et appels ───────── */
  const S = { local: false, online: false, bot: null, guilds: [], version: '', catalog: [], g: null, page: 'home', meta: {}, cfg: {}, pair: null, unread: {} };
  const bus = {};
  function on(ev, fn) { (bus[ev] = bus[ev] || new Set()).add(fn); return () => bus[ev].delete(fn); }
  function emit(ev, d) { (bus[ev] || []).forEach(fn => { try { fn(d); } catch (e) { console.error(e); } }); }
  let seq = 0;
  const pending = new Map();
  function call(m, a, ms) {
    return new Promise((resolve, reject) => {
      if (window.Demo && Demo.active) { Demo.call(m, a || {}).then(resolve, reject); return; }
      const id = ++seq;
      if (!Link.send({ t: 'rpc', id, m, a: a || {} })) { reject(new Error('Hors ligne')); return; }
      const timer = setTimeout(() => { pending.delete(id); reject(new Error('Le PC ne répond pas.')); }, ms || 25000);
      pending.set(id, { resolve, reject, timer });
    });
  }
  function onRes(m) {
    const p = pending.get(m.id);
    if (!p) return;
    pending.delete(m.id); clearTimeout(p.timer);
    m.ok ? p.resolve(m.data) : p.reject(new Error(m.error || 'Erreur'));
  }
  /** Appel avec retour visuel : toast d'erreur et bouton en attente. */
  async function act(btn, fn, okMsg) {
    let old;
    if (btn) { old = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="spin"></span>' + (btn.classList.contains('icon') ? '' : `<span>${esc(btn.textContent.trim())}</span>`); }
    try { const r = await fn(); if (okMsg) toast(okMsg); return r; }
    catch (e) { toast(e.message || String(e), 'error'); throw e; }
    finally { if (btn && btn.isConnected) { btn.disabled = false; btn.innerHTML = old; } }
  }
  const quiet = p => p.catch(() => null);
  const guild = id => S.guilds.find(g => g.id === (id || S.g)) || null;
  async function meta(gid, force) {
    gid = gid || S.g;
    if (!force && S.meta[gid]) return S.meta[gid];
    S.meta[gid] = await call('guild.meta', { g: gid });
    return S.meta[gid];
  }
  async function config(gid, force) {
    gid = gid || S.g;
    if (!force && S.cfg[gid]) return S.cfg[gid];
    S.cfg[gid] = await call('config.get', { g: gid });
    return S.cfg[gid];
  }
  async function patch(section, value, gid) {
    gid = gid || S.g;
    S.cfg[gid] = await call('config.patch', { g: gid, section, value });
    return S.cfg[gid];
  }

  /* ───────── Toasts ───────── */
  function toast(text, kind) {
    let box = $('.toasts');
    if (!box) { box = h('<div class="toasts"></div>'); document.body.appendChild(box); }
    const ic = kind === 'error' ? 'alert' : kind === 'info' ? 'bell' : 'check';
    const t = h(`<div class="toast ${kind || ''}"><span class="ti">${I(ic)}</span><span>${esc(text)}</span></div>`);
    box.appendChild(t);
    while (box.children.length > 4) box.firstElementChild.remove();
    const kill = () => { t.classList.add('out'); setTimeout(() => t.remove(), 300); };
    t.addEventListener('click', kill);
    setTimeout(kill, kind === 'error' ? 5200 : 3200);
  }

  /* ───────── Modales ───────── */
  const stackM = [];
  function modal({ title, body, foot, size, icon, onClose, cls }) {
    const w = h(`<div class="modal-wrap"><div class="modal ${size || ''} ${cls || ''}" role="dialog" aria-modal="true">
      <div class="modal-h">${icon ? `<span class="card-ic">${I(icon)}</span>` : ''}<h3>${esc(title || '')}</h3><button class="btn ghost icon sm" data-x type="button" aria-label="Fermer">${I('x')}</button></div>
      <div class="modal-b"></div>${foot !== false ? '<div class="modal-f"></div>' : ''}</div></div>`);
    const b = $('.modal-b', w), f = $('.modal-f', w);
    if (typeof body === 'string') b.innerHTML = body; else if (body) b.appendChild(body);
    if (f && foot) { if (typeof foot === 'string') f.innerHTML = foot; else f.appendChild(foot); }
    if (f && !f.children.length) f.remove();
    document.body.appendChild(w);
    let closed = false;
    const close = (v) => {
      if (closed) return; closed = true;
      stackM.splice(stackM.indexOf(close), 1);
      w.classList.add('out'); setTimeout(() => w.remove(), 200);
      if (onClose) onClose(v);
    };
    stackM.push(close);
    w.addEventListener('mousedown', e => { if (e.target === w) close(); });
    $('[data-x]', w).addEventListener('click', () => close());
    setTimeout(() => { const f1 = $('input:not([type=checkbox]),textarea,select', b); if (f1 && window.innerWidth > 860) f1.focus(); }, 60);
    return { el: w, body: b, foot: f, close };
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (closePop()) return; if (stackM.length) stackM[stackM.length - 1](); else if (drawerClose) drawerClose(); } });

  function confirmBox(title, text, okLabel, danger) {
    return new Promise(resolve => {
      const m = modal({ title, body: `<p class="dim" style="margin:0">${text}</p>`, foot: `<button class="btn ghost" data-n type="button">Annuler</button><button class="btn ${danger ? 'danger' : 'primary'}" data-y type="button">${esc(okLabel || 'Confirmer')}</button>`, onClose: v => resolve(!!v) });
      $('[data-n]', m.el).addEventListener('click', () => m.close(false));
      $('[data-y]', m.el).addEventListener('click', () => m.close(true));
    });
  }
  /** Petit formulaire modal : fields = [{ k, l, t: text|textarea|number|select|duration, v, opts, ph }] */
  function ask(title, fields, okLabel, opts) {
    return new Promise(resolve => {
      const body = h('<div class="stack"></div>');
      if (opts && opts.text) body.appendChild(h(`<p class="dim" style="margin:0">${opts.text}</p>`));
      for (const f of fields) {
        const id = 'a' + Math.random().toString(36).slice(2, 8);
        let input;
        if (f.t === 'textarea') input = `<textarea class="textarea" id="${id}" placeholder="${esc(f.ph || '')}" maxlength="${f.max || 2000}">${esc(f.v || '')}</textarea>`;
        else if (f.t === 'select') input = `<select class="select" id="${id}">${f.opts.map(o => `<option value="${esc(o[0])}"${String(o[0]) === String(f.v) ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
        else input = `<input class="input" id="${id}" type="${f.t === 'number' ? 'number' : f.t === 'datetime' ? 'datetime-local' : 'text'}" value="${esc(f.v == null ? '' : f.v)}" placeholder="${esc(f.ph || '')}"${f.min != null ? ` min="${f.min}"` : ''}${f.max ? ` maxlength="${f.max}"` : ''}>`;
        const el = h(`<div class="field"><label for="${id}">${esc(f.l)}</label>${input}${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ''}</div>`);
        el.dataset.k = f.k;
        body.appendChild(el);
      }
      const m = modal({ title, body, icon: opts && opts.icon, foot: `<button class="btn ghost" data-n type="button">Annuler</button><button class="btn ${opts && opts.danger ? 'danger' : 'primary'}" data-y type="button">${esc(okLabel || 'Valider')}</button>`, onClose: v => resolve(v || null) });
      const go = () => {
        const out = {};
        $$('[data-k]', body).forEach(el => { const inp = $('input,textarea,select', el); out[el.dataset.k] = inp.type === 'number' ? Number(inp.value) : inp.value; });
        for (const f of fields) if (f.req && !String(out[f.k] || '').trim()) { toast(`${f.l} : à remplir`, 'error'); return; }
        m.close(out);
      };
      $('[data-n]', m.el).addEventListener('click', () => m.close(null));
      $('[data-y]', m.el).addEventListener('click', go);
      $$('input', body).forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') go(); }));
    });
  }

  /* ───────── Panneau latéral ───────── */
  let drawerClose = null;
  function drawer(content) {
    if (drawerClose) drawerClose(true);
    const w = h('<div class="drawer-wrap"><div class="drawer"><div class="drawer-b"></div></div></div>');
    const b = $('.drawer-b', w);
    if (typeof content === 'string') b.innerHTML = content; else b.appendChild(content);
    document.body.appendChild(w);
    const close = (fast) => {
      if (drawerClose !== close) return;
      drawerClose = null;
      if (fast) { w.remove(); return; }
      w.classList.add('out'); setTimeout(() => w.remove(), 250);
    };
    drawerClose = close;
    w.addEventListener('mousedown', e => { if (e.target === w) close(); });
    return { el: w, body: b, close };
  }

  /* ───────── Info-bulles du rail ───────── */
  let tipEl = null;
  function tip(el, text) {
    el.addEventListener('mouseenter', () => {
      if (window.innerWidth <= 860) return;
      const r = el.getBoundingClientRect();
      tipEl = h(`<div class="tip">${esc(typeof text === 'function' ? text() : text)}</div>`);
      document.body.appendChild(tipEl);
      tipEl.style.left = (r.right + 14) + 'px';
      tipEl.style.top = (r.top + r.height / 2 - tipEl.offsetHeight / 2) + 'px';
    });
    el.addEventListener('mouseleave', () => { if (tipEl) { tipEl.remove(); tipEl = null; } });
    el.addEventListener('click', () => { if (tipEl) { tipEl.remove(); tipEl = null; } });
  }

  /* ───────── Popover : sélecteur / menu ───────── */
  let popEl = null, popOff = null;
  function closePop() { if (!popEl) return false; popEl.remove(); popEl = null; if (popOff) popOff(); popOff = null; return true; }
  function place(pop, anchor) {
    const r = anchor.getBoundingClientRect();
    const w = pop.offsetWidth, hh = pop.offsetHeight;
    let x = Math.min(r.left, window.innerWidth - w - 10), y = r.bottom + 6;
    if (y + hh > window.innerHeight - 10) y = Math.max(10, r.top - hh - 6);
    pop.style.left = Math.max(10, x) + 'px'; pop.style.top = y + 'px';
  }
  function openPop(anchor, pop) {
    closePop();
    popEl = pop;
    document.body.appendChild(pop);
    place(pop, anchor);
    const out = e => { if (!pop.contains(e.target) && !anchor.contains(e.target)) closePop(); };
    setTimeout(() => document.addEventListener('mousedown', out), 0);
    const sc = () => closePop();
    window.addEventListener('resize', sc);
    popOff = () => { document.removeEventListener('mousedown', out); window.removeEventListener('resize', sc); };
  }
  /** Menu d'actions : items = [{ icon, label, danger, fn } | '-'] */
  function menu(anchor, items) {
    const pop = h('<div class="pop menu"><div class="pl"></div></div>');
    const pl = $('.pl', pop);
    for (const it of items) {
      if (it === '-') { pl.appendChild(h('<div class="sep"></div>')); continue; }
      if (!it) continue;
      const b = h(`<button type="button" class="po${it.danger ? ' danger' : ''}">${it.icon ? I(it.icon) : ''}<span>${esc(it.label)}</span></button>`);
      b.addEventListener('click', () => { closePop(); it.fn(); });
      pl.appendChild(b);
    }
    openPop(anchor, pop);
  }
  /**
   * Sélecteur avec recherche.
   * options = [{ id, label, group?, color?, icon? }], value = id | [ids], multi : choix multiples.
   */
  function picker(anchor, { options, value, multi, onChange, placeholder, empty }) {
    const pop = h(`<div class="pop"><div class="ps"><div class="input-ic">${I('search')}<input class="input sm" placeholder="${esc(placeholder || 'Rechercher')}"></div></div><div class="pl"></div></div>`);
    const input = $('input', pop), pl = $('.pl', pop);
    let sel = multi ? new Set(value || []) : value;
    let kb = -1;
    const render = () => {
      const q = input.value.toLowerCase().trim();
      const list = options.filter(o => !q || o.label.toLowerCase().includes(q));
      pl.innerHTML = '';
      if (!list.length) { pl.appendChild(h(`<div class="pg" style="text-transform:none;letter-spacing:0;padding:14px 10px">${esc(empty || 'Aucun résultat')}</div>`)); return; }
      let g = null;
      list.forEach((o, n) => {
        if (o.group !== undefined && o.group !== g) { g = o.group; if (g) pl.appendChild(h(`<div class="pg">${esc(g)}</div>`)); if (o.disabled) pl.appendChild(h(`<div class="pnote">${I('info')}<span>Dans Discord (Paramètres du serveur › Rôles), glisse le rôle du bot au-dessus de ces rôles et donne-lui la permission « Gérer les rôles ».</span></div>`)); }
        const on = multi ? sel.has(o.id) : sel === o.id;
        const b = h(`<button type="button" class="po${on ? ' on' : ''}${n === kb ? ' kb' : ''}"${o.disabled ? ' disabled' : ''}>${o.color !== undefined ? `<i class="c" style="background:${o.color || 'var(--text3)'}"></i>` : o.icon ? I(o.icon) : ''}<span class="ell">${esc(o.label)}</span></button>`);
        b.addEventListener('click', () => {
          if (multi) { sel.has(o.id) ? sel.delete(o.id) : sel.add(o.id); onChange([...sel]); render(); }
          else { sel = o.id; onChange(o.id); closePop(); }
        });
        pl.appendChild(b);
      });
    };
    input.addEventListener('input', () => { kb = -1; render(); });
    input.addEventListener('keydown', e => {
      const btns = $$('.po:not([disabled])', pl);
      if (e.key === 'ArrowDown') { kb = Math.min(btns.length - 1, kb + 1); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { kb = Math.max(0, kb - 1); e.preventDefault(); }
      else if (e.key === 'Enter' && btns[Math.max(0, kb)]) { btns[Math.max(0, kb)].click(); return; }
      else return;
      btns.forEach((b, i) => b.classList.toggle('kb', i === kb));
    });
    render();
    openPop(anchor, pop);
    if (window.innerWidth > 860) input.focus();
  }

  /* ───────── Options de salons et rôles ───────── */
  const CH_IC = { text: 'hash', announce: 'bell', voice: 'voice', stage: 'voice', forum: 'message', media: 'image', category: 'layers' };
  function channelOptions(m, types) {
    types = types || ['text', 'announce'];
    const cats = new Map(m.channels.filter(c => c.type === 'category').map(c => [c.id, c.name]));
    const list = m.channels.filter(c => types.includes(c.type));
    const byCat = [...list].sort((a, b) => (a.parent ? 1 : 0) - (b.parent ? 1 : 0) || ((m.channels.find(c => c.id === a.parent) || {}).pos || 0) - ((m.channels.find(c => c.id === b.parent) || {}).pos || 0) || a.pos - b.pos);
    return byCat.map(c => ({ id: c.id, label: c.name, group: c.type === 'category' ? 'Catégories' : (cats.get(c.parent) || 'Sans catégorie'), icon: CH_IC[c.type] || 'hash' }));
  }
  function roleOptions(m, opts) {
    const opt = r => ({ id: r.id, label: r.name, color: r.color || '' });
    if (!(opts && opts.assignable)) return m.roles.map(opt);
    // Discord : un bot ne donne que les rôles placés sous son propre rôle. Les autres restent visibles, grisés.
    const list = m.roles.filter(r => !r.managed);
    const ok = list.filter(r => r.editable), locked = list.filter(r => !r.editable);
    if (!locked.length) return ok.map(opt);
    return [
      ...ok.map(r => Object.assign(opt(r), { group: 'Disponibles' })),
      ...locked.map(r => Object.assign(opt(r), { group: 'Au-dessus du rôle du bot', disabled: true })),
    ];
  }
  function chName(m, id) { const c = m && m.channels.find(x => x.id === id); return c ? c.name : null; }
  function roleOf(m, id) { return m && m.roles.find(x => x.id === id); }
  /** Puce de salon/rôle (aperçu) */
  function chipCh(m, id) { const n = chName(m, id); return `<span class="chip">${I(CH_IC[(m.channels.find(c => c.id === id) || {}).type] || 'hash')}<span class="ell">${esc(n || 'salon supprimé')}</span></span>`; }
  function chipRole(m, id) { const r = roleOf(m, id); return `<span class="chip"><i class="c" style="background:${r && r.color || 'var(--text3)'}"></i><span class="ell">${esc(r ? r.name : 'rôle supprimé')}</span></span>`; }

  /* ───────── Contrôles de formulaire autonomes ───────── */
  function switchEl(on, onChange) {
    const s = h(`<button type="button" class="switch${on ? ' on' : ''}" role="switch" aria-checked="${!!on}"></button>`);
    s.addEventListener('click', e => { e.stopPropagation(); const v = !s.classList.contains('on'); s.classList.toggle('on', v); s.setAttribute('aria-checked', v); onChange(v); });
    return s;
  }
  /** Sélecteur unique de salon/rôle sous forme de bouton. */
  function pickOne(m, kind, value, onChange, opts) {
    opts = opts || {};
    const b = h('<button type="button" class="select" style="text-align:left;display:flex;align-items:center;gap:8px"></button>');
    const paint = () => {
      if (!value) { b.innerHTML = `<span class="muted">${esc(opts.none || 'Aucun')}</span>`; return; }
      if (kind === 'role') { const r = roleOf(m, value); b.innerHTML = `<i class="c" style="width:10px;height:10px;border-radius:50%;flex:none;background:${r && r.color || 'var(--text3)'}"></i><span class="ell">${esc(r ? r.name : 'Rôle supprimé')}</span>`; }
      else { const c = m.channels.find(x => x.id === value); b.innerHTML = `${I(CH_IC[c && c.type] || 'hash')}<span class="ell">${esc(c ? c.name : 'Salon supprimé')}</span>`; }
    };
    paint();
    b.addEventListener('click', () => {
      const options = kind === 'role' ? roleOptions(m, opts) : channelOptions(m, opts.types);
      if (!opts.required) options.unshift({ id: '', label: opts.none || 'Aucun', group: '' });
      picker(b, { options, value, onChange: v => { value = v; paint(); onChange(v); }, placeholder: kind === 'role' ? 'Rechercher un rôle' : 'Rechercher un salon' });
    });
    return b;
  }
  /** Sélection multiple de salons/rôles sous forme de puces. */
  function pickMany(m, kind, values, onChange, opts) {
    opts = opts || {};
    values = [...(values || [])];
    const w = h('<div class="chips"></div>');
    const paint = () => {
      w.innerHTML = '';
      for (const id of values) {
        const chip = h(kind === 'role' ? chipRole(m, id) : chipCh(m, id));
        const x = h(`<button type="button" aria-label="Retirer">${I('x')}</button>`);
        x.addEventListener('click', () => { values = values.filter(v => v !== id); paint(); onChange(values); });
        chip.appendChild(x);
        w.appendChild(chip);
      }
      const add = h(`<button type="button" class="chip add">${I('plus')}${esc(opts.add || 'Ajouter')}</button>`);
      add.addEventListener('click', () => picker(add, {
        options: kind === 'role' ? roleOptions(m, opts) : channelOptions(m, opts.types), value: values, multi: true,
        onChange: v => { values = v; onChange(values); const keep = $('.pop input'); const q = keep && keep.value; paint(); closePop(); setTimeout(() => { const nb = w.lastElementChild; nb.click(); const ni = $('.pop input'); if (ni && q) { ni.value = q; ni.dispatchEvent(new Event('input')); } }, 0); },
      }));
      w.appendChild(add);
    };
    paint();
    return w;
  }
  /** Liste de mots / domaines en puces éditables. */
  function tagsInput(values, onChange, ph) {
    values = [...(values || [])];
    const w = h('<div class="chips" style="padding:6px;border-radius:11px;border:1px solid var(--line2);background:rgba(0,0,0,.25);min-height:40px"></div>');
    const inp = h(`<input class="input sm" style="border:0;background:none;box-shadow:none;flex:1;min-width:140px;height:28px;padding:0 6px" placeholder="${esc(ph || 'Ajouter puis Entrée')}">`);
    const paint = () => {
      $$('.chip', w).forEach(c => c.remove());
      values.forEach((v, i) => {
        const c = h(`<span class="chip"><span class="ell">${esc(v)}</span></span>`);
        const x = h(`<button type="button">${I('x')}</button>`);
        x.addEventListener('click', () => { values.splice(i, 1); paint(); onChange(values); });
        c.appendChild(x);
        w.insertBefore(c, inp);
      });
    };
    const add = () => {
      const parts = inp.value.split(/[,\n]/).map(s => s.trim()).filter(Boolean);
      if (!parts.length) return;
      for (const p of parts) if (!values.includes(p)) values.push(p);
      inp.value = ''; paint(); onChange(values);
    };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } if (e.key === 'Backspace' && !inp.value && values.length) { values.pop(); paint(); onChange(values); } });
    inp.addEventListener('blur', add);
    w.appendChild(inp);
    paint();
    return w;
  }

  /* ───────── Formulaire lié à une section de configuration ───────── */
  /**
   * form(section, schema, { title, icon, desc, toggle }) : rendu + barre « Enregistrer ».
   * schema = [{ sec, desc, items: [ field ] }], field = { k, t, l, d, ph, opts, types, if, min, max, vars, full, render }
   */
  let activeForm = null;
  async function form(root, section, schema, opts) {
    opts = opts || {};
    const [m, cfg] = await Promise.all([meta(), config()]);
    const orig = clone(cfg[section]);
    const draft = clone(cfg[section]);
    const wrap = h('<div class="enter"></div>');
    if (opts.title) {
      const head = h(`<div class="module-head" style="--i:0"><span class="mi">${I(opts.icon || 'sliders')}</span><div class="grow"><h2>${esc(opts.title)}</h2>${opts.desc ? `<p>${esc(opts.desc)}</p>` : ''}</div><div class="r"></div></div>`);
      if (opts.toggle !== false && 'enabled' in draft) {
        const s = switchEl(draft.enabled, v => { draft.enabled = v; changed(); refreshIf(); });
        $('.r', head).appendChild(s);
      }
      if (opts.actions) opts.actions.forEach(a => $('.r', head).appendChild(a));
      wrap.appendChild(head);
    }
    if (opts.before) wrap.appendChild(opts.before);
    const card = h('<div class="card" style="--i:1;padding:6px 24px"></div>');
    wrap.appendChild(card);
    const conds = [];
    for (const sec of schema) {
      const s = h(`<section class="fsec"><header><h3>${esc(sec.sec)}</h3>${sec.desc ? `<p>${esc(sec.desc)}</p>` : ''}</header><div class="fbody"></div></section>`);
      const body = $('.fbody', s);
      if (sec.if) conds.push([s, sec.if]);
      let rowEl = null;
      for (const f of sec.items) {
        const el = field(f, draft, m, changed);
        if (f.if) conds.push([el, f.if]);
        if (f.half) {
          if (!rowEl || rowEl.children.length >= 2) { rowEl = h('<div class="frow"></div>'); body.appendChild(rowEl); }
          rowEl.appendChild(el);
        } else { rowEl = null; body.appendChild(el); }
      }
      card.appendChild(s);
    }
    if (opts.after) [].concat(opts.after).forEach(x => wrap.appendChild(x));
    root.appendChild(wrap);
    function refreshIf() { conds.forEach(([el, fn]) => { el.hidden = !fn(draft); }); }
    refreshIf();
    const bar = saveBar(async () => {
      const r = await patch(section, draft);
      Object.assign(orig, clone(r[section]));
      if (opts.onSave) opts.onSave(r[section]);
      return true;
    }, () => { emit('reload'); });
    function changed() { refreshIf(); bar.toggle(!same(orig, draft)); if (opts.onChange) opts.onChange(draft); }
    activeForm = { dirty: () => !same(orig, draft), shake: bar.shake };
    return { draft, changed, refreshIf, m, cfg };
  }
  function field(f, draft, m, changed) {
    const v = f.k ? get(draft, f.k) : undefined;
    const put = val => { set(draft, f.k, val); changed(); };
    const id = 'f' + Math.random().toString(36).slice(2, 8);
    const wrapF = (inner, inline) => {
      const el = h(`<div class="field"${f.full ? ' style="grid-column:1/-1"' : ''}>${f.l && !inline ? `<label for="${id}">${esc(f.l)}</label>` : ''}</div>`);
      el.appendChild(inner);
      if (f.vars) el.appendChild(varsBar(f.vars, inner));
      if (f.d && !inline) el.appendChild(h(`<span class="hint">${esc(f.d)}</span>`));
      return el;
    };
    switch (f.t) {
      case 'toggle': {
        const row = h(`<div class="toggle-row"><div class="t"><b>${esc(f.l)}</b>${f.d ? `<small>${esc(f.d)}</small>` : ''}</div></div>`);
        row.appendChild(switchEl(!!v, put));
        return row;
      }
      case 'text': case 'url': return wrapF(inp(`<input class="input" id="${id}" type="text" maxlength="${f.max || 4000}" placeholder="${esc(f.ph || '')}">`, v, put));
      case 'textarea': return wrapF(inp(`<textarea class="textarea" id="${id}" rows="${f.rows || 4}" maxlength="${f.max || 4000}" placeholder="${esc(f.ph || '')}"></textarea>`, v, put));
      case 'number': {
        const i = h(`<input class="input" id="${id}" type="number" ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''} step="${f.step || 1}">`);
        i.value = v;
        i.addEventListener('input', () => { let n = Number(i.value); if (f.min != null) n = Math.max(f.min, n); if (f.max != null) n = Math.min(f.max, n); put(n); });
        if (f.unit) { const w = h(`<div class="row"></div>`); w.appendChild(i); w.appendChild(h(`<span class="muted small" style="white-space:nowrap">${esc(f.unit)}</span>`)); return wrapF(w); }
        return wrapF(i);
      }
      case 'select': {
        const s = h(`<select class="select" id="${id}">${f.opts.map(o => `<option value="${esc(o[0])}">${esc(o[1])}</option>`).join('')}</select>`);
        s.value = v;
        s.addEventListener('change', () => put(s.value));
        return wrapF(s);
      }
      case 'seg': {
        const s = h('<div class="seg"></div>');
        f.opts.forEach(o => {
          const b = h(`<button type="button" class="${String(v) === String(o[0]) ? 'on' : ''}">${o[2] ? I(o[2]) : ''}${esc(o[1])}</button>`);
          b.addEventListener('click', () => { $$('button', s).forEach(x => x.classList.remove('on')); b.classList.add('on'); put(o[0]); });
          s.appendChild(b);
        });
        return wrapF(s);
      }
      case 'color': {
        const w = h(`<div class="color-in"><input type="color"><input class="input" id="${id}" maxlength="7" placeholder="${esc(f.ph || 'Couleur du serveur')}"></div>`);
        const [c, t] = $$('input', w);
        c.value = /^#[0-9a-f]{6}$/i.test(v) ? v : '#8B5CF6'; t.value = v || '';
        c.addEventListener('input', () => { t.value = c.value.toUpperCase(); put(t.value); });
        t.addEventListener('input', () => { if (/^#[0-9a-f]{6}$/i.test(t.value)) c.value = t.value; put(t.value.trim()); });
        return wrapF(w);
      }
      case 'channel': return wrapF(pickOne(m, 'channel', v, put, { types: f.types, none: f.none }));
      case 'category': return wrapF(pickOne(m, 'channel', v, put, { types: ['category'], none: f.none || 'Automatique' }));
      case 'role': return wrapF(pickOne(m, 'role', v, put, { none: f.none, assignable: f.assignable }));
      case 'channels': return wrapF(pickMany(m, 'channel', v, put, { types: f.types }));
      case 'roles': return wrapF(pickMany(m, 'role', v, put, { assignable: f.assignable }));
      case 'tags': return wrapF(tagsInput(v, put, f.ph));
      case 'custom': return f.render(draft, put, m, changed);
      default: return h('<div></div>');
    }
  }
  function inp(html, v, put) {
    const i = h(html);
    i.value = v == null ? '' : v;
    i.addEventListener('input', () => put(i.value));
    return i;
  }
  const VARS = { user: 'Mention du membre', username: 'Nom', tag: 'Pseudo', id: 'Identifiant', server: 'Serveur', count: 'Nombre de membres', channel: 'Salon', level: 'Niveau', xp: 'XP', type: 'Type de ticket', number: 'Numéro', date: 'Date', time: 'Heure' };
  function varsBar(list, target) {
    const w = h('<div class="vars"></div>');
    const input = target.matches('input,textarea') ? target : $('input,textarea', target);
    list.forEach(k => {
      const b = h(`<button type="button" title="${esc(VARS[k] || k)}">{${k}}</button>`);
      b.addEventListener('click', () => {
        if (!input) return;
        const s = input.selectionStart != null ? input.selectionStart : input.value.length;
        input.value = input.value.slice(0, s) + `{${k}}` + input.value.slice(input.selectionEnd || s);
        input.dispatchEvent(new Event('input'));
        input.focus(); input.selectionStart = input.selectionEnd = s + k.length + 2;
      });
      w.appendChild(b);
    });
    return w;
  }

  /* ───────── Barre d'enregistrement ───────── */
  let barEl = null;
  function saveBar(onSave, onReset) {
    if (barEl) barEl.remove();
    const bar = h(`<div class="savebar"><span class="dotp"></span><span>Modifications non enregistrées</span><button class="btn ghost sm" data-r type="button">Annuler</button><button class="btn primary sm" data-s type="button">${I('check')}Enregistrer</button></div>`);
    document.body.appendChild(bar);
    barEl = bar;
    $('[data-r]', bar).addEventListener('click', () => { bar.classList.remove('show'); onReset(); });
    $('[data-s]', bar).addEventListener('click', async e => {
      try { await act(e.currentTarget, onSave); bar.classList.remove('show'); toast('Enregistré'); } catch (er) { /* toast déjà affiché */ }
    });
    return {
      toggle: on => bar.classList.toggle('show', !!on),
      shake: () => { bar.classList.remove('shake'); void bar.offsetWidth; bar.classList.add('shake'); },
    };
  }
  function clearForm() { activeForm = null; if (barEl) { barEl.remove(); barEl = null; } }

  /* ───────── Graphique en aires ───────── */
  function areaChart(series, labels, opts) {
    opts = opts || {};
    const W = 640, H = opts.h || 200, P = { l: 34, r: 8, t: 10, b: 24 };
    const n = labels.length;
    const max = Math.max(4, ...series.flatMap(s => s.data)) * 1.12;
    const step = n > 1 ? (W - P.l - P.r) / (n - 1) : 0;
    const X = i => P.l + i * step, Y = v => P.t + (H - P.t - P.b) * (1 - v / max);
    const smooth = pts => pts.map((p, i) => {
      if (!i) return `M${p[0]},${p[1]}`;
      const q = pts[i - 1], cx = (q[0] + p[0]) / 2;
      return `C${cx},${q[1]} ${cx},${p[1]} ${p[0]},${p[1]}`;
    }).join('');
    const gid = 'g' + Math.random().toString(36).slice(2, 7);
    let svg = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="height:${H}px"><defs>`;
    series.forEach((s, k) => { svg += `<linearGradient id="${gid}${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.color}" stop-opacity=".32"/><stop offset="1" stop-color="${s.color}" stop-opacity="0"/></linearGradient>`; });
    svg += '</defs>';
    for (let i = 0; i <= 4; i++) { const y = P.t + (H - P.t - P.b) * i / 4; svg += `<line class="gl" x1="${P.l}" x2="${W - P.r}" y1="${y}" y2="${y}"/><text class="ax" x="${P.l - 8}" y="${y + 4}" text-anchor="end">${compact(Math.round(max * (1 - i / 4)))}</text>`; }
    const every = Math.ceil(n / 7);
    labels.forEach((l, i) => { if (i % every === 0 || i === n - 1) svg += `<text class="ax" x="${X(i)}" y="${H - 4}" text-anchor="middle">${esc(l)}</text>`; });
    series.forEach((s, k) => {
      const pts = s.data.map((v, i) => [X(i), Y(v)]);
      const d = smooth(pts);
      svg += `<path class="ar" d="${d}L${X(n - 1)},${H - P.b}L${X(0)},${H - P.b}Z" fill="url(#${gid}${k})"/>`;
      svg += `<path class="ln" d="${d}" stroke="${s.color}" style="--len:2000;filter:drop-shadow(0 4px 10px ${s.color}55)"/>`;
    });
    svg += '</svg>';
    const el = h(`<div class="chart">${svg}<div class="hv"></div><div class="tt"></div></div>`);
    const hv = $('.hv', el), tt = $('.tt', el);
    el.addEventListener('mousemove', e => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width * W;
      const i = Math.max(0, Math.min(n - 1, Math.round((x - P.l) / (step || 1))));
      const px = X(i) / W * r.width;
      hv.style.left = px + 'px';
      tt.innerHTML = `<b>${esc(opts.full ? opts.full[i] : labels[i])}</b>` + series.map(s => `<div><i style="background:${s.color}"></i>${esc(s.name)} : <b style="display:inline;color:#fff">${num(s.data[i])}</b></div>`).join('');
      tt.style.left = Math.min(r.width - tt.offsetWidth, Math.max(0, px - tt.offsetWidth / 2)) + 'px';
      tt.style.top = '-8px';
    });
    return el;
  }
  function spark(data, color) {
    const W = 120, H = 40, max = Math.max(1, ...data), n = data.length;
    const pts = data.map((v, i) => [i * W / Math.max(1, n - 1), H - 4 - (H - 8) * v / max]);
    const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('');
    const gid = 's' + Math.random().toString(36).slice(2, 7);
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs><path d="${d}L${W},${H}L0,${H}Z" fill="url(#${gid})"/><path d="${d}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
  }
  /** Compteur animé */
  function countUp(el, to, ms) {
    to = Number(to) || 0;
    const from = 0, t0 = performance.now(); ms = ms || 1100;
    const step = t => { const p = Math.min(1, (t - t0) / ms); const e = 1 - Math.pow(1 - p, 4); el.textContent = num(from + (to - from) * e); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  /* ───────── Aperçu d'un message Discord ───────── */
  const SAMPLE = () => ({ user: '<span class="mention">@Alex</span>', username: 'Alex', tag: 'alex', id: '123456789012345678', server: (guild() || {}).name || 'Mon serveur', count: num((guild() || {}).members || 128), channel: '#général', level: '12', xp: '4 250', type: 'Assistance', number: '0042', date: new Date().toLocaleDateString('fr-FR'), time: time(Date.now()) });
  function fillPreview(t) {
    const v = SAMPLE();
    return esc(t || '').replace(/\{(\w+)\}/g, (m0, k) => (v[k] !== undefined ? (k === 'user' ? v[k] : esc(v[k])) : m0))
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/__(.+?)__/g, '<u>$1</u>').replace(/\*(.+?)\*/g, '<i>$1</i>').replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/&lt;@&amp;?(\d+)&gt;/g, '<span class="mention">@rôle</span>').replace(/&lt;#(\d+)&gt;/g, '<span class="mention">#salon</span>');
  }
  /** p = { content, embed: { title, description, color, image, thumbnail, footer, author, fields }, buttons:[{label,style,emoji}], select } */
  function preview(p) {
    const b = (window.S && S.bot && S.bot.user) || {};
    const e = p.embed;
    const color = (e && e.color) || (guild() && guild().color) || '#8B5CF6';
    let embed = '';
    if (e && (e.title || e.description || e.image || (e.fields && e.fields.length) || e.author || e.footer)) {
      embed = `<div class="dc-e" style="border-color:${esc(color)}"><div class="eb"><div style="display:grid;gap:6px;min-width:0">
        ${e.author ? `<div class="ea">${esc(e.author)}</div>` : ''}${e.title ? `<div class="et">${fillPreview(e.title)}</div>` : ''}${e.description ? `<div class="ed">${fillPreview(e.description)}</div>` : ''}
        ${e.fields && e.fields.length ? `<div class="ef">${e.fields.map(f => `<div class="${f.inline ? 'in' : ''}"><b>${fillPreview(f.name)}</b>${fillPreview(f.value)}</div>`).join('')}</div>` : ''}
        </div>${e.thumbnail ? `<img class="th" src="${esc(e.thumbnail)}" alt="" onerror="this.remove()">` : ''}</div>
        ${e.image ? `<img class="ei" src="${esc(e.image)}" alt="" onerror="this.remove()">` : ''}
        ${e.footer || e.timestamp ? `<div class="eft">${fillPreview(e.footer || '')}${e.footer && e.timestamp ? ' • ' : ''}${e.timestamp ? 'Aujourd’hui à ' + time(Date.now()) : ''}</div>` : ''}</div>`;
    }
    const btns = p.buttons && p.buttons.length ? `<div class="dc-btns">${p.buttons.map(x => `<span class="dc-btn ${x.style || ''}">${esc(x.emoji || '')} ${esc(x.label || '')}</span>`).join('')}</div>` : '';
    const sel = p.select ? `<div class="dc-sel"><span>${esc(p.select)}</span>${I('chevronDown')}</div>` : '';
    return h(`<div class="dc"><div class="dc-msg"><div class="dc-av">${b.avatar ? `<img src="${esc(b.avatar)}" alt="">` : window.Mark(26)}</div><div style="min-width:0;flex:1">
      <div class="dc-h"><b>${esc(b.name || 'Rempart')}</b><span class="bt">${I('check')}APP</span><time>Aujourd’hui à ${time(Date.now())}</time></div>
      ${p.content ? `<div class="dc-c">${fillPreview(p.content)}</div>` : ''}${embed}${sel}${btns}</div></div></div>`);
  }

  /* ───────── Divers ───────── */
  function avatar(url, name, cls) { return url ? `<img class="av ${cls || ''}" src="${esc(url)}" alt="" loading="lazy">` : `<span class="av ${cls || ''}">${esc(initials(name))}</span>`; }
  function guildIcon(g) { return g && g.icon ? `<img src="${esc(g.icon)}" alt="">` : esc(initials(g ? g.name : '?')); }
  function empty(icon, title, text, btn) { return `<div class="empty"><span class="ei">${I(icon)}</span><b>${esc(title)}</b>${text ? `<span>${esc(text)}</span>` : ''}${btn || ''}</div>`; }
  function loader() { return h('<div class="loader"><i></i></div>'); }
  function copy(text) {
    const done = () => toast('Copié');
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, () => fallback());
    else fallback();
    function fallback() { const t = h('<textarea style="position:fixed;opacity:0"></textarea>'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); done(); } catch (e) { /* */ } t.remove(); }
  }
  function stagger(root) { [...root.children].forEach((c, i) => c.style.setProperty('--i', Math.min(i, 12))); root.classList.add('enter'); }

  window.V = {
    $, $$, esc, I, h, frag, clone, same, get, set, debounce, initials,
    num, compact, ago, dur, date, dateTime, time, localInput,
    S, on, emit, call, onRes, act, quiet, guild, meta, config, patch,
    toast, modal, confirm: confirmBox, ask, drawer, closeDrawer: () => drawerClose && drawerClose(), tip, menu, picker, closePop,
    channelOptions, roleOptions, chName, roleOf, chipCh, chipRole, CH_IC,
    switchEl, pickOne, pickMany, tagsInput, form, field, varsBar, saveBar, clearForm, get activeForm() { return activeForm; },
    areaChart, spark, countUp, preview, fillPreview, avatar, guildIcon, empty, loader, copy, stagger,
  };
  window.S = S;
})();
