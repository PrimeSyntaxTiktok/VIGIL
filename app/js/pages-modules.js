/* Rempart — pages des modules d'un serveur. */
(function () {
  'use strict';
  const { $, $$, esc, I, h, S, call, act, toast, num, ago, dur, date, dateTime, time, modal, confirm, ask } = V;
  const P = window.Pages = window.Pages || {};

  /** Onglets internes d'une page : [[clé, icône, libellé, fn(root, ctx)]] */
  function tabbed(root, ctx, list) {
    const tabs = h('<div class="tabs"></div>');
    const body = h('<div></div>');
    const go = k => {
      $$('button', tabs).forEach(b => b.classList.toggle('on', b.dataset.k === k));
      V.clearForm(); body.innerHTML = '';
      if (ctx.params) ctx.params.tab = k;
      list.find(x => x[0] === k)[3](body, ctx);
    };
    list.forEach(([k, ic, l]) => {
      const b = h(`<button type="button" data-k="${k}">${I(ic)}${esc(l)}</button>`);
      b.addEventListener('click', () => { if (V.activeForm && V.activeForm.dirty()) { V.activeForm.shake(); return; } go(k); });
      tabs.appendChild(b);
    });
    root.appendChild(tabs); root.appendChild(body);
    go((ctx.params && ctx.params.tab) || list[0][0]);
  }
  const ROW = (title, sub, ic, cls) => `<div class="card-h"><span class="card-ic ${cls || ''}">${I(ic)}</span><div class="grow"><h2>${esc(title)}</h2>${sub ? `<div class="sub">${sub}</div>` : ''}</div><div class="r row"></div></div>`;

  /* ───────── AutoMod ───────── */
  P.automod = {
    title: 'AutoMod',
    render(root) {
      return V.form(root, 'automod', [
        { sec: 'Filtres', desc: 'Les messages concernés sont supprimés automatiquement.', items: [
          { k: 'invites', t: 'toggle', l: 'Invitations Discord', d: 'Bloque les liens discord.gg vers d’autres serveurs.' },
          { k: 'links', t: 'toggle', l: 'Liens', d: 'Bloque tous les liens, sauf les domaines autorisés.' },
          { k: 'allowedDomains', t: 'tags', l: 'Domaines autorisés', ph: 'youtube.com puis Entrée', if: d => d.links },
          { k: 'everyone', t: 'toggle', l: '@everyone et @here', d: 'Pour les membres sans la permission de les utiliser.' },
          { k: 'mentions.enabled', t: 'toggle', l: 'Mentions en masse' },
          { k: 'mentions.max', t: 'number', l: 'Mentions maximum par message', min: 2, max: 50, if: d => d.mentions.enabled },
          { k: 'spam.enabled', t: 'toggle', l: 'Spam (messages en rafale)' },
          { k: 'spam.count', t: 'number', l: 'Messages', min: 3, max: 30, half: true, if: d => d.spam.enabled },
          { k: 'spam.seconds', t: 'number', l: 'En', unit: 'secondes', min: 2, max: 60, half: true, if: d => d.spam.enabled },
          { k: 'caps.enabled', t: 'toggle', l: 'Majuscules excessives' },
          { k: 'caps.percent', t: 'number', l: 'Au-delà de', unit: '% de majuscules', min: 30, max: 100, half: true, if: d => d.caps.enabled },
          { k: 'caps.min', t: 'number', l: 'Pour les messages d’au moins', unit: 'caractères', min: 4, max: 200, half: true, if: d => d.caps.enabled },
          { k: 'zalgo', t: 'toggle', l: 'Texte déformé (zalgo)' },
          { k: 'words.enabled', t: 'toggle', l: 'Mots interdits' },
          { k: 'words.list', t: 'tags', l: 'Liste', ph: 'Ajouter un mot puis Entrée', if: d => d.words.enabled, d: 'Insensible aux majuscules et aux accents. * remplace n’importe quelle suite (ex. arnaq*).' },
        ] },
        { sec: 'Salons médias', desc: 'Seuls les messages avec une image, une vidéo ou un lien y sont acceptés.', items: [
          { k: 'mediaOnly', t: 'channels', l: 'Salons' },
        ] },
        { sec: 'Sanction', desc: 'En plus de la suppression du message.', items: [
          { k: 'action', t: 'seg', l: 'Action', opts: [['delete', 'Supprimer seulement', 'trash'], ['warn', 'Avertir', 'alert'], ['timeout', 'Exclure', 'clock']] },
          { k: 'timeoutMinutes', t: 'number', l: 'Durée de l’exclusion', unit: 'minutes', min: 1, max: 40320, if: d => d.action === 'timeout' },
          { k: 'notify', t: 'toggle', l: 'Prévenir le membre', d: 'Message éphémère de 6 secondes expliquant le blocage.' },
        ] },
        { sec: 'Exceptions', items: [
          { k: 'exemptRoles', t: 'roles', l: 'Rôles ignorés', d: 'Les administrateurs et l’équipe sont toujours ignorés.' },
          { k: 'exemptChannels', t: 'channels', l: 'Salons ignorés' },
        ] },
      ], { title: 'AutoMod', icon: 'zap', desc: 'Protection automatique contre le spam, les liens et les insultes.' });
    },
  };

  /* ───────── Accueil, rôle auto, vérification ───────── */
  P.welcome = {
    title: 'Accueil et vérification',
    render(root, ctx) {
      tabbed(root, ctx, [
        ['w', 'smile', 'Bienvenue', welcome],
        ['v', 'shieldCheck', 'Vérification', verification],
        ['a', 'tag', 'Rôle automatique', autorole],
      ]);
    },
  };
  async function welcome(root, ctx) {
    const prev = h(`<div class="card mt" style="--i:2">${ROW('Aperçu', 'Avec un membre fictif', 'eye', 'blue')}<div data-p></div></div>`);
    const test = h(`<button class="btn sm" type="button">${I('send')}Tester</button>`);
    $('.r', prev).appendChild(test);
    test.addEventListener('click', () => { if (V.activeForm.dirty()) { V.activeForm.shake(); return toast('Enregistre d’abord', 'info'); } act(test, () => call('welcome.test', { g: ctx.g, kind: 'welcome' }), 'Message de test envoyé'); });
    const paint = d => {
      const box = $('[data-p]', prev); box.innerHTML = '';
      box.appendChild(V.preview(d.embed ? { embed: { title: d.title, description: d.message, color: d.color, image: d.image } } : { content: d.message }));
    };
    const f = await V.form(root, 'welcome', [
      { sec: 'Message de bienvenue', items: [
        { k: 'channel', t: 'channel', l: 'Salon' },
        { k: 'message', t: 'textarea', l: 'Message', vars: ['user', 'username', 'server', 'count'], rows: 3 },
        { k: 'embed', t: 'toggle', l: 'Dans un encadré' },
        { k: 'title', t: 'text', l: 'Titre', if: d => d.embed, half: true },
        { k: 'color', t: 'color', l: 'Couleur', if: d => d.embed, half: true },
        { k: 'image', t: 'url', l: 'Image (lien)', ph: 'https://…', if: d => d.embed },
      ] },
      { sec: 'Message privé', desc: 'Envoyé au nouveau membre.', items: [
        { k: 'dm.enabled', t: 'toggle', l: 'Envoyer un message privé' },
        { k: 'dm.message', t: 'textarea', l: 'Message', vars: ['user', 'username', 'server'], rows: 3, if: d => d.dm.enabled },
      ] },
      { sec: 'Départs', items: [
        { k: 'goodbye.enabled', t: 'toggle', l: 'Annoncer les départs' },
        { k: 'goodbye.channel', t: 'channel', l: 'Salon', none: 'Même salon que la bienvenue', if: d => d.goodbye.enabled },
        { k: 'goodbye.message', t: 'textarea', l: 'Message', vars: ['username', 'tag', 'server', 'count'], rows: 2, if: d => d.goodbye.enabled },
      ] },
    ], { title: 'Bienvenue', icon: 'smile', desc: 'Accueille chaque nouveau membre.', after: prev, onChange: paint });
    paint(f.draft);
  }
  async function verification(root, ctx) {
    const prev = h(`<div class="card mt" style="--i:2">${ROW('Aperçu', '', 'eye', 'blue')}<div data-p></div></div>`);
    const pub = h(`<button class="btn primary sm" type="button">${I('send')}Publier</button>`);
    $('.r', prev).appendChild(pub);
    pub.addEventListener('click', async () => {
      if (V.activeForm.dirty()) { V.activeForm.shake(); return toast('Enregistre d’abord', 'info'); }
      const c = await V.config(); if (!c.verification.channel) return toast('Choisis le salon de vérification', 'error');
      act(pub, () => call('verify.publish', { g: ctx.g }), 'Message de vérification publié');
    });
    const paint = d => { const box = $('[data-p]', prev); box.innerHTML = ''; box.appendChild(V.preview({ embed: { title: d.title, description: d.text, color: d.color, image: d.image }, buttons: [{ label: d.button, emoji: d.emoji, style: 'ok' }] })); };
    const f = await V.form(root, 'verification', [
      { sec: 'Salon et rôles', desc: 'Le membre clique sur le bouton pour accéder au serveur.', items: [
        { k: 'channel', t: 'channel', l: 'Salon du règlement' },
        { k: 'role', t: 'role', l: 'Rôle donné', assignable: true, half: true },
        { k: 'removeRole', t: 'role', l: 'Rôle retiré', none: 'Aucun', assignable: true, half: true, d: 'Ex. : « Non vérifié ».' },
      ] },
      { sec: 'Message', items: [
        { k: 'title', t: 'text', l: 'Titre', max: 256 },
        { k: 'text', t: 'textarea', l: 'Texte', rows: 5, vars: ['server'] },
        { k: 'button', t: 'text', l: 'Bouton', max: 80, half: true },
        { k: 'emoji', t: 'text', l: 'Emoji du bouton', max: 40, half: true },
        { k: 'color', t: 'color', l: 'Couleur', half: true },
        { k: 'image', t: 'url', l: 'Image (lien)', half: true },
      ] },
    ], { title: 'Vérification', icon: 'shieldCheck', desc: 'Accès au serveur après acceptation du règlement.', after: prev, onChange: paint });
    paint(f.draft);
  }
  function autorole(root) {
    return V.form(root, 'autorole', [
      { sec: 'Rôles donnés à l’arrivée', items: [
        { k: 'roles', t: 'roles', l: 'Membres', assignable: true },
        { k: 'botRoles', t: 'roles', l: 'Bots', assignable: true },
        { k: 'delay', t: 'number', l: 'Délai', unit: 'secondes', min: 0, max: 3600, d: 'Utile avec l’écran d’adhésion de Discord.' },
      ] },
    ], { title: 'Rôle automatique', icon: 'tag', desc: 'Donne des rôles à chaque nouveau membre.' });
  }

  /* ───────── Panneaux de rôles ───────── */
  P.roles = {
    title: 'Rôles',
    async render(root, ctx) {
      const listCard = h(`<div class="stack"></div>`);
      const add = h(`<button class="btn primary" type="button">${I('plus')}Nouveau panneau</button>`);
      const f = await V.form(root, 'roles', [], { title: 'Panneaux de rôles', icon: 'tag', desc: 'Les membres choisissent leurs rôles avec des boutons ou un menu.', toggle: false, actions: [add], after: listCard });
      $('.card', root).remove();
      const d = f.draft;
      const paint = () => {
        listCard.innerHTML = '';
        if (!d.panels.length) listCard.appendChild(h(`<div class="card">${V.empty('tag', 'Aucun panneau', 'Crée un panneau pour laisser les membres choisir leurs rôles (jeux, notifications, couleurs…).')}</div>`));
        d.panels.forEach((p, i) => listCard.appendChild(panelEd(p, i)));
      };
      function panelEd(p, i) {
        const el = h(`<div class="card" style="padding:0;overflow:hidden"><div class="ed-item" style="border:0;border-radius:0;background:none"><div class="eh"><span class="em">${I('tag')}</span><div class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(p.title || 'Panneau')}</b><small class="muted">${p.roles.length} rôle${p.roles.length > 1 ? 's' : ''} · ${p.channel ? '#' + esc(V.chName(f.m, p.channel) || '?') : 'aucun salon'}${p.message ? ' · publié' : ''}</small></div><button class="btn sm" type="button" data-pub>${I('send')}${p.message ? 'Mettre à jour' : 'Publier'}</button><button class="btn ghost icon xs" type="button" data-del>${I('trash')}</button>${I('chevron', 'chev')}</div>
          <div class="eb" hidden><div class="grid g2" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start"><div class="stack" data-f></div><div data-prev></div></div></div></div></div>`);
        const ed = $('.ed-item', el);
        $('.eh', el).addEventListener('click', e => { if (e.target.closest('button')) return; ed.classList.toggle('open'); $('.eb', el).hidden = !ed.classList.contains('open'); });
        $('[data-del]', el).addEventListener('click', async () => { if (await confirm('Supprimer ce panneau ?', 'Le message déjà publié reste sur Discord mais ses boutons ne fonctionneront plus.', 'Supprimer', true)) { d.panels.splice(i, 1); paint(); f.changed(); } });
        $('[data-pub]', el).addEventListener('click', async e => {
          if (V.activeForm.dirty()) { V.activeForm.shake(); return toast('Enregistre d’abord', 'info'); }
          act(e.currentTarget, () => call('roles.publish', { g: ctx.g, id: p.id }), 'Panneau publié').then(() => V.config(null, true)).catch(() => {});
        });
        const ff = $('[data-f]', el);
        const changed = () => { f.changed(); prev(); };
        const fl = (def) => ff.appendChild(V.field(def, p, f.m, changed));
        fl({ k: 'channel', t: 'channel', l: 'Salon' });
        fl({ k: 'title', t: 'text', l: 'Titre', max: 256 });
        fl({ k: 'description', t: 'textarea', l: 'Description', rows: 3 });
        fl({ k: 'style', t: 'seg', l: 'Affichage', opts: [['buttons', 'Boutons', 'grid'], ['select', 'Menu', 'list']] });
        fl({ k: 'mode', t: 'seg', l: 'Choix', opts: [['multi', 'Plusieurs rôles'], ['unique', 'Un seul rôle']] });
        fl({ k: 'color', t: 'color', l: 'Couleur' });
        const rl = h('<div class="field"><label>Rôles</label><div class="stack" style="gap:8px" data-r></div></div>');
        ff.appendChild(rl);
        const rr = $('[data-r]', rl);
        const paintR = () => {
          rr.innerHTML = '';
          p.roles.forEach((r, k) => {
            const row = h(`<div class="row" style="gap:8px"><input class="input sm" style="width:60px" placeholder="😀" maxlength="40"><div class="grow" data-pick></div><input class="input sm grow" placeholder="Libellé" maxlength="80"><button class="btn ghost icon xs" type="button">${I('x')}</button></div>`);
            const [em, lb] = $$('input', row);
            em.value = r.emoji || ''; lb.value = r.label || '';
            em.addEventListener('input', () => { r.emoji = em.value; changed(); });
            lb.addEventListener('input', () => { r.label = lb.value; changed(); });
            $('[data-pick]', row).appendChild(V.pickOne(f.m, 'role', r.role, v => { r.role = v; changed(); }, { assignable: true, required: true }));
            $('button.xs', row).addEventListener('click', () => { p.roles.splice(k, 1); paintR(); changed(); });
            rr.appendChild(row);
          });
          if (p.roles.length < 25) {
            const a = h(`<button class="btn sm" type="button" style="align-self:flex-start">${I('plus')}Rôle</button>`);
            a.addEventListener('click', () => { p.roles.push({ role: '', label: '', emoji: '' }); paintR(); changed(); });
            rr.appendChild(a);
          }
        };
        paintR();
        const prev = () => {
          const box = $('[data-prev]', el); box.innerHTML = '';
          const labels = p.roles.map(r => ({ label: r.label || (V.roleOf(f.m, r.role) || {}).name || 'Rôle', emoji: r.emoji }));
          box.appendChild(V.preview(Object.assign({ embed: { title: p.title || 'Choisis tes rôles', description: p.description, color: p.color } }, p.style === 'select' ? { select: 'Choisis tes rôles' } : { buttons: labels })));
        };
        prev();
        return el;
      }
      add.addEventListener('click', () => {
        d.panels.push({ id: 'p' + Date.now().toString(36), title: 'Choisis tes rôles', description: 'Clique pour ajouter ou retirer un rôle.', color: '', style: 'buttons', mode: 'multi', channel: '', message: '', roles: [] });
        paint(); f.changed();
        const last = listCard.lastElementChild; last.querySelector('.eh').click(); last.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      paint();
    },
  };

  /* ───────── Messages : composer et programmer ───────── */
  P.messages = {
    title: 'Messages',
    render(root, ctx) {
      tabbed(root, ctx, [['c', 'edit', 'Composer', composer], ['s', 'calendar', 'Programmés', scheduledList]]);
    },
  };
  const blank = () => ({ content: '', ping: '', embed: { title: '', description: '', color: '', image: '', thumbnail: '', footer: '', author: '', url: '', fields: [], timestamp: false }, buttons: [] });
  async function composer(root, ctx, init) {
    const m = await V.meta();
    const st = init || { channel: '', message: null, payload: blank() };
    const p = st.payload;
    if (!p.embed) p.embed = blank().embed;
    if (!p.buttons) p.buttons = [];
    const el = h(`<div class="grid g2 enter" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start">
      <div class="stack">
        <div class="card" style="--i:0">${ROW(st.message ? 'Modifier un message' : 'Nouveau message', st.message ? 'Message du bot' : '', 'edit')}<div class="stack" data-a></div></div>
        <div class="card" style="--i:1">${ROW('Encadré', '', 'layers', 'blue')}<div class="stack" data-e></div></div>
        <div class="card" style="--i:2">${ROW('Boutons de lien', 'Jusqu’à 5', 'link', 'green')}<div class="stack" data-b style="gap:8px"></div></div>
      </div>
      <div class="stack" style="position:sticky;top:0"><div class="card" style="--i:1">${ROW('Aperçu', '', 'eye', 'blue')}<div data-p></div></div>
      <div class="card" style="--i:2"><div class="row wrap" style="gap:10px"><button class="btn primary" type="button" data-send>${I('send')}${st.message ? 'Mettre à jour' : 'Envoyer'}</button><button class="btn" type="button" data-plan>${I('calendar')}Programmer</button><button class="btn ghost" type="button" data-load>${I('download')}Charger un message</button><button class="btn ghost icon" type="button" data-clear title="Vider">${I('trash')}</button></div></div></div></div>`);
    root.appendChild(el);
    const prev = () => { const b = $('[data-p]', el); b.innerHTML = ''; b.appendChild(V.preview({ content: (p.ping ? (p.ping === 'everyone' ? '@everyone ' : '@' + ((V.roleOf(m, p.ping) || {}).name || 'rôle') + ' ') : '') + p.content, embed: p.embed, buttons: p.buttons.map(x => ({ label: x.label, emoji: x.emoji, style: 'link' })) })); };
    const F = (box, def, obj) => box.appendChild(V.field(def, obj, m, prev));
    const a = $('[data-a]', el), e = $('[data-e]', el);
    const chWrap = h('<div class="field"><label>Salon</label></div>');
    chWrap.appendChild(V.pickOne(m, 'channel', st.channel, v => { st.channel = v; }, { required: true, none: 'Choisir un salon' }));
    a.appendChild(chWrap);
    F(a, { k: 'content', t: 'textarea', l: 'Texte', rows: 3, max: 2000, vars: ['server', 'date', 'time'] }, p);
    const ping = h('<div class="field"><label>Mentionner</label></div>');
    const pingB = V.pickOne(m, 'role', p.ping === 'everyone' ? '' : p.ping, v => { p.ping = v; prev(); }, { none: 'Personne' });
    ping.appendChild(pingB);
    const ev = h(`<button class="chip add" type="button" style="margin-top:6px;align-self:flex-start">${I('bell')}@everyone</button>`);
    ev.addEventListener('click', () => { p.ping = p.ping === 'everyone' ? '' : 'everyone'; ev.classList.toggle('on', p.ping === 'everyone'); ev.style.color = p.ping === 'everyone' ? 'var(--warn)' : ''; prev(); });
    ping.appendChild(ev);
    a.appendChild(ping);
    const E = p.embed;
    [{ k: 'author', t: 'text', l: 'Auteur', max: 256 }, { k: 'title', t: 'text', l: 'Titre', max: 256 }, { k: 'description', t: 'textarea', l: 'Description', rows: 5, vars: ['server', 'date'] }, { k: 'color', t: 'color', l: 'Couleur', half: true }, { k: 'url', t: 'url', l: 'Lien du titre', half: true }, { k: 'image', t: 'url', l: 'Grande image', ph: 'https://…' }, { k: 'thumbnail', t: 'url', l: 'Vignette', ph: 'https://…' }, { k: 'footer', t: 'text', l: 'Pied', max: 2048 }, { k: 'timestamp', t: 'toggle', l: 'Afficher la date' }].forEach(def => F(e, def, E));
    const fl = h(`<div class="field"><label>Champs</label><div class="stack" style="gap:8px" data-fl></div></div>`);
    e.appendChild(fl);
    const paintFields = () => {
      const w = $('[data-fl]', fl); w.innerHTML = '';
      E.fields.forEach((x, i) => {
        const r = h(`<div class="card flat tight stack" style="gap:8px"><div class="row" style="gap:8px"><input class="input sm grow" placeholder="Nom" maxlength="256"><button class="btn ghost xs" type="button" data-in>${x.inline ? 'En ligne' : 'Pleine largeur'}</button><button class="btn ghost icon xs" type="button" data-x>${I('x')}</button></div><textarea class="textarea" rows="2" placeholder="Valeur" maxlength="1024"></textarea></div>`);
        const n = $('input', r), v = $('textarea', r);
        n.value = x.name || ''; v.value = x.value || '';
        n.addEventListener('input', () => { x.name = n.value; prev(); });
        v.addEventListener('input', () => { x.value = v.value; prev(); });
        $('[data-in]', r).addEventListener('click', ev2 => { x.inline = !x.inline; ev2.currentTarget.textContent = x.inline ? 'En ligne' : 'Pleine largeur'; prev(); });
        $('[data-x]', r).addEventListener('click', () => { E.fields.splice(i, 1); paintFields(); prev(); });
        w.appendChild(r);
      });
      if (E.fields.length < 25) { const b = h(`<button class="btn sm" type="button" style="align-self:flex-start">${I('plus')}Champ</button>`); b.addEventListener('click', () => { E.fields.push({ name: '', value: '', inline: false }); paintFields(); }); w.appendChild(b); }
    };
    paintFields();
    const bw = $('[data-b]', el);
    const paintBtns = () => {
      bw.innerHTML = '';
      p.buttons.forEach((b, i) => {
        const r = h(`<div class="row" style="gap:8px"><input class="input sm" style="width:58px" placeholder="🔗" maxlength="40"><input class="input sm" style="width:34%" placeholder="Libellé" maxlength="80"><input class="input sm grow" placeholder="https://…"><button class="btn ghost icon xs" type="button">${I('x')}</button></div>`);
        const [em, lb, url] = $$('input', r);
        em.value = b.emoji || ''; lb.value = b.label || ''; url.value = b.url || '';
        em.addEventListener('input', () => { b.emoji = em.value; prev(); });
        lb.addEventListener('input', () => { b.label = lb.value; prev(); });
        url.addEventListener('input', () => { b.url = url.value.trim(); });
        $('button', r).addEventListener('click', () => { p.buttons.splice(i, 1); paintBtns(); prev(); });
        bw.appendChild(r);
      });
      if (p.buttons.length < 5) { const b = h(`<button class="btn sm" type="button" style="align-self:flex-start">${I('plus')}Bouton</button>`); b.addEventListener('click', () => { p.buttons.push({ label: '', url: '', emoji: '' }); paintBtns(); }); bw.appendChild(b); }
    };
    paintBtns();
    prev();
    $('[data-send]', el).addEventListener('click', ev2 => {
      if (!st.channel) return toast('Choisis un salon', 'error');
      act(ev2.currentTarget, () => st.message ? call('message.edit', { g: ctx.g, channel: st.channel, message: st.message, payload: p }) : call('message.send', { g: ctx.g, channel: st.channel, payload: p }), st.message ? 'Message mis à jour' : 'Message envoyé').catch(() => {});
    });
    $('[data-plan]', el).addEventListener('click', () => planModal(ctx, { channel_id: st.channel, payload: V.clone(p), repeat: 'none', next_at: Date.now() + 3600000, label: p.embed.title || p.content.slice(0, 40) }));
    $('[data-load]', el).addEventListener('click', async () => {
      const r = await ask('Charger un message du bot', [{ k: 'link', l: 'Lien du message', req: true, ph: 'https://discord.com/channels/…', hint: 'Clic droit sur le message dans Discord > Copier le lien du message.' }], 'Charger', { icon: 'download' });
      if (!r) return;
      try { const got = await call('message.load', { g: ctx.g, link: r.link }); const pl = got.payload; pl.ping = ''; pl.buttons = []; root.innerHTML = ''; composer(root, ctx, { channel: got.channel, message: got.message, payload: pl }); } catch (er) { toast(er.message, 'error'); }
    });
    $('[data-clear]', el).addEventListener('click', () => { root.innerHTML = ''; composer(root, ctx); });
  }
  P.composer = composer;
  const REP = { none: 'Une fois', hourly: 'Toutes les heures', daily: 'Tous les jours', weekly: 'Toutes les semaines', monthly: 'Tous les mois' };
  async function planModal(ctx, item, after) {
    const m = await V.meta();
    const s = Object.assign({}, item);
    const body = h(`<div class="stack"><div class="field"><label>Nom</label><input class="input" data-l maxlength="80" placeholder="Ex. : rappel du règlement"></div><div class="field"><label>Salon</label><div data-c></div></div>
      <div class="frow"><div class="field"><label>Premier envoi</label><input class="input" type="datetime-local" data-d></div><div class="field"><label>Répétition</label><select class="select" data-r>${Object.entries(REP).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div></div>
      <div data-p></div></div>`);
    $('[data-l]', body).value = s.label || '';
    $('[data-c]', body).appendChild(V.pickOne(m, 'channel', s.channel_id, v => { s.channel_id = v; }, { required: true, none: 'Choisir un salon' }));
    $('[data-d]', body).value = V.localInput(s.next_at);
    $('[data-r]', body).value = s.repeat || 'none';
    $('[data-p]', body).appendChild(V.preview({ content: s.payload.content, embed: s.payload.embed }));
    const md = modal({ title: s.id ? 'Modifier la programmation' : 'Programmer le message', icon: 'calendar', size: 'lg', body, foot: `<button class="btn ghost" data-n type="button">Annuler</button><button class="btn primary" data-y type="button">${I('check')}Enregistrer</button>` });
    $('[data-n]', md.el).addEventListener('click', () => md.close());
    $('[data-y]', md.el).addEventListener('click', e => {
      s.label = $('[data-l]', body).value; s.next_at = new Date($('[data-d]', body).value).getTime(); s.repeat = $('[data-r]', body).value;
      if (!s.channel_id) return toast('Choisis un salon', 'error');
      if (!s.next_at || s.next_at < Date.now() - 60000) return toast('Choisis une date à venir', 'error');
      act(e.currentTarget, () => call('scheduled.save', { g: ctx.g, item: s }), 'Message programmé').then(() => { md.close(); if (after) after(); }).catch(() => {});
    });
  }
  async function scheduledList(root, ctx) {
    const m = await V.meta();
    const card = h(`<div class="card enter">${ROW('Messages programmés', 'Envoyés automatiquement par le bot, même quand l’appli est fermée', 'calendar', 'blue')}<div class="list divided" data-l></div></div>`);
    const nb = h(`<button class="btn primary sm" type="button">${I('plus')}Nouveau</button>`);
    nb.addEventListener('click', () => planModal(ctx, { channel_id: '', payload: Object.assign(blank(), { content: '' }), repeat: 'daily', next_at: Date.now() + 3600000 }, load).then(() => {}));
    $('.r', card).appendChild(nb);
    root.appendChild(card);
    const l = $('[data-l]', card);
    async function load() {
      l.innerHTML = ''; l.appendChild(V.loader());
      const rows = await call('scheduled.list', { g: ctx.g }).catch(e => { toast(e.message, 'error'); return []; });
      l.innerHTML = '';
      if (!rows.length) l.appendChild(h(V.empty('calendar', 'Aucun message programmé', 'Compose un message puis clique sur Programmer, ou crée-en un ici.')));
      rows.forEach(s => {
        const it = h(`<div class="item"><span class="av sq">${I(s.repeat === 'none' ? 'clock' : 'refresh')}</span><div class="tx"><b>${esc(s.label || (s.payload.embed && s.payload.embed.title) || (s.payload.content || '').slice(0, 60) || 'Message')}</b><small>#${esc(V.chName(m, s.channel_id) || '?')} · ${esc(REP[s.repeat] || '')} · prochain ${esc(dateTime(s.next_at))}${s.last_at ? ' · dernier ' + esc(ago(s.last_at)) : ''}</small></div><div class="rt"><span data-sw></span><button class="btn ghost icon sm" type="button">${I('more')}</button></div></div>`);
        $('[data-sw]', it).replaceWith(V.switchEl(!!s.enabled, async v => { try { await call('scheduled.save', { g: ctx.g, item: Object.assign({}, s, { enabled: v, next_at: Math.max(s.next_at, Date.now() + 60000) }) }); toast(v ? 'Activé' : 'En pause'); } catch (e) { toast(e.message, 'error'); } }));
        $('button', it).addEventListener('click', ev => V.menu(ev.currentTarget, [
          { icon: 'edit', label: 'Modifier la date', fn: () => planModal(ctx, s, load) },
          { icon: 'layers', label: 'Modifier le contenu', fn: () => contentModal(ctx, s, load) },
          '-',
          { icon: 'trash', label: 'Supprimer', danger: true, fn: async () => { if (await confirm('Supprimer ce message programmé ?', '', 'Supprimer', true)) { await call('scheduled.delete', { g: ctx.g, id: s.id }); load(); } } },
        ]));
        l.appendChild(it);
      });
    }
    load();
  }
  function contentModal(ctx, s, after) {
    const box = h('<div></div>');
    const md = modal({ title: 'Contenu du message', icon: 'edit', size: 'xl', body: box, foot: `<button class="btn ghost" data-n type="button">Annuler</button><button class="btn primary" data-y type="button">${I('check')}Enregistrer</button>` });
    const st = { channel: s.channel_id, payload: Object.assign(blank(), V.clone(s.payload)) };
    composer(box, ctx, st).then(() => { const acts = box.querySelector('[data-send]'); if (acts) acts.closest('.card').remove(); });
    $('[data-n]', md.el).addEventListener('click', () => md.close());
    $('[data-y]', md.el).addEventListener('click', e => act(e.currentTarget, () => call('scheduled.save', { g: ctx.g, item: Object.assign({}, s, { channel_id: st.channel, payload: st.payload }) }), 'Enregistré').then(() => { md.close(); after(); }).catch(() => {}));
  }

  /* ───────── Niveaux ───────── */
  P.levels = {
    title: 'Niveaux',
    render(root, ctx) { tabbed(root, ctx, [['l', 'trophy', 'Classement', leaderboard], ['c', 'sliders', 'Réglages', levelSettings]]); },
  };
  async function leaderboard(root, ctx) {
    root.appendChild(V.loader());
    const rows = await call('levels.top', { g: ctx.g, limit: 100 }).catch(e => { toast(e.message, 'error'); return []; });
    root.innerHTML = '';
    if (!rows.length) { root.appendChild(h(`<div class="card">${V.empty('trophy', 'Personne au classement', 'Active les niveaux : chaque message rapporte de l’XP.')}</div>`)); return; }
    const top = rows.slice(0, 3);
    const pod = h('<div class="podium enter" style="margin-bottom:18px"></div>');
    [1, 0, 2].forEach(i => {
      const r = top[i]; if (!r) { pod.appendChild(h('<div></div>')); return; }
      const u = r.user || {};
      const el = h(`<div class="pc p${i + 1}" style="--i:${i}">${u.avatar ? `<img src="${esc(u.avatar)}" alt="">` : `<span class="ph"></span>`}<div style="font-size:22px">${['🥇', '🥈', '🥉'][i]}</div><b class="ell" style="display:block">${esc(u.name || 'Membre parti')}</b><div class="muted small">Niveau ${r.level} · ${num(r.xp)} XP</div></div>`);
      if (u.id) el.style.cursor = 'pointer', el.addEventListener('click', () => P.profile(ctx.g, u.id));
      pod.appendChild(el);
    });
    root.appendChild(pod);
    const card = h(`<div class="card" style="padding:8px 12px"></div>`);
    rows.forEach((r, i) => {
      const u = r.user || {};
      const el = h(`<div class="lb" style="cursor:pointer"><span class="rk ${i < 3 ? 'r' + (i + 1) : ''}">${i + 1}</span>${u.avatar ? `<img class="av" src="${esc(u.avatar)}" alt="">` : '<span class="av"></span>'}<div class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(u.name || 'Membre parti')}</b><div class="row small muted" style="gap:10px"><span>${num(r.messages)} messages</span></div><div class="meter" style="margin-top:6px;height:5px"><i style="width:${Math.min(100, r.into / Math.max(1, r.need) * 100)}%"></i></div></div><div style="text-align:right"><b style="font-size:16px">Niv. ${r.level}</b><div class="muted small">${num(r.xp)} XP</div></div></div>`);
      if (u.id) el.addEventListener('click', () => P.profile(ctx.g, u.id));
      card.appendChild(el);
    });
    root.appendChild(card);
    const reset = h(`<div class="row mt" style="justify-content:flex-end"><button class="btn danger sm" type="button">${I('refresh')}Remettre tout le classement à zéro</button></div>`);
    $('button', reset).addEventListener('click', async e => { if (await confirm('Remettre à zéro ?', 'Tout l’XP et les niveaux de ce serveur seront effacés. Les rôles déjà gagnés restent.', 'Tout effacer', true)) { await act(e.currentTarget, () => call('levels.reset', { g: ctx.g }), 'Classement remis à zéro'); root.innerHTML = ''; leaderboard(root, ctx); } });
    root.appendChild(reset);
  }
  function levelSettings(root) {
    return V.form(root, 'levels', [
      { sec: 'Gain d’XP', desc: 'Par message, au plus une fois par délai.', items: [
        { k: 'min', t: 'number', l: 'XP minimum', min: 1, max: 500, half: true },
        { k: 'max', t: 'number', l: 'XP maximum', min: 1, max: 1000, half: true },
        { k: 'cooldown', t: 'number', l: 'Délai entre deux gains', unit: 'secondes', min: 0, max: 3600 },
        { k: 'noXpChannels', t: 'channels', l: 'Salons sans XP', types: ['text', 'announce', 'category', 'forum'] },
        { k: 'noXpRoles', t: 'roles', l: 'Rôles sans XP' },
        { t: 'custom', render: (d, put, m, changed) => pairList(d, 'multipliers', m, changed, { label: 'Multiplicateurs', add: 'Multiplicateur', num: 'x', min: 1, max: 10, step: 0.5, def: 2, unit: '× l’XP' }) },
      ] },
      { sec: 'Passage de niveau', items: [
        { k: 'announce', t: 'seg', l: 'Annonce', opts: [['same', 'Dans le salon'], ['channel', 'Salon dédié'], ['dm', 'En privé'], ['off', 'Aucune']] },
        { k: 'channel', t: 'channel', l: 'Salon', if: d => d.announce === 'channel' },
        { k: 'message', t: 'textarea', l: 'Message', rows: 2, vars: ['user', 'level', 'xp'], if: d => d.announce !== 'off' },
      ] },
      { sec: 'Récompenses', desc: 'Rôles gagnés à un niveau donné.', items: [
        { t: 'custom', render: (d, put, m, changed) => pairList(d, 'rewards', m, changed, { label: '', add: 'Récompense', num: 'level', min: 1, max: 500, def: 5, prefix: 'Niveau', sort: true }) },
        { k: 'stack', t: 'toggle', l: 'Garder les anciennes récompenses', d: 'Sinon, seul le rôle du plus haut palier atteint est conservé.' },
      ] },
    ], { title: 'Niveaux', icon: 'trophy', desc: 'XP, classement et rôles récompenses.' });
  }
  function pairList(d, key, m, changed, o) {
    const w = h(`<div class="field">${o.label ? `<label>${esc(o.label)}</label>` : ''}<div class="stack" style="gap:8px"></div></div>`);
    const box = $('.stack', w);
    const paint = () => {
      box.innerHTML = '';
      if (o.sort) d[key].sort((a, b) => a[o.num] - b[o.num]);
      d[key].forEach((it, i) => {
        const r = h(`<div class="row" style="gap:8px">${o.prefix ? `<span class="small muted">${o.prefix}</span>` : ''}<input class="input sm" type="number" min="${o.min}" max="${o.max}" step="${o.step || 1}" style="width:84px">${o.unit ? `<span class="small muted" style="white-space:nowrap">${o.unit}</span>` : ''}<div class="grow" data-r></div><button class="btn ghost icon xs" type="button">${I('x')}</button></div>`);
        const n = $('input', r); n.value = it[o.num];
        n.addEventListener('input', () => { it[o.num] = Number(n.value) || o.min; changed(); });
        $('[data-r]', r).appendChild(V.pickOne(m, 'role', it.role, v => { it.role = v; changed(); }, { required: true, assignable: key === 'rewards', none: 'Choisir un rôle' }));
        $('button.xs', r).addEventListener('click', () => { d[key].splice(i, 1); paint(); changed(); });
        box.appendChild(r);
      });
      const a = h(`<button class="btn sm" type="button" style="align-self:flex-start">${I('plus')}${esc(o.add)}</button>`);
      a.addEventListener('click', () => { const x = { role: '' }; x[o.num] = o.def; d[key].push(x); paint(); changed(); });
      box.appendChild(a);
    };
    paint();
    return w;
  }

  /* ───────── Communauté : giveaways, suggestions, sondages ───────── */
  P.community = {
    title: 'Communauté',
    render(root, ctx) { tabbed(root, ctx, [['g', 'gift', 'Giveaways', giveaways], ['s', 'bulb', 'Suggestions', suggestions], ['p', 'poll', 'Sondages', polls]]); },
  };
  async function giveaways(root, ctx) {
    const m = await V.meta();
    const card = h(`<div class="card enter">${ROW('Giveaways', '', 'gift')}<div class="list divided" data-l></div></div>`);
    const nb = h(`<button class="btn primary sm" type="button">${I('plus')}Lancer un giveaway</button>`);
    $('.r', card).appendChild(nb);
    root.appendChild(card);
    const l = $('[data-l]', card);
    nb.addEventListener('click', async () => {
      const body = h(`<div class="stack"><div class="field"><label>Lot</label><input class="input" data-k="prize" maxlength="200" placeholder="Ex. : Nitro 1 mois"></div><div class="field"><label>Description</label><textarea class="textarea" data-k="description" rows="2" maxlength="1000"></textarea></div><div class="field"><label>Salon</label><div data-c></div></div>
        <div class="frow"><div class="field"><label>Durée</label><select class="select" data-k="duration"><option value="3600000">1 heure</option><option value="21600000">6 heures</option><option value="86400000" selected>1 jour</option><option value="259200000">3 jours</option><option value="604800000">1 semaine</option><option value="1209600000">2 semaines</option></select></div><div class="field"><label>Gagnants</label><input class="input" type="number" data-k="winners" min="1" max="20" value="1"></div></div>
        <div class="field"><label>Rôle requis</label><div data-r></div></div></div>`);
      const it = { channel: '', role: '' };
      $('[data-c]', body).appendChild(V.pickOne(m, 'channel', '', v => { it.channel = v; }, { required: true, none: 'Choisir un salon' }));
      $('[data-r]', body).appendChild(V.pickOne(m, 'role', '', v => { it.role = v; }, { none: 'Tout le monde' }));
      const md = modal({ title: 'Lancer un giveaway', icon: 'gift', body, foot: `<button class="btn ghost" data-n type="button">Annuler</button><button class="btn primary" data-y type="button">${I('gift')}Lancer</button>` });
      $('[data-n]', md.el).addEventListener('click', () => md.close());
      $('[data-y]', md.el).addEventListener('click', e => {
        $$('[data-k]', body).forEach(x => { it[x.dataset.k] = x.type === 'number' || x.dataset.k === 'duration' ? Number(x.value) : x.value; });
        if (!it.prize.trim()) return toast('Indique le lot', 'error');
        if (!it.channel) return toast('Choisis un salon', 'error');
        act(e.currentTarget, () => call('giveaway.create', { g: ctx.g, item: it }), 'Giveaway lancé').then(() => { md.close(); load(); }).catch(() => {});
      });
    });
    async function load() {
      l.innerHTML = ''; l.appendChild(V.loader());
      const rows = await call('giveaways.list', { g: ctx.g }).catch(e => { toast(e.message, 'error'); return []; });
      l.innerHTML = '';
      if (!rows.length) l.appendChild(h(V.empty('gift', 'Aucun giveaway', 'Lance un tirage au sort : les membres participent d’un clic.')));
      rows.forEach(x => {
        const live = !x.ended;
        const it = h(`<div class="item"><span class="av sq" style="background:${live ? 'rgba(139,92,246,.18)' : ''};color:${live ? 'var(--brand3)' : ''}">${I('gift')}</span><div class="tx"><b>${esc(x.prize)}</b><small>${live ? `Fin ${esc(ago(x.ends_at))} · ` : 'Terminé · '}${num(x.entrants.length)} participant${x.entrants.length > 1 ? 's' : ''} · ${x.winners} gagnant${x.winners > 1 ? 's' : ''}${x.winners_info && x.winners_info.length ? ' : ' + x.winners_info.map(w => esc((w && w.name) || '?')).join(', ') : ''}</small></div><div class="rt">${live ? '<span class="tag ok"><span class="pulse-dot"></span>En cours</span>' : '<span class="tag">Terminé</span>'}<button class="btn ghost icon sm" type="button">${I('more')}</button></div></div>`);
        $('button', it).addEventListener('click', ev => V.menu(ev.currentTarget, [
          live && { icon: 'check', label: 'Terminer maintenant', fn: () => act(null, () => call('giveaway.end', { g: ctx.g, id: x.id }), 'Giveaway terminé').then(load) },
          !live && { icon: 'refresh', label: 'Nouveau tirage', fn: () => act(null, () => call('giveaway.reroll', { g: ctx.g, id: x.id }), 'Nouveau gagnant tiré').then(load) },
          '-',
          { icon: 'trash', label: 'Supprimer', danger: true, fn: async () => { if (await confirm('Supprimer ce giveaway ?', 'Le message sera supprimé de Discord.', 'Supprimer', true)) act(null, () => call('giveaway.delete', { g: ctx.g, id: x.id })).then(load); } },
        ]));
        l.appendChild(it);
      });
    }
    load();
    ctx.on('event', e => { if (e.g === ctx.g && /^giveaway/.test(e.e.kind)) load(); });
  }
  async function suggestions(root, ctx) {
    const list = h(`<div class="card mt" style="--i:2">${ROW('Suggestions reçues', '', 'inbox', 'blue')}<div class="list divided" data-l></div></div>`);
    await V.form(root, 'suggestions', [
      { sec: 'Fonctionnement', desc: 'Les membres proposent avec /suggestion, la communauté vote.', items: [
        { k: 'channel', t: 'channel', l: 'Salon des suggestions' },
        { k: 'threads', t: 'toggle', l: 'Ouvrir un fil de discussion par suggestion' },
        { k: 'anonymous', t: 'toggle', l: 'Masquer l’auteur' },
      ] },
    ], { title: 'Suggestions', icon: 'bulb', desc: 'Boîte à idées avec votes.', after: list });
    const l = $('[data-l]', list);
    const ST = { pending: ['En attente', ''], approved: ['Acceptée', 'ok'], denied: ['Refusée', 'bad'], considered: ['À l’étude', 'blue'], done: ['Réalisée', 'brand'] };
    async function load() {
      l.innerHTML = '';
      const rows = await call('suggestions.list', { g: ctx.g }).catch(() => []);
      if (!rows.length) l.appendChild(h(V.empty('bulb', 'Aucune suggestion')));
      rows.forEach(s => {
        const st = ST[s.status] || ST.pending;
        const it = h(`<div class="item" style="align-items:flex-start">${V.avatar(s.user && s.user.avatar, s.user && s.user.name)}<div class="tx"><div class="row" style="gap:8px"><b style="display:inline">${esc((s.user && s.user.name) || 'Membre')}</b><span class="tag ${st[1]}">${st[0]}</span><span class="muted small">#${s.id} · ${esc(ago(s.created_at))}</span></div><div style="white-space:pre-wrap;margin-top:4px">${esc(s.content)}</div>${s.response ? `<div class="muted small" style="margin-top:4px">Réponse : ${esc(s.response)}</div>` : ''}</div><div class="rt"><span class="tag ok">▲ ${s.up.length}</span><span class="tag bad">▼ ${s.down.length}</span><button class="btn ghost icon sm" type="button">${I('more')}</button></div></div>`);
        $('button', it).addEventListener('click', async () => {
          const r = await ask('Répondre à la suggestion', [{ k: 'status', l: 'Statut', t: 'select', v: s.status, opts: Object.entries(ST).map(([k, v]) => [k, v[0]]) }, { k: 'response', l: 'Réponse publique (optionnel)', t: 'textarea', v: s.response || '' }], 'Mettre à jour', { icon: 'bulb' });
          if (r) act(null, () => call('suggestion.status', { g: ctx.g, id: s.id, status: r.status, response: r.response }), 'Suggestion mise à jour').then(load);
        });
        l.appendChild(it);
      });
    }
    load();
  }
  async function polls(root, ctx) {
    const m = await V.meta();
    const card = h(`<div class="card enter">${ROW('Sondages', '', 'poll', 'blue')}<div class="stack" data-l></div></div>`);
    const nb = h(`<button class="btn primary sm" type="button">${I('plus')}Nouveau sondage</button>`);
    $('.r', card).appendChild(nb);
    root.appendChild(card);
    const l = $('[data-l]', card);
    nb.addEventListener('click', () => {
      const it = { channel: '', options: ['', ''] };
      const body = h(`<div class="stack"><div class="field"><label>Question</label><input class="input" data-q maxlength="250"></div><div class="field"><label>Salon</label><div data-c></div></div><div class="field"><label>Réponses</label><div class="stack" style="gap:8px" data-o></div></div><div class="field"><label>Durée</label><select class="select" data-h><option value="0">Sans fin</option><option value="1">1 heure</option><option value="24" selected>1 jour</option><option value="72">3 jours</option><option value="168">1 semaine</option></select></div></div>`);
      $('[data-c]', body).appendChild(V.pickOne(m, 'channel', '', v => { it.channel = v; }, { required: true, none: 'Choisir un salon' }));
      const ob = $('[data-o]', body);
      const paintO = () => {
        ob.innerHTML = '';
        it.options.forEach((o, i) => { const r = h(`<div class="row" style="gap:8px"><span class="tag" style="width:26px;justify-content:center">${i + 1}</span><input class="input sm grow" maxlength="80" placeholder="Réponse ${i + 1}"><button class="btn ghost icon xs" type="button">${I('x')}</button></div>`); $('input', r).value = o; $('input', r).addEventListener('input', e => { it.options[i] = e.target.value; }); $('button', r).addEventListener('click', () => { if (it.options.length > 2) { it.options.splice(i, 1); paintO(); } }); ob.appendChild(r); });
        if (it.options.length < 10) { const a = h(`<button class="btn sm" type="button" style="align-self:flex-start">${I('plus')}Réponse</button>`); a.addEventListener('click', () => { it.options.push(''); paintO(); }); ob.appendChild(a); }
      };
      paintO();
      const md = modal({ title: 'Nouveau sondage', icon: 'poll', body, foot: `<button class="btn ghost" data-n type="button">Annuler</button><button class="btn primary" data-y type="button">${I('send')}Publier</button>` });
      $('[data-n]', md.el).addEventListener('click', () => md.close());
      $('[data-y]', md.el).addEventListener('click', e => {
        const q = $('[data-q]', body).value.trim(); const opts = it.options.map(x => x.trim()).filter(Boolean);
        if (!q) return toast('Écris la question', 'error');
        if (opts.length < 2) return toast('Au moins deux réponses', 'error');
        if (!it.channel) return toast('Choisis un salon', 'error');
        act(e.currentTarget, () => call('poll.create', { g: ctx.g, channel: it.channel, question: q, options: opts, hours: Number($('[data-h]', body).value) }), 'Sondage publié').then(() => { md.close(); load(); }).catch(() => {});
      });
    });
    async function load() {
      l.innerHTML = '';
      const rows = await call('polls.list', { g: ctx.g }).catch(() => []);
      if (!rows.length) l.appendChild(h(V.empty('poll', 'Aucun sondage')));
      rows.forEach(p => {
        const counts = p.options.map((o, i) => Object.values(p.votes).filter(v => (Array.isArray(v) ? v : [v]).includes(i)).length);
        const total = counts.reduce((a, b) => a + b, 0);
        const el = h(`<div class="card flat"><div class="row" style="margin-bottom:12px"><b class="grow">${esc(p.question)}</b>${p.ended ? '<span class="tag">Terminé</span>' : `<span class="tag ok"><span class="pulse-dot"></span>${p.ends_at ? 'Fin ' + esc(ago(p.ends_at)) : 'En cours'}</span><button class="btn ghost xs" type="button">Clore</button>`}</div>
          <div class="stack" style="gap:10px">${p.options.map((o, i) => { const pc = total ? Math.round(counts[i] / total * 100) : 0; return `<div><div class="row small" style="margin-bottom:5px"><span class="grow">${esc(o)}</span><span class="muted">${counts[i]} · ${pc} %</span></div><div class="meter"><i style="width:${pc}%"></i></div></div>`; }).join('')}</div><div class="muted small" style="margin-top:10px">${num(total)} vote${total > 1 ? 's' : ''} · ${esc(dateTime(p.created_at))}</div></div>`);
        const b = $('.row button', el);
        if (b) b.addEventListener('click', () => act(b, () => call('poll.end', { g: ctx.g, id: p.id }), 'Sondage clos').then(load));
        l.appendChild(el);
      });
    }
    load();
  }

  /* ───────── Journaux ───────── */
  const LOGS = [['messageDelete', 'Messages supprimés'], ['messageEdit', 'Messages modifiés'], ['memberJoin', 'Arrivées'], ['memberLeave', 'Départs'], ['memberRoles', 'Rôles des membres'], ['nickname', 'Pseudos'], ['ban', 'Bannissements'], ['moderation', 'Sanctions'], ['tickets', 'Tickets'], ['voice', 'Salons vocaux'], ['channels', 'Création et suppression de salons'], ['roles', 'Création et suppression de rôles'], ['invites', 'Invitations']];
  P.logs = {
    title: 'Journaux',
    render(root, ctx) { tabbed(root, ctx, [['f', 'activity', 'Activité', feed], ['c', 'sliders', 'Salon de logs', logSettings]]); },
  };
  async function feed(root, ctx) {
    const groups = [['', 'Tout'], ['member', 'Membres'], ['mod', 'Modération'], ['ticket', 'Tickets'], ['automod', 'AutoMod'], ['message', 'Messages'], ['other', 'Autres']];
    const seg = h('<div class="seg" style="margin-bottom:14px"></div>');
    let grp = '';
    groups.forEach(([k, l]) => { const b = h(`<button type="button" class="${k === '' ? 'on' : ''}">${l}</button>`); b.addEventListener('click', () => { $$('button', seg).forEach(x => x.classList.remove('on')); b.classList.add('on'); grp = k; load(true); }); seg.appendChild(b); });
    root.appendChild(seg);
    const card = h('<div class="card" style="padding:10px 18px"><div class="feed"></div><div class="row" style="justify-content:center;padding:10px" hidden data-more><button class="btn sm" type="button">Plus ancien</button></div></div>');
    root.appendChild(card);
    const f = $('.feed', card);
    let before = 0;
    const kinds = () => grp === '' ? null : grp === 'other' ? Object.keys(P.EV).filter(k => !/^(member|mod|ticket|automod|message)/.test(k)) : Object.keys(P.EV).filter(k => k.startsWith(grp));
    async function load(reset, btn) {
      if (reset) { before = 0; f.innerHTML = ''; f.appendChild(V.loader()); }
      const p = call('events.list', { g: ctx.g, limit: 60, before, kinds: kinds() });
      const rows = await (btn ? act(btn, () => p) : p.catch(e => { toast(e.message, 'error'); return []; }));
      if (reset) f.innerHTML = '';
      if (!rows.length && reset) f.appendChild(h(V.empty('activity', 'Aucun événement')));
      rows.forEach(e => { const el = P.evEl(e); el.querySelector('small').textContent = dateTime(e.created_at) + ' · ' + ago(e.created_at); if (e.user_id) { el.style.cursor = 'pointer'; el.addEventListener('click', () => P.profile(ctx.g, e.user_id)); } f.appendChild(el); });
      if (rows.length) before = rows[rows.length - 1].id;
      $('[data-more]', card).hidden = rows.length < 60;
    }
    $('[data-more] button', card).addEventListener('click', e => load(false, e.currentTarget));
    ctx.on('event', m => { if (m.g !== ctx.g) return; const ks = kinds(); if (ks && !ks.includes(m.e.kind)) return; const em = $('.empty', f); if (em) em.remove(); f.prepend(P.evEl(m.e, true)); });
    load(true);
  }
  function logSettings(root) {
    return V.form(root, 'logs', [
      { sec: 'Salon', desc: 'Rempart y écrit tout ce qui se passe sur le serveur.', items: [
        { k: 'channel', t: 'channel', l: 'Salon des logs' },
        { k: 'ignoreChannels', t: 'channels', l: 'Salons ignorés' },
      ] },
      { sec: 'Événements', items: LOGS.map(([k, l]) => ({ k: 'events.' + k, t: 'toggle', l })) },
    ], { title: 'Journaux', icon: 'list', desc: 'Historique complet dans un salon privé.' });
  }

  /* ───────── Commandes ───────── */
  const CAT = { general: ['Général', 'info'], moderation: ['Modération', 'shield'], tickets: ['Tickets', 'ticket'], levels: ['Niveaux', 'trophy'], community: ['Communauté', 'smile'], tools: ['Outils', 'zap'] };
  P.commands = {
    title: 'Commandes',
    render(root, ctx) { tabbed(root, ctx, [['b', 'slash', 'Intégrées', builtin], ['c', 'plus', 'Personnalisées', custom]]); },
  };
  async function builtin(root) {
    const cfg = await V.config();
    let off = new Set(cfg.disabledCommands);
    const cats = {};
    S.catalog.forEach(c => (cats[c.cat] = cats[c.cat] || []).push(c));
    const wrap = h('<div class="grid g2 enter"></div>');
    const save = V.debounce(async () => { try { await V.patch('disabledCommands', [...off]); toast('Commandes mises à jour sur Discord'); } catch (e) { toast(e.message, 'error'); } }, 700);
    Object.entries(cats).forEach(([k, list], i) => {
      const c = CAT[k] || [k, 'slash'];
      const card = h(`<div class="card" style="--i:${i}">${ROW(c[0], `${list.length} commande${list.length > 1 ? 's' : ''}`, c[1])}<div data-l></div></div>`);
      list.forEach(cmd => {
        const r = h(`<div class="toggle-row"><div class="t"><b class="mono" style="font-weight:600">/${esc(cmd.name)}</b><small>${esc(cmd.description)}</small></div></div>`);
        r.appendChild(V.switchEl(!off.has(cmd.name), v => { v ? off.delete(cmd.name) : off.add(cmd.name); save(); }));
        $('[data-l]', card).appendChild(r);
      });
      wrap.appendChild(card);
    });
    root.appendChild(wrap);
  }
  async function custom(root, ctx) {
    const list = h('<div class="stack"></div>');
    const add = h(`<button class="btn primary" type="button">${I('plus')}Nouvelle commande</button>`);
    const f = await V.form(root, 'commands', [], { title: 'Commandes personnalisées', icon: 'slash', desc: 'Des réponses toutes prêtes : /regles, /ip, /boutique…', toggle: false, actions: [add], after: list });
    $('.card', root).remove();
    const d = f.draft;
    const paint = () => {
      list.innerHTML = '';
      if (!d.length) list.appendChild(h(`<div class="card">${V.empty('slash', 'Aucune commande', 'Crée une commande qui répond un texte ou un encadré.')}</div>`));
      d.forEach((c, i) => {
        const el = h(`<div class="card" style="padding:0"><div class="ed-item" style="border:0;background:none"><div class="eh"><span class="em">${I('slash')}</span><div class="grow" style="min-width:0"><b class="mono" style="display:block">/${esc(c.name || '…')}</b><small class="muted ell" style="display:block">${esc(c.description || '')}</small></div><button class="btn ghost icon xs" type="button" data-del>${I('trash')}</button>${I('chevron', 'chev')}</div><div class="eb" hidden><div class="grid g2" style="align-items:start"><div class="stack" data-f></div><div data-p></div></div></div></div></div>`);
        const ed = $('.ed-item', el);
        $('.eh', el).addEventListener('click', e => { if (e.target.closest('button')) return; ed.classList.toggle('open'); $('.eb', el).hidden = !ed.classList.contains('open'); });
        $('[data-del]', el).addEventListener('click', () => { d.splice(i, 1); paint(); f.changed(); });
        const prev = () => { const b = $('[data-p]', el); b.innerHTML = ''; b.appendChild(V.preview(c.embed ? { embed: { title: c.title, description: c.response, color: c.color, image: c.image } } : { content: c.response })); $('.eh b', el).textContent = '/' + (c.name || '…'); };
        const ch = () => { c.name = String(c.name || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32); f.changed(); prev(); };
        [{ k: 'name', t: 'text', l: 'Nom', max: 32, ph: 'regles' }, { k: 'description', t: 'text', l: 'Description', max: 100 }, { k: 'response', t: 'textarea', l: 'Réponse', rows: 4, vars: ['user', 'server', 'count'] }, { k: 'embed', t: 'toggle', l: 'Dans un encadré' }, { k: 'title', t: 'text', l: 'Titre' }, { k: 'color', t: 'color', l: 'Couleur' }, { k: 'image', t: 'url', l: 'Image' }, { k: 'ephemeral', t: 'toggle', l: 'Visible uniquement par celui qui tape la commande' }].forEach(def => $('[data-f]', el).appendChild(V.field(def, c, f.m, ch)));
        prev();
        list.appendChild(el);
      });
    };
    add.addEventListener('click', () => { if (d.length >= 50) return toast('50 commandes au maximum', 'error'); d.push({ name: 'commande' + (d.length + 1), description: 'Ma commande', response: '', embed: true, ephemeral: false, title: '', color: '', image: '' }); paint(); f.changed(); const last = list.lastElementChild; last.querySelector('.eh').click(); });
    paint();
  }

  /* ───────── Compteurs et FiveM ───────── */
  P.counters = {
    title: 'Compteurs et FiveM',
    render(root, ctx) { tabbed(root, ctx, [['c', 'gauge', 'Compteurs', counters], ['f', 'game', 'Statut FiveM', fivem]]); },
  };
  const TPL = [['👥 Membres : {members}', 'Membres'], ['🟢 En ligne : {online}', 'En ligne'], ['🙋 Humains : {humans}', 'Humains'], ['🤖 Bots : {bots}', 'Bots'], ['💎 Boosts : {boosts}', 'Boosts'], ['🎫 Tickets : {tickets}', 'Tickets ouverts']];
  async function counters(root, ctx) {
    const list = h('<div class="card mt" style="--i:2"><div class="list divided" data-l></div></div>');
    const f = await V.form(root, 'counters', [], { title: 'Compteurs', icon: 'gauge', desc: 'Des salons vocaux dont le nom affiche une statistique en direct (mise à jour toutes les 10 minutes, limite de Discord).', after: list });
    $('.card', root).remove();
    const d = f.draft;
    const add = h(`<div class="row wrap" style="gap:8px;--i:1"></div>`);
    TPL.forEach(([t, l]) => { const b = h(`<button class="chip add" type="button">${I('plus')}${esc(l)}</button>`); b.addEventListener('click', async () => { if (V.activeForm.dirty()) { V.activeForm.shake(); return; } try { const c = await act(b, () => call('counter.create', { g: ctx.g, template: t }, 30000), 'Compteur créé'); S.cfg[ctx.g] = c; S.meta[ctx.g] = null; App.render(); } catch (e) { /* */ } }); add.appendChild(b); });
    $('.module-head', root).after(add); add.style.marginBottom = '4px';
    const l = $('[data-l]', list);
    const paint = () => {
      l.innerHTML = '';
      if (!d.items.length) l.appendChild(h(V.empty('gauge', 'Aucun compteur', 'Choisis un modèle ci-dessus : Rempart crée le salon vocal.')));
      d.items.forEach((it, i) => {
        const r = h(`<div class="item"><span class="av sq">${I('voice')}</span><div class="tx" style="display:grid;gap:4px"><input class="input sm"><small>Variables : {members} {online} {humans} {bots} {boosts} {tickets} {channels} {roles} · salon ${esc(V.chName(f.m, it.channel) || 'supprimé')}</small></div><button class="btn ghost icon xs" type="button">${I('x')}</button></div>`);
        const inp = $('input', r); inp.value = it.template;
        inp.addEventListener('input', () => { it.template = inp.value; f.changed(); });
        $('button', r).addEventListener('click', () => { d.items.splice(i, 1); paint(); f.changed(); });
        l.appendChild(r);
      });
    };
    paint();
  }
  async function fivem(root, ctx) {
    const test = h(`<div class="card mt" style="--i:2">${ROW('Test', 'Interroge le serveur maintenant', 'activity', 'green')}<div data-r class="muted">—</div></div>`);
    const tb = h(`<button class="btn sm" type="button">${I('play')}Tester</button>`);
    $('.r', test).appendChild(tb);
    const f = await V.form(root, 'fivem', [
      { sec: 'Serveur', items: [
        { k: 'address', t: 'text', l: 'Adresse', ph: '127.0.0.1:30120', d: 'IP:port du serveur FiveM (le port HTTP, souvent 30120).' },
        { k: 'connect', t: 'text', l: 'Commande de connexion affichée', ph: 'connect play.monserveur.fr' },
      ] },
      { sec: 'Message de statut', desc: 'Un encadré mis à jour en continu : en ligne, joueurs, liste.', items: [
        { k: 'channel', t: 'channel', l: 'Salon' },
        { k: 'title', t: 'text', l: 'Titre', ph: 'Nom du serveur', half: true },
        { k: 'interval', t: 'number', l: 'Rafraîchir toutes les', unit: 'secondes', min: 30, max: 3600, half: true },
        { k: 'image', t: 'url', l: 'Logo (lien)' },
      ] },
    ], { title: 'Statut FiveM', icon: 'game', desc: 'Affiche l’état de ton serveur FiveM sur Discord.', after: test });
    tb.addEventListener('click', async () => {
      const box = $('[data-r]', test);
      try {
        const s = await act(tb, () => call('fivem.test', { address: f.draft.address }, 20000));
        box.innerHTML = s.online ? `<div class="row wrap" style="gap:10px"><span class="tag ok"><span class="pulse-dot"></span>En ligne</span><b>${esc(s.name || '')}</b><span>${num(s.players.length)} / ${num(s.max)} joueurs</span></div>` : '<span class="tag bad">Hors ligne ou injoignable</span>';
      } catch (e) { box.textContent = e.message; }
    });
  }

  /* ───────── Réglages du serveur ───────── */
  P.gsettings = {
    title: 'Réglages du serveur',
    async render(root, ctx) {
      const danger = h(`<div class="card mt" style="--i:2;border-color:rgba(248,113,113,.25)">${ROW('Zone sensible', '', 'alert', 'red')}
        <div class="toggle-row"><div class="t"><b>Réinitialiser un module</b><small>Remet ses réglages par défaut.</small></div><select class="select sm" style="width:auto" data-sec>${[['welcome', 'Accueil'], ['verification', 'Vérification'], ['tickets', 'Tickets'], ['automod', 'AutoMod'], ['logs', 'Journaux'], ['levels', 'Niveaux'], ['moderation', 'Modération']].map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select><button class="btn sm" type="button" data-reset>Réinitialiser</button></div>
        <div class="toggle-row"><div class="t"><b>Retirer Rempart de ce serveur</b><small>Le bot quitte le serveur. Ses données restent sur ce PC si tu le réinvites.</small></div><button class="btn danger sm" type="button" data-leave>${I('logout')}Quitter le serveur</button></div></div>`);
      const backup = h(`<div class="card mt" style="--i:1">${ROW('Sauvegarde', 'Configuration, tickets, sanctions, niveaux, statistiques et transcripts de ce serveur.', 'archive', 'blue')}
        <div class="toggle-row"><div class="t"><b>Exporter</b><small>Enregistre un fichier .json.</small></div><button class="btn sm" type="button" data-exp>${I('download')}Exporter</button></div>
        <div class="toggle-row"><div class="t"><b>Importer</b><small>Remplace les données de ce serveur par celles du fichier.</small></div><button class="btn sm" type="button" data-imp>${I('upload')}Importer</button><input type="file" accept=".json,application/json" hidden></div></div>`);
      $('[data-exp]', backup).addEventListener('click', e => act(e.currentTarget, async () => {
        const data = await call('backup.export', { g: ctx.g }, 60000);
        const g = V.guild();
        const slug = String(g ? g.name : ctx.g).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'serveur';
        const r = await Platform.saveFile(`Rempart-${slug}-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data));
        if (!r) return;
        toast(`Sauvegarde enregistrée${r.where ? ' : ' + r.where : ''}`);
      }).catch(() => {}));
      const file = $('input[type=file]', backup);
      $('[data-imp]', backup).addEventListener('click', () => { file.value = ''; file.click(); });
      file.addEventListener('change', async () => {
        const f = file.files && file.files[0];
        if (!f) return;
        let data;
        try { data = JSON.parse(await f.text()); } catch (e) { data = null; }
        if (!data || data.format !== 'rempart-backup') return toast('Ce fichier n’est pas une sauvegarde Rempart.', 'error');
        const g = V.guild();
        const from = data.name ? `<b>${esc(data.name)}</b>` : 'un serveur';
        const when = data.exportedAt ? new Date(data.exportedAt).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) : '';
        const n = k => (data.tables && Array.isArray(data.tables[k]) ? data.tables[k].length : 0);
        if (!await confirm('Importer la sauvegarde ?', `Sauvegarde de ${from}${when ? ' du ' + esc(when) : ''} : ${n('tickets')} ticket${n('tickets') > 1 ? 's' : ''}, ${n('sanctions')} sanction${n('sanctions') > 1 ? 's' : ''}, ${n('levels')} membre${n('levels') > 1 ? 's' : ''} classé${n('levels') > 1 ? 's' : ''}.<br>Les données actuelles de <b>${esc(g ? g.name : 'ce serveur')}</b> seront remplacées.`, 'Importer', true)) return;
        const btn = $('[data-imp]', backup);
        act(btn, () => call('backup.import', { g: ctx.g, data }, 120000)).then(r => {
          delete S.cfg[ctx.g];
          if (S.meta) delete S.meta[ctx.g];
          toast(`Sauvegarde importée : ${r.tickets} ticket${r.tickets > 1 ? 's' : ''}, ${r.sanctions} sanction${r.sanctions > 1 ? 's' : ''}`);
          App.render();
        }).catch(() => {});
      });
      $('[data-reset]', danger).addEventListener('click', async e => { const sec = $('[data-sec]', danger).value; if (await confirm('Réinitialiser ?', 'Les réglages de ce module reviendront à ceux par défaut.', 'Réinitialiser', true)) { S.cfg[ctx.g] = await act(e.currentTarget, () => call('config.reset', { g: ctx.g, section: sec }), 'Module réinitialisé'); } });
      $('[data-leave]', danger).addEventListener('click', async e => { const g = V.guild(); if (await confirm('Retirer Rempart ?', `Le bot va quitter <b>${esc(g ? g.name : 'ce serveur')}</b>. Tu pourras le réinviter à tout moment.`, 'Quitter le serveur', true)) { await act(e.currentTarget, () => call('guild.leave', { g: ctx.g }), 'Rempart a quitté le serveur'); App.go(null, 'home'); } });
      await V.form(root, 'general', [
        { sec: 'Apparence', desc: 'Utilisée par tous les messages de Rempart sur ce serveur.', items: [
          { k: 'color', t: 'color', l: 'Couleur principale' },
          { k: 'nickname', t: 'text', l: 'Pseudo du bot sur ce serveur', max: 32, ph: 'Rempart' },
          { k: 'footer', t: 'text', l: 'Pied des encadrés', max: 200, ph: 'Ex. : ZELY RP · Support' },
        ] },
        { sec: 'Équipe', desc: 'Peut utiliser les commandes de modération et gérer les tickets.', items: [
          { k: 'staffRoles', t: 'roles', l: 'Rôles staff' },
        ] },
      ], { title: 'Réglages du serveur', icon: 'sliders', desc: 'Identité de Rempart et équipe de modération.', toggle: false, after: [backup, danger] });
    },
  };
})();
