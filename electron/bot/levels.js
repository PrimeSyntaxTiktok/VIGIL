// Rempart — niveaux : XP par message (avec délai), multiplicateurs, annonces de passage de niveau, rôles de récompense.
'use strict';
const { EmbedBuilder } = require('discord.js');
const U = require('./util');

module.exports = (bot) => {
  const store = bot.store;

  async function onMessage(msg) {
    const cfg = bot.cfg(msg.guild.id).levels;
    if (!cfg.enabled || !msg.member) return;
    if (cfg.noXpChannels.includes(msg.channel.id) || (msg.channel.parentId && cfg.noXpChannels.includes(msg.channel.parentId))) return;
    if (msg.member.roles.cache.some(r => cfg.noXpRoles.includes(r.id))) return;
    if (store.ticket(msg.channel.id)) return;
    const row = store.level(msg.guild.id, msg.author.id);
    row.messages++;
    const now = Date.now();
    if (now - row.last_xp < Math.max(0, cfg.cooldown) * 1000) { store.setLevel(row); return; }
    let gain = Math.floor(cfg.min + Math.random() * (Math.max(cfg.min, cfg.max) - cfg.min + 1));
    const mult = (cfg.multipliers || []).filter(m => msg.member.roles.cache.has(m.role)).reduce((a, m) => Math.max(a, Number(m.x) || 1), 1);
    gain = Math.round(gain * mult);
    const before = U.levelOf(row.xp).level;
    row.xp += gain;
    row.last_xp = now;
    const after = U.levelOf(row.xp).level;
    row.level = after;
    store.setLevel(row);
    if (after > before) await levelUp(msg.member, after, msg.channel);
  }

  async function levelUp(member, level, channel) {
    const g = member.guild;
    const cfg = bot.cfg(g.id).levels;
    bot.event(g.id, 'level.up', member.id, { level });
    // Récompenses
    const rewards = (cfg.rewards || []).filter(r => r && r.role && g.roles.cache.has(r.role)).sort((a, b) => a.level - b.level);
    const earned = rewards.filter(r => r.level <= level);
    if (earned.length) {
      const give = cfg.stack ? earned.map(r => r.role) : [earned[earned.length - 1].role];
      const drop = cfg.stack ? [] : earned.slice(0, -1).map(r => r.role).filter(id => member.roles.cache.has(id));
      try {
        const missing = give.filter(id => !member.roles.cache.has(id));
        if (missing.length) await member.roles.add(missing, 'Rempart : récompense de niveau');
        if (drop.length) await member.roles.remove(drop, 'Rempart : récompense remplacée');
      } catch (e) { bot.emit('log', 'récompense de niveau : ' + e.message); }
    }
    if (cfg.announce === 'off') return;
    const text = U.fill(cfg.message, { member, guild: g, level });
    const embed = new EmbedBuilder().setColor(bot.color(g.id)).setDescription(text.slice(0, 4000)).setThumbnail(member.user.displayAvatarURL({ size: 128 }));
    if (cfg.announce === 'dm') return member.send({ embeds: [embed] }).catch(() => {});
    const ch = cfg.announce === 'channel' ? U.textChannel(g, cfg.channel) : channel;
    if (ch) await ch.send({ content: cfg.announce === 'channel' ? `${member}` : undefined, embeds: [embed], allowedMentions: { users: [member.id] } }).catch(() => {});
  }

  function card(guild, userId) {
    const row = store.level(guild.id, userId);
    const info = U.levelOf(row.xp);
    return { xp: row.xp, level: info.level, into: info.into, need: info.need, messages: row.messages, rank: store.rank(guild.id, userId) };
  }

  async function setXp(guild, userId, xp) {
    const row = store.level(guild.id, userId);
    const before = U.levelOf(row.xp).level;
    row.xp = Math.max(0, Math.round(xp));
    row.level = U.levelOf(row.xp).level;
    store.setLevel(row);
    if (row.level > before) { const m = await guild.members.fetch(userId).catch(() => null); if (m) await levelUp(m, row.level, null); }
    return card(guild, userId);
  }

  return { onMessage, card, setXp, levelUp };
};
