/* Rempart — démarrage, navigation et flux temps réel. */
(function () {
  'use strict';
  const { $, $$, esc, I, h, S, toast } = V;
  const P = window.Pages;

  const NAV_HOME = [
    [null, [['home', 'home', 'Accueil'], ['bot', 'bot', 'Bot'], ['devices', 'phone', 'Appareils'], ['settings', 'sliders', 'Réglages']]],
  ];
  const NAV_GUILD = [
    ['Serveur', [['overview', 'grid', 'Vue d’ensemble'], ['members', 'users', 'Membres'], ['tickets', 'ticket', 'Tickets', 'tickets'], ['moderation', 'shield', 'Modération']]],
    ['Modules', [['automod', 'zap', 'AutoMod', 'automod'], ['welcome', 'smile', 'Accueil et vérification', ['welcome', 'verification', 'autorole']], ['roles', 'tag', 'Rôles'], ['levels', 'trophy', 'Niveaux', 'levels'], ['community', 'gift', 'Communauté', 'suggestions'], ['counters', 'gauge', 'Compteurs et FiveM', ['counters', 'fivem']], ['logs', 'list', 'Journaux', 'logs']]],
    ['Outils', [['messages', 'send', 'Messages'], ['commands', 'slash', 'Commandes'], ['gsettings', 'sliders', 'Réglages du serveur']]],
  ];
  const GUILD_PAGES = new Set(NAV_GUILD.flatMap(s => s[1].map(x => x[0])));

  let ctx = null, started = false, offlineEl = null;

  /* ───────── Coquille ───────── */
  function shell() {
    const app = $('#app');
    if (app.dataset.ready) return;
    app.dataset.ready = '1';
    app.innerHTML = `
      <nav class="rail"><div class="rail-top drag"></div><button class="gbtn home" type="button" data-home>${window.Mark(28)}</button><div class="rail-sep"></div><div class="rail-list"></div></nav>
      <aside class="side"><div class="side-head drag"></div><div class="side-nav"></div><div class="side-foot"><button class="botcard" type="button"></button></div></aside>
      <main class="main"><header class="top drag"><button class="burger nodrag" type="button" aria-label="Menu">${I('menu')}</button><h1></h1><span class="crumb"></span><div class="acts"></div></header><div class="view"></div></main>`;
    $('[data-home]', app).addEventListener('click', () => go(null, 'home'));
    V.tip($('[data-home]', app), 'Accueil');
    $('.botcard', app).addEventListener('click', () => go(null, 'bot'));
    $('.burger', app).addEventListener('click', () => document.body.classList.toggle('drawer-open'));
    const scrim = h('<div class="scrim"></div>');
    scrim.addEventListener('click', () => document.body.classList.remove('drawer-open'));
    app.appendChild(scrim);
  }
  function rail() {
    const list = $('.rail-list');
    if (!list) return;
    list.innerHTML = '';
    S.guilds.forEach(g => {
      const n = (S.unread[g.id] && S.unread[g.id].size) || 0;
      const b = h(`<button class="gbtn${S.g === g.id ? ' on' : ''}" type="button">${V.guildIcon(g)}${g.openTickets || n ? `<span class="badge">${n || g.openTickets}</span>` : ''}</button>`);
      b.addEventListener('click', () => go(g.id, S.g === g.id ? S.page : 'overview'));
      V.tip(b, g.name);
      list.appendChild(b);
    });
    if (S.bot && S.bot.state === 'online' && S.invite) {
      const a = h(`<button class="gbtn add" type="button">${I('plus')}</button>`);
      a.addEventListener('click', () => Platform.openExternal(S.invite));
      V.tip(a, 'Ajouter un serveur');
      list.appendChild(a);
    }
    $('[data-home]').classList.toggle('on', !S.g);
  }
  function side() {
    const head = $('.side-head'), nav = $('.side-nav');
    if (!head) return;
    const g = V.guild();
    if (g) head.innerHTML = `<span class="gi">${V.guildIcon(g)}</span><div class="gn"><b>${esc(g.name)}</b><small>${V.num(g.members)} membres</small></div>`;
    else head.innerHTML = `<span class="gi" style="background:linear-gradient(160deg,#1B1238,#0B0918);border:1px solid rgba(167,139,250,.25)">${window.Mark(22)}</span><div class="gn"><b>Rempart</b><small>${S.local ? 'Sur ce PC' : esc((Link.info && Link.info.name) || 'PC')}</small></div>`;
    nav.innerHTML = '';
    (g ? NAV_GUILD : NAV_HOME).forEach(([sec, items]) => {
      if (sec) nav.appendChild(h(`<div class="nav-sec">${esc(sec)}</div>`));
      items.forEach(([page, ic, label, mod]) => {
        let extra = '';
        if (page === 'tickets' && g && g.openTickets) extra = `<span class="pill">${g.openTickets}</span>`;
        else if (mod && g) { const on = [].concat(mod).some(k => g.modules[k]); extra = `<span class="state${on ? ' on' : ''}"></span>`; }
        if (page === 'devices' && S.pair && S.pair.devices.some(d => d.online)) extra = `<span class="state on"></span>`;
        const b = h(`<button class="nav${S.page === page ? ' on' : ''}" type="button">${I(ic)}<span class="ell">${esc(label)}</span>${extra}</button>`);
        b.addEventListener('click', () => go(g ? g.id : null, page));
        nav.appendChild(b);
      });
    });
    botcard();
  }
  function botcard() {
    const c = $('.botcard');
    if (!c) return;
    const b = S.bot || {};
    const u = b.user;
    const st = { online: 'En ligne', connecting: 'Connexion…', error: 'Erreur', stopped: 'Arrêté' }[b.state] || 'Arrêté';
    c.innerHTML = `<span class="av">${u && u.avatar ? `<img src="${esc(u.avatar)}" alt="">` : `<span class="ph">${window.Mark(20)}</span>`}<span class="sdot ${esc(b.state || '')}"></span></span><div><b>${esc(u ? u.name : 'Rempart')}</b><small>${esc(st)}${b.state === 'online' && b.ping != null ? ' · ' + b.ping + ' ms' : ''}</small></div>${I('chevron')}`;
  }
  function top(title) {
    const g = V.guild();
    $('.top h1').textContent = title;
    $('.top .crumb').textContent = g && S.page !== 'overview' ? g.name : '';
    $('.top .acts').innerHTML = '';
    document.title = g ? `${title} · ${g.name} · Rempart` : 'Rempart';
  }
  function badges() { rail(); }

  /* ───────── Navigation ───────── */
  function go(g, page, params) {
    if (V.activeForm && V.activeForm.dirty()) { V.activeForm.shake(); toast('Enregistre ou annule tes modifications', 'info'); return; }
    document.body.classList.remove('drawer-open');
    if (g && !S.guilds.some(x => x.id === g)) g = null;
    if (!g && GUILD_PAGES.has(page)) page = 'home';
    const changedGuild = S.g !== g;
    S.g = g; S.page = page || (g ? 'overview' : 'home');
    try { localStorage.setItem('vigil.last', JSON.stringify({ g: S.g, page: S.page })); } catch (e) { /* */ }
    rail();
    side();
    render(params || {});
  }
  let lastParams = {};
  function render(params) {
    if (params === undefined) params = lastParams; else lastParams = params || {};
    if (ctx) { ctx.dead = true; ctx.offs.forEach(f => { try { f(); } catch (e) { /* */ } }); }
    V.clearForm(); V.closePop(); V.closeDrawer();
    const page = P[S.page] || P.home;
    top(page.title);
    const view = $('.view');
    view.innerHTML = '';
    view.scrollTop = 0;
    const root = h(`<div class="page${page.full ? ' full' : ''}"></div>`);
    view.appendChild(root);
    const c = { g: S.g, params: params || {}, offs: [], dead: false };
    c.on = (ev, fn) => { const off = V.on(ev, d => { if (!c.dead) fn(d); }); c.offs.push(off); };
    c.cleanup = fn => c.offs.push(fn);
    ctx = c;
    if (S.g && !S.online) { root.innerHTML = V.empty('wifi', 'Hors ligne', 'Reconnexion au PC…'); return; }
    if (S.g && S.bot && S.bot.state !== 'online') { root.innerHTML = V.empty('bot', 'Le bot est hors ligne', 'Démarre-le pour gérer ce serveur.', '<button class="btn primary" type="button" data-b>Aller au bot</button>'); $('[data-b]', root).addEventListener('click', () => go(null, 'bot')); return; }
    Promise.resolve().then(() => page.render(root, c)).catch(e => {
      if (c.dead) return;
      console.error(e);
      root.innerHTML = '';
      root.appendChild(h(V.empty('alert', 'Impossible d’afficher cette page', e.message || String(e), '<button class="btn" type="button">Réessayer</button>')));
      $('.empty button', root).addEventListener('click', () => render(params));
    });
  }

  /* ───────── Messages du PC ───────── */
  let metaT = null;
  function onMessage(m) {
    switch (m.t) {
      case 'res': V.onRes(m); break;
      case 'state': {
        const d = m.data;
        S.bot = d.bot; S.guilds = d.guilds; S.version = d.version; S.local = d.local; S.invite = d.invite; S.catalog = d.catalog || [];
        S.online = true;
        if (!started) {
          started = true;
          let last = {};
          try { last = JSON.parse(localStorage.getItem('vigil.last') || '{}'); } catch (e) { /* */ }
          const hp = /#p=/.test(location.hash) || /#demo/.test(location.hash);
          shell(); reveal();
          go(!hp && last.g && S.guilds.some(g => g.id === last.g) ? last.g : null, !hp && last.page ? last.page : 'home');
        } else { rail(); side(); if (!ctx || ctx.dead || ($('.view .empty') && !$('.view .card'))) render(); }
        V.emit('bot', S.bot); V.emit('guilds', S.guilds);
        break;
      }
      case 'bot': {
        const was = S.bot && S.bot.state;
        S.bot = m.data; if (S.bot.appId) S.invite = `https://discord.com/oauth2/authorize?client_id=${S.bot.appId}&permissions=8&scope=bot%20applications.commands`; botcard(); rail();
        V.emit('bot', S.bot);
        if (was !== S.bot.state && (S.bot.state === 'online' || was === 'online')) render();
        break;
      }
      case 'guilds':
        S.guilds = m.data;
        if (S.g && !S.guilds.some(g => g.id === S.g)) { go(null, 'home'); }
        rail(); side();
        V.emit('guilds', S.guilds);
        break;
      case 'event': {
        const ev = m.data;
        const e = { kind: ev.kind, user_id: ev.user, data: ev.data, created_at: ev.at, who: ev.who };
        V.emit('event', { g: ev.guild, e });
        if (ev.kind === 'ticket.open' && !(S.g === ev.guild && S.page === 'tickets') && Platform.kind !== 'windows') {
          const g = S.guilds.find(x => x.id === ev.guild);
          toast(`Nouveau ticket${g ? ' sur ' + g.name : ''}`, 'info');
        }
        break;
      }
      case 'ticketMessage': V.emit('ticketMessage', m.data); break;
      case 'meta': {
        S.meta[m.data.g] = null;
        // Formulaire ouvert et intact : on le redessine avec les rôles et salons à jour.
        clearTimeout(metaT);
        if (m.data.g === S.g) metaT = setTimeout(() => { if (S.g === m.data.g && V.activeForm && !V.activeForm.dirty() && !document.querySelector('.pop')) render(); }, 800);
        break;
      }
      case 'pair': S.pair = m.data; V.emit('pair', m.data); if (S.page === 'devices' || !S.g) side(); break;
      default: break;
    }
  }

  function reveal() {
    const boot = $('.boot');
    $('#app').hidden = false;
    if (boot && !boot.classList.contains('out')) { boot.classList.add('out'); setTimeout(() => boot.remove(), 700); }
  }
  function offline(on, text) {
    if (on && !offlineEl) { offlineEl = h(`<div class="offline"><i></i><span></span></div>`); document.body.appendChild(offlineEl); }
    if (offlineEl) { if (on) $('span', offlineEl).textContent = text || 'Reconnexion…'; else { offlineEl.remove(); offlineEl = null; } }
  }

  /* ───────── Connexion ───────── */
  Link.on('message', onMessage);
  Link.on('status', st => {
    if (Demo.active) return;
    if (st.status === 'online') { S.online = true; offline(false); Connect.hide(); return; }
    if (st.status === 'connecting' && started) { S.online = false; offline(true, S.local ? 'Reconnexion…' : 'Reconnexion au PC…'); return; }
    if (S.local) return;
    if (!started || ['needpair', 'error'].includes(st.status)) {
      reveal(); $('#app').hidden = started ? false : true;
      if (st.status === 'needpair') { started = false; S.online = false; $('#app').hidden = true; Connect.show({ status: 'needpair', host: st.target && st.target.host, name: st.name || (st.info && st.info.name), error: st.error }); }
      else if (st.status === 'error') { if (started) offline(true, st.error); else Connect.show({ status: 'choose', error: st.error }); }
      else if (!started) Connect.show({ status: st.status, host: st.target && st.target.host });
    }
  });
  Link.on('lost', () => { S.online = false; for (const k of Object.keys(S.meta)) S.meta[k] = null; });

  async function boot() {
    if (/#demo/.test(location.hash)) { startDemo(); return; }
    if (Platform.kind === 'windows' && Platform.desktop) {
      S.local = true;
      try {
        const i = await Platform.desktop.info();
        if (i.error && !i.port) throw new Error(i.error);
        Link.connect({ host: `127.0.0.1:${i.port}`, token: i.token, local: true });
      } catch (e) {
        reveal();
        document.body.appendChild(h(`<div class="connect"><div class="connect-in">${V.empty('alert', 'Rempart n’a pas pu démarrer', e.message || String(e))}</div></div>`));
      }
      if (Platform.desktop.onGoto) Platform.desktop.onGoto(d => go(d.g, d.page));
      return;
    }
    const hp = /#p=(\d{6})/.exec(location.hash);
    if (/#demo/.test(location.hash)) { startDemo(); return; }
    if (hp && !Platform.hosted) { history.replaceState(null, '', location.pathname); Link.connect({ host: location.host, code: hp[1] }); return; }
    if (!Platform.hosted && Platform.kind === 'web') {
      const saved = Link.hosts().find(x => x.host === Link.normHost(location.host) && x.token);
      if (saved) { Link.connect({ host: saved.host, token: saved.token }); return; }
      reveal(); Connect.show({ status: 'needpair', host: location.host }); return;
    }
    const saved = Link.hosts().filter(x => x.token);
    reveal();
    if (saved.length) {
      Connect.show({ status: 'connecting', host: saved[0].host });
      Link.connect({ host: saved[0].host, token: saved[0].token });
      setTimeout(async () => {
        if (Link.status === 'online' || started) return;
        const host = await Link.relocate(saved[0]);
        if (host && Link.status !== 'online') Link.connect({ host, token: saved[0].token });
      }, 5000);
    } else Connect.show({ status: 'choose' });
    if (Platform.kind === 'android') Platform.check(false);
  }

  function startDemo() {
    Link.close(true);
    Connect.hide();
    S.local = Platform.kind === 'windows';
    const want = /#demo:(\d+):(\w+)/.exec(location.hash);
    Demo.start(onMessage);
    if (want) go(S.guilds[+want[1]] ? S.guilds[+want[1]].id : null, want[2]);
    if (location.hash !== '#demo') history.replaceState(null, '', '#demo');
  }

  window.App = { go, render: () => render(), badges, startDemo, showConnect: (st) => { started = false; $('#app').hidden = true; Connect.show(st); } };

  window.addEventListener('beforeunload', e => { if (V.activeForm && V.activeForm.dirty()) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Platform.kind === 'android' && Link.status !== 'online' && Link.target && !Demo.active) Link.connect(Link.target); });
  boot();
})();
