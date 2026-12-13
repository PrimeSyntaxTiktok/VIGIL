// Rempart — API de l'interface : chaque action de l'app (PC ou téléphone) passe par ici, puis par le bot.
'use strict';
const fs = require('fs');
const { ChannelType, PermissionFlagsBits } = require('discord.js');
const U = require('./bot/util');
const migrate = require('./migrate');

const fail = (msg) => { const e = new Error(msg); e.expected = true; return e; };
const CH = {
  [ChannelType.GuildText]: 'text', [ChannelType.GuildVoice]: 'voice', [ChannelType.GuildCategory]: 'category',
  [ChannelType.GuildAnnouncement]: 'announce', [ChannelType.GuildStageVoice]: 'stage', [ChannelType.GuildForum]: 'forum', [ChannelType.GuildMedia]: 'media',
};
const SECTIONS = ['general', 'welcome', 'autorole', 'verification', 'tickets', 'moderation', 'automod', 'logs', 'levels', 'roles', 'suggestions', 'giveaways', 'counters', 'fivem', 'commands', 'disabledCommands'];
const LOCAL_ONLY = /^(bot\.token|pair\.|device\.(remove|rename)|import\.|app\.)/;

function createApi({ bot, store, hub, host }) {
  const H = () => hub();
  const actorOf = (ctx) => ({ app: true, id: null, name: ctx.local ? 'Rempart' : (ctx.deviceName || 'Rempart mobile') });

  function guildOf(a) {
    if (!bot.ready) throw fail('Le bot est hors ligne.');
    const g = bot.client.guilds.cache.get(String(a && a.g || ''));
    if (!g) throw fail('Serveur introuvable : le bot n’y est plus.');
    return g;
  }
  const channelOf = (g, id) => { const c = g.channels.cache.get(String(id || '')); if (!c) throw fail('Salon introuvable.'); return c; };
  const userName = (g, id) => {
    if (!id) return null;
    const m = g.members.cache.get(String(id));
    if (m) return { id: m.id, name: m.displayName, avatar: m.displayAvatarURL({ size: 64 }) };
    const u = bot.client.users.cache.get(String(id));
    return u ? { id: u.id, name: u.globalName || u.username, avatar: u.displayAvatarURL({ size: 64 }) } : { id: String(id), name: null, avatar: null };
  };

  /* ───────── Résumés ───────── */
  function guildCard(g) {
    const cfg = bot.cfg(g.id);
    const ts = store.ticketStats(g.id);
    return {
      id: g.id, name: g.name, icon: g.iconURL({ size: 128 }), banner: g.bannerURL ? g.bannerURL({ size: 512 }) : null,
      members: g.memberCount, boosts: g.premiumSubscriptionCount || 0, tier: g.premiumTier, owner: g.ownerId,
      joined: g.joinedTimestamp, openTickets: ts.open + ts.claimed, color: cfg.general.color,
      admin: !!(g.members.me && g.members.me.permissions.has(PermissionFlagsBits.Administrator)),
      modules: modules(cfg),
    };
  }
  function modules(cfg) {
    return {
      tickets: cfg.tickets.enabled, welcome: cfg.welcome.enabled, verification: cfg.verification.enabled, autorole: cfg.autorole.enabled,
      automod: cfg.automod.enabled, logs: cfg.logs.enabled, levels: cfg.levels.enabled, suggestions: cfg.suggestions.enabled,
      counters: cfg.counters.enabled, fivem: cfg.fivem.enabled,
    };
  }
  function guildList() { return bot.ready ? [...bot.client.guilds.cache.values()].sort((a, b) => a.name.localeCompare(b.name)).map(guildCard) : []; }

  async function snapshot(c) {
    return { bot: bot.status(), guilds: guildList(), version: H().version, local: !!(c && c.local), invite: bot.inviteUrl(), catalog: bot.m.commands.CATALOG };
  }

  function meta(g) {
    const channels = [...g.channels.cache.values()].filter(c => CH[c.type]).map(c => ({ id: c.id, name: c.name, type: CH[c.type], parent: c.parentId || null, pos: c.rawPosition || 0 }))
      .sort((a, b) => a.pos - b.pos);
    const me = g.members.me;
    const roles = [...g.roles.cache.values()].filter(r => r.id !== g.id).sort((a, b) => b.position - a.position)
      .map(r => ({ id: r.id, name: r.name, color: r.hexColor === '#000000' ? null : r.hexColor, pos: r.position, managed: r.managed, members: r.members.size, editable: !!(me && r.editable) }));
    const emojis = [...g.emojis.cache.values()].slice(0, 200).map(e => ({ id: e.id, name: e.name, animated: e.animated, url: e.imageURL({ size: 64 }) }));
    return { channels, roles, emojis, me: me ? { top: me.roles.highest.position, admin: me.permissions.has(PermissionFlagsBits.Administrator) } : null };
  }

  function overview(g) {
    const cfg = bot.cfg(g.id);
    const presence = g.members.cache.filter(m => m.presence && m.presence.status !== 'offline').size;
    const voice = g.voiceStates.cache.filter(v => v.channelId).size;
    const week = Date.now() - 7 * 864e5;
    const s7 = store.get('SELECT COUNT(*) AS n FROM sanctions WHERE guild_id = ? AND created_at > ?', g.id, week).n;
    const me = g.members.me;
    const need = ['ManageChannels', 'ManageRoles', 'ModerateMembers', 'KickMembers', 'BanMembers', 'ManageMessages', 'ViewAuditLog', 'ManageNicknames'];
    return {
      card: guildCard(g),
      created: g.createdTimestamp,
      online: presence, voice, channels: g.channels.cache.size, roles: g.roles.cache.size - 1,
      stats: store.stats(g.id, 30),
      tickets: store.ticketStats(g.id),
      sanctions7: s7,
      events: store.events(g.id, 30).map(e => Object.assign(e, { who: userName(g, e.user_id) })),
      missing: me ? need.filter(p => !me.permissions.has(PermissionFlagsBits[p])) : need,
      modules: modules(cfg),
    };
  }

  /* ───────── Membres ───────── */
  const fetchedAt = new Map();
  async function ensureMembers(g) {
    if (Date.now() - (fetchedAt.get(g.id) || 0) < 5 * 60000) return;
    fetchedAt.set(g.id, Date.now());
    try { await Promise.race([g.members.fetch(), new Promise((_, r) => setTimeout(() => r(new Error('délai')), 15000))]); } catch (e) { /* intention membres absente : on garde le cache */ }
  }
  function memberRow(m) {
    return {
      id: m.id, name: m.displayName, user: m.user.username, avatar: m.displayAvatarURL({ size: 64 }), bot: m.user.bot,
      joined: m.joinedTimestamp, created: m.user.createdTimestamp, roles: m.roles.cache.filter(r => r.id !== m.guild.id).sort((a, b) => b.position - a.position).map(r => r.id),
      color: m.displayHexColor === '#000000' ? null : m.displayHexColor, timeout: m.communicationDisabledUntilTimestamp && m.communicationDisabledUntilTimestamp > Date.now() ? m.communicationDisabledUntilTimestamp : null,
      status: m.presence ? m.presence.status : 'offline', boost: m.premiumSinceTimestamp || null,
    };
  }
  async function members(g, a) {
    await ensureMembers(g);
    let list = [...g.members.cache.values()];
    const q = String(a.q || '').toLowerCase().trim();
    if (q) list = list.filter(m => m.id === q || m.displayName.toLowerCase().includes(q) || m.user.username.toLowerCase().includes(q));
    if (a.role) list = list.filter(m => m.roles.cache.has(a.role));
    if (a.filter === 'bots') list = list.filter(m => m.user.bot);
    if (a.filter === 'humans') list = list.filter(m => !m.user.bot);
    if (a.filter === 'timeout') list = list.filter(m => m.communicationDisabledUntilTimestamp > Date.now());
    if (a.filter === 'new') list = list.filter(m => m.joinedTimestamp > Date.now() - 7 * 864e5);
    if (a.filter === 'online') list = list.filter(m => m.presence && m.presence.status !== 'offline');
    if (a.filter === 'boost') list = list.filter(m => m.premiumSinceTimestamp);
    const sort = a.sort || 'joined';
    list.sort(sort === 'name' ? (x, y) => x.displayName.localeCompare(y.displayName) : sort === 'old' ? (x, y) => x.joinedTimestamp - y.joinedTimestamp : (x, y) => y.joinedTimestamp - x.joinedTimestamp);
    const off = Math.max(0, Number(a.offset) || 0), lim = Math.min(200, Number(a.limit) || 60);
    return { total: list.length, all: g.memberCount, items: list.slice(off, off + lim).map(memberRow) };
  }
  async function member(g, id) {
    const m = await g.members.fetch(String(id)).catch(() => null);
    const u = m ? m.user : await bot.client.users.fetch(String(id)).catch(() => null);
    if (!u) throw fail('Membre introuvable.');
    const ban = m ? null : await g.bans.fetch(u.id).catch(() => null);
    return {
      member: m ? memberRow(m) : null,
      user: { id: u.id, name: u.globalName || u.username, user: u.username, avatar: u.displayAvatarURL({ size: 256 }), bot: u.bot, created: u.createdTimestamp, banner: u.bannerURL ? u.bannerURL({ size: 512 }) : null },
      banned: ban ? { reason: ban.reason || null } : null,
      level: bot.m.levels.card(g, u.id),
      warns: store.activeWarns(g.id, u.id),
      sanctions: store.sanctions(g.id, u.id, 100).map(s => Object.assign(s, { mod: userName(g, s.mod_id) })),
      notes: store.notes(g.id, u.id),
      tickets: store.all('SELECT id, number, channel_id, status, type, subject, created_at, closed_at FROM tickets WHERE guild_id = ? AND user_id = ? ORDER BY id DESC LIMIT 30', g.id, u.id),
      kickable: !!(m && m.kickable), bannable: m ? m.bannable : true, moderatable: !!(m && m.moderatable), manageable: !!(m && m.manageable),
    };
  }
  async function memberAction(g, a, ctx) {
    const M = bot.m.moderation;
    const actor = actorOf(ctx);
    const id = String(a.id || '');
    const reason = a.reason ? String(a.reason).slice(0, 500) : null;
    switch (a.action) {
      case 'warn': return M.warn(g, id, actor, reason);
      case 'timeout': { const ms = (Number(a.minutes) || 0) * 60000; if (ms < 60000) throw fail('Durée invalide.'); return M.timeout(g, id, actor, ms, reason); }
      case 'untimeout': return M.untimeout(g, id, actor, reason);
      case 'kick': return M.kick(g, id, actor, reason);
      case 'ban': return M.ban(g, id, actor, reason, Number(a.days) || 0, a.minutes ? Number(a.minutes) * 60000 : null);
      case 'softban': return M.softban(g, id, actor, reason);
      case 'unban': return M.unban(g, id, actor, reason);
      case 'role': return M.setRole(g, id, String(a.role), !!a.on, actor);
      case 'nick': return M.nick(g, id, a.nick ? String(a.nick).slice(0, 32) : null);
      case 'clearwarns': store.clearWarns(g.id, id); bot.event(g.id, 'mod.pardon', id, { by: actor.name }); return null;
      case 'xp': return bot.m.levels.setXp(g, id, Math.max(0, Number(a.xp) || 0));
      case 'dm': {
        const u = await bot.client.users.fetch(id);
        await u.send({ embeds: [U.buildEmbed({ description: String(a.text || '').slice(0, 4000), color: bot.cfg(g.id).general.color, footer: `Message de l’équipe de ${g.name}` }, { guild: g })] });
        bot.event(g.id, 'member.dm', id, { by: actor.name });
        return null;
      }
      default: throw fail('Action inconnue.');
    }
  }

  /* ───────── Tickets ───────── */
  function ticketRow(g, t) {
    return Object.assign({}, t, { user: userName(g, t.user_id), claimer: userName(g, t.claimed_by), exists: g.channels.cache.has(t.channel_id) });
  }
  async function ticketAction(g, a, ctx) {
    const T = bot.m.tickets;
    const actor = actorOf(ctx);
    const ch = channelOf(g, a.channel);
    switch (a.action) {
      case 'claim': return T.claimCore(g, ch, actor);
      case 'close': return T.closeCore(g, ch, actor, a.reason || null);
      case 'reopen': return T.reopenCore(g, ch, actor);
      case 'delete': return T.deleteCore(g, ch, actor);
      case 'priority': return T.setPriority(g, ch, String(a.value));
      case 'rename': return T.rename(g, ch, String(a.value || '').slice(0, 60));
      case 'add': return T.addMember(g, ch, String(a.value));
      case 'remove': return T.removeMember(g, ch, String(a.value));
      default: throw fail('Action inconnue.');
    }
  }

  /* ───────── Configuration ───────── */
  async function patch(g, section, value) {
    if (!SECTIONS.includes(section)) throw fail('Section inconnue.');
    const cfg = store.patchConfig(g.id, section, value);
    const later = (p) => p.catch(e => bot.emit('log', `${section} : ${e.message}`));
    if (section === 'tickets') later(bot.m.tickets.refreshPanels(g));
    if (section === 'verification') later(bot.m.welcome.refreshVerify(g));
    if (section === 'commands' || section === 'disabledCommands') await bot.m.commands.register(g);
    if (section === 'general' && g.members.me && (g.members.me.nickname || '') !== cfg.general.nickname) later(g.members.me.setNickname(cfg.general.nickname || null));
    bot.emit('guilds');
    return cfg;
  }

  /* ───────── Table des méthodes ───────── */
  const M = {
    'state': (a, ctx) => snapshot(ctx.client),
    'bot.start': async () => { await bot.start(); return bot.status(); },
    'bot.stop': async () => { await bot.stop(); return bot.status(); },
    'bot.token': async (a) => {
      const t = String(a.token || '').trim();
      if (!/^[\w-]{20,}\.[\w-]{4,}\.[\w-]{20,}$/.test(t)) throw fail('Ce token n’a pas le bon format.');
      host.saveToken(t);
      bot.start(t);
      return null;
    },
    'bot.presence': (a) => { const p = { status: a.status, type: a.type, texts: Array.isArray(a.texts) ? a.texts.map(x => String(x).slice(0, 128)).filter(Boolean).slice(0, 10) : undefined, interval: Number(a.interval) || 30 }; bot.setPresence(p); host.savePresence(bot.presence); return bot.status(); },
    'bot.invite': () => bot.inviteUrl(),
    'commands.catalog': () => bot.m.commands.CATALOG,

    'pair.info': () => H().pairInfo(),
    'pair.renew': () => { H().renewCode(); return H().pairInfo(); },
    'device.remove': (a) => { H().removeDevice(String(a.id)); return null; },
    'device.rename': (a) => { H().renameDevice(String(a.id), a.name); return null; },
    'device.forget': (a, ctx) => { if (ctx.device) H().removeDevice(ctx.device); return null; },

    'import.detect': (a) => migrate.detect(a.dir || migrate.DEFAULT_DIR),
    'import.run': async (a) => {
      const r = migrate.run(store, a.dir || migrate.DEFAULT_DIR, !!a.overwrite);
      let legacy = null;
      if (a.legacy) legacy = await migrate.disableLegacy(a.dir || migrate.DEFAULT_DIR);
      if (r.token && (a.token !== false)) { host.saveToken(r.token); setTimeout(() => bot.start(r.token), legacy ? 2500 : 0); }
      return Object.assign({ legacy, token: !!r.token }, r.summary);
    },
    'backup.export': (a) => {
      const gid = String(a.g || '');
      if (!/^\d{5,25}$/.test(gid)) throw new Error('Serveur inconnu');
      const g = bot.guild(gid);
      return store.exportGuild(gid, { name: g ? g.name : null, app: 'Rempart ' + H().version });
    },
    'backup.import': (a) => {
      const gid = String(a.g || '');
      if (!/^\d{5,25}$/.test(gid)) throw new Error('Serveur inconnu');
      const r = store.importGuild(gid, a.data);
      const g = bot.guild(gid);
      if (g) bot.prepareGuild(g).catch(() => {});
      bot.emit('guildChanged', gid);
      return r;
    },
    'app.info': () => host.info(),
    'app.open': (a) => host.openPath(String(a.what || '')),

    'guilds': () => guildList(),
    'guild.overview': (a) => overview(guildOf(a)),
    'guild.meta': (a) => meta(guildOf(a)),
    'guild.leave': async (a) => { const g = guildOf(a); await g.leave(); return null; },
    'guild.lockdown': (a, ctx) => bot.m.moderation.lockdown(guildOf(a), !!a.on, `${a.on ? 'Confinement' : 'Fin du confinement'} demandé depuis ${actorOf(ctx).name}`),

    'config.get': (a) => { guildOf(a); return store.config(a.g); },
    'config.patch': (a) => patch(guildOf(a), String(a.section), a.value),
    'config.reset': (a) => { const g = guildOf(a); const { defaults } = require('./bot/defaults'); return patch(g, String(a.section), defaults()[a.section]); },

    'members.list': (a) => members(guildOf(a), a),
    'member.get': (a) => member(guildOf(a), a.id),
    'member.action': async (a, ctx) => { const r = await memberAction(guildOf(a), a, ctx); return r === undefined ? null : r; },
    'note.add': (a, ctx) => { const g = guildOf(a); const t = String(a.text || '').trim().slice(0, 1000); if (!t) throw fail('Note vide.'); store.addNote(g.id, a.id, actorOf(ctx).name, t); return store.notes(g.id, a.id); },
    'note.del': (a) => { const g = guildOf(a); store.delNote(g.id, a.note); return store.notes(g.id, a.id); },
    'sanctions.list': (a) => {
      const g = guildOf(a);
      const rows = a.kind ? store.all('SELECT * FROM sanctions WHERE guild_id = ? AND kind = ? ORDER BY id DESC LIMIT 300', g.id, String(a.kind)) : store.all('SELECT * FROM sanctions WHERE guild_id = ? ORDER BY id DESC LIMIT 300', g.id);
      return rows.map(s => Object.assign(s, { user: userName(g, s.user_id), mod: userName(g, s.mod_id) }));
    },
    'sanction.revoke': (a) => { const g = guildOf(a); store.sanctionRevoke(g.id, a.id); return null; },
    'bans.list': async (a) => { const g = guildOf(a); const b = await g.bans.fetch(); return [...b.values()].map(x => ({ id: x.user.id, name: x.user.globalName || x.user.username, avatar: x.user.displayAvatarURL({ size: 64 }), reason: x.reason || null })); },

    'tickets.list': (a) => { const g = guildOf(a); return store.tickets(g.id, a.status || 'open', 300).map(t => ticketRow(g, t)); },
    'ticket.messages': (a) => bot.m.tickets.messages(guildOf(a), a.channel, a.limit),
    'ticket.reply': (a, ctx) => { const t = String(a.text || '').trim(); if (!t) throw fail('Message vide.'); return bot.m.tickets.reply(guildOf(a), a.channel, t, actorOf(ctx).name); },
    'ticket.action': async (a, ctx) => { await ticketAction(guildOf(a), a, ctx); return null; },
    'ticket.transcript': (a, ctx) => {
      const file = transcriptFile(a.id);
      if (!file) throw fail('Pas de transcription pour ce ticket.');
      if (ctx.local && a.open) { host.openPath(file); return null; }
      return { url: `/transcript/${Number(a.id)}` };
    },
    'tickets.publish': async (a) => { const g = guildOf(a); await bot.m.tickets.publishPanel(g, a.channel || bot.cfg(g.id).tickets.panelChannel); return null; },
    'verify.publish': async (a) => { const g = guildOf(a); await bot.m.welcome.publishVerify(g, a.channel || bot.cfg(g.id).verification.channel); return null; },
    'roles.publish': (a) => bot.m.roles.publish(guildOf(a), String(a.id)),
    'welcome.test': async (a) => {
      const g = guildOf(a);
      const m = await g.members.fetch(g.ownerId).catch(() => g.members.me);
      await bot.m.welcome.test(g, m, a.kind === 'goodbye' ? 'goodbye' : 'welcome');
      return null;
    },

    'message.send': (a) => bot.m.scheduler.send(guildOf(a), a.channel, a.payload || {}),
    'message.edit': (a) => bot.m.scheduler.edit(guildOf(a), a.channel, a.message, a.payload || {}),
    'message.load': async (a) => {
      const g = guildOf(a);
      let channel = a.channel, id = a.message;
      const link = /channels\/\d+\/(\d+)\/(\d+)/.exec(String(a.link || ''));
      if (link) { channel = link[1]; id = link[2]; }
      const ch = channelOf(g, channel);
      const m = await ch.messages.fetch(String(id));
      if (m.author.id !== bot.client.user.id) throw fail('Seuls les messages envoyés par le bot peuvent être modifiés.');
      const e = m.embeds[0];
      return { channel: ch.id, message: m.id, payload: { content: m.content || '', embed: e ? { title: e.title || '', description: e.description || '', color: e.hexColor || '', image: e.image ? e.image.url : '', thumbnail: e.thumbnail ? e.thumbnail.url : '', footer: e.footer ? e.footer.text : '', author: e.author ? e.author.name : '', url: e.url || '', fields: (e.fields || []).map(f => ({ name: f.name, value: f.value, inline: f.inline })), timestamp: !!e.timestamp } : null } };
    },
    'scheduled.list': (a) => { const g = guildOf(a); return store.scheduled(g.id); },
    'scheduled.save': (a) => {
      const g = guildOf(a);
      const s = a.item || {};
      channelOf(g, s.channel_id);
      const next = Number(s.next_at);
      if (!next) throw fail('Choisis une date d’envoi.');
      const repeat = ['none', 'hourly', 'daily', 'weekly', 'monthly'].includes(s.repeat) ? s.repeat : 'none';
      const payload = JSON.stringify(s.payload || {});
      if (s.id) store.run('UPDATE scheduled SET channel_id = ?, payload = ?, next_at = ?, repeat = ?, enabled = ?, label = ? WHERE id = ? AND guild_id = ?', String(s.channel_id), payload, next, repeat, s.enabled === false ? 0 : 1, String(s.label || '').slice(0, 80), Number(s.id), g.id);
      else store.run('INSERT INTO scheduled (guild_id, channel_id, payload, next_at, repeat, enabled, label) VALUES (?, ?, ?, ?, ?, ?, ?)', g.id, String(s.channel_id), payload, next, repeat, s.enabled === false ? 0 : 1, String(s.label || '').slice(0, 80));
      return store.scheduled(g.id);
    },
    'scheduled.delete': (a) => { const g = guildOf(a); store.run('DELETE FROM scheduled WHERE id = ? AND guild_id = ?', Number(a.id), g.id); return store.scheduled(g.id); },

    'levels.top': (a) => { const g = guildOf(a); return store.leaderboard(g.id, Math.min(200, Number(a.limit) || 100)).map(r => Object.assign({}, r, U.levelOf(r.xp), { user: userName(g, r.user_id) })); },
    'levels.reset': (a) => { const g = guildOf(a); store.resetLevels(g.id, a.id || null); return null; },

    'giveaways.list': (a) => { const g = guildOf(a); return store.giveaways(g.id).map(x => Object.assign(x, { winners_info: x.winner_ids.map(id => userName(g, id)) })); },
    'giveaway.create': (a, ctx) => bot.m.community.gwCreate(guildOf(a), a.item || {}, actorOf(ctx)),
    'giveaway.end': async (a) => { guildOf(a); return bot.m.community.gwEnd(a.id, false); },
    'giveaway.reroll': async (a) => { guildOf(a); return bot.m.community.gwEnd(a.id, true); },
    'giveaway.delete': async (a) => { guildOf(a); await bot.m.community.gwDelete(a.id); return null; },
    'suggestions.list': (a) => { const g = guildOf(a); return store.suggestions(g.id).map(s => Object.assign(s, { user: userName(g, s.user_id) })); },
    'suggestion.status': async (a) => { guildOf(a); await bot.m.community.sgStatus(a.id, a.status, a.response); return null; },
    'polls.list': (a) => { const g = guildOf(a); return store.polls(g.id); },
    'poll.create': (a) => bot.m.community.pollCreate(guildOf(a), a.channel, a.question, Array.isArray(a.options) ? a.options : [], (Number(a.hours) || 0) * 3600000),
    'poll.end': async (a) => { guildOf(a); await bot.m.community.pollEnd(a.id); return null; },

    'events.list': (a) => { const g = guildOf(a); return store.events(g.id, Math.min(200, Number(a.limit) || 80), Number(a.before) || 0, Array.isArray(a.kinds) && a.kinds.length ? a.kinds : null).map(e => Object.assign(e, { who: userName(g, e.user_id) })); },
    'counter.create': async (a) => {
      const g = guildOf(a);
      const tpl = String(a.template || '').slice(0, 90);
      if (!tpl) throw fail('Choisis un modèle.');
      const id = await bot.m.scheduler.createCounter(g, tpl);
      const c = bot.cfg(g.id).counters;
      store.patchConfig(g.id, 'counters', { enabled: true, items: c.items.concat([{ channel: id, template: tpl }]) });
      bot.m.scheduler.counters().catch(() => {});
      return store.config(g.id);
    },
    'counters.refresh': async (a) => { guildOf(a); await bot.m.scheduler.counters(); return null; },
    'fivem.test': (a) => bot.m.scheduler.fivemStatus(String(a.address || '')),
    'fivem.refresh': async (a) => { guildOf(a); await bot.m.scheduler.fivem(); return null; },
  };

  function transcriptFile(id) {
    const t = store.ticketById(Number(id));
    return t && t.transcript && fs.existsSync(t.transcript) ? t.transcript : null;
  }

  async function call(name, a, ctx) {
    const fn = M[name];
    if (!fn) throw fail('Action inconnue : ' + name);
    if (LOCAL_ONLY.test(name) && !ctx.local) throw fail('Cette action se fait depuis le PC.');
    return fn(a, ctx);
  }

  return { call, snapshot, guildList, guildCard, transcriptFile };
}

module.exports = { createApi };
