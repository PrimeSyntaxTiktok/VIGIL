// Rempart — outils communs du bot : variables de message, embeds, durées, permissions.
'use strict';
const { EmbedBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');

const BRAND = 0x8B5CF6;

function color(c, fallback) {
  if (typeof c === 'number') return c;
  const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '').trim());
  return m ? parseInt(m[1], 16) : (fallback === undefined ? BRAND : fallback);
}
function guildColor(cfg, own) { return color(own || (cfg && cfg.general && cfg.general.color), BRAND); }

/** Remplace {user} {username} {server} {count} {channel} {level} … dans un texte. */
function fill(text, ctx) {
  const m = ctx.member || null;
  const u = ctx.user || (m && m.user) || null;
  const g = ctx.guild || (m && m.guild) || null;
  const map = {
    user: u ? `<@${u.id}>` : '',
    username: u ? (u.globalName || u.username) : '',
    tag: u ? u.tag || u.username : '',
    id: u ? u.id : '',
    server: g ? g.name : '',
    count: g ? String(g.memberCount) : '',
    channel: ctx.channel ? `<#${ctx.channel.id}>` : '',
    level: ctx.level !== undefined ? String(ctx.level) : '',
    xp: ctx.xp !== undefined ? String(ctx.xp) : '',
    type: ctx.type || '',
    number: ctx.number !== undefined ? String(ctx.number).padStart(4, '0') : '',
    date: new Date().toLocaleDateString('fr-FR'),
    time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
  };
  return String(text || '').replace(/\{(\w+)\}/g, (all, k) => (k in map ? map[k] : all));
}

/** Construit un embed à partir d'un objet simple venant de l'app. */
function buildEmbed(p, ctx) {
  const e = new EmbedBuilder().setColor(color(p.color, ctx && ctx.color !== undefined ? ctx.color : BRAND));
  const f = s => fill(s, ctx || {});
  if (p.title) e.setTitle(f(p.title).slice(0, 256));
  if (p.url && /^https?:\/\//.test(p.url)) e.setURL(p.url);
  if (p.description) e.setDescription(f(p.description).slice(0, 4096));
  if (p.author) e.setAuthor({ name: f(p.author).slice(0, 256), iconURL: /^https?:\/\//.test(p.authorIcon || '') ? p.authorIcon : undefined });
  if (p.image && /^https?:\/\//.test(p.image)) e.setImage(p.image);
  if (p.thumbnail && /^https?:\/\//.test(p.thumbnail)) e.setThumbnail(p.thumbnail);
  if (p.footer) e.setFooter({ text: f(p.footer).slice(0, 2048) });
  if (p.timestamp) e.setTimestamp(new Date());
  if (Array.isArray(p.fields)) {
    for (const x of p.fields.slice(0, 25)) {
      if (x && x.name && x.value) e.addFields({ name: f(x.name).slice(0, 256), value: f(x.value).slice(0, 1024), inline: !!x.inline });
    }
  }
  return e;
}

function isEmptyEmbed(p) { return !p || !(p.title || p.description || p.image || p.author || (p.fields && p.fields.length) || p.thumbnail); }

/** « 10m », « 2h », « 3j », « 1sem » → millisecondes */
function parseDuration(s) {
  const m = /^(\d+)\s*(s|sec|m|min|h|j|d|sem|w)?$/i.exec(String(s || '').trim());
  if (!m) return 0;
  const n = Number(m[1]);
  const u = (m[2] || 'm').toLowerCase();
  const k = { s: 1e3, sec: 1e3, m: 6e4, min: 6e4, h: 36e5, j: 864e5, d: 864e5, sem: 6048e5, w: 6048e5 }[u];
  return n * k;
}
function human(ms) {
  if (!ms) return '—';
  const s = Math.round(ms / 1000);
  if (s < 60) return s + ' s';
  const m = Math.round(s / 60);
  if (m < 60) return m + ' min';
  const h = Math.floor(m / 60), r = m % 60;
  if (h < 24) return h + ' h' + (r ? ' ' + r + ' min' : '');
  const d = Math.floor(h / 24), rh = h % 24;
  return d + ' j' + (rh ? ' ' + rh + ' h' : '');
}

function isStaff(member, cfg, extra) {
  if (!member) return false;
  if (member.permissions && (member.permissions.has(PermissionFlagsBits.Administrator) || member.permissions.has(PermissionFlagsBits.ManageGuild))) return true;
  const roles = new Set([...(cfg.general.staffRoles || []), ...((extra) || [])]);
  return member.roles && member.roles.cache ? member.roles.cache.some(r => roles.has(r.id)) : false;
}

function textChannel(guild, id) {
  const ch = id ? guild.channels.cache.get(String(id)) : null;
  return ch && (ch.type === ChannelType.GuildText || ch.type === ChannelType.GuildAnnouncement) ? ch : null;
}

function slug(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90) || 'ticket';
}

const esc = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Niveau ↔ XP (courbe douce, proche des bots connus) */
const xpFor = lvl => 5 * lvl * lvl + 50 * lvl + 100;
function levelOf(xp) {
  let lvl = 0, need = xpFor(0), rest = xp;
  while (rest >= need) { rest -= need; lvl++; need = xpFor(lvl); }
  return { level: lvl, into: rest, need };
}

function emojiOk(e) { return typeof e === 'string' && e.length > 0 && e.length <= 64; }

module.exports = { BRAND, color, guildColor, fill, buildEmbed, isEmptyEmbed, parseDuration, human, isStaff, textChannel, slug, esc, xpFor, levelOf, emojiOk };
