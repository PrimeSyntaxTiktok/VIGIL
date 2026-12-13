/* Rempart — pages générales : accueil, bot, appareils, réglages. */
(function () {
  'use strict';
  const { $, $$, esc, I, h, S, call, act, toast, num, ago, dur, modal, confirm } = V;
  const P = window.Pages = window.Pages || {};
  const STATE = { online: 'En ligne', connecting: 'Connexion…', error: 'Erreur', stopped: 'Arrêté' };
  const MODS = [['tickets', 'ticket'], ['welcome', 'smile'], ['verification', 'shieldCheck'], ['automod', 'zap'], ['logs', 'list'], ['levels', 'trophy'], ['fivem', 'game']];

  function botHero(full) {
    const b = S.bot || {};
    const u = b.user;
    const el = h(`<div class="hero">
      <div class="hero-in">
        <div class="big-av">${u && u.avatar ? `<img src="${esc(u.avatar)}" alt="">` : `<div class="ph">${window.Mark(46)}</div>`}</div>
        <div style="min-width:0">
          <div class="status-line"><span class="orb ${esc(b.state || 'stopped')}"></span>${esc(STATE[b.state] || 'Arrêté')}${b.state === 'online' && b.ping != null ? `<span class="muted">· ${b.ping} ms</span>` : ''}</div>
          <h2 style="margin-top:6px">${esc(u ? u.name : 'Rempart')}</h2>
          <p>${b.state === 'online' ? `Connecté depuis ${esc(dur(Date.now() - b.since))} · ${num(b.guilds)} serveur${b.guilds > 1 ? 's' : ''} · ${num(b.members)} membres` : b.error ? esc(b.error) : b.hasToken ? 'Le bot est arrêté.' : 'Ajoute le token de ton bot pour le lancer.'}</p>
        </div>
        <div class="ha"></div>
      </div></div>`);
    const ha = $('.ha', el);
    if (b.state === 'online' && S.invite) {
      const inv = h(`<button class="btn primary" type="button">${I('userPlus')}Ajouter à un serveur</button>`);
      inv.addEventListener('click', () => Platform.openExternal(S.invite));
      ha.appendChild(inv);
    }
    if (b.hasToken) {
      const on = b.state === 'online' || b.state === 'connecting';
      const t = h(`<button class="btn ${on ? '' : 'primary'}" type="button">${I('power')}${on ? 'Arrêter' : 'Démarrer'}</button>`);
      t.addEventListener('click', () => act(t, () => call(on ? 'bot.stop' : 'bot.start')));
      ha.appendChild(t);
      if (full && on) {
        const r = h(`<button class="btn icon" type="button" title="Redémarrer">${I('refresh')}</button>`);
        r.addEventListener('click', () => act(r, () => call('bot.start'), 'Redémarrage du bot'));
        ha.appendChild(r);
      }
    }
    return el;
  }

  function tokenCard() {
    const el = h(`<div class="card">
      <div class="card-h"><span class="card-ic">${I('key')}</span><div><h2>Connecter ton bot</h2><div class="sub">Une seule fois : Rempart le garde chiffré sur ce PC.</div></div></div>
      <div class="grid g2" style="gap:24px">
        <div class="step-list">
          <div>Ouvre le <a href="#" data-portal><b>portail développeur Discord</b></a> et crée une application (ou choisis la tienne).</div>
          <div>Onglet <b>Bot</b> : active les trois <b>Privileged Gateway Intents</b> (Presence, Server Members, Message Content).</div>
          <div>Clique sur <b>Reset Token</b>, copie-le puis colle-le ici.</div>
        </div>
        <div class="stack">
          <div class="field"><label>Token du bot</label><div class="tokenbox"><input class="input mono" type="password" autocomplete="off" spellcheck="false" placeholder="MTIzNDU2Nzg5…"><button class="btn primary" type="button">${I('power')}Lancer</button></div></div>
          <div data-imp></div>
        </div>
      </div></div>`);
    $('[data-portal]', el).addEventListener('click', e => { e.preventDefault(); Platform.openExternal('https://discord.com/developers/applications'); });
    const input = $('input', el);
    const go = $('.tokenbox .btn', el);
    const send = () => act(go, () => call('bot.token', { token: input.value.trim() }), 'Connexion du bot…').then(() => { input.value = ''; }).catch(() => {});
    go.addEventListener('click', send);
    input.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
    V.quiet(call('import.detect')).then(d => { if (d && d.found) $('[data-imp]', el).appendChild(importNote(d)); });
    return el;
  }

  function importNote(d) {
    const el = h(`<div class="note"><span>${I('download')}</span><div class="grow"><div><b>ZelyRP Control trouvé sur ce PC</b></div><div>${d.guilds.length} serveur${d.guilds.length > 1 ? 's' : ''}, ${d.tickets} ticket${d.tickets > 1 ? 's' : ''}${d.hasToken ? ', token du bot' : ''}. Rempart peut tout reprendre.</div><div style="margin-top:10px"><button class="btn sm primary" type="button">${I('download')}Importer</button></div></div></div>`);
    $('button', el).addEventListener('click', () => importFlow(d));
    return el;
  }
  async function importFlow(d) {
    const body = h(`<div class="stack">
      <p class="dim" style="margin:0">Rempart va reprendre la configuration de ${d.guilds.length} serveur${d.guilds.length > 1 ? 's' : ''} (salons, rôles, tickets, vérification, journaux), l’historique des tickets et des avertissements, et les panneaux déjà publiés.</p>
      <div class="toggle-row"><div class="t"><b>Utiliser le même bot</b><small>Reprend le token de ZelyRP Control.</small></div><span data-s="token"></span></div>
      <div class="toggle-row"><div class="t"><b>Arrêter ZelyRP Control</b><small>Coupe son démarrage automatique et ferme l’ancien bot, pour éviter qu’ils répondent en double.</small></div><span data-s="legacy"></span></div>
      <div class="toggle-row"><div class="t"><b>Remplacer les réglages existants</b><small>Pour les serveurs déjà configurés dans Rempart.</small></div><span data-s="overwrite"></span></div>
    </div>`);
    const opt = { token: d.hasToken, legacy: true, overwrite: false };
    $$('[data-s]', body).forEach(s => s.replaceWith(V.switchEl(opt[s.dataset.s], v => { opt[s.dataset.s] = v; })));
    const m = modal({ title: 'Importer ZelyRP Control', icon: 'download', body, foot: `<button class="btn ghost" data-n type="button">Annuler</button><button class="btn primary" data-y type="button">${I('download')}Importer</button>` });
    $('[data-n]', m.el).addEventListener('click', () => m.close());
    $('[data-y]', m.el).addEventListener('click', e => act(e.currentTarget, () => call('import.run', { dir: d.dir, token: opt.token, legacy: opt.legacy, overwrite: opt.overwrite }, 60000)).then(r => {
      m.close();
      S.cfg = {};
      toast(`Import terminé : ${r.guilds} serveur${r.guilds > 1 ? 's' : ''}, ${r.tickets} ticket${r.tickets > 1 ? 's' : ''}${r.legacy ? ', ancien bot arrêté' : ''}`);
      App.render();
    }).catch(() => {}));
  }

  function guildCard(g) {
    const el = h(`<div class="card hover gcard">
      <div class="gb">${g.icon ? `<img src="${esc(g.icon)}" alt="">` : ''}</div>
      <div class="gi">${V.guildIcon(g)}</div>
      <div class="gt"><b class="ell">${esc(g.name)}</b>
        <div class="row wrap"><span>${I('users')}${num(g.members)}</span>${g.openTickets ? `<span>${I('ticket')}${g.openTickets} ouvert${g.openTickets > 1 ? 's' : ''}</span>` : ''}${g.boosts ? `<span>${I('sparkle')}${g.boosts}</span>` : ''}${g.admin ? '' : `<span style="color:var(--warn)">${I('alert')}Droits limités</span>`}</div>
        <div class="mods">${MODS.map(([k, ic]) => `<span class="${g.modules[k] ? 'on' : ''}" title="${esc(k)}">${I(ic)}</span>`).join('')}</div>
      </div></div>`);
    el.addEventListener('click', () => App.go(g.id, 'overview'));
    return el;
  }

  /* ───────── Accueil ───────── */
  P.home = {
    title: 'Accueil',
    render(root, ctx) {
      const paint = () => {
        root.innerHTML = '';
        const b = S.bot || {};
        root.appendChild(botHero(true));
        if (S.local && !b.hasToken) root.appendChild(tokenCard());
        if (b.state === 'error' && b.missing && b.missing.length) root.appendChild(intentsNote());
        const totals = S.guilds.reduce((a, g) => ({ m: a.m + g.members, t: a.t + g.openTickets }), { m: 0, t: 0 });
        const k = h(`<div class="grid g4 kpis">
          ${kpi('layers', 'Serveurs', S.guilds.length, 'rgba(139,92,246,.2)')}
          ${kpi('users', 'Membres', totals.m, 'rgba(79,139,255,.2)')}
          ${kpi('ticket', 'Tickets ouverts', totals.t, 'rgba(251,191,36,.18)')}
          ${kpi('activity', 'Latence', b.ping == null ? '—' : b.ping, 'rgba(52,211,153,.18)', b.ping == null ? '' : ' ms')}
        </div>`);
        root.appendChild(k);
        $$('.val[data-n]', k).forEach(v => V.countUp(v, v.dataset.n));
        const head = h(`<div class="row" style="margin-top:8px"><h3 style="margin:0;font-size:15px">Serveurs</h3><span class="muted small">${S.guilds.length}</span></div>`);
        root.appendChild(head);
        const grid = h('<div class="grid gauto"></div>');
        S.guilds.forEach(g => grid.appendChild(guildCard(g)));
        if (b.state === 'online') {
          const add = h(`<button class="card hover" type="button" style="display:grid;place-items:center;min-height:200px;border-style:dashed;color:var(--text2)"><div style="text-align:center"><span class="card-ic green" style="margin:0 auto 12px;width:52px;height:52px;border-radius:16px">${I('plus')}</span><b style="display:block">Ajouter un serveur</b><span class="muted small">Invite le bot là où tu veux</span></div></button>`);
          add.addEventListener('click', () => S.invite && Platform.openExternal(S.invite));
          grid.appendChild(add);
        } else if (!S.guilds.length) grid.appendChild(h(`<div class="card flat" style="grid-column:1/-1">${V.empty('layers', 'Aucun serveur pour l’instant', b.state === 'online' ? '' : 'Les serveurs apparaîtront quand le bot sera en ligne.')}</div>`));
        root.appendChild(grid);
        root.classList.add('stack');
        V.stagger(root);
      };
      paint();
      ctx.on('bot', paint);
      ctx.on('guilds', paint);
    },
  };
  function kpi(icon, label, val, glow, unit) {
    const n = typeof val === 'number';
    return `<div class="card kpi" style="--glow:${glow}"><div class="lbl">${I(icon)}${esc(label)}</div><div class="val num"${n ? ` data-n="${val}"` : ''}>${n ? '0' : esc(val)}</div>${unit ? `<div class="delta">${esc(unit.trim())}</div>` : ''}</div>`;
  }
  P.kpi = kpi;
  function intentsNote() {
    return h(`<div class="note warn"><span>${I('alert')}</span><div class="grow"><div><b>Intentions privilégiées désactivées</b></div><div>Active Presence, Server Members et Message Content dans le portail développeur (onglet Bot), puis redémarre le bot.</div></div></div>`);
  }

  /* ───────── Bot ───────── */
  P.bot = {
    title: 'Bot',
    render(root, ctx) {
      const paint = () => {
        root.innerHTML = '';
        const b = S.bot || {};
        root.appendChild(botHero(true));
        if (b.missing && b.missing.length) {
          root.appendChild(h(`<div class="note warn"><span>${I('alert')}</span><div class="grow"><div><b>Mode réduit</b> : ${esc(b.missing.join(', '))} non autorisé${b.missing.length > 1 ? 's' : ''} par Discord.</div><div>Active ${b.missing.length > 1 ? 'ces intentions' : 'cette intention'} dans le portail développeur (onglet Bot) pour profiter de tout Rempart, puis redémarre le bot.</div></div></div>`));
        }
        const grid = h('<div class="grid g2"></div>');
        grid.appendChild(presenceCard(b));
        const right = h('<div class="stack"></div>');
        const idc = h(`<div class="card"><div class="card-h"><span class="card-ic blue">${I('bot')}</span><div><h2>Application Discord</h2><div class="sub">${b.appId ? 'ID ' + esc(b.appId) : 'Hors ligne'}</div></div></div>
          <div class="stack" style="gap:10px"></div></div>`);
        const st = $('.stack', idc);
        if (S.invite) {
          const r = h(`<div class="row"><input class="input mono" readonly value="${esc(S.invite)}"><button class="btn icon" type="button" title="Copier">${I('copy')}</button><button class="btn icon" type="button" title="Ouvrir">${I('external')}</button></div>`);
          const [c, o] = $$('button', r);
          c.addEventListener('click', () => V.copy(S.invite));
          o.addEventListener('click', () => Platform.openExternal(S.invite));
          st.appendChild(h('<label class="lbl2">Lien d’invitation</label>'));
          st.appendChild(r);
        }
        const portal = h(`<button class="btn" type="button">${I('external')}Portail développeur</button>`);
        portal.addEventListener('click', () => Platform.openExternal(b.appId ? `https://discord.com/developers/applications/${b.appId}/bot` : 'https://discord.com/developers/applications'));
        st.appendChild(h('<div class="row wrap"></div>')).appendChild(portal);
        right.appendChild(idc);
        if (S.local) {
          const tk = h(`<div class="card"><div class="card-h"><span class="card-ic amber">${I('key')}</span><div><h2>Token</h2><div class="sub">${b.hasToken ? 'Enregistré et chiffré sur ce PC' : 'Aucun token'}</div></div></div>
            <div class="tokenbox"><input class="input mono" type="password" autocomplete="off" spellcheck="false" placeholder="${b.hasToken ? 'Coller un nouveau token pour le remplacer' : 'Token du bot'}"><button class="btn primary" type="button">${I('check')}Enregistrer</button></div></div>`);
          const i = $('input', tk), bt = $('.btn', tk);
          bt.addEventListener('click', () => act(bt, () => call('bot.token', { token: i.value.trim() }), 'Token enregistré, connexion…').then(() => { i.value = ''; }).catch(() => {}));
          right.appendChild(tk);
        }
        grid.appendChild(right);
        root.appendChild(grid);
        root.classList.add('stack');
        V.stagger(root);
      };
      paint();
      let last = '';
      ctx.on('bot', () => { const k = [S.bot.state, S.bot.hasToken, (S.bot.missing || []).join()].join('|'); if (k !== last) { last = k; paint(); } });
    },
  };
  function presenceCard(b) {
    const p = Object.assign({ status: 'online', type: 'watching', texts: [], interval: 30 }, b.presence || {});
    const el = h(`<div class="card"><div class="card-h"><span class="card-ic">${I('sparkle')}</span><div><h2>Statut et activité</h2><div class="sub">Visible dans la liste des membres</div></div></div>
      <div class="stack">
        <div class="field"><label>Statut</label><div data-status></div></div>
        <div class="field"><label>Type d’activité</label><select class="select" data-type>
          <option value="watching">Regarde</option><option value="playing">Joue à</option><option value="listening">Écoute</option><option value="competing">Participe à</option><option value="streaming">En direct</option><option value="custom">Statut personnalisé</option></select></div>
        <div class="field"><label>Textes (affichés à tour de rôle)</label><div data-texts></div><span class="hint">{servers} = nombre de serveurs, {members} = nombre de membres</span></div>
        <div class="field"><label>Changer toutes les</label><div class="row"><input class="input" type="number" min="15" max="3600" data-int style="max-width:120px"><span class="muted small">secondes</span></div></div>
        <div class="row" style="justify-content:flex-end"><button class="btn primary" type="button" data-save>${I('check')}Appliquer</button></div>
      </div></div>`);
    const seg = h('<div class="seg"></div>');
    [['online', 'En ligne', 'var(--ok)'], ['idle', 'Absent', 'var(--warn)'], ['dnd', 'Ne pas déranger', 'var(--bad)'], ['invisible', 'Invisible', 'var(--text3)']].forEach(([k, l, c]) => {
      const bt = h(`<button type="button" class="${p.status === k ? 'on' : ''}"><i style="width:8px;height:8px;border-radius:50%;background:${c}"></i>${l}</button>`);
      bt.addEventListener('click', () => { p.status = k; $$('button', seg).forEach(x => x.classList.remove('on')); bt.classList.add('on'); });
      seg.appendChild(bt);
    });
    $('[data-status]', el).appendChild(seg);
    $('[data-type]', el).value = p.type;
    $('[data-type]', el).addEventListener('change', e => { p.type = e.target.value; });
    $('[data-texts]', el).appendChild(V.tagsInput(p.texts, v => { p.texts = v; }, 'Ajouter un texte puis Entrée'));
    $('[data-int]', el).value = p.interval;
    $('[data-int]', el).addEventListener('input', e => { p.interval = Number(e.target.value) || 30; });
    $('[data-save]', el).addEventListener('click', e => act(e.currentTarget, () => call('bot.presence', p), 'Statut mis à jour'));
    return el;
  }

  /* ───────── Appareils ───────── */
  P.devices = {
    title: 'Appareils',
    render(root, ctx) {
      if (!S.local) { remoteDevice(root); return; }
      const paint = (info) => {
        root.innerHTML = '';
        if (!info) { root.appendChild(V.loader()); return; }
        const best = info.ips[0];
        const card = h(`<div class="card" style="padding:28px">
          <div class="row wrap" style="gap:32px;align-items:center">
            <div class="qr">${info.qr}</div>
            <div class="grow stack" style="min-width:260px">
              <div><h2 style="margin:0;font-size:22px;font-weight:800">Ajouter un téléphone</h2><p class="dim" style="margin:6px 0 0">Ouvre Rempart sur Android et scanne ce QR code, ou saisis le code.</p></div>
              <div><div class="lbl2">Code d’appairage</div><div class="row"><span class="code">${esc(info.code)}</span><button class="btn icon sm" type="button" data-renew title="Nouveau code">${I('refresh')}</button></div></div>
              <div><div class="lbl2">Adresse du PC</div><div class="row wrap" style="margin-top:6px">${info.ips.map(i => `<span class="chip mono">${esc(i.ip)}:${info.port}${i.tailscale ? ' · Tailscale' : ''}</span>`).join('') || '<span class="muted">Aucun réseau</span>'}</div></div>
              <div class="note"><span>${I('info')}</span><div class="grow">Le téléphone doit être sur le même Wi-Fi que ce PC${info.ips.some(i => i.tailscale) ? ' (ou sur ton réseau Tailscale, même à distance)' : ''}. Depuis un navigateur : <b class="mono">http://${esc(best ? best.ip : '…')}:${info.port}</b></div></div>
            </div>
          </div></div>`);
        $('[data-renew]', card).addEventListener('click', e => act(e.currentTarget, () => call('pair.renew')).then(paint).catch(() => {}));
        root.appendChild(card);
        const list = h(`<div class="card"><div class="card-h"><span class="card-ic blue">${I('phone')}</span><div><h2>Appareils appairés</h2><div class="sub">${info.devices.length} appareil${info.devices.length > 1 ? 's' : ''}</div></div></div><div class="list divided"></div></div>`);
        const l = $('.list', list);
        if (!info.devices.length) l.appendChild(h(V.empty('phone', 'Aucun appareil', 'Scanne le QR code avec Rempart sur ton téléphone.')));
        info.devices.slice().reverse().forEach(d => {
          const it = h(`<div class="item"><span class="av sq">${I(/android|redmi|xiaomi|samsung|pixel|téléphone/i.test(d.name) ? 'phone' : 'monitor')}</span><div class="tx"><b>${esc(d.name)}</b><small>${d.online ? '<span class="pulse-dot"></span> Connecté' : 'Vu ' + esc(ago(d.seen))} · ajouté le ${esc(V.date(d.created))}</small></div><div class="rt"><button class="btn ghost icon sm" type="button">${I('more')}</button></div></div>`);
          $('button', it).addEventListener('click', e => V.menu(e.currentTarget, [
            { icon: 'edit', label: 'Renommer', fn: async () => { const r = await V.ask('Renommer l’appareil', [{ k: 'name', l: 'Nom', v: d.name, max: 40 }]); if (r) act(null, () => call('device.rename', { id: d.id, name: r.name })); } },
            { icon: 'trash', label: 'Retirer l’accès', danger: true, fn: async () => { if (await confirm('Retirer cet appareil ?', `<b>${esc(d.name)}</b> ne pourra plus piloter Rempart sans être appairé de nouveau.`, 'Retirer', true)) act(null, () => call('device.remove', { id: d.id }), 'Appareil retiré'); } },
          ]));
          l.appendChild(it);
        });
        root.appendChild(list);
        root.classList.add('stack');
        V.stagger(root);
      };
      paint(S.pair);
      if (!S.pair) V.quiet(call('pair.info')).then(i => { if (i) { S.pair = i; paint(i); } });
      ctx.on('pair', paint);
    },
  };
  function remoteDevice(root) {
    const host = Link.target ? Link.target.host : '';
    const el = h(`<div class="card"><div class="card-h"><span class="card-ic">${I('monitor')}</span><div><h2>${esc((Link.info && Link.info.name) || 'PC')}</h2><div class="sub mono">${esc(host)}</div></div></div>
      <p class="dim">Ce téléphone pilote Rempart sur ce PC. Le bot tourne sur le PC : il reste en ligne même quand l’appli du téléphone est fermée.</p>
      <div class="row wrap"><button class="btn" type="button" data-sw>${I('refresh')}Changer de PC</button><button class="btn danger" type="button" data-fg>${I('logout')}Se déconnecter de ce PC</button></div></div>`);
    $('[data-sw]', el).addEventListener('click', () => { Link.close(); App.showConnect({ status: 'choose' }); });
    $('[data-fg]', el).addEventListener('click', async () => {
      if (!(await confirm('Se déconnecter ?', 'Ce téléphone devra être appairé de nouveau avec le code du PC.', 'Se déconnecter', true))) return;
      await V.quiet(call('device.forget'));
      if (Link.info) Link.forget(Link.info.id);
      Link.close();
      App.showConnect({ status: 'choose' });
    });
    root.appendChild(el);
    V.stagger(root);
  }

  /* ───────── Réglages de l'appli ───────── */
  P.settings = {
    title: 'Réglages',
    async render(root, ctx) {
      root.classList.add('stack');
      const info = S.local ? await V.quiet(call('app.info')) : null;
      const k = Platform.kind;
      const ver = h(`<div class="card"><div class="card-h"><span class="card-ic">${window.Mark(22)}</span><div><h2>Rempart ${esc(window.VIGIL_VERSION || '')}</h2><div class="sub">${k === 'windows' ? 'Application Windows' : k === 'android' ? 'Application Android' : 'Navigateur'}${S.version && S.version !== window.VIGIL_VERSION ? ' · PC en ' + esc(S.version) : ''}</div></div><div class="r" data-upd></div></div><div data-us class="muted small"></div></div>`);
      root.appendChild(ver);
      if (k !== 'web') {
        const bt = h(`<button class="btn sm" type="button">${I('refresh')}Rechercher une mise à jour</button>`);
        bt.addEventListener('click', () => Platform.check(true));
        $('[data-upd]', ver).appendChild(bt);
        const paintU = u => {
          const t = { checking: 'Recherche…', uptodate: 'Rempart est à jour.', downloading: `Téléchargement de la version ${u.version || ''} : ${u.percent || 0} %`, ready: `Version ${u.version} prête : elle s’installe à la fermeture de Rempart.`, available: `Version ${u.version} disponible.`, error: u.message || 'Mise à jour impossible.', installing: 'Installation…', permission: 'Autorise l’installation d’applications pour Rempart, puis réessaie.' }[u.status] || '';
          $('[data-us]', ver).textContent = t;
          const ub = $('[data-inst]', ver);
          if ((u.status === 'ready' || u.status === 'available') && !ub) {
            const b2 = h(`<button class="btn primary sm" type="button" data-inst>${I('download')}Installer</button>`);
            b2.addEventListener('click', () => Platform.install());
            $('[data-upd]', ver).appendChild(b2);
          }
        };
        ctx.cleanup(Platform.onUpdate(paintU));
      }
      if (S.local && info) {
        const sys = h(`<div class="card"><div class="card-h"><span class="card-ic blue">${I('monitor')}</span><div><h2>Sur ce PC</h2><div class="sub">${esc(info.hostname || '')}</div></div></div>
          <div class="toggle-row"><div class="t"><b>Démarrer avec Windows</b><small>Toujours actif : Rempart se lance en arrière-plan à l’ouverture de session et garde le bot en ligne.</small></div><span class="tag ok">${I('lock')}Toujours actif</span></div>
          <div class="toggle-row"><div class="t"><b>Rester dans la barre des tâches</b><small>Fermer la fenêtre garde Rempart et le bot actifs. Pour quitter : clic droit sur l’icône près de l’horloge.</small></div><span class="tag ok">${I('lock')}Toujours actif</span></div>
          <div class="toggle-row"><div class="t"><b>Notifications</b><small>Nouveau ticket, alertes : une notification Windows quand Rempart est en arrière-plan.</small></div><span data-n></span></div>
          <div class="toggle-row"><div class="t"><b>Données</b><small>Base, transcriptions et journal de Rempart.</small></div><div class="row"><button class="btn sm" data-o="transcripts" type="button">${I('archive')}Transcriptions</button><button class="btn sm" data-o="data" type="button">${I('external')}Dossier</button></div></div>
        </div>`);
        $('[data-n]', sys).replaceWith(V.switchEl(info.notify, v => Platform.desktop && Platform.desktop.setSetting('notify', v)));
        $$('[data-o]', sys).forEach(b => b.addEventListener('click', () => call('app.open', { what: b.dataset.o })));
        root.appendChild(sys);
        const d = await V.quiet(call('import.detect'));
        if (d && d.found) {
          const imp = h(`<div class="card"><div class="card-h"><span class="card-ic amber">${I('download')}</span><div><h2>ZelyRP Control</h2><div class="sub">Ancien bot trouvé sur ce PC</div></div><div class="r"><button class="btn sm" type="button">${I('download')}Importer</button></div></div><p class="dim small" style="margin:0">${d.guilds.length} serveur${d.guilds.length > 1 ? 's' : ''}, ${d.tickets} ticket${d.tickets > 1 ? 's' : ''}, ${d.warnings} avertissement${d.warnings > 1 ? 's' : ''}.</p></div>`);
          $('button', imp).addEventListener('click', () => importFlow(d));
          root.appendChild(imp);
        }
      }
      V.stagger(root);
    },
  };
  P.importFlow = importFlow;
  P.botHero = botHero;
})();
