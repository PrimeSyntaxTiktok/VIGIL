// Rempart — AutoMod : invitations, liens, mentions de masse, majuscules, spam, mots interdits, zalgo, salons médias uniquement.
'use strict';
const { PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const U = require('./util');

const INVITE = /(discord\.(gg|io|me|li)|discord(app)?\.com\/invite)\/[a-z0-9-]+/i;
const LINK = /https?:\/\/([^\s/<>]+)/gi;
const ZALGO = /[̀-ͯ҉]{4,}/;

module.exports = (bot) => {
  const recent = new Map(); // `${gid}:${uid}` → [timestamps]

  function exempt(msg, cfg) {
    const m = msg.member;
    if (!m) return true;
    if (m.permissions.has(PermissionFlagsBits.ManageMessages) || m.permissions.has(PermissionFlagsBits.Administrator)) return true;
    if (cfg.exemptChannels.includes(msg.channel.id) || (msg.channel.parentId && cfg.exemptChannels.includes(msg.channel.parentId))) return true;
    return m.roles.cache.some(r => cfg.exemptRoles.includes(r.id) || bot.cfg(msg.guild.id).general.staffRoles.includes(r.id));
  }

  function verdict(msg, cfg) {
    const text = msg.content || '';
    if (cfg.invites && INVITE.test(text)) return 'Invitation Discord';
    if (cfg.everyone && (msg.mentions.everyone || /@(everyone|here)/.test(text))) return 'Mention @everyone / @here';
    if (cfg.links) {
      const allow = (cfg.allowedDomains || []).map(d => String(d).toLowerCase().replace(/^www\./, ''));
      let m; LINK.lastIndex = 0;
      while ((m = LINK.exec(text))) {
        const host = m[1].toLowerCase().replace(/^www\./, '');
        if (!allow.some(d => host === d || host.endsWith('.' + d))) return 'Lien non autorisé';
      }
    }
    if (cfg.mentions.enabled) {
      const n = msg.mentions.users.size + msg.mentions.roles.size;
      if (n > Math.max(1, cfg.mentions.max)) return `Trop de mentions (${n})`;
    }
    if (cfg.caps.enabled && text.length >= cfg.caps.min) {
      const letters = text.replace(/[^a-zA-ZÀ-ÿ]/g, '');
      const up = letters.replace(/[^A-ZÀ-Þ]/g, '').length;
      if (letters.length >= cfg.caps.min && up / letters.length * 100 >= cfg.caps.percent) return 'Abus de majuscules';
    }
    if (cfg.words.enabled && cfg.words.list.length) {
      const low = text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      const hit = cfg.words.list.find(w => {
        const ww = String(w).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
        if (!ww) return false;
        if (ww.includes('*')) return new RegExp(ww.split('*').map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')).test(low);
        return new RegExp('(^|[^a-z0-9])' + ww.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-z0-9])').test(low);
      });
      if (hit) return 'Mot interdit';
    }
    if (cfg.zalgo && ZALGO.test(text)) return 'Texte illisible (zalgo)';
    if (cfg.spam.enabled) {
      const key = msg.guild.id + ':' + msg.author.id;
      const now = Date.now();
      const list = (recent.get(key) || []).filter(t => now - t < cfg.spam.seconds * 1000);
      list.push(now);
      recent.set(key, list);
      if (list.length > Math.max(2, cfg.spam.count)) { recent.set(key, []); return 'Spam'; }
    }
    return null;
  }

  async function check(msg) {
    const gcfg = bot.cfg(msg.guild.id);
    const cfg = gcfg.automod;
    // Salons « médias uniquement » : actif même si l'AutoMod est coupé
    if (cfg.mediaOnly.includes(msg.channel.id) && !msg.attachments.size && !/https?:\/\/\S+\.(png|jpe?g|gif|webp|mp4|mov)/i.test(msg.content || '')) {
      if (!(msg.member && msg.member.permissions.has(PermissionFlagsBits.ManageMessages))) {
        await msg.delete().catch(() => {});
        bot.event(msg.guild.id, 'automod', msg.author.id, { reason: 'Salon réservé aux médias', channel: msg.channel.id });
        return true;
      }
    }
    if (!cfg.enabled || exempt(msg, cfg)) return false;
    const reason = verdict(msg, cfg);
    if (!reason) return false;
    await msg.delete().catch(() => {});
    bot.event(msg.guild.id, 'automod', msg.author.id, { reason, channel: msg.channel.id, content: (msg.content || '').slice(0, 300) });
    const actor = { app: true, name: 'AutoMod' };
    try {
      if (cfg.action === 'warn') await bot.m.moderation.warn(msg.guild, msg.author.id, actor, 'AutoMod : ' + reason);
      if (cfg.action === 'timeout') await bot.m.moderation.timeout(msg.guild, msg.author.id, actor, Math.max(1, cfg.timeoutMinutes) * 60000, 'AutoMod : ' + reason);
    } catch (e) { /* hiérarchie */ }
    if (cfg.notify) {
      const note = await msg.channel.send({ content: `<@${msg.author.id}>`, embeds: [new EmbedBuilder().setColor(0xF59E0B).setDescription(`🛡️ Message retiré : ${reason}.`)], allowedMentions: { users: [msg.author.id] } }).catch(() => null);
      if (note) setTimeout(() => note.delete().catch(() => {}), 6000);
    }
    const lg = gcfg.logs;
    if (lg.enabled && lg.events.moderation) {
      const ch = U.textChannel(msg.guild, gcfg.moderation.logChannel || lg.channel);
      if (ch) ch.send({ embeds: [new EmbedBuilder().setColor(0xF59E0B).setTitle('🛡️ AutoMod').setDescription(`**${reason}** · <@${msg.author.id}> dans <#${msg.channel.id}>`).addFields({ name: 'Message', value: (msg.content || '—').slice(0, 1000) }).setTimestamp(new Date())], allowedMentions: { parse: [] } }).catch(() => {});
    }
    return true;
  }

  setInterval(() => { const now = Date.now(); for (const [k, v] of recent) if (!v.length || now - v[v.length - 1] > 60000) recent.delete(k); }, 60000).unref();

  return { check, verdict };
};
