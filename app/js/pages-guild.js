/* Rempart — pages d'un serveur : vue d'ensemble, membres, tickets, modération. */
(function () {
  'use strict';
  const { $, $$, esc, I, h, S, call, act, toast, num, ago, dur, date, dateTime, time, modal, confirm, ask } = V;
  const P = window.Pages = window.Pages || {};

  /* ───────── Journal : description lisible de chaque événement ───────── */
  const nm = e => esc((e.who && e.who.name) || (e.data && (e.data.tag || e.data.name)) || 'Quelqu’un');
  const by = e => e.data && (e.data.byName || e.data.by) ? ` <span class="muted">par ${esc(e.data.byName || (e.data.by && /^\d+$/.test(e.data.by) ? 'un modérateur' : e.data.by))}</span>` : '';
  const EV = {
    'member.join': ['userPlus', 'green', e => `<b>${nm(e)}</b> a rejoint le serveur`],
    'member.leave': ['userMinus', 'red', e => `<b>${nm(e)}</b> est parti`],
    'member.verify': ['shieldCheck', 'green', e => `<b>${nm(e)}</b> a accepté le règlement`],
    'member.boost': ['sparkle', 'brand', e => `<b>${nm(e)}</b> a boosté le serveur`],
    'member.nick': ['edit', '', e => `<b>${nm(e)}</b> a changé de pseudo`],
    'member.timeout': ['clock', 'amber', e => `<b>${nm(e)}</b> a été exclu temporairement`],
    'member.ban': ['ban', 'red', e => `<b>${nm(e)}</b> a été banni`],
    'member.unban': ['unlock', 'green', e => `<b>${nm(e)}</b> a été débanni`],
    'member.roleAdd': ['tag', 'brand', e => `<b>${nm(e)}</b> a reçu un rôle`],
    'member.roleRemove': ['tag', '', e => `<b>${nm(e)}</b> a perdu un rôle`],
    'member.dm': ['send', 'blue', e => `Message privé envoyé à <b>${nm(e)}</b>${by(e)}`],
    'message.delete': ['trash', '', e => `Message de <b>${nm(e)}</b> supprimé`],
    'message.sent': ['send', 'blue', () => 'Message envoyé par Rempart'],
    'schedule.sent': ['calendar', 'blue', () => 'Message programmé envoyé'],
    'ticket.open': ['ticket', 'brand', e => `<b>${nm(e)}</b> a ouvert le ticket <b>#${esc(String((e.data && e.data.number) || '').padStart(4, '0'))}</b>`],
    'ticket.claim': ['hand', 'blue', e => `Ticket pris en charge par <b>${nm(e)}</b>`],
    'ticket.close': ['lock', '', e => `Ticket fermé${e.who ? ` par <b>${nm(e)}</b>` : ''}`],
    'ticket.reopen': ['unlock', 'green', () => 'Ticket rouvert'],
    'ticket.delete': ['trash', 'red', () => 'Ticket supprimé'],
    'ticket.rating': ['star', 'amber', e => `<b>${nm(e)}</b> a noté son ticket ${'★'.repeat((e.data && e.data.rating) || 0)}`],
    'ticket.panel': ['ticket', 'brand', () => 'Panneau de tickets publié'],
    'mod.warn': ['alert', 'amber', e => `<b>${nm(e)}</b> a reçu un avertissement${by(e)}`],
    'mod.timeout': ['clock', 'amber', e => `<b>${nm(e)}</b> exclu ${e.data && e.data.duration ? esc(dur(e.data.duration)) : ''}${by(e)}`],
    'mod.untimeout': ['clock', 'green', e => `Fin d’exclusion pour <b>${nm(e)}</b>${by(e)}`],
    'mod.kick': ['logout', 'red', e => `<b>${nm(e)}</b> a été expulsé${by(e)}`],
    'mod.ban': ['ban', 'red', e => `<b>${nm(e)}</b> a été banni${by(e)}`],
    'mod.softban': ['ban', 'red', e => `<b>${nm(e)}</b> expulsé et messages nettoyés${by(e)}`],
    'mod.unban': ['unlock', 'green', e => `<b>${nm(e)}</b> a été débanni${by(e)}`],
    'mod.pardon': ['check', 'green', e => `Avertissements de <b>${nm(e)}</b> effacés${by(e)}`],
    'mod.purge': ['trash', 'amber', e => `${num(e.data && e.data.count)} messages supprimés`],
    'mod.lock': ['lock', 'amber', () => 'Salon verrouillé'],
    'mod.unlock': ['unlock', 'green', () => 'Salon déverrouillé'],
    'mod.lockdown': ['shield', 'red', e => `<b>Confinement</b> du serveur (${num(e.data && e.data.channels)} salons)`],
    'mod.lockdownEnd': ['shield', 'green', () => 'Fin du confinement'],
    'automod': ['zap', 'amber', e => `AutoMod : message de <b>${nm(e)}</b> bloqué${e.data && e.data.reason ? ` <span class="muted">(${esc(e.data.reason)})</span>` : ''}`],
    'level.up': ['trophy', 'brand', e => `<b>${nm(e)}</b> passe niveau <b>${esc(e.data && e.data.level)}</b>`],
    'giveaway.start': ['gift', 'brand', e => `Giveaway lancé : <b>${esc(e.data && e.data.prize)}</b>`],
    'giveaway.end': ['gift', 'green', e => `Giveaway terminé : <b>${esc(e.data && e.data.prize)}</b>`],
    'giveaway.reroll': ['refresh', 'brand', () => 'Nouveau tirage de giveaway'],
    'suggestion.new': ['bulb', 'brand', e => `Nouvelle suggestion de <b>${nm(e)}</b>`],
    'suggestion.status': ['bulb', '', () => 'Suggestion traitée'],
    'poll.new': ['poll', 'blue', () => 'Nouveau sondage'],
    'fivem.up': ['game', 'green', () => 'Serveur FiveM en ligne'],
    'fivem.down': ['game', 'red', () => 'Serveur FiveM hors ligne'],
    'command': ['slash', '', e => `<b>${nm(e)}</b> a utilisé <span class="mono">/${esc(e.data && e.data.name)}</span>`],
    'bot.join': ['bot', 'brand', () => 'Rempart a rejoint le serveur'],
  };
  function evEl(e, fresh) {
    const d = EV[e.kind] || ['activity', '', () => esc(e.kind)];
    return h(`<div class="ev${fresh ? ' new' : ''}"><span class="ic ${d[1]}">${I(d[0])}</span><div class="tx">${d[2](e)}<small>${esc(ago(e.created_at))}</small></div></div>`);
  }
  P.evEl = evEl;
  P.EV = EV;

  const MODS = [
    ['tickets', 'ticket', 'Tickets', 'tickets'], ['welcome', 'smile', 'Accueil', 'welcome'], ['verification', 'shieldCheck', 'Vérification', 'welcome'],
    ['autorole', 'tag', 'Rôle auto', 'welcome'], ['automod', 'zap', 'AutoMod', 'automod'], ['logs', 'list', 'Journaux', 'logs'],
    ['levels', 'trophy', 'Niveaux', 'levels'], ['suggestions', 'bulb', 'Suggestions', 'community'], ['counters', 'gauge', 'Compteurs', 'counters'], ['fivem', 'game', 'FiveM', 'counters'],
  ];

  /* ───────── Vue d'ensemble ───────── */
  P.overview = {
    title: 'Vue d’ensemble',
    async render(root, ctx) {
      root.appendChild(V.loader());
      const o = await call('guild.overview', { g: ctx.g });
      const g = o.card;
      root.innerHTML = '';
      root.classList.add('stack');
      const hero = h(`<div class="hero">${g.banner || g.icon ? `<div class="hb" style="background-image:url('${esc(g.banner || g.icon)}')"></div>` : ''}<div class="hero-in">
        <div class="big-av">${g.icon ? `<img src="${esc(g.icon)}" alt="">` : `<div class="ph">${esc(V.initials(g.name))}</div>`}</div>
        <div style="min-width:0"><h2 class="ell">${esc(g.name)}</h2><p>Créé le ${esc(date(o.created))} · Rempart présent depuis ${esc(dur(Date.now() - g.joined))}${g.tier ? ` · Niveau de boost ${g.tier}` : ''}</p>
        <div class="row wrap" style="margin-top:12px;gap:8px"><span class="tag">${I('hash')}${num(o.channels)} salons</span><span class="tag">${I('tag')}${num(o.roles)} rôles</span>${g.boosts ? `<span class="tag brand">${I('sparkle')}${g.boosts} boosts</span>` : ''}${g.admin ? `<span class="tag ok">${I('crown')}Administrateur</span>` : ''}</div></div>
        <div class="ha"></div></div></div>`);
      const lock = h(`<button class="btn" type="button">${I('shield')}Confinement</button>`);
      lock.addEventListener('click', () => lockdown(ctx.g));
      $('.ha', hero).appendChild(lock);
      root.appendChild(hero);
      if (o.missing.length) root.appendChild(h(`<div class="note warn"><span>${I('alert')}</span><div class="grow"><div><b>Permissions manquantes</b> : ${o.missing.map(p => esc(PERM[p] || p)).join(', ')}.</div><div>Donne le rôle de Rempart plus haut dans la liste des rôles, ou la permission Administrateur, pour que tout fonctionne.</div></div></div>`));
      const st = o.stats;
      const sum = k => st.reduce((a, d) => a + d[k], 0);
      const k = h(`<div class="grid g4">
        ${kpiS('users', 'Membres', g.members, 'rgba(79,139,255,.2)', `<b>+${sum('joins')}</b> / ${sum('leaves')} départs sur 30 j`, st.map(d => d.joins), '#4F8BFF')}
        ${kpiS('activity', 'En ligne', o.online, 'rgba(52,211,153,.18)', `${num(o.voice)} en vocal`, null)}
        ${kpiS('message', 'Messages', sum('messages'), 'rgba(139,92,246,.2)', 'sur 30 jours', st.map(d => d.messages), '#A78BFA')}
        ${kpiS('ticket', 'Tickets ouverts', o.tickets.open + o.tickets.claimed, 'rgba(251,191,36,.18)', `${num(o.tickets.total)} au total${o.tickets.rating ? ` · ${o.tickets.rating}★` : ''}`, st.map(d => d.tickets), '#FBBF24')}
      </div>`);
      root.appendChild(k);
      $$('.val[data-n]', k).forEach(v => V.countUp(v, v.dataset.n));
      const grid = h('<div class="grid g2" style="grid-template-columns:minmax(0,1.6fr) minmax(0,1fr)"></div>');
      const chartCard = h(`<div class="card"><div class="card-h"><span class="card-ic blue">${I('activity')}</span><div class="grow"><h2>Activité</h2><div class="sub">30 derniers jours</div></div><div class="legend"><span><i style="background:#8B5CF6"></i>Arrivées</span><span><i style="background:#F87171"></i>Départs</span></div></div></div>`);
      const labels = st.map(d => d.day.slice(8, 10) + '/' + d.day.slice(5, 7));
      chartCard.appendChild(V.areaChart([{ name: 'Arrivées', color: '#8B5CF6', data: st.map(d => d.joins) }, { name: 'Départs', color: '#F87171', data: st.map(d => d.leaves) }], labels, { h: 220, full: st.map(d => new Date(d.day).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })) }));
      const msgs = h(`<div style="margin-top:18px"><div class="row" style="margin-bottom:10px"><span class="lbl2" style="margin:0">Messages par jour</span><span class="muted small" style="margin-left:auto">max ${num(Math.max(0, ...st.map(d => d.messages)))}</span></div><div class="bars"></div></div>`);
      const mx = Math.max(1, ...st.map(d => d.messages));
      st.forEach((d, i) => { const b = h(`<span title="${esc(labels[i])} : ${num(d.messages)}"></span>`); b.style.height = Math.max(3, d.messages / mx * 100) + '%'; b.style.setProperty('--i', i); $('.bars', msgs).appendChild(b); });
      chartCard.appendChild(msgs);
      grid.appendChild(chartCard);
      const feedCard = h(`<div class="card" style="display:flex;flex-direction:column;max-height:520px"><div class="card-h"><span class="card-ic">${I('list')}</span><div class="grow"><h2>En direct</h2><div class="sub"><span class="pulse-dot"></span> Événements du serveur</div></div><button class="btn ghost sm" type="button">Tout voir${I('chevron')}</button></div><div class="feed" style="overflow-y:auto;margin:0 -4px"></div></div>`);
      $('.card-h .btn', feedCard).addEventListener('click', () => App.go(ctx.g, 'logs'));
      const feed = $('.feed', feedCard);
      if (!o.events.length) feed.appendChild(h(V.empty('activity', 'Rien pour l’instant', 'Les arrivées, tickets et sanctions s’afficheront ici en direct.')));
      o.events.forEach(e => feed.appendChild(evEl(e)));
      grid.appendChild(feedCard);
      root.appendChild(grid);
      ctx.on('event', m => { if (m.g !== ctx.g) return; const em = $('.empty', feed); if (em) em.remove(); feed.prepend(evEl(m.e, true)); while (feed.children.length > 60) feed.lastElementChild.remove(); });
      const mods = h(`<div class="card"><div class="card-h"><span class="card-ic green">${I('grid')}</span><div><h2>Modules</h2><div class="sub">${Object.values(o.modules).filter(Boolean).length} actifs sur ${MODS.length}</div></div></div><div class="modgrid"></div></div>`);
      MODS.forEach(([key, ic, label, page]) => {
        const on = o.modules[key];
        const b = h(`<button type="button" class="mod${on ? ' on' : ''}"><span class="mic">${I(ic)}</span><span><b>${esc(label)}</b><small>${on ? 'Actif' : 'Désactivé'}</small></span></button>`);
        b.addEventListener('click', () => App.go(ctx.g, page));
        $('.modgrid', mods).appendChild(b);
      });
      root.appendChild(mods);
      const ts = o.tickets;
      const sm = h(`<div class="grid g3">
        <div class="card kpi" style="--glow:rgba(248,113,113,.16)"><div class="lbl">${I('shield')}Sanctions (7 j)</div><div class="val num" data-n="${o.sanctions7}">0</div></div>
        <div class="card kpi"><div class="lbl">${I('clock')}Temps moyen d’un ticket</div><div class="val">${ts.avgClose ? esc(dur(ts.avgClose)) : '—'}</div></div>
        <div class="card kpi" style="--glow:rgba(252,211,77,.16)"><div class="lbl">${I('star')}Satisfaction</div><div class="val">${ts.rating ? esc(String(ts.rating).replace('.', ',')) + '<span class="muted" style="font-size:16px"> / 5</span>' : '—'}</div></div>
      </div>`);
      root.appendChild(sm);
      $$('.val[data-n]', sm).forEach(v => V.countUp(v, v.dataset.n));
      V.stagger(root);
    },
  };
  const PERM = { ManageChannels: 'Gérer les salons', ManageRoles: 'Gérer les rôles', ModerateMembers: 'Exclure temporairement', KickMembers: 'Expulser', BanMembers: 'Bannir', ManageMessages: 'Gérer les messages', ViewAuditLog: 'Voir les logs', ManageNicknames: 'Gérer les pseudos' };
  function kpiS(icon, label, val, glow, delta, data, color) {
    return `<div class="card kpi" style="--glow:${glow}"><div class="lbl">${I(icon)}${esc(label)}</div><div class="val num" data-n="${Number(val) || 0}">0</div><div class="delta">${delta}</div>${data && data.some(Boolean) ? V.spark(data, color) : ''}</div>`;
  }
  async function lockdown(g) {
    const r = await ask('Confinement du serveur', [{ k: 'on', l: 'Action', t: 'select', v: '1', opts: [['1', 'Verrouiller tous les salons texte'], ['0', 'Lever le confinement']] }], 'Appliquer', { icon: 'shield', danger: true, text: 'Utile en cas de raid : plus personne (hors staff) ne peut écrire jusqu’à la levée.' });
    if (r) act(null, () => call('guild.lockdown', { g, on: r.on === '1' }, 60000), r.on === '1' ? 'Serveur confiné' : 'Confinement levé');
  }

  /* ───────── Membres ───────── */
  P.members = {
    title: 'Membres',
    async render(root, ctx) {
      const m = await V.meta();
      const q = { q: '', filter: 'all', role: '', sort: 'joined', offset: 0, limit: 60 };
      root.classList.add('stack');
      const bar = h(`<div class="row wrap mbar" style="gap:10px">
        <div class="input-ic grow" style="min-width:220px">${I('search')}<input class="input" placeholder="Rechercher un membre (nom, pseudo, identifiant)"></div>
        <div data-role></div>
        <select class="select" style="width:auto" data-sort><option value="joined">Arrivés récemment</option><option value="old">Plus anciens</option><option value="name">Nom</option></select>
      </div>`);
      const seg = h('<div class="seg scroll-m"></div>');
      [['all', 'Tous'], ['humans', 'Humains'], ['online', 'En ligne'], ['new', 'Nouveaux'], ['timeout', 'Exclus'], ['boost', 'Boosters'], ['bots', 'Bots']].forEach(([k, l]) => {
        const b = h(`<button type="button" class="${k === 'all' ? 'on' : ''}">${l}</button>`);
        b.addEventListener('click', () => { $$('button', seg).forEach(x => x.classList.remove('on')); b.classList.add('on'); q.filter = k; load(true); });
        seg.appendChild(b);
      });
      const roleBtn = V.pickOne(m, 'role', '', v => { q.role = v; load(true); }, { none: 'Tous les rôles' });
      roleBtn.classList.add('mrole');
      $('[data-role]', bar).appendChild(roleBtn);
      root.appendChild(bar);
      root.appendChild(seg);
      const card = h(`<div class="card" style="padding:8px"><div class="row" style="padding:8px 12px 4px"><span class="muted small" data-count></span></div><div class="list" data-list></div><div class="row" style="justify-content:center;padding:10px" data-more hidden><button class="btn sm" type="button">Afficher plus</button></div></div>`);
      root.appendChild(card);
      const list = $('[data-list]', card);
      const search = $('input', bar);
      search.addEventListener('input', V.debounce(() => { q.q = search.value; load(true); }, 280));
      $('[data-sort]', bar).addEventListener('change', e => { q.sort = e.target.value; load(true); });
      $('[data-more] button', card).addEventListener('click', e => { q.offset += q.limit; load(false, e.currentTarget); });
      let ticket = 0;
      async function load(reset, btn) {
        const my = ++ticket;
        if (reset) { q.offset = 0; list.innerHTML = ''; list.appendChild(skel()); }
        const r = await (btn ? act(btn, () => call('members.list', Object.assign({ g: ctx.g }, q))) : call('members.list', Object.assign({ g: ctx.g }, q)).catch(e => { toast(e.message, 'error'); return null; }));
        if (my !== ticket || !r) return;
        if (reset) list.innerHTML = '';
        $('[data-count]', card).textContent = `${num(r.total)} membre${r.total > 1 ? 's' : ''}${r.total !== r.all ? ' sur ' + num(r.all) : ''}`;
        if (!r.items.length && reset) list.appendChild(h(V.empty('users', 'Aucun membre', 'Essaie une autre recherche.')));
        r.items.forEach((x, i) => list.appendChild(row(x, m, i)));
        $('[data-more]', card).hidden = q.offset + q.limit >= r.total;
      }
      function row(x, m, i) {
        const top = x.roles.slice(0, 3).map(id => V.chipRole(m, id)).join('');
        const el = h(`<div class="item click" style="animation:rise .4s var(--ease) both;animation-delay:${Math.min(i, 20) * 18}ms">
          <span style="position:relative;flex:none">${V.avatar(x.avatar, x.name)}<span class="sdot ${x.status === 'online' ? 'online' : x.status === 'idle' ? 'connecting' : x.status === 'dnd' ? 'error' : ''}" style="${x.status === 'offline' ? 'display:none' : ''}"></span></span>
          <div class="tx"><b style="${x.color ? `color:${esc(x.color)}` : ''}">${esc(x.name)}${x.bot ? ' <span class="tag brand" style="height:18px;font-size:10px">BOT</span>' : ''}</b><small>@${esc(x.user)} · arrivé ${esc(ago(x.joined))}</small></div>
          <div class="chips hide-m" style="flex-wrap:nowrap;max-width:44%;overflow:hidden">${top}</div>
          <div class="rt">${x.timeout ? `<span class="tag warn">${I('clock')}Exclu</span>` : ''}${x.boost ? `<span class="tag brand">${I('sparkle')}</span>` : ''}${I('chevron')}</div></div>`);
        el.addEventListener('click', () => profile(ctx.g, x.id, () => load(true)));
        return el;
      }
      load(true);
    },
  };
  function skel() { return h(`<div class="stack" style="padding:8px">${'<div class="row"><span class="skel" style="width:38px;height:38px;border-radius:50%"></span><div class="grow"><span class="skel" style="width:40%;height:12px;display:block"></span><span class="skel" style="width:24%;height:10px;display:block;margin-top:8px"></span></div></div>'.repeat(6)}</div>`); }

  /* Fiche d'un membre (panneau latéral) */
  async function profile(g, id, onChange) {
    const d = V.drawer('<div class="loader"><i></i></div>');
    let p;
    try { p = await call('member.get', { g, id }); } catch (e) { d.close(); toast(e.message, 'error'); return; }
    const m = await V.meta();
    const paint = () => {
      const mb = p.member, u = p.user, L = p.level;
      d.body.innerHTML = '';
      const el = h(`<div>
        <div class="prof-b">${u.banner ? `<img src="${esc(u.banner)}" alt="">` : ''}<button class="btn icon sm prof-x" type="button">${I('x')}</button></div>
        <div class="prof-av"><img src="${esc(u.avatar)}" alt="">${mb && mb.status !== 'offline' ? `<span class="sdot ${mb.status === 'online' ? 'online' : mb.status === 'idle' ? 'connecting' : 'error'}"></span>` : ''}</div>
        <div style="padding:10px 22px 26px" class="stack">
          <div><h2 style="margin:0;font-size:21px;font-weight:800">${esc(mb ? mb.name : u.name)}</h2><div class="muted">@${esc(u.user)} · <span class="mono small">${esc(u.id)}</span></div>
          <div class="row wrap" style="margin-top:10px;gap:6px">${p.banned ? `<span class="tag bad">${I('ban')}Banni</span>` : ''}${!mb && !p.banned ? '<span class="tag">Hors du serveur</span>' : ''}${mb && mb.timeout ? `<span class="tag warn">${I('clock')}Exclu jusqu’à ${esc(time(mb.timeout))}</span>` : ''}${p.warns ? `<span class="tag warn">${I('alert')}${p.warns} avertissement${p.warns > 1 ? 's' : ''}</span>` : ''}${u.bot ? '<span class="tag brand">BOT</span>' : ''}${mb && mb.boost ? `<span class="tag brand">${I('sparkle')}Booster</span>` : ''}</div></div>
          <div class="facts">
            <div class="fact"><small>Arrivé</small><b>${mb ? esc(date(mb.joined)) : '—'}</b></div>
            <div class="fact"><small>Compte créé</small><b>${esc(date(u.created))}</b></div>
            <div class="fact"><small>Niveau</small><b>${L.level} <span class="muted small">· #${L.rank}</span></b></div>
          </div>
          <div><div class="row small" style="margin-bottom:6px"><span class="muted">${num(L.xp)} XP · ${num(L.messages)} messages</span><span class="muted" style="margin-left:auto">${num(L.into)} / ${num(L.need)}</span></div><div class="meter"><i style="width:${Math.min(100, L.into / Math.max(1, L.need) * 100)}%"></i></div></div>
          <div class="actgrid" data-acts></div>
          ${mb ? `<div><div class="row" style="margin-bottom:8px"><span class="lbl2" style="margin:0">Rôles</span></div><div data-roles></div></div>` : ''}
          <div class="tabs" style="margin:6px 0 0" data-tabs></div><div data-tab></div>
        </div></div>`);
      $('.prof-x', el).addEventListener('click', () => d.close());
      const acts = $('[data-acts]', el);
      const A = (ic, label, fn, cls, ok) => { if (ok === false) return; const b = h(`<button class="actbtn ${cls || ''}" type="button">${I(ic)}${esc(label)}</button>`); b.addEventListener('click', fn); acts.appendChild(b); };
      const run = async (a, okMsg) => { try { await call('member.action', Object.assign({ g, id }, a), 30000); toast(okMsg); await reload(); } catch (e) { toast(e.message, 'error'); } };
      A('alert', 'Avertir', async () => { const r = await ask('Avertir ' + (mb ? mb.name : u.name), [{ k: 'reason', l: 'Raison', t: 'textarea', ph: 'Visible par le membre' }], 'Avertir', { icon: 'alert' }); if (r) run({ action: 'warn', reason: r.reason }, 'Avertissement donné'); }, 'amber', !!mb);
      if (mb && mb.timeout) A('clock', 'Lever l’exclusion', () => run({ action: 'untimeout' }, 'Exclusion levée'), '', p.moderatable);
      else A('clock', 'Exclure', async () => { const r = await ask('Exclure temporairement', [{ k: 'minutes', l: 'Durée', t: 'select', v: '60', opts: [['5', '5 minutes'], ['10', '10 minutes'], ['30', '30 minutes'], ['60', '1 heure'], ['360', '6 heures'], ['1440', '1 jour'], ['10080', '1 semaine'], ['40320', '28 jours']] }, { k: 'reason', l: 'Raison', t: 'textarea' }], 'Exclure', { icon: 'clock' }); if (r) run({ action: 'timeout', minutes: Number(r.minutes), reason: r.reason }, 'Membre exclu'); }, 'amber', p.moderatable);
      A('logout', 'Expulser', async () => { const r = await ask('Expulser ' + (mb ? mb.name : u.name), [{ k: 'reason', l: 'Raison', t: 'textarea' }], 'Expulser', { icon: 'logout', danger: true }); if (r) run({ action: 'kick', reason: r.reason }, 'Membre expulsé'); }, 'red', p.kickable);
      if (p.banned) A('unlock', 'Débannir', () => run({ action: 'unban' }, 'Membre débanni'));
      else A('ban', 'Bannir', async () => { const r = await ask('Bannir ' + (mb ? mb.name : u.name), [{ k: 'minutes', l: 'Durée', t: 'select', v: '0', opts: [['0', 'Définitif'], ['60', '1 heure'], ['1440', '1 jour'], ['10080', '1 semaine'], ['43200', '30 jours']] }, { k: 'days', l: 'Supprimer ses messages', t: 'select', v: '0', opts: [['0', 'Non'], ['1', 'Dernières 24 h'], ['7', '7 derniers jours']] }, { k: 'reason', l: 'Raison', t: 'textarea' }], 'Bannir', { icon: 'ban', danger: true }); if (r) run({ action: 'ban', minutes: Number(r.minutes) || 0, days: Number(r.days), reason: r.reason }, 'Membre banni'); }, 'red', p.bannable);
      A('send', 'Message privé', async () => { const r = await ask('Message privé', [{ k: 'text', l: 'Message', t: 'textarea', req: true, ph: 'Envoyé par Rempart au nom de l’équipe' }], 'Envoyer', { icon: 'send' }); if (r) run({ action: 'dm', text: r.text }, 'Message envoyé'); }, '', !u.bot);
      A('edit', 'Pseudo', async () => { const r = await ask('Changer le pseudo', [{ k: 'nick', l: 'Pseudo sur le serveur', v: mb.name === u.name ? '' : mb.name, max: 32, ph: 'Vide = pseudo d’origine' }], 'Valider', { icon: 'edit' }); if (r) run({ action: 'nick', nick: r.nick }, 'Pseudo modifié'); }, '', !!(mb && p.manageable));
      A('trophy', 'XP', async () => { const r = await ask('Modifier l’XP', [{ k: 'xp', l: 'XP total', t: 'number', v: L.xp, min: 0 }], 'Valider', { icon: 'trophy' }); if (r) run({ action: 'xp', xp: r.xp }, 'XP mis à jour'); });
      A('check', 'Pardonner', () => run({ action: 'clearwarns' }, 'Avertissements effacés'), '', p.warns > 0);
      A('copy', 'Copier l’ID', () => V.copy(u.id));
      if (mb) {
        const rw = $('[data-roles]', el);
        rw.appendChild(V.pickMany(m, 'role', mb.roles, async v => {
          const add = v.filter(x => !mb.roles.includes(x)), rem = mb.roles.filter(x => !v.includes(x));
          try {
            for (const r of add) await call('member.action', { g, id, action: 'role', role: r, on: true });
            for (const r of rem) await call('member.action', { g, id, action: 'role', role: r, on: false });
            mb.roles = v; toast('Rôles mis à jour');
          } catch (e) { toast(e.message, 'error'); reload(); }
        }, { assignable: true, add: 'Rôle' }));
      }
      const tabs = $('[data-tabs]', el), tab = $('[data-tab]', el);
      const T = [['s', `Sanctions <span class="n">${p.sanctions.length}</span>`], ['n', `Notes <span class="n">${p.notes.length}</span>`], ['t', `Tickets <span class="n">${p.tickets.length}</span>`]];
      const show = k => {
        $$('button', tabs).forEach(b => b.classList.toggle('on', b.dataset.k === k));
        tab.innerHTML = '';
        if (k === 's') {
          if (!p.sanctions.length) tab.appendChild(h(V.empty('shieldCheck', 'Casier vierge')));
          p.sanctions.forEach(s => tab.appendChild(sanctionRow(s, g, reload)));
        } else if (k === 'n') {
          const f = h(`<div class="composer" style="margin-bottom:10px"><textarea rows="1" placeholder="Note interne (visible uniquement par l’équipe)"></textarea><button class="btn primary icon sm" type="button">${I('plus')}</button></div>`);
          const ta = $('textarea', f);
          $('button', f).addEventListener('click', async e => { if (!ta.value.trim()) return; p.notes = await act(e.currentTarget, () => call('note.add', { g, id, text: ta.value })); show('n'); });
          tab.appendChild(f);
          p.notes.forEach(n => {
            const it = h(`<div class="item" style="align-items:flex-start;padding:10px 4px"><span class="av sq" style="width:32px;height:32px">${I('note')}</span><div class="tx"><div style="white-space:pre-wrap">${esc(n.text)}</div><small>${esc(n.author || 'Équipe')} · ${esc(ago(n.created_at))}</small></div><button class="btn ghost icon xs" type="button">${I('trash')}</button></div>`);
            $('button', it).addEventListener('click', async () => { p.notes = await call('note.del', { g, id, note: n.id }); show('n'); });
            tab.appendChild(it);
          });
        } else {
          if (!p.tickets.length) tab.appendChild(h(V.empty('ticket', 'Aucun ticket')));
          p.tickets.forEach(t => {
            const it = h(`<div class="item click"><span class="av sq">${I('ticket')}</span><div class="tx"><b>#${String(t.number).padStart(4, '0')} · ${esc(t.subject || t.type || 'Ticket')}</b><small>${esc(dateTime(t.created_at))}</small></div><div class="rt">${statusTag(t.status)}</div></div>`);
            it.addEventListener('click', () => { d.close(); App.go(g, 'tickets', { ticket: t.id }); });
            tab.appendChild(it);
          });
        }
      };
      T.forEach(([k, l]) => { const b = h(`<button type="button" data-k="${k}">${l}</button>`); b.addEventListener('click', () => show(k)); tabs.appendChild(b); });
      show('s');
      d.body.appendChild(el);
    };
    async function reload() { try { p = await call('member.get', { g, id }); paint(); if (onChange) onChange(); } catch (e) { toast(e.message, 'error'); } }
    paint();
  }
  P.profile = profile;
  const SK = { warn: ['alert', 'warn', 'Avertissement'], timeout: ['clock', 'warn', 'Exclusion'], untimeout: ['clock', 'ok', 'Fin d’exclusion'], kick: ['logout', 'bad', 'Expulsion'], ban: ['ban', 'bad', 'Bannissement'], softban: ['ban', 'bad', 'Softban'], unban: ['unlock', 'ok', 'Débannissement'] };
  function sanctionRow(s, g, after, withUser) {
    const k = SK[s.kind] || ['shield', '', s.kind];
    const it = h(`<div class="item" style="align-items:flex-start;padding:11px 4px${s.active ? '' : ';opacity:.55'}">
      ${withUser ? `<span style="cursor:pointer" data-u>${V.avatar(s.user && s.user.avatar, (s.user && s.user.name) || s.user_tag)}</span>` : `<span class="av sq" style="width:34px;height:34px">${I(k[0])}</span>`}
      <div class="tx">${withUser ? `<b style="cursor:pointer" data-u>${esc((s.user && s.user.name) || s.user_tag || s.user_id)}</b>` : ''}<div class="row wrap" style="gap:6px"><span class="tag ${k[1]}">${esc(k[2])}</span>${s.duration ? `<span class="tag">${esc(dur(s.duration))}</span>` : ''}${s.active ? '' : '<span class="tag">Retiré</span>'}</div>
      <div style="margin-top:5px;white-space:pre-wrap;color:var(--text2)">${esc(s.reason || 'Aucune raison')}</div><small>${esc(dateTime(s.created_at))}${s.mod && s.mod.name ? ' · par ' + esc(s.mod.name) : ''}</small></div>
      ${s.active && s.kind === 'warn' ? `<button class="btn ghost xs" type="button">Retirer</button>` : ''}</div>`);
    const b = $('button', it);
    if (b) b.addEventListener('click', async () => { await act(b, () => call('sanction.revoke', { g, id: s.id }), 'Avertissement retiré'); after && after(); });
    $$('[data-u]', it).forEach(x => x.addEventListener('click', () => profile(g, s.user_id)));
    return it;
  }
  function statusTag(st) { return { open: '<span class="tag ok">Ouvert</span>', claimed: '<span class="tag blue">Pris en charge</span>', closed: '<span class="tag">Fermé</span>', deleted: '<span class="tag">Supprimé</span>' }[st] || ''; }
  P.statusTag = statusTag;

  /* ───────── Tickets ───────── */
  const PRIO = { low: ['Basse', 'prio-low'], normal: ['Normale', ''], high: ['Haute', 'prio-high'], urgent: ['Urgente', 'prio-urgent'] };
  P.tickets = {
    title: 'Tickets',
    full: true,
    async render(root, ctx) {
      const tabsEl = h(`<div class="tabs" style="padding:0 22px;margin:0"><button type="button" data-v="conv" class="on">${I('inbox')}Conversations</button><button type="button" data-v="cfg">${I('sliders')}Réglages</button><button type="button" data-v="types">${I('layers')}Types et panneau</button></div>`);
      root.appendChild(tabsEl);
      const body = h('<div></div>');
      root.appendChild(body);
      const go = v => {
        $$('button', tabsEl).forEach(b => b.classList.toggle('on', b.dataset.v === v));
        V.clearForm();
        body.innerHTML = '';
        root.classList.toggle('full', v === 'conv');
        body.className = v === 'conv' ? 'fill' : 'page';
        if (v === 'conv') conversations(body, ctx);
        else if (v === 'cfg') ticketSettings(body);
        else ticketTypes(body, ctx);
      };
      $$('button', tabsEl).forEach(b => b.addEventListener('click', () => { if (V.activeForm && V.activeForm.dirty()) { V.activeForm.shake(); return; } go(b.dataset.v); }));
      go(ctx.params && ctx.params.view || 'conv');
    },
  };
  function conversations(root, ctx) {
    const g = ctx.g;
    const el = h(`<div class="tk">
      <div class="tk-list"><div class="tl-h"><div class="seg" style="width:100%"><button type="button" class="on" data-s="open" style="flex:1">Ouverts <span class="n" data-no></span></button><button type="button" data-s="closed" style="flex:1">Fermés</button></div><div class="input-ic">${I('search')}<input class="input sm" placeholder="Rechercher"></div></div><div class="tl-b"></div></div>
      <div class="tk-conv">${V.empty('inbox', 'Choisis un ticket', '')}</div></div>`);
    root.appendChild(el);
    const lb = $('.tl-b', el), conv = $('.tk-conv', el), search = $('.tl-h input', el);
    let status = 'open', list = [], sel = null;
    const unread = S.unread[g] = S.unread[g] || new Set();
    $$('[data-s]', el).forEach(b => b.addEventListener('click', () => { $$('[data-s]', el).forEach(x => x.classList.remove('on')); b.classList.add('on'); status = b.dataset.s; load(); }));
    search.addEventListener('input', () => paintList());
    async function load() {
      lb.innerHTML = ''; lb.appendChild(V.loader());
      try { list = await call('tickets.list', { g, status }); } catch (e) { lb.innerHTML = ''; toast(e.message, 'error'); return; }
      if (status === 'open') $('[data-no]', el).textContent = list.length || '';
      paintList();
      const want = ctx.params && ctx.params.ticket;
      if (want) { ctx.params.ticket = null; const t = list.find(x => x.id === want); if (t) open(t); else { status = 'closed'; $$('[data-s]', el).forEach(x => x.classList.toggle('on', x.dataset.s === 'closed')); list = await call('tickets.list', { g, status }); paintList(); const t2 = list.find(x => x.id === want); if (t2) open(t2); } }
    }
    function paintList() {
      const q = search.value.toLowerCase().trim();
      const items = list.filter(t => !q || [t.type, t.subject, t.user && t.user.name, String(t.number)].some(s => String(s || '').toLowerCase().includes(q)));
      lb.innerHTML = '';
      if (!items.length) { lb.appendChild(h(V.empty('ticket', status === 'open' ? 'Aucun ticket ouvert' : 'Aucun ticket fermé', status === 'open' ? 'Tout est traité.' : ''))); return; }
      items.forEach((t, i) => {
        const pr = PRIO[t.priority] || PRIO.normal;
        const it = h(`<div class="tki${sel && sel.id === t.id ? ' sel' : ''}${unread.has(t.channel_id) ? ' unread' : ''}" style="animation:rise .35s var(--ease) both;animation-delay:${Math.min(i, 15) * 20}ms">
          ${t.user && t.user.avatar ? `<img class="av" src="${esc(t.user.avatar)}" alt="">` : `<span class="av" style="display:grid;place-items:center">${I('user')}</span>`}
          <div class="tx"><div class="l1"><b>${esc((t.user && t.user.name) || 'Membre parti')}</b><time>${esc(ago(t.last_activity || t.created_at))}</time></div>
          <small>#${String(t.number).padStart(4, '0')} · ${esc(t.subject || t.type || 'Ticket')}</small>
          <div class="tags">${statusTag(t.status)}${t.priority !== 'normal' ? `<span class="tag ${pr[1]}">${I('alert')}${pr[0]}</span>` : ''}${t.claimer && t.claimer.name ? `<span class="tag">${I('hand')}${esc(t.claimer.name)}</span>` : ''}</div></div></div>`);
        it.addEventListener('click', () => open(t));
        lb.appendChild(it);
      });
    }
    async function open(t) {
      sel = t; unread.delete(t.channel_id); App.badges(); paintList();
      el.classList.add('conv-open');
      conv.innerHTML = '';
      const pr = PRIO[t.priority] || PRIO.normal;
      const head = h(`<div class="tc-h"><button class="btn ghost icon sm show-m" type="button" data-back>${I('back')}</button>
        ${V.avatar(t.user && t.user.avatar, t.user && t.user.name)}
        <div class="grow" style="min-width:0"><h3 class="ell">#${String(t.number).padStart(4, '0')} · ${esc(t.subject || t.type || 'Ticket')}</h3><div class="muted small ell">${esc((t.user && t.user.name) || 'Membre parti')} · ouvert ${esc(ago(t.created_at))}${t.priority !== 'normal' ? ` · <span class="${pr[1]}">priorité ${pr[0].toLowerCase()}</span>` : ''}</div></div>
        <div class="row" data-acts></div></div>`);
      $('[data-back]', head).addEventListener('click', () => el.classList.remove('conv-open'));
      if (t.user && t.user.id) $('.av', head).style.cursor = 'pointer', $('.av', head).addEventListener('click', () => profile(g, t.user.id));
      const acts = $('[data-acts]', head);
      const doAct = async (action, value, extra) => { try { await call('ticket.action', Object.assign({ g, channel: t.channel_id, action, value }, extra || {}), 40000); toast('C’est fait'); await load(); const n = list.find(x => x.id === t.id); if (n) open(n); else { sel = null; conv.innerHTML = V.empty('inbox', 'Ticket déplacé', ''); } } catch (e) { toast(e.message, 'error'); } };
      const live = t.exists && (t.status === 'open' || t.status === 'claimed');
      if (live && t.status === 'open') { const b = h(`<button class="btn sm" type="button">${I('hand')}Prendre en charge</button>`); b.addEventListener('click', () => act(b, () => doAct('claim'))); acts.appendChild(b); }
      if (live) { const b = h(`<button class="btn sm danger" type="button">${I('lock')}Fermer</button>`); b.addEventListener('click', async () => { const r = await ask('Fermer le ticket', [{ k: 'reason', l: 'Raison (optionnel)', t: 'textarea' }], 'Fermer', { icon: 'lock', danger: true }); if (r) doAct('close', null, { reason: r.reason }); }); acts.appendChild(b); }
      if (t.exists && t.status === 'closed') { const b = h(`<button class="btn sm" type="button">${I('unlock')}Rouvrir</button>`); b.addEventListener('click', () => act(b, () => doAct('reopen'))); acts.appendChild(b); }
      const more = h(`<button class="btn ghost icon sm" type="button">${I('more')}</button>`);
      more.addEventListener('click', () => V.menu(more, [
        live && { icon: 'alert', label: 'Priorité', fn: async () => { const r = await ask('Priorité', [{ k: 'p', l: 'Priorité', t: 'select', v: t.priority, opts: Object.entries(PRIO).map(([k, v]) => [k, v[0]]) }], 'Valider'); if (r) doAct('priority', r.p); } },
        live && { icon: 'edit', label: 'Renommer le salon', fn: async () => { const r = await ask('Renommer le salon', [{ k: 'n', l: 'Nom', max: 60, req: true }], 'Renommer'); if (r) doAct('rename', r.n); } },
        live && { icon: 'userPlus', label: 'Ajouter un membre', fn: async () => { const r = await ask('Ajouter au ticket', [{ k: 'id', l: 'Identifiant du membre', req: true, ph: '123456789012345678' }], 'Ajouter'); if (r) doAct('add', r.id.trim()); } },
        live && { icon: 'userMinus', label: 'Retirer un membre', fn: async () => { const r = await ask('Retirer du ticket', [{ k: 'id', l: 'Identifiant du membre', req: true }], 'Retirer'); if (r) doAct('remove', r.id.trim()); } },
        t.transcript && { icon: 'archive', label: 'Transcription', fn: () => transcript(t) },
        '-',
        t.exists && { icon: 'trash', label: 'Supprimer le salon', danger: true, fn: async () => { if (await confirm('Supprimer ce ticket ?', 'Le salon Discord sera supprimé. La transcription est conservée si elle est activée.', 'Supprimer', true)) doAct('delete'); } },
      ]));
      acts.appendChild(more);
      conv.appendChild(head);
      const msgs = h('<div class="tc-b"></div>');
      conv.appendChild(msgs);
      if (t.answers && t.answers.length) msgs.appendChild(h(`<div class="card flat tight" style="margin-bottom:12px"><div class="lbl2" style="margin-top:0">Formulaire</div>${t.answers.map(a => `<div style="margin-top:8px"><b class="small">${esc(a.q || a.label)}</b><div style="white-space:pre-wrap;color:var(--text2)">${esc(a.a || a.value || '—')}</div></div>`).join('')}</div>`));
      if (!t.exists) {
        msgs.appendChild(h(V.empty('archive', 'Salon supprimé', t.transcript ? 'La conversation est conservée dans la transcription.' : 'Aucune transcription pour ce ticket.', t.transcript ? `<button class="btn primary sm" type="button" data-tr>${I('archive')}Ouvrir la transcription</button>` : '')));
        const tb = $('[data-tr]', msgs); if (tb) tb.addEventListener('click', () => transcript(t));
        return;
      }
      msgs.appendChild(V.loader());
      let last = null;
      const seen = new Set();
      const add = (mm, fresh) => {
        if (mm.id && seen.has(mm.id)) return;
        if (mm.id) seen.add(mm.id);
        const cont = last && last.author.id === mm.author.id && mm.at - last.at < 5 * 60000 && !fresh;
        last = mm;
        const md = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b style="display:inline">$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/&lt;[@#][!&amp;]?\d+&gt;/g, '<span class="mention">@mention</span>');
        const emb = mm.embeds.map(e => `<div class="me" style="border-color:${esc(e.color || 'var(--brand)')}">${e.author ? `<small class="muted">${esc(e.author)}</small>` : ''}${e.title ? `<b>${md(e.title)}</b>` : ''}${e.description ? `<p>${md(e.description)}</p>` : ''}${e.fields.map(f => `<p><b style="display:inline">${esc(f.name)}</b> ${md(f.value)}</p>`).join('')}</div>`).join('');
        const att = mm.attachments.map(a => a.image ? `<img class="att" src="${esc(a.url)}" alt="">` : `<a class="chip" href="#" data-url="${esc(a.url)}">${I('download')}${esc(a.name)}</a>`).join('');
        const row = h(`<div class="msg${cont ? ' cont' : ''}${fresh ? ' new' : ''}">${mm.author.avatar ? `<img class="av" src="${esc(mm.author.avatar)}" alt="">` : `<span class="av bot-av">${window.Mark(22)}</span>`}<div class="bd">${cont ? '' : `<div class="mh"><b>${esc(mm.author.name)}</b>${mm.author.bot ? '<span class="bt">APP</span>' : ''}<time>${esc(dateTime(mm.at))}</time></div>`}${mm.content ? `<div class="mc">${md(mm.content)}</div>` : ''}${emb}${att}</div></div>`);
        $$('[data-url]', row).forEach(a => a.addEventListener('click', e => { e.preventDefault(); Platform.openExternal(a.dataset.url); }));
        msgs.appendChild(row);
      };
      try {
        const list2 = await call('ticket.messages', { g, channel: t.channel_id, limit: 100 });
        msgs.innerHTML = '';
        list2.forEach(x => add(x));
        msgs.scrollTop = msgs.scrollHeight;
      } catch (e) { msgs.innerHTML = ''; msgs.appendChild(h(V.empty('alert', 'Messages indisponibles', e.message))); }
      conv._add = (mm) => { add(mm, true); msgs.scrollTo({ top: msgs.scrollHeight, behavior: 'smooth' }); };
      conv._ch = t.channel_id;
      if (live) {
        const f = h(`<div class="tc-f"><div class="composer"><textarea rows="1" placeholder="Répondre à ${esc((t.user && t.user.name) || 'ce ticket')}…"></textarea><button class="btn primary icon" type="button">${I('send')}</button></div></div>`);
        const ta = $('textarea', f), sb = $('button', f);
        const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight) + 'px'; };
        ta.addEventListener('input', grow);
        const send = async () => { const text = ta.value.trim(); if (!text) return; ta.value = ''; grow(); try { await act(sb, () => call('ticket.reply', { g, channel: t.channel_id, text })); } catch (e) { ta.value = text; grow(); } };
        sb.addEventListener('click', send);
        ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && window.innerWidth > 860) { e.preventDefault(); send(); } });
        conv.appendChild(f);
        if (window.innerWidth > 860) ta.focus();
      }
    }
    async function transcript(t) {
      try {
        if (S.local) { await call('ticket.transcript', { g, id: t.id, open: true }); return; }
        const r = await call('ticket.transcript', { g, id: t.id });
        const tg = Link.target;
        Platform.openExternal(`http://${tg.host}${r.url}?k=${encodeURIComponent(tg.token)}`);
      } catch (e) { toast(e.message, 'error'); }
    }
    ctx.on('ticketMessage', m => {
      if (m.guild !== g) return;
      if (conv._ch === m.channel) conv._add(m.message);
      else { unread.add(m.channel); App.badges(); const t = list.find(x => x.channel_id === m.channel); if (t) { t.last_activity = m.message.at; paintList(); } }
    });
    ctx.on('event', m => { if (m.g === g && /^ticket\.(open|close|claim|delete|reopen)/.test(m.e.kind)) V.debounce(load, 600)(); });
    load();
  }
  async function ticketSettings(root) {
    await V.form(root, 'tickets', [
      { sec: 'Salons', desc: 'Où s’affiche le panneau et où sont créés les tickets.', items: [
        { k: 'panelChannel', t: 'channel', l: 'Salon du panneau', half: true },
        { k: 'category', t: 'category', l: 'Catégorie des tickets ouverts', half: true },
        { k: 'archiveCategory', t: 'category', l: 'Catégorie des tickets fermés', none: 'Aucune (le salon reste en place)', half: true },
        { k: 'logChannel', t: 'channel', l: 'Salon des journaux de tickets', none: 'Aucun', half: true },
      ] },
      { sec: 'Équipe', desc: 'Les rôles qui voient et traitent les tickets.', items: [
        { k: 'staffRoles', t: 'roles', l: 'Rôles du support' },
        { k: 'pingStaff', t: 'toggle', l: 'Mentionner l’équipe à chaque nouveau ticket' },
      ] },
      { sec: 'Fonctionnement', items: [
        { k: 'maxOpen', t: 'number', l: 'Tickets ouverts par membre', min: 1, max: 10, half: true },
        { k: 'naming', t: 'text', l: 'Nom des salons', vars: ['type', 'user', 'number'], half: true },
        { k: 'welcome', t: 'textarea', l: 'Message d’accueil dans le ticket', vars: ['user', 'type', 'number', 'server'], rows: 3 },
        { k: 'confirmClose', t: 'toggle', l: 'Demander confirmation avant de fermer' },
        { k: 'reasonOnClose', t: 'toggle', l: 'Demander une raison à la fermeture' },
        { k: 'rating', t: 'toggle', l: 'Demander une note au membre après la fermeture', d: 'Le membre reçoit en privé 5 étoiles à cliquer.' },
      ] },
      { sec: 'Fermeture', items: [
        { k: 'transcripts', t: 'toggle', l: 'Enregistrer une transcription', d: 'Page HTML de toute la conversation, gardée sur ce PC.' },
        { k: 'deleteOnClose', t: 'toggle', l: 'Supprimer le salon à la fermeture' },
        { k: 'deleteDelay', t: 'number', l: 'Délai avant suppression', unit: 'secondes', min: 0, max: 3600, if: d => d.deleteOnClose },
        { k: 'autoClose.enabled', t: 'toggle', l: 'Fermer automatiquement les tickets inactifs' },
        { k: 'autoClose.hours', t: 'number', l: 'Après', unit: 'heures sans message', min: 1, max: 720, if: d => d.autoClose.enabled },
      ] },
    ], { title: 'Tickets', icon: 'ticket', desc: 'Support privé entre tes membres et ton équipe.' });
  }
  async function ticketTypes(root, ctx) {
    let prev;
    const before = h('<div></div>');
    const after = h(`<div class="grid g2 mt" style="--i:2;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);align-items:start"><div class="card" data-types><div class="card-h"><span class="card-ic">${I('layers')}</span><div class="grow"><h2>Types de tickets</h2><div class="sub">Jusqu’à 25 motifs, avec formulaire optionnel</div></div><button class="btn sm" type="button" data-add>${I('plus')}Ajouter</button></div><div data-list></div></div>
      <div class="stack" style="position:sticky;top:0"><div class="card"><div class="card-h"><span class="card-ic blue">${I('eye')}</span><div class="grow"><h2>Aperçu</h2></div><button class="btn primary sm" type="button" data-pub>${I('send')}Publier</button></div><div data-prev></div></div></div></div>`);
    const f = await V.form(root, 'tickets', [
      { sec: 'Panneau', desc: 'Le message que les membres voient pour ouvrir un ticket.', items: [
        { k: 'panel.title', t: 'text', l: 'Titre', max: 256 },
        { k: 'panel.description', t: 'textarea', l: 'Description', rows: 3 },
        { k: 'panel.style', t: 'seg', l: 'Choix du motif', opts: [['select', 'Menu déroulant', 'list'], ['buttons', 'Boutons', 'grid']] },
        { k: 'panel.placeholder', t: 'text', l: 'Texte du menu', if: d => d.panel.style === 'select', half: true },
        { k: 'panel.color', t: 'color', l: 'Couleur', half: true },
        { k: 'panel.image', t: 'url', l: 'Image (lien)', ph: 'https://…' },
      ] },
    ], { title: 'Types et panneau', icon: 'layers', desc: 'Les motifs proposés et le message publié dans le salon du panneau.', toggle: false, before, after, onChange: d => { paintPrev(d); } });
    const d = f.draft;
    const listEl = $('[data-list]', after);
    function paintPrev(dr) {
      const box = $('[data-prev]', after);
      box.innerHTML = '';
      const p = { embed: { title: dr.panel.title, description: dr.panel.description, color: dr.panel.color, image: dr.panel.image } };
      if (dr.panel.style === 'select') p.select = dr.panel.placeholder || 'Choisis…';
      else p.buttons = dr.types.slice(0, 5).map(t => ({ label: t.label, emoji: t.emoji }));
      box.appendChild(V.preview(p));
    }
    function paintTypes() {
      listEl.innerHTML = '';
      if (!d.types.length) listEl.appendChild(h(V.empty('layers', 'Aucun type', 'Ajoute au moins un motif.')));
      d.types.forEach((t, i) => listEl.appendChild(typeEditor(t, i)));
      paintPrev(d);
    }
    function typeEditor(t, i) {
      const el = h(`<div class="ed-item"><div class="eh"><span class="em">${esc(t.emoji || '🎫')}</span><div class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(t.label || 'Sans nom')}</b><small class="muted ell" style="display:block">${t.questions.length ? t.questions.length + ' question' + (t.questions.length > 1 ? 's' : '') : 'Sans formulaire'}${t.description ? ' · ' + esc(t.description) : ''}</small></div>
        <button class="btn ghost icon xs" type="button" data-up title="Monter">${I('chevronDown')}</button><button class="btn ghost icon xs" type="button" data-del title="Supprimer">${I('trash')}</button>${I('chevron', 'chev')}</div>
        <div class="eb" hidden>
          <div class="frow" style="grid-template-columns:90px 1fr"><div class="field"><label>Emoji</label><input class="input" data-k="emoji" maxlength="40"></div><div class="field"><label>Nom</label><input class="input" data-k="label" maxlength="80"></div></div>
          <div class="field"><label>Description</label><input class="input" data-k="description" maxlength="100"></div>
          <div class="field"><label>Rôles en plus pour ce type</label><div data-roles></div></div>
          <div class="field"><label>Catégorie dédiée</label><div data-cat></div></div>
          <div class="field"><label>Formulaire (5 questions max)</label><div data-q class="stack" style="gap:8px"></div><button class="btn sm" type="button" data-qa style="align-self:flex-start;margin-top:8px">${I('plus')}Question</button></div>
        </div></div>`);
      $('[data-up]', el).style.transform = 'rotate(180deg)';
      $('.eh', el).addEventListener('click', e => { if (e.target.closest('button')) return; el.classList.toggle('open'); $('.eb', el).hidden = !el.classList.contains('open'); });
      $$('[data-k]', el).forEach(inp => { inp.value = t[inp.dataset.k] || ''; inp.addEventListener('input', () => { t[inp.dataset.k] = inp.value; if (inp.dataset.k === 'label' && !t.id) t.id = inp.value; $('.eh b', el).textContent = t.label || 'Sans nom'; $('.eh .em', el).textContent = t.emoji || '🎫'; f.changed(); }); });
      $('[data-roles]', el).appendChild(V.pickMany(f.m, 'role', t.roles || [], v => { t.roles = v; f.changed(); }));
      $('[data-cat]', el).appendChild(V.pickOne(f.m, 'channel', t.category || '', v => { t.category = v; f.changed(); }, { types: ['category'], none: 'Catégorie par défaut' }));
      $('[data-del]', el).addEventListener('click', () => { d.types.splice(i, 1); paintTypes(); f.changed(); });
      $('[data-up]', el).addEventListener('click', () => { if (!i) return; d.types.splice(i - 1, 0, d.types.splice(i, 1)[0]); paintTypes(); f.changed(); });
      const qs = $('[data-q]', el);
      const paintQ = () => {
        qs.innerHTML = '';
        t.questions.forEach((q, k) => {
          const r = h(`<div class="row" style="gap:8px"><input class="input sm grow" maxlength="45" placeholder="Question"><select class="select sm" style="width:130px"><option value="short">Courte</option><option value="paragraph">Longue</option></select><button type="button" class="btn ghost xs" title="Obligatoire">${q.required ? 'Requis' : 'Optionnel'}</button><button class="btn ghost icon xs" type="button">${I('x')}</button></div>`);
          const [inp] = $$('input', r), sl = $('select', r), [rq, rm] = $$('button', r);
          inp.value = q.label; sl.value = q.style;
          inp.addEventListener('input', () => { q.label = inp.value; f.changed(); });
          sl.addEventListener('change', () => { q.style = sl.value; f.changed(); });
          rq.addEventListener('click', () => { q.required = !q.required; rq.textContent = q.required ? 'Requis' : 'Optionnel'; f.changed(); });
          rm.addEventListener('click', () => { t.questions.splice(k, 1); paintQ(); f.changed(); });
          qs.appendChild(r);
        });
        $('[data-qa]', el).hidden = t.questions.length >= 5;
      };
      $('[data-qa]', el).addEventListener('click', () => { t.questions.push({ label: '', style: 'short', required: true, placeholder: '' }); paintQ(); f.changed(); });
      paintQ();
      return el;
    }
    $('[data-add]', after).addEventListener('click', () => {
      if (d.types.length >= 25) return toast('25 types au maximum', 'error');
      d.types.push({ id: 't' + Date.now().toString(36), label: 'Nouveau type', emoji: '🎫', description: '', questions: [] });
      paintTypes(); f.changed();
      listEl.lastElementChild.querySelector('.eh').click();
    });
    $('[data-pub]', after).addEventListener('click', async e => {
      if (V.activeForm && V.activeForm.dirty()) { V.activeForm.shake(); return toast('Enregistre d’abord tes modifications', 'info'); }
      const cfg = await V.config();
      if (!cfg.tickets.panelChannel) return toast('Choisis d’abord le salon du panneau dans Réglages', 'error');
      act(e.currentTarget, () => call('tickets.publish', { g: ctx.g }), 'Panneau publié');
    });
    paintTypes();
  }

  /* ───────── Modération ───────── */
  P.moderation = {
    title: 'Modération',
    async render(root, ctx) {
      const g = ctx.g;
      const tabs = h(`<div class="tabs"><button type="button" data-v="s" class="on">${I('shield')}Sanctions</button><button type="button" data-v="b">${I('ban')}Bannis</button><button type="button" data-v="c">${I('sliders')}Règles</button></div>`);
      root.appendChild(tabs);
      const body = h('<div></div>');
      root.appendChild(body);
      const go = v => {
        $$('button', tabs).forEach(b => b.classList.toggle('on', b.dataset.v === v));
        V.clearForm(); body.innerHTML = '';
        if (v === 's') sanctions(body, g);
        else if (v === 'b') bans(body, g);
        else rules(body);
      };
      $$('button', tabs).forEach(b => b.addEventListener('click', () => { if (V.activeForm && V.activeForm.dirty()) { V.activeForm.shake(); return; } go(b.dataset.v); }));
      go('s');
    },
  };
  async function sanctions(root, g) {
    const bar = h('<div class="row wrap" style="margin-bottom:14px"></div>');
    const seg = h('<div class="seg"></div>');
    let kind = '';
    [['', 'Toutes'], ['warn', 'Avertissements'], ['timeout', 'Exclusions'], ['kick', 'Expulsions'], ['ban', 'Bannissements']].forEach(([k, l]) => {
      const b = h(`<button type="button" class="${k === '' ? 'on' : ''}">${l}</button>`);
      b.addEventListener('click', () => { $$('button', seg).forEach(x => x.classList.remove('on')); b.classList.add('on'); kind = k; load(); });
      seg.appendChild(b);
    });
    bar.appendChild(seg);
    const lockB = h(`<button class="btn" type="button" style="margin-left:auto">${I('shield')}Confinement</button>`);
    lockB.addEventListener('click', () => lockdown(g));
    bar.appendChild(lockB);
    root.appendChild(bar);
    const card = h('<div class="card" style="padding:8px 16px"><div class="list"></div></div>');
    root.appendChild(card);
    const l = $('.list', card);
    async function load() {
      l.innerHTML = ''; l.appendChild(V.loader());
      const rows = await call('sanctions.list', { g, kind: kind || undefined }).catch(e => { toast(e.message, 'error'); return []; });
      l.innerHTML = '';
      if (!rows.length) l.appendChild(h(V.empty('shieldCheck', 'Aucune sanction', 'Les sanctions données avec Rempart (commandes ou appli) apparaissent ici.')));
      rows.forEach(s => { const r = sanctionRow(s, g, load, true); r.style.borderTop = '1px solid var(--line)'; l.appendChild(r); });
      if (l.firstElementChild) l.firstElementChild.style.borderTop = '0';
    }
    load();
  }
  async function bans(root, g) {
    const card = h(`<div class="card" style="padding:8px 16px"><div class="row" style="padding:8px 0"><div class="input-ic grow">${I('search')}<input class="input sm" placeholder="Rechercher"></div></div><div class="list divided"></div></div>`);
    root.appendChild(card);
    const l = $('.list', card), s = $('input', card);
    let rows = [];
    const paint = () => {
      const q = s.value.toLowerCase();
      l.innerHTML = '';
      const it = rows.filter(b => !q || b.name.toLowerCase().includes(q) || b.id === q);
      if (!it.length) l.appendChild(h(V.empty('ban', 'Aucun banni')));
      it.forEach(b => {
        const r = h(`<div class="item">${V.avatar(b.avatar, b.name)}<div class="tx"><b>${esc(b.name)}</b><small>${esc(b.reason || 'Aucune raison')}</small></div><div class="rt"><button class="btn sm" type="button">${I('unlock')}Débannir</button></div></div>`);
        $('button', r).addEventListener('click', async e => { await act(e.currentTarget, () => call('member.action', { g, id: b.id, action: 'unban' }), 'Membre débanni'); rows = rows.filter(x => x.id !== b.id); paint(); });
        $('.av', r).addEventListener('click', () => profile(g, b.id));
        l.appendChild(r);
      });
    };
    s.addEventListener('input', paint);
    l.appendChild(V.loader());
    rows = await call('bans.list', { g }).catch(e => { toast(e.message, 'error'); return []; });
    paint();
  }
  async function rules(root) {
    await V.form(root, 'moderation', [
      { sec: 'Journal de modération', desc: 'Chaque sanction y est consignée.', items: [
        { k: 'logChannel', t: 'channel', l: 'Salon', none: 'Aucun' },
        { k: 'dmOnAction', t: 'toggle', l: 'Prévenir le membre en privé', d: 'Il reçoit la sanction, la raison et la durée.' },
        { k: 'appealText', t: 'textarea', l: 'Texte de recours (optionnel)', rows: 2, ph: 'Ex. : pour contester, ouvre un ticket sur notre Discord de support.' },
      ] },
      { sec: 'Sanctions automatiques', desc: 'Selon le nombre d’avertissements actifs.', items: [
        { t: 'custom', render: (d, put, m, changed) => thresholds(d, changed) },
      ] },
      { sec: 'Équipe', desc: 'Rôles autorisés à utiliser les commandes de modération et à voir les tickets.', items: [
        { t: 'custom', render: (d, put, m, changed) => staffRoles(m, changed) },
      ] },
    ], { title: 'Modération', icon: 'shield', desc: 'Avertissements, exclusions et bannissements, depuis Discord ou depuis Rempart.', toggle: false });
  }
  function thresholds(d, changed) {
    const w = h('<div class="stack" style="gap:8px"></div>');
    const paint = () => {
      w.innerHTML = '';
      d.thresholds.sort((a, b) => a.count - b.count).forEach((t, i) => {
        const r = h(`<div class="row wrap" style="gap:8px;padding:10px 12px;border-radius:12px;background:var(--glass);border:1px solid var(--line)"><span class="small muted">À</span><input class="input sm" type="number" min="1" max="50" style="width:70px"><span class="small muted">avertissements :</span><select class="select sm" style="width:auto"><option value="timeout">Exclusion</option><option value="kick">Expulsion</option><option value="ban">Bannissement</option></select><span data-dur class="row" style="gap:8px"><input class="input sm" type="number" min="1" style="width:84px"><span class="small muted">min</span></span><button class="btn ghost icon xs" type="button" style="margin-left:auto">${I('x')}</button></div>`);
        const [c, mi] = $$('input', r), s = $('select', r);
        c.value = t.count; s.value = t.action; mi.value = t.minutes || 60;
        $('[data-dur]', r).hidden = t.action === 'kick';
        c.addEventListener('input', () => { t.count = Number(c.value) || 1; changed(); });
        mi.addEventListener('input', () => { t.minutes = Number(mi.value) || 0; changed(); });
        s.addEventListener('change', () => { t.action = s.value; $('[data-dur]', r).hidden = t.action === 'kick'; if (t.action === 'ban') t.minutes = 0; changed(); });
        $('button', r).addEventListener('click', () => { d.thresholds.splice(i, 1); paint(); changed(); });
        w.appendChild(r);
      });
      const add = h(`<button class="btn sm" type="button" style="align-self:flex-start">${I('plus')}Ajouter un palier</button>`);
      add.addEventListener('click', () => { const last = d.thresholds[d.thresholds.length - 1]; d.thresholds.push({ count: last ? last.count + 2 : 3, action: 'timeout', minutes: 60 }); paint(); changed(); });
      w.appendChild(add);
      if (d.thresholds.some(t => t.action === 'ban')) w.appendChild(h('<span class="hint">Bannissement : 0 minute = définitif.</span>'));
    };
    paint();
    return w;
  }
  function staffRoles(m, changed) {
    const w = h('<div class="field"><label>Rôles staff</label></div>');
    V.config().then(cfg => {
      const gen = V.clone(cfg.general);
      w.appendChild(V.pickMany(m, 'role', gen.staffRoles, async v => { gen.staffRoles = v; try { await V.patch('general', gen); toast('Rôles staff enregistrés'); } catch (e) { toast(e.message, 'error'); } }));
    });
    return w;
  }
  P.lockdown = lockdown;
})();
