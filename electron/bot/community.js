// Rempart — communauté : giveaways, suggestions avec votes, sondages à boutons.
'use strict';
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags, ThreadAutoArchiveDuration } = require('discord.js');
const U = require('./util');

const EPH = { flags: MessageFlags.Ephemeral };
const SG = { pending: ['En attente', 0x8B5CF6, '🕓'], approved: ['Acceptée', 0x22C55E, '✅'], denied: ['Refusée', 0xEF4444, '⛔'], considered: ['À l’étude', 0xF59E0B, '🔎'], done: ['Réalisée', 0x0EA5E9, '🚀'] };

module.exports = (bot) => {
  const store = bot.store;

  /* ───────── Giveaways ───────── */
  function gwPayload(guild, g) {
    const cfg = bot.cfg(guild.id).giveaways;
    const ended = !!g.ended;
    const e = new EmbedBuilder().setColor(ended ? 0x64748B : U.guildColor(bot.cfg(guild.id), cfg.color))
      .setTitle(`${cfg.emoji || '🎉'} ${g.prize}`)
      .setDescription([
        g.description || '',
        ended ? (g.winner_ids.length ? `**Gagnant${g.winner_ids.length > 1 ? 's' : ''} :** ${g.winner_ids.map(id => `<@${id}>`).join(', ')}` : '**Aucun participant.**') : `Fin <t:${Math.floor(g.ends_at / 1000)}:R> · <t:${Math.floor(g.ends_at / 1000)}:f>`,
        `**${g.winners}** gagnant${g.winners > 1 ? 's' : ''} · **${g.entrants.length}** participant${g.entrants.length > 1 ? 's' : ''}`,
        g.role_id ? `Réservé au rôle <@&${g.role_id}>` : '',
        g.host_id ? `Organisé par <@${g.host_id}>` : '',
      ].filter(Boolean).join('\n'))
      .setFooter({ text: ended ? 'Giveaway terminé' : 'Clique sur le bouton pour participer' })
      .setTimestamp(new Date(g.ends_at));
    const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('vg:gw:join:' + g.id).setEmoji(cfg.emoji || '🎉').setLabel(ended ? 'Terminé' : `Participer · ${g.entrants.length}`).setStyle(ended ? ButtonStyle.Secondary : ButtonStyle.Primary).setDisabled(ended));
    return { embeds: [e], components: [row] };
  }
  async function gwCreate(guild, o, actor) {
    const ch = U.textChannel(guild, o.channel);
    if (!ch) throw new Error('Choisis un salon.');
    const ms = Number(o.duration) || U.parseDuration(o.durationText);
    if (!ms || ms < 30000) throw new Error('Durée trop courte (30 s minimum).');
    if (!o.prize) throw new Error('Indique le lot.');
    const r = store.run('INSERT INTO giveaways (guild_id, channel_id, prize, description, winners, ends_at, host_id, role_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      guild.id, ch.id, String(o.prize).slice(0, 200), String(o.description || '').slice(0, 1500), Math.max(1, Math.min(20, Number(o.winners) || 1)), Date.now() + ms, actor && !actor.app ? actor.id : null, o.role || null, Date.now());
    const g = store.giveaway(r.lastInsertRowid);
    const ping = bot.cfg(guild.id).giveaways.pingRole;
    const msg = await ch.send(Object.assign({ content: ping && guild.roles.cache.has(ping) ? `<@&${ping}>` : undefined, allowedMentions: { roles: ping ? [ping] : [] } }, gwPayload(guild, g)));
    store.run('UPDATE giveaways SET message_id = ? WHERE id = ?', msg.id, g.id);
    bot.event(guild.id, 'giveaway.start', null, { prize: g.prize, id: g.id });
    return g.id;
  }
  function draw(list, n) {
    const pool = [...list], out = [];
    while (pool.length && out.length < n) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    return out;
  }
  async function gwEnd(id, reroll) {
    const g = store.giveaway(id);
    if (!g) throw new Error('Giveaway introuvable.');
    const guild = bot.client.guilds.cache.get(g.guild_id);
    if (!guild) return;
    const winners = draw(g.entrants, reroll ? 1 : g.winners);
    const all = reroll ? [...new Set([...g.winner_ids, ...winners])] : winners;
    store.run('UPDATE giveaways SET ended = 1, winner_ids = ? WHERE id = ?', JSON.stringify(all), g.id);
    const fresh = store.giveaway(id);
    const ch = guild.channels.cache.get(g.channel_id);
    if (ch) {
      try { const m = await ch.messages.fetch(g.message_id); await m.edit(gwPayload(guild, fresh)); } catch (e) { /* message supprimé */ }
      await ch.send({ content: winners.length ? `${bot.cfg(guild.id).giveaways.emoji || '🎉'} Félicitations ${winners.map(w => `<@${w}>`).join(', ')} ! Tu remportes **${g.prize}**${reroll ? ' (nouveau tirage)' : ''} !` : `Personne n’a participé au giveaway **${g.prize}**.`, allowedMentions: { users: winners } }).catch(() => {});
    }
    bot.event(g.guild_id, reroll ? 'giveaway.reroll' : 'giveaway.end', null, { prize: g.prize, winners, id: g.id });
    return winners;
  }
  async function gwDelete(id) {
    const g = store.giveaway(id);
    if (!g) return;
    const guild = bot.client.guilds.cache.get(g.guild_id);
    const ch = guild && guild.channels.cache.get(g.channel_id);
    if (ch && g.message_id) await ch.messages.delete(g.message_id).catch(() => {});
    store.run('DELETE FROM giveaways WHERE id = ?', g.id);
  }

  /* ───────── Suggestions ───────── */
  function sgPayload(guild, s, user) {
    const st = SG[s.status] || SG.pending;
    const cfg = bot.cfg(guild.id).suggestions;
    const total = s.up.length + s.down.length;
    const pct = total ? Math.round(s.up.length / total * 100) : 0;
    const e = new EmbedBuilder().setColor(st[1]).setTitle(`Suggestion #${s.id}`).setDescription(s.content.slice(0, 4000))
      .addFields({ name: 'Statut', value: `${st[2]} ${st[0]}`, inline: true }, { name: 'Votes', value: `👍 ${s.up.length} · 👎 ${s.down.length}${total ? ` · ${pct} %` : ''}`, inline: true })
      .setTimestamp(new Date(s.created_at));
    if (s.response) e.addFields({ name: 'Réponse de l’équipe', value: s.response.slice(0, 1000) });
    if (!cfg.anonymous && user) e.setAuthor({ name: user.globalName || user.username, iconURL: user.displayAvatarURL({ size: 64 }) });
    const closed = s.status !== 'pending' && s.status !== 'considered';
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('vg:sg:up:' + s.id).setEmoji('👍').setLabel(String(s.up.length)).setStyle(ButtonStyle.Success).setDisabled(closed),
      new ButtonBuilder().setCustomId('vg:sg:down:' + s.id).setEmoji('👎').setLabel(String(s.down.length)).setStyle(ButtonStyle.Danger).setDisabled(closed),
    );
    return { embeds: [e], components: [row] };
  }
  async function sgCreate(guild, user, content) {
    const cfg = bot.cfg(guild.id).suggestions;
    if (!cfg.enabled) throw new Error('Les suggestions sont désactivées sur ce serveur.');
    const ch = U.textChannel(guild, cfg.channel);
    if (!ch) throw new Error('Le salon des suggestions n’est pas configuré.');
    const r = store.run('INSERT INTO suggestions (guild_id, channel_id, user_id, content, created_at) VALUES (?, ?, ?, ?, ?)', guild.id, ch.id, user.id, String(content).slice(0, 2000), Date.now());
    const s = store.suggestion(r.lastInsertRowid);
    const msg = await ch.send(sgPayload(guild, s, user));
    store.run('UPDATE suggestions SET message_id = ? WHERE id = ?', msg.id, s.id);
    if (cfg.threads) await msg.startThread({ name: `Suggestion #${s.id}`, autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek }).catch(() => {});
    bot.event(guild.id, 'suggestion.new', user.id, { id: s.id, content: s.content.slice(0, 200) });
    return s.id;
  }
  async function sgRefresh(s) {
    const guild = bot.client.guilds.cache.get(s.guild_id);
    const ch = guild && guild.channels.cache.get(s.channel_id);
    if (!ch || !s.message_id) return;
    const user = await bot.client.users.fetch(s.user_id).catch(() => null);
    try { const m = await ch.messages.fetch(s.message_id); await m.edit(sgPayload(guild, s, user)); } catch (e) { /* supprimé */ }
  }
  async function sgStatus(id, status, response) {
    if (!SG[status]) throw new Error('Statut inconnu.');
    store.run('UPDATE suggestions SET status = ?, response = ? WHERE id = ?', status, response ? String(response).slice(0, 1000) : null, Number(id));
    const s = store.suggestion(id);
    if (!s) throw new Error('Suggestion introuvable.');
    await sgRefresh(s);
    bot.event(s.guild_id, 'suggestion.status', s.user_id, { id: s.id, status });
    const user = await bot.client.users.fetch(s.user_id).catch(() => null);
    if (user && status !== 'pending') user.send({ embeds: [new EmbedBuilder().setColor(SG[status][1]).setTitle(`Ta suggestion #${s.id} : ${SG[status][0]}`).setDescription(s.content.slice(0, 1500)).addFields(...(s.response ? [{ name: 'Réponse', value: s.response }] : []))] }).catch(() => {});
  }

  /* ───────── Sondages ───────── */
  const BARS = 14;
  function pollPayload(guild, p) {
    const counts = p.options.map((_, n) => Object.values(p.votes).filter(v => v === n).length);
    const total = counts.reduce((a, b) => a + b, 0);
    const lines = p.options.map((o, n) => {
      const pct = total ? Math.round(counts[n] / total * 100) : 0;
      const full = Math.round(pct / 100 * BARS);
      return `**${o}**\n\`${'█'.repeat(full)}${'░'.repeat(BARS - full)}\` ${pct} % · ${counts[n]}`;
    });
    const e = new EmbedBuilder().setColor(p.ended ? 0x64748B : bot.color(guild.id)).setTitle('📊 ' + p.question).setDescription(lines.join('\n\n'))
      .setFooter({ text: p.ended ? `Sondage terminé · ${total} vote${total > 1 ? 's' : ''}` : `${total} vote${total > 1 ? 's' : ''}${p.ends_at ? ' · fin ' + new Date(p.ends_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : ''}` });
    const rows = [];
    let row = new ActionRowBuilder();
    p.options.forEach((o, n) => {
      if (row.components.length === 5) { rows.push(row); row = new ActionRowBuilder(); }
      row.addComponents(new ButtonBuilder().setCustomId(`vg:poll:${p.id}:${n}`).setLabel(String(o).slice(0, 80)).setStyle(ButtonStyle.Secondary).setDisabled(!!p.ended));
    });
    if (row.components.length) rows.push(row);
    return { embeds: [e], components: rows };
  }
  async function pollCreate(guild, channelId, question, options, ms) {
    const ch = U.textChannel(guild, channelId);
    if (!ch) throw new Error('Choisis un salon.');
    const opts = options.map(o => String(o).trim()).filter(Boolean).slice(0, 10);
    if (!question || opts.length < 2) throw new Error('Il faut une question et au moins deux réponses.');
    const r = store.run('INSERT INTO polls (guild_id, channel_id, question, options, ends_at, created_at) VALUES (?, ?, ?, ?, ?, ?)', guild.id, ch.id, String(question).slice(0, 240), JSON.stringify(opts), ms ? Date.now() + ms : null, Date.now());
    const p = store.poll(r.lastInsertRowid);
    const m = await ch.send(pollPayload(guild, p));
    store.run('UPDATE polls SET message_id = ? WHERE id = ?', m.id, p.id);
    bot.event(guild.id, 'poll.new', null, { question: p.question, id: p.id });
    return p.id;
  }
  async function pollEnd(id) {
    store.run('UPDATE polls SET ended = 1 WHERE id = ?', Number(id));
    const p = store.poll(id);
    const guild = p && bot.client.guilds.cache.get(p.guild_id);
    const ch = guild && guild.channels.cache.get(p.channel_id);
    if (ch && p.message_id) { try { const m = await ch.messages.fetch(p.message_id); await m.edit(pollPayload(guild, p)); } catch (e) { /* */ } }
  }

  /* ───────── Interactions ───────── */
  async function component(i) {
    const p = i.customId.split(':');
    if (p[1] === 'gw') {
      const g = store.giveaway(p[3]);
      if (!g || g.ended) return i.reply(Object.assign({ content: 'Ce giveaway est terminé.' }, EPH));
      if (g.role_id && !i.member.roles.cache.has(g.role_id)) return i.reply(Object.assign({ content: `Ce giveaway est réservé au rôle <@&${g.role_id}>.` }, EPH));
      const has = g.entrants.includes(i.user.id);
      g.entrants = has ? g.entrants.filter(x => x !== i.user.id) : [...g.entrants, i.user.id];
      store.run('UPDATE giveaways SET entrants = ? WHERE id = ?', JSON.stringify(g.entrants), g.id);
      await i.update(gwPayload(i.guild, g));
      return i.followUp(Object.assign({ content: has ? 'Tu ne participes plus.' : '🎉 Participation enregistrée, bonne chance !' }, EPH));
    }
    if (p[1] === 'sg') {
      const s = store.suggestion(p[3]);
      if (!s) return i.reply(Object.assign({ content: 'Suggestion introuvable.' }, EPH));
      const up = p[2] === 'up';
      s.up = s.up.filter(x => x !== i.user.id); s.down = s.down.filter(x => x !== i.user.id);
      const before = store.suggestion(p[3]);
      const had = (up ? before.up : before.down).includes(i.user.id);
      if (!had) (up ? s.up : s.down).push(i.user.id);
      store.run('UPDATE suggestions SET up = ?, down = ? WHERE id = ?', JSON.stringify(s.up), JSON.stringify(s.down), s.id);
      const user = await bot.client.users.fetch(s.user_id).catch(() => null);
      return i.update(sgPayload(i.guild, s, user));
    }
    if (p[1] === 'poll') {
      const poll = store.poll(p[2]);
      if (!poll || poll.ended) return i.reply(Object.assign({ content: 'Ce sondage est terminé.' }, EPH));
      const n = Number(p[3]);
      if (poll.votes[i.user.id] === n) delete poll.votes[i.user.id]; else poll.votes[i.user.id] = n;
      store.run('UPDATE polls SET votes = ? WHERE id = ?', JSON.stringify(poll.votes), poll.id);
      return i.update(pollPayload(i.guild, poll));
    }
    return undefined;
  }

  async function tick() {
    for (const g of store.giveawaysDue()) { try { await gwEnd(g.id); } catch (e) { store.run('UPDATE giveaways SET ended = 1 WHERE id = ?', g.id); } }
    for (const p of store.pollsDue()) { try { await pollEnd(p.id); } catch (e) { /* */ } }
    await bot.m.moderation.expireBans();
  }

  return { gwCreate, gwEnd, gwDelete, sgCreate, sgStatus, pollCreate, pollEnd, component, tick, SG };
};
