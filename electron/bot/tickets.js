// Rempart — tickets : panneau, types avec questionnaire, salons privés, prise en charge, fermeture, transcripts, avis, réouverture.
'use strict';
const fs = require('fs');
const path = require('path');
const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle,
  EmbedBuilder, ChannelType, PermissionFlagsBits, AttachmentBuilder, MessageFlags,
} = require('discord.js');
const U = require('./util');

const EPH = { flags: MessageFlags.Ephemeral };

module.exports = (bot) => {
  const store = bot.store;
  const cfgOf = gid => bot.cfg(gid).tickets;

  /* ───────── Types et panneau ───────── */
  function types(gid) {
    const list = (cfgOf(gid).types || []).filter(t => t && t.label).slice(0, 25);
    return list.length ? list : [{ id: 'support', label: 'Assistance', emoji: '🎫', description: '', questions: [] }];
  }
  function findType(gid, key) {
    const k = String(key || '').toLowerCase();
    return types(gid).find(t => t.id === key || String(t.label).toLowerCase() === k) || null;
  }

  function panelPayload(guild) {
    const t = cfgOf(guild.id);
    const p = t.panel;
    const embed = U.buildEmbed({ title: p.title, description: p.description, image: p.image, color: p.color || bot.cfg(guild.id).general.color, footer: bot.cfg(guild.id).general.footer || guild.name }, { guild });
    const rows = [];
    if (p.style === 'buttons') {
      let row = new ActionRowBuilder();
      for (const ty of types(guild.id)) {
        if (row.components.length === 5) { rows.push(row); row = new ActionRowBuilder(); }
        if (rows.length === 5) break;
        const b = new ButtonBuilder().setCustomId('vg:tk:btn:' + ty.id).setLabel(String(ty.label).slice(0, 80)).setStyle(ButtonStyle.Secondary);
        if (U.emojiOk(ty.emoji)) b.setEmoji(ty.emoji);
        row.addComponents(b);
      }
      if (row.components.length && rows.length < 5) rows.push(row);
    } else {
      const menu = new StringSelectMenuBuilder().setCustomId('vg:tk:open').setPlaceholder(String(p.placeholder || 'Choisis le type de ta demande').slice(0, 150)).setMinValues(1).setMaxValues(1);
      for (const ty of types(guild.id)) {
        const o = { label: String(ty.label).slice(0, 100), value: String(ty.id).slice(0, 100) };
        if (ty.description) o.description = String(ty.description).slice(0, 100);
        if (U.emojiOk(ty.emoji)) o.emoji = ty.emoji;
        menu.addOptions(o);
      }
      rows.push(new ActionRowBuilder().addComponents(menu));
    }
    return { embeds: [embed], components: rows };
  }

  async function publishPanel(guild, channelId) {
    const ch = U.textChannel(guild, channelId || cfgOf(guild.id).panelChannel);
    if (!ch) throw new Error('Choisis un salon texte pour le panneau.');
    const msg = await ch.send(panelPayload(guild));
    store.panel(guild.id, 'ticket', null, ch.id, msg.id);
    bot.event(guild.id, 'ticket.panel', null, { channel: ch.id });
    return msg.id;
  }

  /** Met à jour les panneaux déjà publiés (mêmes messages, pas de doublon). */
  async function refreshPanels(guild) {
    let ok = 0, failed = 0;
    for (const p of store.panels(guild.id, 'ticket')) {
      const ch = guild.channels.cache.get(p.channel_id);
      if (!ch || !ch.isTextBased()) { store.forgetPanel(p.channel_id, p.message_id); continue; }
      try {
        const msg = await ch.messages.fetch(p.message_id);
        if (msg.author.id !== bot.client.user.id) { store.forgetPanel(p.channel_id, p.message_id); continue; }
        await msg.edit(panelPayload(guild));
        ok++;
      } catch (e) {
        if (e.code === 10008 || e.code === 10003) store.forgetPanel(p.channel_id, p.message_id); else failed++;
      }
    }
    return { ok, failed };
  }

  /* ───────── Ouverture ───────── */
  async function fromSelect(i, legacy) {
    const v = i.values && i.values[0];
    const type = findType(i.guildId, v) || (legacy ? { id: 'legacy', label: v, emoji: '🎫', questions: /bug/i.test(v) ? findType(i.guildId, 'bug')?.questions || [] : [] } : null);
    if (!type) return i.reply(Object.assign({ content: 'Ce type de demande n’existe plus.' }, EPH));
    return openType(i, type);
  }

  async function openType(i, type) {
    const t = cfgOf(i.guildId);
    if (!t.enabled) return i.reply(Object.assign({ content: 'Les tickets sont fermés pour le moment.' }, EPH));
    const open = store.ticketsOpenOf(i.guildId, i.user.id).filter(x => i.guild.channels.cache.has(x.channel_id));
    if (open.length >= Math.max(1, t.maxOpen || 1)) {
      return i.reply(Object.assign({ content: 'Tu as déjà ' + (open.length > 1 ? 'des tickets ouverts' : 'un ticket ouvert') + ' : ' + open.map(x => `<#${x.channel_id}>`).join(', ') }, EPH));
    }
    const qs = (type.questions || []).filter(q => q && q.label).slice(0, 5);
    if (qs.length) {
      const modal = new ModalBuilder().setCustomId('vg:tk:modal:' + type.id).setTitle(String(type.label).slice(0, 45));
      qs.forEach((q, n) => {
        const input = new TextInputBuilder().setCustomId('q' + n).setLabel(String(q.label).slice(0, 45))
          .setStyle(q.style === 'paragraph' ? TextInputStyle.Paragraph : TextInputStyle.Short)
          .setRequired(q.required !== false).setMaxLength(q.style === 'paragraph' ? 1500 : 200);
        if (q.placeholder) input.setPlaceholder(String(q.placeholder).slice(0, 100));
        modal.addComponents(new ActionRowBuilder().addComponents(input));
      });
      return i.showModal(modal);
    }
    await i.deferReply(EPH);
    try {
      const ch = await create(i.guild, i.member, type, []);
      await i.editReply(`✅ Ton ticket est ouvert : ${ch}`);
    } catch (e) { await i.editReply('❌ ' + e.message); }
  }

  async function fromModal(i, typeId) {
    const type = findType(i.guildId, typeId) || { id: typeId, label: typeId === 'legacy' ? 'Signaler un bug' : typeId, emoji: '🎫', questions: findType(i.guildId, 'bug')?.questions || [] };
    const qs = (type.questions || []).filter(q => q && q.label).slice(0, 5);
    const answers = qs.map((q, n) => ({ q: q.label, a: (() => { try { return i.fields.getTextInputValue('q' + n); } catch (e) { return ''; } })() }));
    await i.deferReply(EPH);
    try {
      const ch = await create(i.guild, i.member, type, answers);
      await i.editReply(`✅ Ton ticket est ouvert : ${ch}`);
    } catch (e) { await i.editReply('❌ ' + e.message); }
  }

  async function ensureCategory(guild) {
    const t = cfgOf(guild.id);
    const cat = guild.channels.cache.get(t.category);
    if (cat && cat.type === ChannelType.GuildCategory) return cat;
    const created = await guild.channels.create({
      name: '🎫 Tickets', type: ChannelType.GuildCategory,
      permissionOverwrites: [{ id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] }, { id: guild.members.me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ManageChannels] }],
      reason: 'Rempart : catégorie des tickets',
    });
    bot.store.patchConfig(guild.id, 'tickets', { category: created.id });
    return created;
  }

  function staffRoles(gid) {
    const cfg = bot.cfg(gid);
    return [...new Set([...(cfg.tickets.staffRoles || []), ...(cfg.general.staffRoles || [])])];
  }

  /** Crée le salon du ticket. member peut venir d'une interaction ou de l'app. */
  async function create(guild, member, type, answers) {
    const t = cfgOf(guild.id);
    const own = type.category && guild.channels.cache.get(type.category);
    const cat = own && own.type === ChannelType.GuildCategory ? own : await ensureCategory(guild);
    const number = store.nextTicketNumber(guild.id);
    const user = member.user || member;
    const name = U.slug(U.fill(t.naming || '{type}-{user}', { user, guild, type: type.label, number }).replace(/<@\d+>/g, user.username)
      .replace('{type}', type.label)).slice(0, 90) || 'ticket-' + number;
    const allowUser = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks];
    const overwrites = [
      { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
      { id: user.id, allow: allowUser },
      { id: guild.members.me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.ManageMessages] },
    ];
    for (const r of new Set(staffRoles(guild.id).concat(Array.isArray(type.roles) ? type.roles : []))) if (guild.roles.cache.has(r)) overwrites.push({ id: r, allow: allowUser.concat([PermissionFlagsBits.ManageMessages]) });
    let ch;
    try {
      ch = await guild.channels.create({ name, type: ChannelType.GuildText, parent: cat.id, permissionOverwrites: overwrites, topic: `Ticket #${String(number).padStart(4, '0')} · ${type.label} · ${user.id}`, reason: 'Rempart : ticket ' + type.label });
    } catch (e) {
      throw new Error(e.code === 50013 ? 'Le bot n’a pas la permission de créer des salons.' : 'Discord a refusé la création du salon.');
    }
    const row = store.ticketCreate({ guild_id: guild.id, channel_id: ch.id, user_id: user.id, type: type.id, subject: type.label, answers });
    const embed = new EmbedBuilder()
      .setColor(bot.color(guild.id))
      .setAuthor({ name: `${user.globalName || user.username}`, iconURL: user.displayAvatarURL({ size: 64 }) })
      .setTitle(`${U.emojiOk(type.emoji) ? type.emoji + ' ' : ''}${type.label} · #${String(row.number).padStart(4, '0')}`)
      .setDescription(U.fill(t.welcome, { user, guild, type: type.label, number: row.number }).slice(0, 4000))
      .setTimestamp(new Date());
    for (const a of answers.filter(x => x.a)) embed.addFields({ name: String(a.q).slice(0, 256), value: String(a.a).slice(0, 1024) });
    const staffPing = t.pingStaff ? staffRoles(guild.id).filter(r => guild.roles.cache.has(r)).map(r => `<@&${r}>`).join(' ') : '';
    await ch.send({ content: `${user} ${staffPing}`.trim(), embeds: [embed], components: controls(row), allowedMentions: { users: [user.id], roles: t.pingStaff ? staffRoles(guild.id) : [] } });
    bot.event(guild.id, 'ticket.open', user.id, { channel: ch.id, number: row.number, type: type.label });
    log(guild, '🎫 Ticket ouvert', `**${type.label}** · #${String(row.number).padStart(4, '0')}\nDemandeur : <@${user.id}>\nSalon : ${ch}`, 0x22C55E);
    return ch;
  }

  function controls(row, closed) {
    if (closed) {
      return [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('vg:tk:reopen').setLabel('Rouvrir').setEmoji('🔓').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId('vg:tk:transcript').setLabel('Transcript').setEmoji('📄').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId('vg:tk:delete').setLabel('Supprimer').setEmoji('🗑️').setStyle(ButtonStyle.Danger),
      )];
    }
    return [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('vg:tk:claim').setLabel('Prendre en charge').setEmoji('🛡️').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('vg:tk:close').setLabel('Fermer').setEmoji('🔒').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('vg:tk:transcript').setLabel('Transcript').setEmoji('📄').setStyle(ButtonStyle.Secondary),
    )];
  }

  /* ───────── Tickets d'avant Rempart (ZelyRP Control) ───────── */
  function ensure(channel) {
    let t = store.ticket(channel.id);
    if (t || !channel.guild) return t;
    const m = /Ticket de (\d{15,21}) • (.+)$/.exec(channel.topic || '');
    if (!m) return null;
    store.ticketCreate({ guild_id: channel.guild.id, channel_id: channel.id, user_id: m[1], type: 'legacy', subject: m[2] });
    if (/^ferme-/.test(channel.name)) store.ticketUpdate(channel.id, { status: 'closed', closed_at: Date.now() });
    return store.ticket(channel.id);
  }

  function staff(member, guild) { return U.isStaff(member, bot.cfg(guild.id), staffRoles(guild.id)); }

  /* ───────── Actions (depuis Discord ou depuis l'app) ───────── */
  async function claimCore(guild, channel, actor) {
    const t = ensure(channel);
    if (!t || !['open', 'claimed'].includes(t.status)) throw new Error('Ce ticket est fermé.');
    if (t.claimed_by && t.claimed_by !== actor.id) throw new Error(`Déjà pris en charge par <@${t.claimed_by}>.`);
    store.ticketUpdate(channel.id, { status: 'claimed', claimed_by: actor.id });
    await channel.send({ embeds: [new EmbedBuilder().setColor(0x3B82F6).setDescription(`🛡️ Ticket pris en charge par ${actor.app ? '**' + actor.name + '**' : `<@${actor.id}>`}.`)], allowedMentions: { parse: [] } });
    bot.event(guild.id, 'ticket.claim', t.user_id, { channel: channel.id, by: actor.id || null, byName: actor.name || null, number: t.number });
    log(guild, '🛡️ Ticket pris en charge', `Ticket : ${channel}\nPar : ${actor.app ? actor.name : `<@${actor.id}>`}`, 0x3B82F6);
  }

  async function closeCore(guild, channel, actor, reason) {
    const t = ensure(channel);
    if (!t || !['open', 'claimed'].includes(t.status)) throw new Error('Ce ticket est déjà fermé.');
    const cfg = cfgOf(guild.id);
    let file = null;
    if (cfg.transcripts) { try { file = await writeTranscript(channel, t); } catch (e) { bot.emit('log', 'transcript : ' + e.message); } }
    store.ticketUpdate(channel.id, { status: 'closed', closed_at: Date.now(), closed_by: actor.id || ('app:' + (actor.name || '')), close_reason: reason || null, transcript: file || null });
    bot.event(guild.id, 'ticket.close', t.user_id, { channel: channel.id, number: t.number, by: actor.id || null, byName: actor.name || null, reason: reason || null });
    const who = actor.app ? '**' + actor.name + '**' : `<@${actor.id}>`;
    const dur = U.human(Date.now() - t.created_at);
    await log(guild, '🔒 Ticket fermé', `**${t.subject || 'Ticket'}** · #${String(t.number).padStart(4, '0')}\nDemandeur : <@${t.user_id}>\nFermé par : ${who}\nDurée : ${dur}${reason ? '\nRaison : ' + reason : ''}`, 0xEF4444, file);
    // Message privé au demandeur : résumé + note
    try {
      const u = await bot.client.users.fetch(t.user_id);
      const e = new EmbedBuilder().setColor(bot.color(guild.id)).setTitle('Ton ticket est fermé')
        .setDescription(`Ta demande **${t.subject || ''}** sur **${guild.name}** a été fermée${reason ? ' : ' + reason : '.'}`)
        .setFooter({ text: guild.name, iconURL: guild.iconURL() || undefined });
      const payload = { embeds: [e] };
      if (cfg.rating) {
        e.addFields({ name: 'Ton avis compte', value: 'Comment s’est passé ton échange avec l’équipe ?' });
        payload.components = [new ActionRowBuilder().addComponents([1, 2, 3, 4, 5].map(n => new ButtonBuilder().setCustomId(`vg:rate:${t.id}:${n}`).setLabel('★'.repeat(n)).setStyle(n >= 4 ? ButtonStyle.Success : ButtonStyle.Secondary)))];
      }
      if (file && fs.existsSync(file)) payload.files = [new AttachmentBuilder(file, { name: `ticket-${String(t.number).padStart(4, '0')}.html` })];
      await u.send(payload);
    } catch (e) { /* MP fermés */ }

    if (cfg.deleteOnClose) {
      await channel.send({ embeds: [new EmbedBuilder().setColor(0xEF4444).setDescription(`🔒 Ticket fermé par ${who}. Suppression dans ${cfg.deleteDelay || 10} s.`)], allowedMentions: { parse: [] } }).catch(() => {});
      setTimeout(() => { channel.delete('Rempart : ticket fermé').catch(() => {}); store.ticketUpdate(channel.id, { status: 'deleted' }); }, Math.max(3, cfg.deleteDelay || 10) * 1000);
      return;
    }
    try { await channel.permissionOverwrites.edit(t.user_id, { ViewChannel: false, SendMessages: false }); } catch (e) { /* membre parti */ }
    for (const m of t.members || []) { try { await channel.permissionOverwrites.edit(m, { ViewChannel: false }); } catch (e) { /* */ } }
    const archive = guild.channels.cache.get(cfg.archiveCategory);
    try {
      await channel.edit({ name: ('fermé-' + channel.name.replace(/^fermé-/, '')).slice(0, 100), parent: archive && archive.type === ChannelType.GuildCategory ? archive.id : channel.parentId, lockPermissions: false });
    } catch (e) { /* limite de renommage */ }
    await channel.send({ embeds: [new EmbedBuilder().setColor(0xEF4444).setDescription(`🔒 Ticket fermé par ${who}${reason ? ' — ' + reason : ''}.`)], components: controls(t, true), allowedMentions: { parse: [] } }).catch(() => {});
  }

  async function reopenCore(guild, channel, actor) {
    const t = ensure(channel);
    if (!t || t.status !== 'closed') throw new Error('Ce ticket n’est pas fermé.');
    const cfg = cfgOf(guild.id);
    try { await channel.permissionOverwrites.edit(t.user_id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true }); } catch (e) { /* */ }
    for (const m of t.members || []) { try { await channel.permissionOverwrites.edit(m, { ViewChannel: true, SendMessages: true }); } catch (e) { /* */ } }
    const cat = guild.channels.cache.get(cfg.category);
    try { await channel.edit({ name: channel.name.replace(/^fermé-/, '').replace(/^ferme-/, ''), parent: cat ? cat.id : channel.parentId, lockPermissions: false }); } catch (e) { /* */ }
    store.ticketUpdate(channel.id, { status: t.claimed_by ? 'claimed' : 'open', closed_at: null, closed_by: null, last_activity: Date.now() });
    await channel.send({ content: `<@${t.user_id}>`, embeds: [new EmbedBuilder().setColor(0x22C55E).setDescription(`🔓 Ticket rouvert par ${actor.app ? '**' + actor.name + '**' : `<@${actor.id}>`}.`)], components: controls(t), allowedMentions: { users: [t.user_id] } });
    bot.event(guild.id, 'ticket.reopen', t.user_id, { channel: channel.id, number: t.number });
  }

  async function deleteCore(guild, channel, actor) {
    const t = ensure(channel);
    if (!t) throw new Error('Ce salon n’est pas un ticket.');
    if (!t.transcript && cfgOf(guild.id).transcripts) { try { const f = await writeTranscript(channel, t); store.ticketUpdate(channel.id, { transcript: f }); } catch (e) { /* */ } }
    store.ticketUpdate(channel.id, { status: 'deleted', closed_at: t.closed_at || Date.now(), closed_by: t.closed_by || actor.id || 'app' });
    bot.event(guild.id, 'ticket.delete', t.user_id, { channel: channel.id, number: t.number });
    await channel.delete('Rempart : ticket supprimé').catch(() => {});
  }

  async function addMember(guild, channel, userId) {
    const t = ensure(channel);
    if (!t) throw new Error('Ce salon n’est pas un ticket.');
    await channel.permissionOverwrites.edit(userId, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true });
    store.ticketUpdate(channel.id, { members: [...new Set([...(t.members || []), String(userId)])] });
    await channel.send({ embeds: [new EmbedBuilder().setColor(0x22C55E).setDescription(`➕ <@${userId}> a été ajouté au ticket.`)], allowedMentions: { parse: [] } });
  }
  async function removeMember(guild, channel, userId) {
    const t = ensure(channel);
    if (!t) throw new Error('Ce salon n’est pas un ticket.');
    if (String(userId) === t.user_id) throw new Error('Impossible de retirer l’auteur du ticket.');
    await channel.permissionOverwrites.delete(userId).catch(() => {});
    store.ticketUpdate(channel.id, { members: (t.members || []).filter(x => x !== String(userId)) });
    await channel.send({ embeds: [new EmbedBuilder().setColor(0xF59E0B).setDescription(`➖ <@${userId}> a été retiré du ticket.`)], allowedMentions: { parse: [] } });
  }
  async function rename(guild, channel, name) {
    const t = ensure(channel);
    if (!t) throw new Error('Ce salon n’est pas un ticket.');
    await channel.setName(U.slug(name));
  }
  async function setPriority(guild, channel, p) {
    const t = ensure(channel);
    if (!t) throw new Error('Ce salon n’est pas un ticket.');
    if (!['low', 'normal', 'high', 'urgent'].includes(p)) throw new Error('Priorité inconnue.');
    store.ticketUpdate(channel.id, { priority: p });
    const icon = { low: '🟢', normal: '🔵', high: '🟠', urgent: '🔴' }[p];
    const name = channel.name.replace(/^[🟢🔵🟠🔴]-?/u, '');
    if (p !== 'normal') await channel.setName((icon + '-' + name).slice(0, 100)).catch(() => {}); else await channel.setName(name).catch(() => {});
  }

  /* ───────── Interactions ───────── */
  async function guard(i, fn) {
    try { await fn(); } catch (e) {
      const content = '❌ ' + (e.message || 'Action impossible.');
      if (i.deferred || i.replied) await i.followUp(Object.assign({ content }, EPH)).catch(() => {});
      else await i.reply(Object.assign({ content }, EPH)).catch(() => {});
    }
  }

  async function claim(i) {
    return guard(i, async () => {
      if (!staff(i.member, i.guild)) throw new Error('Réservé à l’équipe.');
      await i.deferUpdate().catch(() => i.deferReply(EPH));
      await claimCore(i.guild, i.channel, i.user);
    });
  }
  async function askClose(i) {
    return guard(i, async () => {
      const t = ensure(i.channel);
      if (!t) throw new Error('Ce salon n’est pas un ticket.');
      if (i.user.id !== t.user_id && !staff(i.member, i.guild)) throw new Error('Seuls le demandeur et l’équipe peuvent fermer ce ticket.');
      const cfg = cfgOf(i.guildId);
      if (cfg.reasonOnClose) {
        const modal = new ModalBuilder().setCustomId('vg:tk:reason').setTitle('Fermer le ticket')
          .addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('r').setLabel('Raison (facultatif)').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(500)));
        return i.showModal(modal);
      }
      if (cfg.confirmClose) {
        return i.reply(Object.assign({ content: 'Fermer ce ticket ?', components: [new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('vg:tk:closeok').setLabel('Fermer').setStyle(ButtonStyle.Danger),
          new ButtonBuilder().setCustomId('vg:tk:closeno').setLabel('Annuler').setStyle(ButtonStyle.Secondary))] }, EPH));
      }
      await i.deferReply(EPH);
      await closeCore(i.guild, i.channel, i.user, null);
      await i.editReply('Ticket fermé.').catch(() => {});
    });
  }
  async function transcriptButton(i) {
    return guard(i, async () => {
      const t = ensure(i.channel);
      if (!t || (i.user.id !== t.user_id && !staff(i.member, i.guild))) throw new Error('Action non autorisée.');
      await i.deferReply(EPH);
      const f = await writeTranscript(i.channel, t);
      await i.editReply({ content: '📄 Transcript du ticket', files: [new AttachmentBuilder(f, { name: `ticket-${String(t.number).padStart(4, '0')}.html` })] });
    });
  }

  async function component(i) {
    const parts = i.customId.split(':');
    const act = parts[2];
    if (act === 'open') return fromSelect(i, false);
    if (act === 'btn') { const ty = findType(i.guildId, parts[3]); return ty ? openType(i, ty) : i.reply(Object.assign({ content: 'Ce type de demande n’existe plus.' }, EPH)); }
    if (act === 'modal') return fromModal(i, parts.slice(3).join(':'));
    if (act === 'claim') return claim(i);
    if (act === 'close') return askClose(i);
    if (act === 'transcript') return transcriptButton(i);
    if (act === 'closeno') return i.update({ content: 'Fermeture annulée.', components: [] });
    if (act === 'closeok') return guard(i, async () => { await i.update({ content: 'Fermeture…', components: [] }); await closeCore(i.guild, i.channel, i.user, null); });
    if (act === 'reason') return guard(i, async () => { await i.deferReply(EPH); await closeCore(i.guild, i.channel, i.user, i.fields.getTextInputValue('r') || null); await i.editReply('Ticket fermé.').catch(() => {}); });
    if (act === 'reopen') return guard(i, async () => { if (!staff(i.member, i.guild)) throw new Error('Réservé à l’équipe.'); await i.deferUpdate(); await reopenCore(i.guild, i.channel, i.user); });
    if (act === 'delete') return guard(i, async () => { if (!staff(i.member, i.guild)) throw new Error('Réservé à l’équipe.'); await i.reply({ content: '🗑️ Suppression…' }); await deleteCore(i.guild, i.channel, i.user); });
    return undefined;
  }

  async function rate(i) {
    const [, , id, n] = i.customId.split(':');
    const t = store.ticketById(id);
    if (!t || t.user_id !== i.user.id) return i.reply({ content: 'Avis impossible.' }).catch(() => {});
    store.run('UPDATE tickets SET rating = ? WHERE id = ?', Math.max(1, Math.min(5, Number(n))), t.id);
    bot.event(t.guild_id, 'ticket.rating', t.user_id, { number: t.number, rating: Number(n) });
    const g = bot.client.guilds.cache.get(t.guild_id);
    if (g) log(g, '⭐ Avis reçu', `Ticket #${String(t.number).padStart(4, '0')} · ${'★'.repeat(Number(n))}${'☆'.repeat(5 - Number(n))} par <@${t.user_id}>`, 0xF59E0B);
    return i.update({ components: [], embeds: [new EmbedBuilder().setColor(0x22C55E).setDescription(`Merci pour ton avis : ${'★'.repeat(Number(n))}${'☆'.repeat(5 - Number(n))}`)] });
  }

  /* ───────── Activité, suppression, fermeture automatique ───────── */
  function onMessage(msg) {
    const t = store.ticket(msg.channel.id);
    if (!t) return;
    store.ticketTouch(msg.channel.id);
    bot.emit('ticketMessage', { guild: msg.guild.id, channel: msg.channel.id, message: simplify(msg) });
  }
  function channelDeleted(c) {
    const t = store.ticket(c.id);
    if (t && t.status !== 'deleted') { store.ticketUpdate(c.id, { status: 'deleted', closed_at: t.closed_at || Date.now() }); bot.event(c.guild.id, 'ticket.delete', t.user_id, { channel: c.id, number: t.number }); }
  }
  async function autoClose() {
    for (const g of bot.client.guilds.cache.values()) {
      const cfg = cfgOf(g.id);
      if (!cfg.enabled || !cfg.autoClose.enabled) continue;
      const limit = Date.now() - Math.max(1, cfg.autoClose.hours) * 3600e3;
      for (const t of store.ticketsInactive(limit).filter(x => x.guild_id === g.id)) {
        const ch = g.channels.cache.get(t.channel_id);
        if (!ch) { store.ticketUpdate(t.channel_id, { status: 'deleted' }); continue; }
        try { await closeCore(g, ch, { app: true, name: 'Fermeture automatique' }, `Inactif depuis ${cfg.autoClose.hours} h`); } catch (e) { /* */ }
      }
    }
  }

  /* ───────── Journal et transcript ───────── */
  async function log(guild, title, text, color, file) {
    const cfg = bot.cfg(guild.id);
    const id = cfg.tickets.logChannel || (cfg.logs.enabled && cfg.logs.events.tickets ? cfg.logs.channel : '');
    const ch = U.textChannel(guild, id);
    if (!ch) return;
    const payload = { embeds: [new EmbedBuilder().setColor(color || bot.color(guild.id)).setTitle(title).setDescription(text).setTimestamp(new Date())], allowedMentions: { parse: [] } };
    if (file && fs.existsSync(file)) payload.files = [new AttachmentBuilder(file, { name: path.basename(file) })];
    await ch.send(payload).catch(() => {});
  }

  async function fetchAll(channel, max) {
    const out = [];
    let before;
    while (out.length < max) {
      const batch = await channel.messages.fetch({ limit: 100, before });
      if (!batch.size) break;
      out.push(...batch.values());
      before = batch.last().id;
      if (batch.size < 100) break;
    }
    return out.reverse();
  }

  async function writeTranscript(channel, t) {
    const msgs = await fetchAll(channel, 2000);
    const g = channel.guild;
    const rows = msgs.map(m => {
      const av = m.author.displayAvatarURL({ size: 64, extension: 'png' });
      const embeds = m.embeds.map(e => `<div class="embed" style="border-color:${e.hexColor || '#8b5cf6'}">${e.title ? `<b>${U.esc(e.title)}</b>` : ''}${e.description ? `<p>${U.esc(e.description)}</p>` : ''}${(e.fields || []).map(f => `<div class="f"><b>${U.esc(f.name)}</b><p>${U.esc(f.value)}</p></div>`).join('')}</div>`).join('');
      const files = [...m.attachments.values()].map(a => /\.(png|jpe?g|gif|webp)$/i.test(a.name || '') ? `<a href="${U.esc(a.url)}"><img class="att" src="${U.esc(a.url)}" alt=""></a>` : `<a class="file" href="${U.esc(a.url)}">📎 ${U.esc(a.name)}</a>`).join('');
      return `<div class="m"><img class="av" src="${U.esc(av)}" alt=""><div><div class="h"><b${m.author.bot ? ' class="bot"' : ''}>${U.esc(m.member ? m.member.displayName : m.author.username)}</b><time>${new Date(m.createdTimestamp).toLocaleString('fr-FR')}</time></div>${m.content ? `<p>${U.esc(m.cleanContent)}</p>` : ''}${embeds}${files}</div></div>`;
    }).join('\n');
    const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ticket #${String(t.number).padStart(4, '0')} · ${U.esc(g.name)}</title>
<style>:root{color-scheme:dark}body{margin:0;background:#0b0a14;color:#ecebf5;font:15px/1.5 system-ui,Segoe UI,sans-serif}header{padding:32px 40px;background:linear-gradient(135deg,#1e1640,#0b0a14);border-bottom:1px solid #ffffff14}h1{margin:0;font-size:22px}header p{margin:6px 0 0;color:#a8a6bf}main{max-width:980px;margin:0 auto;padding:24px}.m{display:flex;gap:14px;padding:12px 0;border-bottom:1px solid #ffffff0d}.av{width:40px;height:40px;border-radius:50%}.h{display:flex;gap:10px;align-items:baseline}.h time{color:#7d7b94;font-size:12px}.bot::after{content:'BOT';margin-left:6px;font-size:10px;padding:1px 5px;border-radius:4px;background:#8b5cf6;color:#fff}p{margin:4px 0;white-space:pre-wrap;word-break:break-word}.embed{margin-top:6px;padding:10px 14px;border-left:4px solid;border-radius:6px;background:#ffffff08}.f{margin-top:6px}.att{max-width:360px;border-radius:8px;margin-top:6px}.file{display:inline-block;margin-top:6px;color:#c4b5fd}</style></head>
<body><header><h1>${U.esc(g.name)} · Ticket #${String(t.number).padStart(4, '0')}</h1><p>${U.esc(t.subject || '')} · ouvert le ${new Date(t.created_at).toLocaleString('fr-FR')} · ${msgs.length} messages</p></header><main>${rows}</main></body></html>`;
    const file = path.join(store.transcripts, `${g.id}-${String(t.number).padStart(4, '0')}-${channel.id}.html`);
    fs.writeFileSync(file, html, 'utf8');
    return file;
  }

  /* ───────── Pour l'app ───────── */
  function simplify(m) {
    return {
      id: m.id, at: m.createdTimestamp, edited: m.editedTimestamp || null,
      author: { id: m.author.id, name: m.member ? m.member.displayName : (m.author.globalName || m.author.username), avatar: m.author.displayAvatarURL({ size: 64 }), bot: m.author.bot },
      content: m.cleanContent || '',
      embeds: m.embeds.map(e => ({ title: e.title || '', description: e.description || '', color: e.hexColor || null, fields: (e.fields || []).map(f => ({ name: f.name, value: f.value })), author: e.author ? e.author.name : '' })),
      attachments: [...m.attachments.values()].map(a => ({ name: a.name, url: a.url, image: /\.(png|jpe?g|gif|webp)$/i.test(a.name || '') })),
    };
  }
  async function messages(guild, channelId, limit) {
    const ch = guild.channels.cache.get(String(channelId));
    if (!ch || !ch.isTextBased()) throw new Error('Salon introuvable (ticket supprimé ?).');
    const batch = await ch.messages.fetch({ limit: Math.min(100, limit || 80) });
    return [...batch.values()].reverse().map(simplify);
  }
  async function reply(guild, channelId, text, actorName) {
    const ch = guild.channels.cache.get(String(channelId));
    if (!ch) throw new Error('Salon introuvable.');
    const e = new EmbedBuilder().setColor(bot.color(guild.id)).setAuthor({ name: `${actorName || 'Équipe'} · via Rempart` }).setDescription(String(text).slice(0, 4000));
    const msg = await ch.send({ embeds: [e], allowedMentions: { parse: [] } });
    store.ticketTouch(ch.id);
    return simplify(msg);
  }

  return {
    panelPayload, publishPanel, refreshPanels, fromSelect, openType, component, claim, askClose, transcriptButton, rate,
    create, claimCore, closeCore, reopenCore, deleteCore, addMember, removeMember, rename, setPriority, ensure, staff,
    onMessage, channelDeleted, autoClose, writeTranscript, messages, reply, types, findType,
  };
};
