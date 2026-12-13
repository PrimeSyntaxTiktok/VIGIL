// Rempart — journaux : messages supprimés / modifiés, arrivées, départs, rôles, pseudos, bans, vocal, salons, rôles, invitations.
'use strict';
const { EmbedBuilder, AuditLogEvent } = require('discord.js');
const U = require('./util');

module.exports = (bot) => {
  function target(guild, ev, channelId) {
    const cfg = bot.cfg(guild.id).logs;
    if (!cfg.enabled || !cfg.events[ev]) return null;
    if (channelId && cfg.ignoreChannels.includes(channelId)) return null;
    return U.textChannel(guild, cfg.channel);
  }
  async function send(ch, embed) {
    if (!ch) return;
    await ch.send({ embeds: [embed.setTimestamp(new Date())], allowedMentions: { parse: [] } }).catch(() => {});
  }
  const E = (color, title) => new EmbedBuilder().setColor(color).setTitle(title);
  const cut = (s, n) => (s && s.length > n ? s.slice(0, n - 1) + '…' : s || '—');

  async function memberJoin(member) {
    const ch = target(member.guild, 'memberJoin');
    const age = Date.now() - member.user.createdTimestamp;
    await send(ch, E(0x22C55E, '📥 Arrivée').setThumbnail(member.user.displayAvatarURL({ size: 64 }))
      .setDescription(`${member} · ${member.user.tag}`)
      .addFields({ name: 'Compte créé', value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>${age < 7 * 864e5 ? ' ⚠️ récent' : ''}`, inline: true }, { name: 'Membres', value: String(member.guild.memberCount), inline: true }));
  }
  async function memberLeave(member) {
    const ch = target(member.guild, 'memberLeave');
    const roles = member.roles ? member.roles.cache.filter(r => r.id !== member.guild.id).map(r => r.toString()).join(' ') : '';
    await send(ch, E(0x64748B, '📤 Départ').setDescription(`${member.user ? member.user.tag : member.id} (<@${member.id}>)`)
      .addFields({ name: 'Rôles', value: cut(roles, 1000) }));
  }
  async function memberUpdate(a, b) {
    if (a.partial) return;
    const g = b.guild;
    if (a.nickname !== b.nickname) {
      bot.event(g.id, 'member.nick', b.id, { before: a.nickname, after: b.nickname });
      await send(target(g, 'nickname'), E(0x3B82F6, '✏️ Pseudo modifié').setDescription(`${b}`).addFields({ name: 'Avant', value: a.nickname || '—', inline: true }, { name: 'Après', value: b.nickname || '—', inline: true }));
    }
    const added = b.roles.cache.filter(r => !a.roles.cache.has(r.id));
    const removed = a.roles.cache.filter(r => !b.roles.cache.has(r.id));
    if (added.size || removed.size) {
      await send(target(g, 'memberRoles'), E(0x8B5CF6, '🎭 Rôles modifiés').setDescription(`${b}`)
        .addFields(...(added.size ? [{ name: 'Ajoutés', value: cut(added.map(r => r.toString()).join(' '), 1000) }] : []), ...(removed.size ? [{ name: 'Retirés', value: cut(removed.map(r => r.toString()).join(' '), 1000) }] : [])));
    }
    if (!a.communicationDisabledUntilTimestamp && b.communicationDisabledUntilTimestamp && b.communicationDisabledUntilTimestamp > Date.now()) {
      bot.event(g.id, 'member.timeout', b.id, { until: b.communicationDisabledUntilTimestamp });
    }
    if (a.premiumSinceTimestamp !== b.premiumSinceTimestamp && b.premiumSinceTimestamp) bot.event(g.id, 'member.boost', b.id, {});
  }
  async function messageDelete(m) {
    if (!m.guild || (m.author && m.author.bot)) return;
    const ch = target(m.guild, 'messageDelete', m.channelId);
    if (!ch || m.partial) return;
    bot.event(m.guild.id, 'message.delete', m.author ? m.author.id : null, { channel: m.channelId, content: (m.content || '').slice(0, 300) });
    const e = E(0xEF4444, '🗑️ Message supprimé').setDescription(`De ${m.author} dans <#${m.channelId}>`).addFields({ name: 'Contenu', value: cut(m.content, 1000) });
    if (m.attachments && m.attachments.size) e.addFields({ name: 'Pièces jointes', value: cut(m.attachments.map(a => a.name).join(', '), 1000) });
    await send(ch, e);
  }
  async function bulkDelete(list, channel) {
    const ch = channel && channel.guild ? target(channel.guild, 'messageDelete', channel.id) : null;
    await send(ch, E(0xEF4444, '🧹 Messages supprimés en masse').setDescription(`${list.size} messages dans ${channel}`));
  }
  async function messageUpdate(a, b) {
    if (!b.guild || (b.author && b.author.bot) || a.partial || a.content === b.content) return;
    const ch = target(b.guild, 'messageEdit', b.channelId);
    await send(ch, E(0xF59E0B, '✏️ Message modifié').setDescription(`De ${b.author} dans <#${b.channelId}> · [voir](${b.url})`)
      .addFields({ name: 'Avant', value: cut(a.content, 1000) }, { name: 'Après', value: cut(b.content, 1000) }));
  }
  async function ban(b, on) {
    const g = b.guild;
    let by = null, reason = b.reason || null;
    try {
      const logs = await g.fetchAuditLogs({ type: on ? AuditLogEvent.MemberBanAdd : AuditLogEvent.MemberBanRemove, limit: 1 });
      const entry = logs.entries.first();
      if (entry && entry.target && entry.target.id === b.user.id && Date.now() - entry.createdTimestamp < 15000) { by = entry.executor; reason = entry.reason || reason; }
    } catch (e) { /* pas la permission */ }
    if (by && by.id !== bot.client.user.id) bot.store.sanction({ guild_id: g.id, user_id: b.user.id, user_tag: b.user.tag, mod_id: by.id, kind: on ? 'ban' : 'unban', reason });
    bot.event(g.id, on ? 'member.ban' : 'member.unban', b.user.id, { tag: b.user.tag, by: by ? by.id : null, reason });
    await send(target(g, 'ban'), E(on ? 0xB91C1C : 0x22C55E, on ? '🔨 Bannissement' : '🕊️ Débannissement').setDescription(`${b.user.tag} (<@${b.user.id}>)`)
      .addFields({ name: 'Par', value: by ? `<@${by.id}>` : '—', inline: true }, { name: 'Raison', value: cut(reason, 500), inline: true }));
  }
  async function voice(a, b) {
    const g = b.guild;
    if (a.channelId === b.channelId) return;
    if (!a.channelId && b.channelId) bot.store.bump(g.id, 'voice');
    const ch = target(g, 'voice');
    if (!ch) return;
    const who = b.member ? b.member.toString() : `<@${b.id}>`;
    if (!a.channelId) await send(ch, E(0x22C55E, '🔊 Vocal rejoint').setDescription(`${who} → <#${b.channelId}>`));
    else if (!b.channelId) await send(ch, E(0x64748B, '🔇 Vocal quitté').setDescription(`${who} ← <#${a.channelId}>`));
    else await send(ch, E(0x3B82F6, '🔁 Changement de vocal').setDescription(`${who} : <#${a.channelId}> → <#${b.channelId}>`));
  }
  async function channel(c, kind) {
    if (!c.guild) return;
    bot.emit('guildChanged', c.guild.id);
    if (bot.store.ticket(c.id)) return;
    await send(target(c.guild, 'channels'), E(kind === 'create' ? 0x22C55E : 0xEF4444, kind === 'create' ? '➕ Salon créé' : '➖ Salon supprimé').setDescription(`${kind === 'create' ? c.toString() + ' · ' : ''}#${c.name}`));
  }
  async function role(r, kind) {
    bot.emit('guildChanged', r.guild.id);
    await send(target(r.guild, 'roles'), E(kind === 'create' ? 0x22C55E : 0xEF4444, kind === 'create' ? '➕ Rôle créé' : '➖ Rôle supprimé').setDescription(r.name));
  }
  async function invite(inv) {
    if (!inv.guild) return;
    const g = bot.client.guilds.cache.get(inv.guild.id);
    if (!g) return;
    await send(target(g, 'invites'), E(0x3B82F6, '🔗 Invitation créée').setDescription(`${inv.url} par ${inv.inviter ? inv.inviter.toString() : '—'}`)
      .addFields({ name: 'Salon', value: inv.channel ? inv.channel.toString() : '—', inline: true }, { name: 'Utilisations max.', value: String(inv.maxUses || '∞'), inline: true }));
  }

  return { memberJoin, memberLeave, memberUpdate, messageDelete, bulkDelete, messageUpdate, ban, voice, channel, role, invite };
};
