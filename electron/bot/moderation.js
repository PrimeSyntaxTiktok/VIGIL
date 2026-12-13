// Rempart — modération : avertissements avec paliers automatiques, exclusion temporaire, expulsion, bannissement, purge, verrouillage.
'use strict';
const { EmbedBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const U = require('./util');

const LABEL = { warn: 'Avertissement', timeout: 'Exclusion temporaire', untimeout: 'Fin d’exclusion', kick: 'Expulsion', ban: 'Bannissement', unban: 'Débannissement', softban: 'Expulsion + nettoyage', note: 'Note' };
const COLOR = { warn: 0xF59E0B, timeout: 0xF97316, untimeout: 0x22C55E, kick: 0xEF4444, ban: 0xB91C1C, unban: 0x22C55E, softban: 0xEF4444 };
const ICON = { warn: '⚠️', timeout: '⏳', untimeout: '✅', kick: '👢', ban: '🔨', unban: '🕊️', softban: '🧹' };

module.exports = (bot) => {
  const store = bot.store;

  function actorText(actor) { return actor && actor.app ? `**${actor.name}** (Rempart)` : actor ? `<@${actor.id}>` : 'Rempart'; }

  async function modlog(guild, kind, user, actor, reason, extra) {
    const cfg = bot.cfg(guild.id);
    const id = cfg.moderation.logChannel || (cfg.logs.enabled && cfg.logs.events.moderation ? cfg.logs.channel : '');
    const ch = U.textChannel(guild, id);
    if (!ch) return;
    const e = new EmbedBuilder().setColor(COLOR[kind] || 0x8B5CF6).setTitle(`${ICON[kind] || '🛡️'} ${LABEL[kind] || kind}`)
      .addFields(
        { name: 'Membre', value: `${user.tag || user.username || user.id} (<@${user.id}>)`, inline: true },
        { name: 'Par', value: actorText(actor), inline: true },
      ).setTimestamp(new Date());
    if (extra) e.addFields({ name: 'Durée', value: extra, inline: true });
    if (reason) e.addFields({ name: 'Raison', value: String(reason).slice(0, 1000) });
    if (user.displayAvatarURL) e.setThumbnail(user.displayAvatarURL({ size: 64 }));
    await ch.send({ embeds: [e], allowedMentions: { parse: [] } }).catch(() => {});
  }

  async function dm(guild, user, kind, reason, extra) {
    const cfg = bot.cfg(guild.id);
    if (!cfg.moderation.dmOnAction || !user || !user.send) return;
    const e = new EmbedBuilder().setColor(COLOR[kind] || 0x8B5CF6).setTitle(`${ICON[kind] || ''} ${LABEL[kind]} sur ${guild.name}`)
      .setDescription(reason ? 'Raison : ' + reason : 'Aucune raison précisée.');
    if (extra) e.addFields({ name: 'Durée', value: extra });
    if (cfg.moderation.appealText) e.addFields({ name: 'Contester', value: cfg.moderation.appealText.slice(0, 1000) });
    await user.send({ embeds: [e] }).catch(() => {});
  }

  function record(guild, kind, user, actor, reason, duration) {
    const id = store.sanction({ guild_id: guild.id, user_id: user.id, user_tag: user.tag || user.username, mod_id: actor && !actor.app ? actor.id : (actor ? 'app:' + actor.name : null), kind, reason, duration });
    bot.event(guild.id, 'mod.' + kind, user.id, { reason: reason || null, by: actor && !actor.app ? actor.id : null, byName: actor && actor.app ? actor.name : null, duration: duration || null, tag: user.tag || user.username });
    return id;
  }

  async function member(guild, id) {
    try { return await guild.members.fetch(String(id)); } catch (e) { return null; }
  }
  function canAct(guild, target, actor) {
    const me = guild.members.me;
    if (target.id === guild.ownerId) throw new Error('Impossible de sanctionner le propriétaire du serveur.');
    if (target.id === me.id) throw new Error('Je ne peux pas me sanctionner moi-même.');
    if (target.roles && me.roles.highest.comparePositionTo(target.roles.highest) <= 0) throw new Error('Mon rôle est en dessous du sien : remonte le rôle de Rempart.');
    if (actor && actor.member && actor.member.id !== guild.ownerId && target.roles && actor.member.roles.highest.comparePositionTo(target.roles.highest) <= 0) throw new Error('Ce membre a un rôle égal ou supérieur au tien.');
  }

  /* ───────── Sanctions ───────── */
  async function warn(guild, userId, actor, reason) {
    const m = await member(guild, userId);
    const user = m ? m.user : await bot.client.users.fetch(userId);
    record(guild, 'warn', user, actor, reason);
    await dm(guild, user, 'warn', reason);
    await modlog(guild, 'warn', user, actor, reason);
    const count = store.activeWarns(guild.id, user.id);
    // Paliers automatiques
    const th = (bot.cfg(guild.id).moderation.thresholds || []).filter(x => x && x.count === count)[0];
    let auto = null;
    if (th && m) {
      const r = `Palier automatique : ${count} avertissements`;
      try {
        if (th.action === 'timeout') { await timeout(guild, user.id, { app: true, name: 'Rempart' }, Math.max(1, th.minutes || 60) * 60000, r); auto = `exclusion ${U.human(th.minutes * 60000)}`; }
        if (th.action === 'kick') { await kick(guild, user.id, { app: true, name: 'Rempart' }, r); auto = 'expulsion'; }
        if (th.action === 'ban') { await ban(guild, user.id, { app: true, name: 'Rempart' }, r, 0); auto = 'bannissement'; }
      } catch (e) { bot.emit('log', 'palier : ' + e.message); }
    }
    return { count, auto };
  }

  async function timeout(guild, userId, actor, ms, reason) {
    const m = await member(guild, userId);
    if (!m) throw new Error('Membre introuvable.');
    canAct(guild, m, actor);
    ms = Math.min(28 * 864e5, Math.max(60000, ms || 600000));
    await m.timeout(ms, reason || undefined);
    record(guild, 'timeout', m.user, actor, reason, ms);
    await dm(guild, m.user, 'timeout', reason, U.human(ms));
    await modlog(guild, 'timeout', m.user, actor, reason, U.human(ms));
  }
  async function untimeout(guild, userId, actor, reason) {
    const m = await member(guild, userId);
    if (!m) throw new Error('Membre introuvable.');
    await m.timeout(null, reason || undefined);
    record(guild, 'untimeout', m.user, actor, reason);
    await modlog(guild, 'untimeout', m.user, actor, reason);
  }
  async function kick(guild, userId, actor, reason) {
    const m = await member(guild, userId);
    if (!m) throw new Error('Membre introuvable.');
    canAct(guild, m, actor);
    await dm(guild, m.user, 'kick', reason);
    await m.kick(reason || undefined);
    record(guild, 'kick', m.user, actor, reason);
    await modlog(guild, 'kick', m.user, actor, reason);
  }
  async function ban(guild, userId, actor, reason, deleteDays, durationMs) {
    const m = await member(guild, userId);
    if (m) canAct(guild, m, actor);
    const user = m ? m.user : await bot.client.users.fetch(String(userId));
    if (m) await dm(guild, user, 'ban', reason, durationMs ? U.human(durationMs) : null);
    await guild.members.ban(user.id, { reason: reason || undefined, deleteMessageSeconds: Math.min(7, Math.max(0, deleteDays || 0)) * 86400 });
    record(guild, 'ban', user, actor, reason, durationMs || null);
    await modlog(guild, 'ban', user, actor, reason, durationMs ? U.human(durationMs) : 'Définitive');
  }
  async function unban(guild, userId, actor, reason) {
    const user = await bot.client.users.fetch(String(userId));
    await guild.members.unban(user.id, reason || undefined);
    record(guild, 'unban', user, actor, reason);
    await modlog(guild, 'unban', user, actor, reason);
  }
  async function softban(guild, userId, actor, reason) {
    const m = await member(guild, userId);
    if (!m) throw new Error('Membre introuvable.');
    canAct(guild, m, actor);
    await dm(guild, m.user, 'softban', reason);
    await guild.members.ban(m.id, { reason: reason || undefined, deleteMessageSeconds: 86400 });
    await guild.members.unban(m.id, 'Softban').catch(() => {});
    record(guild, 'softban', m.user, actor, reason);
    await modlog(guild, 'softban', m.user, actor, reason);
  }

  /* ───────── Bans temporaires (stockés comme sanctions avec durée) ───────── */
  async function expireBans() {
    const rows = store.all("SELECT * FROM sanctions WHERE kind = 'ban' AND active = 1 AND duration IS NOT NULL AND created_at + duration <= ?", Date.now());
    for (const r of rows) {
      const g = bot.client.guilds.cache.get(r.guild_id);
      store.run('UPDATE sanctions SET active = 0 WHERE id = ?', r.id);
      if (!g) continue;
      try { await unban(g, r.user_id, { app: true, name: 'Fin du bannissement temporaire' }, 'Bannissement temporaire terminé'); } catch (e) { /* déjà débanni */ }
    }
  }

  /* ───────── Salons ───────── */
  async function purge(channel, count, userId) {
    let msgs = await channel.messages.fetch({ limit: 100 });
    if (userId) msgs = msgs.filter(m => m.author.id === String(userId));
    const two = Date.now() - 14 * 864e5 + 60000;
    const list = [...msgs.values()].filter(m => m.createdTimestamp > two && !m.pinned).slice(0, Math.min(100, count));
    if (!list.length) return 0;
    const deleted = await channel.bulkDelete(list, true);
    bot.event(channel.guild.id, 'mod.purge', userId || null, { channel: channel.id, count: deleted.size });
    return deleted.size;
  }
  async function lock(channel, on, reason) {
    const everyone = channel.guild.roles.everyone;
    await channel.permissionOverwrites.edit(everyone, { SendMessages: on ? false : null, SendMessagesInThreads: on ? false : null, AddReactions: on ? false : null }, { reason: reason || undefined });
    bot.event(channel.guild.id, on ? 'mod.lock' : 'mod.unlock', null, { channel: channel.id });
    await channel.send({ embeds: [new EmbedBuilder().setColor(on ? 0xEF4444 : 0x22C55E).setDescription(on ? `🔒 Salon verrouillé${reason ? ' : ' + reason : '.'}` : '🔓 Salon déverrouillé.')] }).catch(() => {});
  }
  async function slowmode(channel, seconds) {
    await channel.setRateLimitPerUser(Math.max(0, Math.min(21600, seconds || 0)));
  }
  async function lockdown(guild, on, reason) {
    let n = 0;
    for (const ch of guild.channels.cache.values()) {
      if (ch.type !== ChannelType.GuildText) continue;
      const ow = ch.permissionsFor(guild.roles.everyone);
      if (on && ow && !ow.has(PermissionFlagsBits.ViewChannel)) continue;
      try { await ch.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: on ? false : null }, { reason: reason || 'Confinement' }); n++; } catch (e) { /* */ }
    }
    bot.event(guild.id, on ? 'mod.lockdown' : 'mod.lockdownEnd', null, { channels: n });
    return n;
  }

  /* ───────── Membres : rôles, pseudo ───────── */
  async function setRole(guild, userId, roleId, on, actor) {
    const m = await member(guild, userId);
    const role = guild.roles.cache.get(String(roleId));
    if (!m || !role) throw new Error('Membre ou rôle introuvable.');
    if (guild.members.me.roles.highest.comparePositionTo(role) <= 0) throw new Error(`Le rôle ${role.name} est au-dessus du mien.`);
    if (role.managed) throw new Error('Ce rôle est géré par une intégration.');
    if (on) await m.roles.add(role, 'Rempart' + (actor && actor.name ? ' · ' + actor.name : '')); else await m.roles.remove(role, 'Rempart' + (actor && actor.name ? ' · ' + actor.name : ''));
    bot.event(guild.id, on ? 'member.roleAdd' : 'member.roleRemove', m.id, { role: role.id, roleName: role.name, byName: actor && actor.name });
  }
  async function nick(guild, userId, name) {
    const m = await member(guild, userId);
    if (!m) throw new Error('Membre introuvable.');
    canAct(guild, m, null);
    await m.setNickname(name ? String(name).slice(0, 32) : null);
  }

  return { warn, timeout, untimeout, kick, ban, unban, softban, purge, lock, slowmode, lockdown, setRole, nick, record, modlog, expireBans, LABEL };
};
