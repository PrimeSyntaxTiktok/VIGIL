// Rempart — panneaux de rôles : boutons ou menu déroulant, rôles à cocher ou rôle unique.
'use strict';
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, MessageFlags } = require('discord.js');
const U = require('./util');

module.exports = (bot) => {
  const EPH = { flags: MessageFlags.Ephemeral };
  function panelOf(gid, pid) { return (bot.cfg(gid).roles.panels || []).find(p => p.id === pid) || null; }

  function payload(guild, p) {
    const e = U.buildEmbed({ title: p.title || 'Choisis tes rôles', description: p.description || '', color: p.color || bot.cfg(guild.id).general.color, image: p.image }, { guild });
    const roles = (p.roles || []).filter(r => r && guild.roles.cache.has(r.role)).slice(0, 25);
    if (!roles.length) throw new Error('Ajoute au moins un rôle existant au panneau.');
    const rows = [];
    if (p.style === 'select') {
      const menu = new StringSelectMenuBuilder().setCustomId('vg:rolesel:' + p.id).setPlaceholder('Choisis tes rôles').setMinValues(0).setMaxValues(p.mode === 'unique' ? 1 : roles.length);
      for (const r of roles) {
        const o = { label: String(r.label || guild.roles.cache.get(r.role).name).slice(0, 100), value: r.role };
        if (r.description) o.description = String(r.description).slice(0, 100);
        if (U.emojiOk(r.emoji)) o.emoji = r.emoji;
        menu.addOptions(o);
      }
      rows.push(new ActionRowBuilder().addComponents(menu));
    } else {
      let row = new ActionRowBuilder();
      for (const r of roles) {
        if (row.components.length === 5) { rows.push(row); row = new ActionRowBuilder(); }
        const b = new ButtonBuilder().setCustomId(`vg:role:${p.id}:${r.role}`).setLabel(String(r.label || guild.roles.cache.get(r.role).name).slice(0, 80)).setStyle(ButtonStyle[r.style] || ButtonStyle.Secondary);
        if (U.emojiOk(r.emoji)) b.setEmoji(r.emoji);
        row.addComponents(b);
      }
      if (row.components.length) rows.push(row);
    }
    return { embeds: [e], components: rows.slice(0, 5) };
  }

  async function publish(guild, pid) {
    const p = panelOf(guild.id, pid);
    if (!p) throw new Error('Panneau introuvable.');
    const ch = U.textChannel(guild, p.channel);
    if (!ch) throw new Error('Choisis un salon pour ce panneau.');
    const data = payload(guild, p);
    if (p.message) {
      try { const m = await ch.messages.fetch(p.message); await m.edit(data); return p.message; } catch (e) { /* republier */ }
    }
    const m = await ch.send(data);
    const cfg = bot.cfg(guild.id);
    bot.store.patchConfig(guild.id, 'roles', { panels: cfg.roles.panels.map(x => x.id === pid ? Object.assign({}, x, { message: m.id }) : x) });
    bot.store.panel(guild.id, 'roles', pid, ch.id, m.id);
    return m.id;
  }

  async function component(i) {
    const parts = i.customId.split(':');
    const p = panelOf(i.guildId, parts[2]);
    if (!p) return i.reply(Object.assign({ content: 'Ce panneau n’existe plus.' }, EPH));
    const allowed = new Set((p.roles || []).map(r => r.role));
    const me = i.guild.members.me;
    try {
      if (parts[1] === 'role') {
        const rid = parts[3];
        if (!allowed.has(rid)) return i.reply(Object.assign({ content: 'Rôle indisponible.' }, EPH));
        const role = i.guild.roles.cache.get(rid);
        if (!role || me.roles.highest.comparePositionTo(role) <= 0) return i.reply(Object.assign({ content: 'Je ne peux pas gérer ce rôle.' }, EPH));
        if (i.member.roles.cache.has(rid)) {
          await i.member.roles.remove(rid, 'Rempart : panneau de rôles');
          return i.reply(Object.assign({ content: `➖ Rôle **${role.name}** retiré.` }, EPH));
        }
        if (p.mode === 'unique') {
          const others = [...allowed].filter(x => x !== rid && i.member.roles.cache.has(x));
          if (others.length) await i.member.roles.remove(others, 'Rempart : rôle unique');
        }
        await i.member.roles.add(rid, 'Rempart : panneau de rôles');
        return i.reply(Object.assign({ content: `➕ Rôle **${role.name}** ajouté.` }, EPH));
      }
      // Menu déroulant : la sélection devient l'état exact
      const chosen = new Set(i.values.filter(v => allowed.has(v)));
      const add = [...chosen].filter(r => !i.member.roles.cache.has(r));
      const remove = [...allowed].filter(r => !chosen.has(r) && i.member.roles.cache.has(r));
      if (add.length) await i.member.roles.add(add, 'Rempart : panneau de rôles');
      if (remove.length) await i.member.roles.remove(remove, 'Rempart : panneau de rôles');
      return i.reply(Object.assign({ content: `✅ Rôles mis à jour (${add.length} ajouté${add.length > 1 ? 's' : ''}, ${remove.length} retiré${remove.length > 1 ? 's' : ''}).` }, EPH));
    } catch (e) {
      return i.reply(Object.assign({ content: 'Impossible de modifier tes rôles : mon rôle doit être au-dessus.' }, EPH)).catch(() => {});
    }
  }

  return { publish, component, payload };
};
