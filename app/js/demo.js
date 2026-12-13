/* Rempart — démo : un faux PC avec des données fictives (aperçu et captures). */
(function () {
  'use strict';
  const DEF = window.VIGIL_DEFAULTS;
  const now = Date.now();
  const H = 3600000, D = 86400000;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const clone = v => JSON.parse(JSON.stringify(v));
  const av = n => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${(n * 47) % 360},70%,62%)"/><stop offset="1" stop-color="hsl(${(n * 47 + 60) % 360},70%,42%)"/></linearGradient></defs><rect width="64" height="64" fill="url(#a)"/><circle cx="32" cy="26" r="11" fill="rgba(255,255,255,.85)"/><path d="M12 58c3-12 11-18 20-18s17 6 20 18" fill="rgba(255,255,255,.85)"/></svg>`)}`;
  const gicon = (t, a, b) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="128" height="128" fill="url(#g)"/><text x="64" y="80" font-family="Segoe UI,Arial" font-weight="800" font-size="46" fill="#fff" text-anchor="middle">${t}</text></svg>`)}`;

  const NAMES = ['Lyna', 'Maxence', 'Sacha', 'Inès', 'Noah', 'Jade', 'Rayan', 'Léa', 'Enzo', 'Chloé', 'Mathis', 'Zoé', 'Hugo', 'Manon', 'Nolan', 'Camille', 'Yanis', 'Eva', 'Théo', 'Lou', 'Adam', 'Mila', 'Kylian', 'Romane', 'Ethan', 'Nina', 'Lucas', 'Sarah', 'Axel', 'Clara'];
  const SUF = ['', '_rp', '77', 'x', '_off', 'Tv', '.fr', '54', '_57', 'Gz'];
  const users = NAMES.map((n, i) => ({ id: String(400000000000000000 + i * 7919), name: n + (i % 3 ? '' : ' ' + pick(['B.', 'M.', 'L.', 'D.'])), user: n.toLowerCase() + pick(SUF), avatar: av(i) }));
  const GUILDS = [
    { id: '1388460485199925322', name: 'ZELY RP', icon: gicon('ZR', '#7C3AED', '#2563EB'), members: 1284, boosts: 14, tier: 2, openTickets: 3, color: '#8B5CF6', admin: true },
    { id: '1288460485199925311', name: 'Turbo Lorraine', icon: gicon('TL', '#F97316', '#DC2626'), members: 342, boosts: 3, tier: 1, openTickets: 1, color: '#F97316', admin: true },
    { id: '1188460485199925300', name: 'Zelyvaro Studio', icon: gicon('Z', '#0EA5E9', '#6366F1'), members: 96, boosts: 0, tier: 0, openTickets: 0, color: '#0EA5E9', admin: false },
  ].map(g => Object.assign(g, { banner: null, owner: users[0].id, joined: now - 240 * D }));
  const MODS = { '1388460485199925322': { tickets: true, welcome: true, verification: true, autorole: true, automod: true, logs: true, levels: true, suggestions: true, counters: true, fivem: true }, '1288460485199925311': { tickets: true, welcome: true, verification: false, autorole: true, automod: true, logs: true, levels: false, suggestions: false, counters: false, fivem: false }, '1188460485199925300': { tickets: false, welcome: true, verification: false, autorole: false, automod: false, logs: false, levels: true, suggestions: false, counters: false, fivem: false } };
  GUILDS.forEach(g => { g.modules = MODS[g.id]; });

  const CH = (gid) => {
    const c = [];
    let pos = 0;
    const cat = (name) => { const id = gid.slice(0, 10) + String(100 + pos); c.push({ id, name, type: 'category', parent: null, pos: pos++ }); return id; };
    const ch = (name, type, parent) => { const id = gid.slice(0, 10) + String(100 + pos); c.push({ id, name, type, parent, pos: pos++ }); return id; };
    const info = cat('📌 Informations'); ch('📜・règlement', 'text', info); ch('📢・annonces', 'announce', info); ch('👋・bienvenue', 'text', info); ch('🎁・giveaways', 'text', info);
    const gen = cat('💬 Communauté'); ch('💬・général', 'text', gen); ch('📸・médias', 'text', gen); ch('💡・suggestions', 'text', gen); ch('🎮・statut-serveur', 'text', gen);
    const sup = cat('🎫 Support'); ch('🎫・ouvrir-un-ticket', 'text', sup);
    cat('📁 Tickets'); cat('🗄️ Archives');
    const staff = cat('🛡️ Staff'); ch('🛡️・logs', 'text', staff); ch('🔨・modération', 'text', staff);
    const voc = cat('🔊 Vocal'); ch('Salon vocal', 'voice', voc); ch('Réunion staff', 'voice', voc);
    return c;
  };
  const ROLES = [['Fondateur', '#F43F5E', 3], ['Administrateur', '#EF4444', 4], ['Modérateur', '#F59E0B', 8], ['Support', '#22C55E', 6], ['Rempart', '#8B5CF6', 1], ['Booster', '#F472B6', 14], ['Whitelist', '#38BDF8', 640], ['Membre', '#A1A1AA', 1100], ['Non vérifié', null, 42], ['Notifications', null, 380]];
  const META = {};
  GUILDS.forEach(g => {
    META[g.id] = {
      channels: CH(g.id),
      roles: ROLES.map((r, i) => ({ id: g.id.slice(0, 9) + String(500 + i), name: r[0], color: r[1], pos: 20 - i, managed: r[0] === 'Rempart', members: r[2], editable: i > 4 })),
      emojis: [], me: { top: 16, admin: g.admin },
    };
  });
  const chId = (g, part) => (META[g].channels.find(c => c.name.includes(part)) || {}).id || '';
  const roleId = (g, n) => (META[g].roles.find(r => r.name === n) || {}).id || '';

  const CFG = {};
  GUILDS.forEach(g => {
    const c = clone(DEF);
    c.general.color = g.color; c.general.staffRoles = [roleId(g.id, 'Modérateur'), roleId(g.id, 'Support')]; c.general.footer = g.name + ' · Support';
    const m = g.modules;
    Object.keys(m).forEach(k => { if (c[k] && 'enabled' in c[k]) c[k].enabled = m[k]; });
    c.welcome.channel = chId(g.id, 'bienvenue');
    c.welcome.image = '';
    c.verification.channel = chId(g.id, 'règlement'); c.verification.role = roleId(g.id, 'Membre'); c.verification.removeRole = roleId(g.id, 'Non vérifié');
    c.autorole.roles = [roleId(g.id, 'Non vérifié')];
    c.tickets.panelChannel = chId(g.id, 'ouvrir-un-ticket'); c.tickets.category = chId(g.id, 'Tickets'); c.tickets.archiveCategory = chId(g.id, 'Archives'); c.tickets.staffRoles = [roleId(g.id, 'Support')]; c.tickets.logChannel = chId(g.id, 'logs');
    c.logs.channel = chId(g.id, 'logs'); c.moderation.logChannel = chId(g.id, 'modération');
    c.automod.mediaOnly = [chId(g.id, 'médias')]; c.automod.words = { enabled: true, list: ['arnaque', 'free nitro', 'discord.gift'] };
    c.levels.rewards = [{ level: 5, role: roleId(g.id, 'Whitelist') }, { level: 20, role: roleId(g.id, 'Booster') }];
    c.suggestions.channel = chId(g.id, 'suggestions');
    c.fivem = { enabled: m.fivem, address: '51.75.12.34:30120', channel: chId(g.id, 'statut-serveur'), message: '', interval: 60, connect: 'connect play.zelyrp.fr', title: 'ZELY RP', image: '' };
    c.counters.items = m.counters ? [{ channel: chId(g.id, 'Salon vocal'), template: '👥 Membres : {members}' }] : [];
    c.roles.panels = g.id === GUILDS[0].id ? [{ id: 'p1', title: '🔔 Notifications', description: 'Choisis les annonces que tu veux recevoir.', color: '', style: 'buttons', mode: 'multi', channel: chId(g.id, 'annonces'), message: '123', roles: [{ role: roleId(g.id, 'Notifications'), label: 'Annonces', emoji: '📢' }, { role: roleId(g.id, 'Whitelist'), label: 'Événements RP', emoji: '🎭' }] }] : [];
    c.commands = [{ name: 'ip', description: 'Adresse du serveur FiveM', response: 'Connecte-toi avec **F8** puis `connect play.zelyrp.fr`', embed: true, ephemeral: false, title: '🎮 Rejoindre ZELY RP', color: '', image: '' }];
    CFG[g.id] = c;
  });

  const KINDS = ['member.join', 'member.join', 'member.verify', 'ticket.open', 'level.up', 'automod', 'member.leave', 'mod.warn', 'ticket.close', 'suggestion.new', 'command', 'member.boost', 'mod.timeout', 'giveaway.start'];
  const EVENTS = {};
  GUILDS.forEach(g => {
    const list = [];
    for (let i = 0; i < 90; i++) {
      const u = pick(users), k = pick(KINDS);
      const data = k === 'ticket.open' ? { number: 140 - i, type: 'support' } : k === 'level.up' ? { level: 3 + Math.floor(rnd() * 30) } : k === 'automod' ? { reason: pick(['Lien interdit', 'Mot interdit', 'Spam', 'Invitation Discord']) } : k === 'command' ? { name: pick(['rang', 'ip', 'ticket', 'classement', 'suggestion']) } : k === 'mod.warn' || k === 'mod.timeout' ? { reason: pick(['Spam', 'Irrespect', 'HRP en jeu', 'Pub']), byName: 'Rempart', duration: k === 'mod.timeout' ? 3600000 : null } : k === 'giveaway.start' ? { prize: 'Nitro 1 mois' } : null;
      list.push({ id: 1000 - i, kind: k, user_id: u.id, data, created_at: now - i * (37 * 60000) - Math.floor(rnd() * 600000), who: { id: u.id, name: u.name, avatar: u.avatar } });
    }
    EVENTS[g.id] = list;
  });
  const STATS = g => Array.from({ length: 30 }, (_, i) => {
    const d = new Date(now - (29 - i) * D);
    const f = g.members / 1284;
    const wave = 1 + Math.sin(i / 3.2) * 0.35 + i / 60;
    return { day: d.toISOString().slice(0, 10), joins: Math.round((8 + rnd() * 12) * wave * f), leaves: Math.round((2 + rnd() * 6) * f), messages: Math.round((900 + rnd() * 1300) * wave * f), tickets: Math.round(rnd() * 6 * f), sanctions: Math.round(rnd() * 3), voice: 0 };
  });
  const TYPES = ['support', 'bug', 'report', 'other'];
  const TLABEL = { support: 'Assistance', bug: 'Signaler un bug', report: 'Signalement', other: 'Autre demande' };
  const TICKETS = {};
  GUILDS.forEach(g => {
    const l = [];
    for (let i = 0; i < 14; i++) {
      const u = users[(i * 3 + 2) % users.length], ty = TYPES[i % 4];
      const open = i < g.openTickets;
      const st = open ? (i === 1 ? 'claimed' : 'open') : 'closed';
      l.push({ id: 200 - i, guild_id: g.id, channel_id: g.id.slice(0, 8) + String(900 + i), user_id: u.id, number: 142 - i, type: ty, subject: TLABEL[ty], answers: ty === 'bug' ? [{ q: 'Résumé du problème', a: 'Mon véhicule disparaît du garage après un reboot.' }, { q: 'Comment reproduire le bug ?', a: 'Je range la voiture au garage central, reboot à 6 h, elle n’y est plus.' }] : [], status: st, priority: i === 0 ? 'high' : 'normal', claimed_by: st === 'claimed' ? users[1].id : null, created_at: now - (i + 1) * 5 * H, closed_at: open ? null : now - i * 3 * H, rating: open ? null : 4 + (i % 2), last_activity: now - i * 47 * 60000, messages: 6 + i, members: [], exists: open, transcript: open ? null : 'x', user: { id: u.id, name: u.name, avatar: u.avatar }, claimer: st === 'claimed' ? { id: users[1].id, name: users[1].name, avatar: users[1].avatar } : null });
    }
    TICKETS[g.id] = l;
  });
  const CONV = t => {
    const u = t.user, s = users[1];
    const base = t.created_at;
    return [
      { id: '1', at: base, author: { id: 'bot', name: 'Rempart', avatar: null, bot: true }, content: `@${u.name}`, embeds: [{ title: `🛠️ ${t.subject} · #${String(t.number).padStart(4, '0')}`, description: 'Bonjour, merci pour ta demande. Un membre de l’équipe va te répondre rapidement.', color: '#8B5CF6', fields: [], author: u.name }], attachments: [] },
      { id: '2', at: base + 120000, author: { id: u.id, name: u.name, avatar: u.avatar, bot: false }, content: 'Salut ! Depuis le reboot de ce matin je n’ai plus accès à mon garage, mes véhicules ont disparu.', embeds: [], attachments: [] },
      { id: '3', at: base + 180000, author: { id: u.id, name: u.name, avatar: u.avatar, bot: false }, content: 'J’avais une Sultan et un Bison, les deux achetés hier.', embeds: [], attachments: [] },
      { id: '4', at: base + 22 * 60000, author: { id: s.id, name: s.name, avatar: s.avatar, bot: false }, content: 'Bonjour ! Je regarde ça avec le staff technique, tu peux me donner ton identifiant en jeu ?', embeds: [], attachments: [] },
      { id: '5', at: base + 26 * 60000, author: { id: u.id, name: u.name, avatar: u.avatar, bot: false }, content: 'Oui c’est 4521, prénom Ruben Costa.', embeds: [], attachments: [] },
      { id: '6', at: base + 41 * 60000, author: { id: 'bot', name: 'Rempart', avatar: null, bot: true }, content: '', embeds: [{ title: '', description: 'C’est corrigé : tes deux véhicules sont de retour au garage central. Désolé pour la gêne !', color: '#8B5CF6', fields: [], author: 'Alex · via Rempart' }], attachments: [] },
    ];
  };
  const MEMBERS = g => users.map((u, i) => ({ id: u.id, name: u.name, user: u.user, avatar: u.avatar, bot: false, joined: now - (i * 9 + 1) * D - i * 3 * H, created: now - (400 + i * 30) * D, roles: [META[g].roles[Math.min(9, 2 + (i % 8))].id].concat(i % 4 ? [] : [META[g].roles[9].id]), color: META[g].roles[Math.min(9, 2 + (i % 8))].color, timeout: i === 6 ? now + 40 * 60000 : null, status: ['online', 'online', 'idle', 'dnd', 'offline'][i % 5], boost: i % 7 === 0 ? now - 30 * D : null }));
  const BOT = { state: 'online', error: null, missing: [], user: { id: '1399999999999999999', name: 'Rempart', tag: 'Rempart#0001', avatar: null }, appId: '1399999999999999999', guilds: 3, members: 1722, ping: 42, since: now - 5 * H - 12 * 60000, hasToken: true, presence: { status: 'online', type: 'watching', texts: ['{servers} serveurs', '{members} membres'], interval: 30 } };
  const LEVELS = g => users.slice(0, 24).map((u, i) => { const xp = Math.round(42000 / (i + 1.4)); let lvl = 0, rest = xp; while (rest >= 5 * lvl * lvl + 50 * lvl + 100) { rest -= 5 * lvl * lvl + 50 * lvl + 100; lvl++; } return { user_id: u.id, xp, level: lvl, into: rest, need: 5 * lvl * lvl + 50 * lvl + 100, messages: Math.round(xp / 19), user: { id: u.id, name: u.name, avatar: u.avatar } }; });
  const SANCTIONS = g => Array.from({ length: 12 }, (_, i) => { const u = users[(i * 5 + 3) % users.length]; const k = ['warn', 'warn', 'timeout', 'kick', 'warn', 'ban'][i % 6]; return { id: 80 - i, guild_id: g, user_id: u.id, user_tag: u.user, mod_id: users[1].id, kind: k, reason: pick(['Spam dans #général', 'Irrespect envers un membre du staff', 'HRP en scène', 'Publicité pour un autre serveur', 'Insultes']), duration: k === 'timeout' ? 3600000 : null, created_at: now - i * 9 * H, active: i < 9 ? 1 : 0, user: { id: u.id, name: u.name, avatar: u.avatar }, mod: { id: users[1].id, name: users[1].name } }; });

  const pending = h => new Promise(r => setTimeout(() => r(h), 120 + Math.random() * 180));
  const API = {
    'state': () => snapshot(),
    'bot.start': () => BOT, 'bot.stop': () => BOT, 'bot.token': () => BOT, 'bot.presence': a => { BOT.presence = a; return BOT; },
    'commands.catalog': () => CATALOG,
    'pair.info': () => pairInfo(), 'pair.renew': () => pairInfo(),
    'device.remove': () => null, 'device.rename': () => null, 'device.forget': () => null,
    'import.detect': () => ({ found: false }),
    'app.info': () => ({ version: window.VIGIL_VERSION, autostart: true, notify: true, port: 47900, hostname: 'PC-ALEX' }),
    'app.open': () => null,
    'guilds': () => GUILDS,
    'guild.overview': a => { const g = GUILDS.find(x => x.id === a.g); const st = STATS(g); return { card: g, created: now - 600 * D, online: Math.round(g.members * 0.18), voice: Math.round(g.members * 0.02), channels: META[g.id].channels.length, roles: META[g.id].roles.length, stats: st, tickets: { open: g.openTickets, claimed: 0, closed: 139, total: 142, rating: 4.7, avgClose: 3 * H + 20 * 60000 }, sanctions7: 9, events: EVENTS[g.id].slice(0, 30), missing: g.admin ? [] : ['ManageRoles', 'BanMembers'], modules: g.modules }; },
    'guild.meta': a => META[a.g],
    'config.get': a => CFG[a.g],
    'config.patch': a => { CFG[a.g][a.section] = clone(a.value); const g = GUILDS.find(x => x.id === a.g); if (g.modules[a.section] !== undefined && a.value.enabled !== undefined) g.modules[a.section] = a.value.enabled; return CFG[a.g]; },
    'backup.export': a => ({ format: 'rempart-backup', version: 1, exportedAt: Date.now(), guild: String(a.g), app: 'Rempart démo', config: clone(CFG[a.g]), tables: {}, files: {} }),
    'backup.import': a => { if (!a.data || a.data.format !== 'rempart-backup') throw new Error('Ce fichier n’est pas une sauvegarde Rempart.'); if (a.data.config) CFG[a.g] = Object.assign(clone(DEF), a.data.config); return { config: !!a.data.config, tickets: (a.data.tables.tickets || []).length, sanctions: (a.data.tables.sanctions || []).length, levels: (a.data.tables.levels || []).length }; },
    'config.reset': a => { CFG[a.g][a.section] = clone(DEF[a.section]); return CFG[a.g]; },
    'members.list': a => { let l = MEMBERS(a.g); const q = (a.q || '').toLowerCase(); if (q) l = l.filter(m => m.name.toLowerCase().includes(q) || m.user.includes(q)); if (a.filter === 'online') l = l.filter(m => m.status !== 'offline'); if (a.filter === 'timeout') l = l.filter(m => m.timeout); if (a.filter === 'boost') l = l.filter(m => m.boost); if (a.filter === 'bots') l = []; if (a.role) l = l.filter(m => m.roles.includes(a.role)); if (a.sort === 'name') l.sort((x, y) => x.name.localeCompare(y.name)); if (a.sort === 'old') l.reverse(); const g = GUILDS.find(x => x.id === a.g); return { total: l.length, all: g.members, items: l.slice(a.offset || 0, (a.offset || 0) + (a.limit || 60)) }; },
    'member.get': a => { const m = MEMBERS(a.g).find(x => x.id === a.id) || MEMBERS(a.g)[0]; const lv = LEVELS(a.g).find(x => x.user_id === m.id) || { xp: 120, level: 1, into: 20, need: 155, messages: 12 }; return { member: m, user: { id: m.id, name: m.name, user: m.user, avatar: m.avatar, bot: false, created: m.created, banner: null }, banned: null, level: Object.assign({ rank: 7 }, lv), warns: 1, sanctions: SANCTIONS(a.g).slice(0, 3).map(s => Object.assign(s, { user_id: m.id })), notes: [{ id: 1, text: 'Joueur sérieux, déjà aidé sur plusieurs scènes.', author: 'Alex', created_at: now - 4 * D }], tickets: TICKETS[a.g].slice(0, 2), kickable: true, bannable: true, moderatable: true, manageable: true }; },
    'member.action': () => null, 'note.add': () => [], 'note.del': () => [],
    'sanctions.list': a => SANCTIONS(a.g).filter(s => !a.kind || s.kind === a.kind), 'sanction.revoke': () => null,
    'bans.list': () => users.slice(20, 24).map(u => ({ id: u.id, name: u.name, avatar: u.avatar, reason: 'Cheat (menu mod)' })),
    'tickets.list': a => TICKETS[a.g].filter(t => (a.status === 'closed') === (t.status === 'closed')),
    'ticket.messages': a => { const t = Object.values(TICKETS).flat().find(x => x.channel_id === a.channel); return CONV(t); },
    'ticket.reply': (a) => { const m = { id: String(Date.now()), at: Date.now(), author: { id: 'bot', name: 'Rempart', avatar: null, bot: true }, content: '', embeds: [{ title: '', description: a.text, color: '#8B5CF6', fields: [], author: 'Alex · via Rempart' }], attachments: [] }; setTimeout(() => emitMsg({ t: 'ticketMessage', data: { guild: a.g, channel: a.channel, message: m } }), 150); return m; },
    'ticket.action': () => null, 'ticket.transcript': () => null, 'tickets.publish': () => null, 'verify.publish': () => null, 'roles.publish': () => null, 'welcome.test': () => null,
    'message.send': () => ({}), 'message.edit': () => null, 'message.load': () => { throw new Error('Indisponible dans la démo.'); },
    'scheduled.list': a => [{ id: 1, guild_id: a.g, channel_id: chId(a.g, 'annonces'), payload: { content: '', embed: { title: '📜 Rappel du règlement', description: 'Pensez à relire le règlement avant chaque scène.' } }, next_at: now + 5 * H, repeat: 'daily', enabled: 1, last_at: now - 19 * H, label: 'Rappel du règlement' }, { id: 2, guild_id: a.g, channel_id: chId(a.g, 'général'), payload: { content: 'Reboot du serveur dans 15 minutes !' }, next_at: now + 2 * D, repeat: 'weekly', enabled: 1, last_at: null, label: 'Annonce reboot' }],
    'scheduled.save': () => null, 'scheduled.delete': () => [],
    'levels.top': a => LEVELS(a.g), 'levels.reset': () => null,
    'giveaways.list': a => [{ id: 3, prize: 'Nitro 1 mois', winners: 1, ends_at: now + 26 * H, ended: 0, entrants: users.slice(0, 18).map(u => u.id), winner_ids: [], winners_info: [] }, { id: 2, prize: 'Véhicule exclusif en jeu', winners: 2, ends_at: now - 3 * D, ended: 1, entrants: users.map(u => u.id), winner_ids: [users[4].id, users[9].id], winners_info: [{ name: users[4].name }, { name: users[9].name }] }],
    'giveaway.create': () => null, 'giveaway.end': () => null, 'giveaway.reroll': () => null, 'giveaway.delete': () => null,
    'suggestions.list': () => [{ id: 12, user: { name: users[3].name, avatar: users[3].avatar }, content: 'Ajouter un métier de dépanneur avec une fourrière.', status: 'considered', up: users.slice(0, 21).map(u => u.id), down: users.slice(0, 2).map(u => u.id), response: null, created_at: now - 7 * H }, { id: 11, user: { name: users[8].name, avatar: users[8].avatar }, content: 'Un événement course de rue tous les samedis soir.', status: 'approved', up: users.slice(0, 26).map(u => u.id), down: [], response: 'Prévu dès ce week-end !', created_at: now - 2 * D }],
    'suggestion.status': () => null,
    'polls.list': () => [{ id: 4, question: 'Quel événement pour samedi ?', options: ['Course de rue', 'Braquage de la banque centrale', 'Soirée au Bahama Mamas'], votes: Object.fromEntries(users.slice(0, 23).map((u, i) => [u.id, i % 3 === 0 ? 1 : i % 5 === 0 ? 2 : 0])), ends_at: now + 20 * H, ended: 0, created_at: now - 4 * H }],
    'poll.create': () => null, 'poll.end': () => null,
    'events.list': a => EVENTS[a.g].filter(e => (!a.kinds || a.kinds.includes(e.kind)) && (!a.before || e.id < a.before)).slice(0, a.limit || 60),
    'counter.create': a => CFG[a.g], 'counters.refresh': () => null,
    'fivem.test': () => ({ online: true, players: users.slice(0, 18), max: 64, name: 'ZELY RP | Serious RP' }), 'fivem.refresh': () => null,
    'guild.lockdown': () => null, 'guild.leave': () => { throw new Error('Indisponible dans la démo.'); },
  };
  const CATALOG = [
    ['ping', 'Latence du bot', 'general'], ['aide', 'Liste des commandes', 'general'], ['serveur', 'Informations sur le serveur', 'general'], ['membre', 'Profil d’un membre', 'general'], ['avatar', 'Avatar d’un membre', 'general'],
    ['avertir', 'Avertir un membre', 'moderation'], ['sanctions', 'Casier d’un membre', 'moderation'], ['pardonner', 'Effacer les avertissements', 'moderation'], ['exclure', 'Exclure temporairement', 'moderation'], ['reintegrer', 'Lever une exclusion', 'moderation'], ['expulser', 'Expulser un membre', 'moderation'], ['bannir', 'Bannir un membre', 'moderation'], ['debannir', 'Débannir', 'moderation'], ['purger', 'Supprimer des messages', 'moderation'], ['lenteur', 'Mode lent', 'moderation'], ['verrouiller', 'Verrouiller un salon', 'moderation'], ['deverrouiller', 'Déverrouiller un salon', 'moderation'],
    ['ticket', 'Gérer le ticket', 'tickets'], ['rang', 'Ton niveau', 'levels'], ['classement', 'Classement', 'levels'],
    ['suggestion', 'Proposer une idée', 'community'], ['giveaway', 'Giveaways', 'community'], ['sondage', 'Créer un sondage', 'community'], ['annonce', 'Publier une annonce', 'tools'], ['fivem', 'Statut du serveur FiveM', 'tools'],
  ].map(([name, description, cat]) => ({ name, description, cat }));
  function snapshot() { return { bot: BOT, guilds: GUILDS, version: window.VIGIL_VERSION, local: true, invite: 'https://discord.com/oauth2/authorize?client_id=1399999999999999999', catalog: CATALOG }; }
  function pairInfo() { return { code: '482 913'.replace(' ', ''), port: 47900, ips: [{ ip: '192.168.1.42', name: 'Wi-Fi' }, { ip: '100.84.12.9', name: 'Tailscale', tailscale: true }], devices: [{ id: 'd1', name: 'Redmi Note 14', created: now - 6 * D, seen: now - 3 * 60000, online: true }, { id: 'd2', name: 'iPad du salon', created: now - 30 * D, seen: now - 2 * D, online: false }], qr: QR, url: 'http://192.168.1.42:47900/#p=482913' }; }
  const QR = (() => { let s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 29 29" shape-rendering="crispEdges"><rect width="29" height="29" fill="#fff"/>'; let r = 11; const f = (x, y) => { s += `<rect x="${x}" y="${y}" width="1" height="1" fill="#0d0a1c"/>`; }; const finder = (x, y) => { for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) if (i === 0 || j === 0 || i === 6 || j === 6 || (i > 1 && i < 5 && j > 1 && j < 5)) f(x + i, y + j); }; finder(1, 1); finder(21, 1); finder(1, 21); for (let y = 1; y < 28; y++) for (let x = 1; x < 28; x++) { if ((x < 9 && y < 9) || (x > 19 && y < 9) || (x < 9 && y > 19)) continue; r = (r * 48271) % 2147483647; if (r % 100 < 47) f(x, y); } return s + '</svg>'; })();

  let emitMsg = () => {};
  let live = null;
  window.Demo = {
    active: false,
    start(onMessage) {
      this.active = true;
      emitMsg = onMessage;
      onMessage({ t: 'state', data: snapshot() });
      onMessage({ t: 'pair', data: pairInfo() });
      clearInterval(live);
      live = setInterval(() => {
        const g = GUILDS[0], u = pick(users), k = pick(['member.join', 'level.up', 'command', 'member.verify', 'automod']);
        const ev = { guild: g.id, kind: k, user: u.id, data: k === 'level.up' ? { level: 4 + Math.floor(rnd() * 20) } : k === 'command' ? { name: pick(['rang', 'ip', 'classement']) } : k === 'automod' ? { reason: 'Lien interdit' } : null, at: Date.now(), who: { id: u.id, name: u.name, avatar: u.avatar } };
        EVENTS[g.id].unshift({ id: EVENTS[g.id][0].id + 1, kind: ev.kind, user_id: ev.user, data: ev.data, created_at: ev.at, who: ev.who });
        onMessage({ t: 'event', data: ev });
      }, 7000);
    },
    call(m, a) {
      const fn = API[m];
      if (!fn) return Promise.reject(new Error('Indisponible dans la démo.'));
      try { const r = fn(a || {}); return pending(r === undefined ? null : clone(r)); } catch (e) { return Promise.reject(e); }
    },
  };
})();
