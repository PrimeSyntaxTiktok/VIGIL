// Rempart — accueil : message de bienvenue, message privé, départs, rôles automatiques et vérification par bouton.
'use strict';
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags } = require('discord.js');
const U = require('./util');

module.exports = (bot) => {
  async function join(member) {
    const g = member.guild;
    const cfg = bot.cfg(g.id);
    bot.store.bump(g.id, 'joins');
    bot.event(g.id, 'member.join', member.id, { tag: member.user.tag, bot: member.user.bot, created: member.user.createdTimestamp });
    // Rôles automatiques
    if (cfg.autorole.enabled) {
      const roles = (member.user.bot ? cfg.autorole.botRoles : cfg.autorole.roles).filter(r => g.roles.cache.has(r));
      if (roles.length) {
        const give = () => member.roles.add(roles, 'Rempart : rôles automatiques').catch(e => bot.emit('log', 'rôles auto : ' + e.message));
        if (cfg.autorole.delay > 0) setTimeout(give, cfg.autorole.delay * 1000); else await give();
      }
    }
    if (member.user.bot) return bot.m.logs.memberJoin(member);
    const w = cfg.welcome;
    if (w.enabled) {
      const ch = U.textChannel(g, w.channel);
      if (ch) {
        const ctx = { member, guild: g };
        const payload = { allowedMentions: { users: [member.id] } };
        if (w.embed) {
          const e = new EmbedBuilder().setColor(U.guildColor(cfg, w.color)).setDescription(U.fill(w.message, ctx).slice(0, 4000))
            .setThumbnail(member.user.displayAvatarURL({ size: 256 })).setFooter({ text: `${g.name} · membre n°${g.memberCount}` }).setTimestamp(new Date());
          if (w.title) e.setTitle(U.fill(w.title, ctx).slice(0, 256));
          if (/^https?:\/\//.test(w.image)) e.setImage(w.image);
          payload.content = `${member}`;
          payload.embeds = [e];
        } else payload.content = U.fill(w.message, ctx).slice(0, 2000);
        await ch.send(payload).catch(e => bot.emit('log', 'bienvenue : ' + e.message));
      }
    }
    if (w.dm.enabled && w.dm.message) {
      await member.send({ embeds: [new EmbedBuilder().setColor(U.guildColor(cfg)).setTitle(g.name).setDescription(U.fill(w.dm.message, { member, guild: g }).slice(0, 4000)).setThumbnail(g.iconURL() || null)] }).catch(() => {});
    }
    await bot.m.logs.memberJoin(member);
  }

  async function leave(member) {
    const g = member.guild;
    const cfg = bot.cfg(g.id);
    bot.store.bump(g.id, 'leaves');
    bot.event(g.id, 'member.leave', member.id, { tag: member.user ? member.user.tag : member.id, roles: member.roles ? member.roles.cache.filter(r => r.id !== g.id).map(r => r.name).slice(0, 20) : [] });
    const gb = cfg.welcome.goodbye;
    if (gb.enabled && member.user && !member.user.bot) {
      const ch = U.textChannel(g, gb.channel);
      if (ch) await ch.send({ embeds: [new EmbedBuilder().setColor(0x64748B).setDescription(U.fill(gb.message, { member, guild: g }).slice(0, 4000)).setThumbnail(member.user.displayAvatarURL({ size: 128 }))], allowedMentions: { parse: [] } }).catch(() => {});
    }
    await bot.m.logs.memberLeave(member);
  }

  /* ───────── Vérification ───────── */
  function verifyPayload(guild) {
    const v = bot.cfg(guild.id).verification;
    const e = U.buildEmbed({ title: v.title, description: v.text, image: v.image, color: v.color || bot.cfg(guild.id).general.color }, { guild });
    const b = new ButtonBuilder().setCustomId('vg:verify').setLabel(String(v.button || 'Vérifier').slice(0, 80)).setStyle(ButtonStyle.Success);
    if (U.emojiOk(v.emoji)) b.setEmoji(v.emoji);
    return { embeds: [e], components: [new ActionRowBuilder().addComponents(b)] };
  }
  async function publishVerify(guild, channelId) {
    const ch = U.textChannel(guild, channelId || bot.cfg(guild.id).verification.channel);
    if (!ch) throw new Error('Choisis un salon texte pour la vérification.');
    const msg = await ch.send(verifyPayload(guild));
    bot.store.panel(guild.id, 'verify', null, ch.id, msg.id);
    return msg.id;
  }
  async function refreshVerify(guild) {
    let ok = 0;
    for (const p of bot.store.panels(guild.id, 'verify')) {
      const ch = guild.channels.cache.get(p.channel_id);
      if (!ch) { bot.store.forgetPanel(p.channel_id, p.message_id); continue; }
      try { const m = await ch.messages.fetch(p.message_id); await m.edit(verifyPayload(guild)); ok++; } catch (e) { if (e.code === 10008) bot.store.forgetPanel(p.channel_id, p.message_id); }
    }
    return ok;
  }
  async function verify(i) {
    const eph = { flags: MessageFlags.Ephemeral };
    const v = bot.cfg(i.guildId).verification;
    if (!v.enabled) return i.reply(Object.assign({ content: 'La vérification est désactivée pour le moment.' }, eph));
    const role = i.guild.roles.cache.get(v.role);
    if (!role) return i.reply(Object.assign({ content: 'Le rôle de vérification n’est pas configuré. Préviens l’équipe.' }, eph));
    if (i.member.roles.cache.has(role.id)) return i.reply(Object.assign({ content: '✅ Tu es déjà vérifié.' }, eph));
    try {
      await i.member.roles.add(role, 'Rempart : vérification');
      if (v.removeRole && i.member.roles.cache.has(v.removeRole)) await i.member.roles.remove(v.removeRole, 'Rempart : vérification terminée').catch(() => {});
      bot.event(i.guildId, 'member.verify', i.user.id, { tag: i.user.tag });
      return i.reply(Object.assign({ content: `✅ Bienvenue ! Tu as maintenant le rôle **${role.name}**.` }, eph));
    } catch (e) {
      return i.reply(Object.assign({ content: 'Je ne peux pas te donner ce rôle : mon rôle doit être placé au-dessus.' }, eph));
    }
  }

  /* ───────── Aperçu depuis l'app ───────── */
  async function test(guild, member, kind) {
    if (kind === 'welcome') return join(member);
    if (kind === 'goodbye') {
      const gb = bot.cfg(guild.id).welcome.goodbye;
      const ch = U.textChannel(guild, gb.channel);
      if (!ch) throw new Error('Choisis d’abord le salon des départs.');
      await ch.send({ embeds: [new EmbedBuilder().setColor(0x64748B).setDescription(U.fill(gb.message, { member, guild }))], allowedMentions: { parse: [] } });
    }
  }

  return { join, leave, verify, verifyPayload, publishVerify, refreshVerify, test };
};
