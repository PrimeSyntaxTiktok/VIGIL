// Rempart — tâches planifiées : messages programmés, salons compteurs, statut d'un serveur FiveM.
'use strict';
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType } = require('discord.js');
const U = require('./util');

const STEP = { hourly: 36e5, daily: 864e5, weekly: 6048e5 };

module.exports = (bot) => {
  const store = bot.store;

  /* ───────── Messages ───────── */
  function messagePayload(guild, p) {
    const out = { allowedMentions: { parse: [], roles: [] } };
    const content = U.fill(p.content || '', { guild });
    const ping = p.ping && guild.roles.cache.has(p.ping) ? `<@&${p.ping}> ` : p.ping === 'everyone' ? '@everyone ' : '';
    if (ping) { out.allowedMentions = p.ping === 'everyone' ? { parse: ['everyone'] } : { roles: [p.ping] }; }
    if ((ping + content).trim()) out.content = (ping + content).slice(0, 2000);
    if (p.embed && !U.isEmptyEmbed(p.embed)) out.embeds = [U.buildEmbed(p.embed, { guild, color: bot.color(guild.id) })];
    if (Array.isArray(p.buttons) && p.buttons.length) {
      const row = new ActionRowBuilder();
      for (const b of p.buttons.filter(x => x && x.label && /^https?:\/\//.test(x.url)).slice(0, 5)) {
        const btn = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(String(b.label).slice(0, 80)).setURL(b.url);
        if (U.emojiOk(b.emoji)) btn.setEmoji(b.emoji);
        row.addComponents(btn);
      }
      if (row.components.length) out.components = [row];
    }
    if (!out.content && !out.embeds) throw new Error('Le message est vide.');
    return out;
  }

  async function send(guild, channelId, payload) {
    const ch = U.textChannel(guild, channelId);
    if (!ch) throw new Error('Salon introuvable ou non textuel.');
    const m = await ch.send(messagePayload(guild, payload));
    bot.event(guild.id, 'message.sent', null, { channel: ch.id });
    return { id: m.id, url: m.url };
  }

  async function edit(guild, channelId, messageId, payload) {
    const ch = U.textChannel(guild, channelId);
    if (!ch) throw new Error('Salon introuvable.');
    const m = await ch.messages.fetch(messageId).catch(() => null);
    if (!m) throw new Error('Message introuvable (vérifie l’identifiant).');
    if (m.author.id !== bot.client.user.id) throw new Error('Rempart ne peut modifier que ses propres messages.');
    await m.edit(messagePayload(guild, payload));
  }

  function nextAfter(at, repeat) {
    if (repeat === 'monthly') { const d = new Date(at); d.setMonth(d.getMonth() + 1); return d.getTime(); }
    return at + (STEP[repeat] || 0);
  }

  async function tick() {
    for (const s of store.scheduledDue()) {
      const guild = bot.client.guilds.cache.get(s.guild_id);
      if (!guild) continue;
      let next = s.repeat && s.repeat !== 'none' ? nextAfter(s.next_at, s.repeat) : null;
      while (next && next <= Date.now()) next = nextAfter(next, s.repeat);
      if (next) store.run('UPDATE scheduled SET next_at = ?, last_at = ? WHERE id = ?', next, Date.now(), s.id);
      else store.run('UPDATE scheduled SET enabled = 0, last_at = ? WHERE id = ?', Date.now(), s.id);
      try { await send(guild, s.channel_id, s.payload); bot.event(guild.id, 'schedule.sent', null, { label: s.label || '', id: s.id }); } catch (e) { bot.emit('log', 'message programmé : ' + e.message); }
    }
  }

  /* ───────── Compteurs ───────── */
  async function counters() {
    for (const g of bot.client.guilds.cache.values()) {
      const c = bot.cfg(g.id).counters;
      if (!c.enabled || !c.items.length) continue;
      const values = {
        members: g.memberCount,
        humans: g.members.cache.filter(m => !m.user.bot).size || g.memberCount,
        bots: g.members.cache.filter(m => m.user.bot).size,
        online: g.members.cache.filter(m => m.presence && m.presence.status !== 'offline').size,
        boosts: g.premiumSubscriptionCount || 0,
        channels: g.channels.cache.size,
        roles: g.roles.cache.size - 1,
        tickets: store.ticketStats(g.id).open + store.ticketStats(g.id).claimed,
      };
      for (const it of c.items) {
        const ch = g.channels.cache.get(it.channel);
        if (!ch) continue;
        const name = String(it.template || '{members}').replace(/\{(\w+)\}/g, (a, k) => (k in values ? String(values[k]) : a)).slice(0, 100);
        if (ch.name !== name) await ch.setName(name, 'Rempart : compteur').catch(() => {});
      }
    }
  }
  async function createCounter(guild, template) {
    const ch = await guild.channels.create({ name: template.replace(/\{\w+\}/g, '…').slice(0, 100), type: ChannelType.GuildVoice, permissionOverwrites: [{ id: guild.roles.everyone.id, deny: ['Connect'] }], reason: 'Rempart : compteur' });
    return ch.id;
  }

  /* ───────── FiveM ───────── */
  async function getJson(url, ms) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms || 5000);
    try { const r = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': 'Rempart' } }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); } finally { clearTimeout(t); }
  }
  const strip = s => String(s || '').replace(/\^[0-9]/g, '').replace(/~[a-zA-Z]~/g, '').trim();
  async function fivemStatus(address) {
    const base = 'http://' + String(address).replace(/^https?:\/\//, '').replace(/\/+$/, '');
    try {
      const [info, players, dyn] = await Promise.all([getJson(base + '/info.json'), getJson(base + '/players.json'), getJson(base + '/dynamic.json').catch(() => ({}))]);
      return { online: true, players: Array.isArray(players) ? players.map(p => ({ name: p.name, id: p.id, ping: p.ping })) : [], max: Number(dyn.sv_maxclients || (info.vars && info.vars.sv_maxClients)) || 0, name: strip(dyn.hostname || (info.vars && info.vars.sv_projectName) || ''), version: info.server || '' };
    } catch (e) { return { online: false, players: [], max: 0, name: '', error: e.message }; }
  }
  async function fivem() {
    for (const g of bot.client.guilds.cache.values()) {
      const f = bot.cfg(g.id).fivem;
      if (!f.enabled || !f.address || !f.channel) continue;
      const ch = U.textChannel(g, f.channel);
      if (!ch) continue;
      const s = await fivemStatus(f.address);
      const e = new EmbedBuilder().setColor(s.online ? 0x22C55E : 0xEF4444).setTitle(f.title || s.name || g.name)
        .addFields({ name: 'Statut', value: s.online ? '🟢 En ligne' : '🔴 Hors ligne', inline: true }, { name: 'Joueurs', value: s.online ? `${s.players.length}${s.max ? ' / ' + s.max : ''}` : '—', inline: true })
        .setFooter({ text: 'Mis à jour' }).setTimestamp(new Date());
      if (f.connect) e.addFields({ name: 'Se connecter', value: '`' + f.connect + '`', inline: false });
      if (s.online && s.players.length) e.setDescription(s.players.slice(0, 40).map(p => `\`${String(p.id).padStart(3)}\` ${p.name}`).join('\n').slice(0, 4000));
      if (/^https?:\/\//.test(f.image)) e.setThumbnail(f.image);
      const payload = { embeds: [e] };
      let done = false;
      if (f.message) { try { const m = await ch.messages.fetch(f.message); await m.edit(payload); done = true; } catch (er) { /* republier */ } }
      if (!done) { const m = await ch.send(payload).catch(() => null); if (m) store.patchConfig(g.id, 'fivem', { message: m.id }); }
      if (bot.lastFivem && bot.lastFivem[g.id] !== undefined && bot.lastFivem[g.id] !== s.online) bot.event(g.id, s.online ? 'fivem.up' : 'fivem.down', null, { players: s.players.length });
      bot.lastFivem = Object.assign(bot.lastFivem || {}, { [g.id]: s.online });
    }
  }

  return { send, edit, tick, counters, createCounter, fivem, fivemStatus, messagePayload, nextAfter };
};
