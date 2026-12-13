// Rempart — commandes slash (enregistrées serveur par serveur : disponibles immédiatement) et commandes personnalisées.
'use strict';
const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder, MessageFlags, ChannelType } = require('discord.js');
const U = require('./util');

const EPH = { flags: MessageFlags.Ephemeral };
const P = PermissionFlagsBits;

function builtins() {
  const S = () => new SlashCommandBuilder().setDMPermission(false);
  const member = (b, req = true, name = 'membre') => b.addUserOption(o => o.setName(name).setDescription('Membre concerné').setRequired(req));
  const reason = (b, req = false) => b.addStringOption(o => o.setName('raison').setDescription('Raison').setRequired(req).setMaxLength(500));
  return [
    { cat: 'Général', b: S().setName('ping').setDescription('Latence du bot') },
    { cat: 'Général', b: S().setName('aide').setDescription('Liste des commandes de Rempart') },
    { cat: 'Général', b: S().setName('serveur').setDescription('Informations sur le serveur') },
    { cat: 'Général', b: member(S().setName('membre').setDescription('Informations sur un membre'), false) },
    { cat: 'Général', b: member(S().setName('avatar').setDescription('Afficher l’avatar d’un membre'), false) },
    { cat: 'Modération', b: reason(member(S().setName('avertir').setDescription('Avertir un membre').setDefaultMemberPermissions(P.ModerateMembers)), true) },
    { cat: 'Modération', b: member(S().setName('sanctions').setDescription('Historique des sanctions d’un membre').setDefaultMemberPermissions(P.ModerateMembers)) },
    { cat: 'Modération', b: member(S().setName('pardonner').setDescription('Effacer les avertissements actifs d’un membre').setDefaultMemberPermissions(P.ModerateMembers)) },
    { cat: 'Modération', b: reason(member(S().setName('exclure').setDescription('Exclure temporairement (mute)').setDefaultMemberPermissions(P.ModerateMembers))
      .addStringOption(o => o.setName('duree').setDescription('Ex. 10m, 2h, 1j').setRequired(true))) },
    { cat: 'Modération', b: member(S().setName('reintegrer').setDescription('Lever une exclusion temporaire').setDefaultMemberPermissions(P.ModerateMembers)) },
    { cat: 'Modération', b: reason(member(S().setName('expulser').setDescription('Expulser un membre').setDefaultMemberPermissions(P.KickMembers))) },
    { cat: 'Modération', b: reason(member(S().setName('bannir').setDescription('Bannir un membre').setDefaultMemberPermissions(P.BanMembers)))
      .addStringOption(o => o.setName('duree').setDescription('Bannissement temporaire (ex. 7j)'))
      .addIntegerOption(o => o.setName('messages').setDescription('Supprimer ses messages des X derniers jours').setMinValue(0).setMaxValue(7)) },
    { cat: 'Modération', b: reason(S().setName('debannir').setDescription('Lever un bannissement').setDefaultMemberPermissions(P.BanMembers)
      .addStringOption(o => o.setName('id').setDescription('Identifiant Discord du membre').setRequired(true))) },
    { cat: 'Modération', b: S().setName('purger').setDescription('Supprimer des messages du salon').setDefaultMemberPermissions(P.ManageMessages)
      .addIntegerOption(o => o.setName('nombre').setDescription('1 à 100').setRequired(true).setMinValue(1).setMaxValue(100))
      .addUserOption(o => o.setName('membre').setDescription('Seulement les messages de ce membre')) },
    { cat: 'Modération', b: S().setName('lenteur').setDescription('Mode lent du salon').setDefaultMemberPermissions(P.ManageChannels)
      .addIntegerOption(o => o.setName('secondes').setDescription('0 pour désactiver').setRequired(true).setMinValue(0).setMaxValue(21600)) },
    { cat: 'Modération', b: reason(S().setName('verrouiller').setDescription('Verrouiller le salon').setDefaultMemberPermissions(P.ManageChannels)) },
    { cat: 'Modération', b: S().setName('deverrouiller').setDescription('Déverrouiller le salon').setDefaultMemberPermissions(P.ManageChannels) },
    { cat: 'Tickets', b: S().setName('ticket').setDescription('Gérer les tickets')
      .addSubcommand(s => s.setName('fermer').setDescription('Fermer ce ticket').addStringOption(o => o.setName('raison').setDescription('Raison')))
      .addSubcommand(s => s.setName('ajouter').setDescription('Ajouter un membre à ce ticket').addUserOption(o => o.setName('membre').setDescription('Membre').setRequired(true)))
      .addSubcommand(s => s.setName('retirer').setDescription('Retirer un membre de ce ticket').addUserOption(o => o.setName('membre').setDescription('Membre').setRequired(true)))
      .addSubcommand(s => s.setName('renommer').setDescription('Renommer ce ticket').addStringOption(o => o.setName('nom').setDescription('Nouveau nom').setRequired(true).setMaxLength(60)))
      .addSubcommand(s => s.setName('priorite').setDescription('Changer la priorité').addStringOption(o => o.setName('niveau').setDescription('Priorité').setRequired(true)
        .addChoices({ name: 'Basse', value: 'low' }, { name: 'Normale', value: 'normal' }, { name: 'Haute', value: 'high' }, { name: 'Urgente', value: 'urgent' })))
      .addSubcommand(s => s.setName('panneau').setDescription('Publier le panneau de tickets dans ce salon')) },
    { cat: 'Niveaux', b: member(S().setName('rang').setDescription('Niveau et XP d’un membre'), false) },
    { cat: 'Niveaux', b: S().setName('classement').setDescription('Classement des membres les plus actifs') },
    { cat: 'Communauté', b: S().setName('suggestion').setDescription('Proposer une idée').addStringOption(o => o.setName('idee').setDescription('Ton idée').setRequired(true).setMaxLength(1500)) },
    { cat: 'Communauté', b: S().setName('giveaway').setDescription('Giveaways').setDefaultMemberPermissions(P.ManageGuild)
      .addSubcommand(s => s.setName('lancer').setDescription('Lancer un giveaway')
        .addStringOption(o => o.setName('lot').setDescription('Ce qui est à gagner').setRequired(true).setMaxLength(200))
        .addStringOption(o => o.setName('duree').setDescription('Ex. 1h, 2j').setRequired(true))
        .addIntegerOption(o => o.setName('gagnants').setDescription('Nombre de gagnants').setMinValue(1).setMaxValue(20))
        .addChannelOption(o => o.setName('salon').setDescription('Salon (par défaut : ici)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)))
      .addSubcommand(s => s.setName('terminer').setDescription('Terminer maintenant').addIntegerOption(o => o.setName('id').setDescription('Numéro du giveaway').setRequired(true)))
      .addSubcommand(s => s.setName('relancer').setDescription('Tirer un nouveau gagnant').addIntegerOption(o => o.setName('id').setDescription('Numéro du giveaway').setRequired(true))) },
    { cat: 'Communauté', b: S().setName('sondage').setDescription('Créer un sondage').setDefaultMemberPermissions(P.ManageMessages)
      .addStringOption(o => o.setName('question').setDescription('La question').setRequired(true).setMaxLength(240))
      .addStringOption(o => o.setName('reponses').setDescription('Réponses séparées par ;').setRequired(true))
      .addStringOption(o => o.setName('duree').setDescription('Fin automatique (ex. 1j)')) },
    { cat: 'Communauté', b: S().setName('annonce').setDescription('Publier une annonce').setDefaultMemberPermissions(P.ManageGuild)
      .addStringOption(o => o.setName('titre').setDescription('Titre').setRequired(true).setMaxLength(256))
      .addStringOption(o => o.setName('message').setDescription('Texte (\\n pour un saut de ligne)').setRequired(true))
      .addChannelOption(o => o.setName('salon').setDescription('Salon').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
      .addRoleOption(o => o.setName('mention').setDescription('Rôle à mentionner')) },
    { cat: 'FiveM', b: S().setName('fivem').setDescription('Statut du serveur FiveM') },
  ];
}

const CATALOG = builtins().map(x => ({ name: x.b.name, description: x.b.description, cat: x.cat }));

module.exports = (bot) => {
  const store = bot.store;
  const mod = () => bot.m.moderation;

  function customs(gid) {
    return (bot.cfg(gid).commands || []).filter(c => c && /^[-_a-z0-9]{1,32}$/.test(c.name) && c.response !== undefined);
  }

  async function register(guild) {
    const cfg = bot.cfg(guild.id);
    const off = new Set(cfg.disabledCommands || []);
    const list = builtins().filter(x => !off.has(x.b.name)).map(x => x.b.toJSON());
    const names = new Set(list.map(c => c.name));
    for (const c of customs(guild.id)) {
      if (names.has(c.name)) continue;
      names.add(c.name);
      list.push(new SlashCommandBuilder().setName(c.name).setDescription(String(c.description || 'Commande personnalisée').slice(0, 100)).setDMPermission(false).toJSON());
    }
    await guild.commands.set(list);
  }

  const reply = (i, content, eph = true) => (i.deferred || i.replied ? i.followUp(Object.assign({ content }, eph ? EPH : {})) : i.reply(Object.assign({ content }, eph ? EPH : {})));
  const ok = (i, text, color) => i.reply(Object.assign({ embeds: [new EmbedBuilder().setColor(color || 0x22C55E).setDescription(text)] }, EPH));

  async function run(i) {
    if (!i.guild) return reply(i, 'Les commandes de Rempart s’utilisent sur un serveur.');
    const name = i.commandName;
    try {
      const custom = customs(i.guildId).find(c => c.name === name);
      if (custom && !CATALOG.some(c => c.name === name)) return runCustom(i, custom);
      if (custom && (bot.cfg(i.guildId).disabledCommands || []).includes(name)) return runCustom(i, custom);
      bot.event(i.guildId, 'command', i.user.id, { name });
      await builtin(i, name);
    } catch (e) {
      const msg = e && e.code === 50013 ? 'Il me manque des permissions pour faire ça.' : (e.message || 'Erreur inattendue.');
      await reply(i, '❌ ' + msg).catch(() => {});
    }
  }

  async function runCustom(i, c) {
    const ctx = { member: i.member, guild: i.guild, channel: i.channel };
    const payload = Object.assign({}, c.ephemeral ? EPH : {}, { allowedMentions: { parse: [] } });
    if (c.embed) payload.embeds = [U.buildEmbed({ title: c.title, description: c.response, color: c.color || bot.cfg(i.guildId).general.color, image: c.image }, ctx)];
    else payload.content = U.fill(c.response, ctx).slice(0, 2000) || '…';
    bot.event(i.guildId, 'command', i.user.id, { name: c.name, custom: true });
    return i.reply(payload);
  }

  async function builtin(i, name) {
    const g = i.guild;
    const opt = i.options;
    const actor = { id: i.user.id, member: i.member };
    const reason = () => opt.getString('raison') || null;
    switch (name) {
      case 'ping': return ok(i, `🏓 Pong ! **${Math.round(bot.client.ws.ping)} ms**`, bot.color(g.id));
      case 'aide': {
        const off = new Set(bot.cfg(g.id).disabledCommands || []);
        const by = {};
        for (const c of CATALOG.filter(c => !off.has(c.name))) (by[c.cat] = by[c.cat] || []).push(`\`/${c.name}\` ${c.description}`);
        const cust = customs(g.id);
        if (cust.length) by['Ce serveur'] = cust.map(c => `\`/${c.name}\` ${c.description || ''}`);
        const e = new EmbedBuilder().setColor(bot.color(g.id)).setTitle('Commandes de Rempart');
        for (const [k, v] of Object.entries(by)) e.addFields({ name: k, value: v.join('\n').slice(0, 1024) });
        return i.reply(Object.assign({ embeds: [e] }, EPH));
      }
      case 'serveur': {
        await g.fetch().catch(() => {});
        const e = new EmbedBuilder().setColor(bot.color(g.id)).setTitle(g.name).setThumbnail(g.iconURL({ size: 256 }))
          .addFields(
            { name: 'Membres', value: String(g.memberCount), inline: true },
            { name: 'Salons', value: String(g.channels.cache.size), inline: true },
            { name: 'Rôles', value: String(g.roles.cache.size - 1), inline: true },
            { name: 'Boosts', value: `${g.premiumSubscriptionCount || 0} (niveau ${g.premiumTier})`, inline: true },
            { name: 'Propriétaire', value: `<@${g.ownerId}>`, inline: true },
            { name: 'Créé', value: `<t:${Math.floor(g.createdTimestamp / 1000)}:D>`, inline: true });
        return i.reply({ embeds: [e] });
      }
      case 'membre': case 'avatar': {
        const u = opt.getUser('membre') || i.user;
        const m = await g.members.fetch(u.id).catch(() => null);
        if (name === 'avatar') return i.reply({ embeds: [new EmbedBuilder().setColor(bot.color(g.id)).setTitle(u.globalName || u.username).setImage(u.displayAvatarURL({ size: 1024 }))] });
        const lv = bot.m.levels.card(g, u.id);
        const warns = store.activeWarns(g.id, u.id);
        const e = new EmbedBuilder().setColor(m ? m.displayColor || bot.color(g.id) : bot.color(g.id)).setAuthor({ name: u.tag || u.username, iconURL: u.displayAvatarURL({ size: 64 }) })
          .setThumbnail(u.displayAvatarURL({ size: 256 }))
          .addFields(
            { name: 'Compte créé', value: `<t:${Math.floor(u.createdTimestamp / 1000)}:R>`, inline: true },
            { name: 'Arrivé', value: m ? `<t:${Math.floor(m.joinedTimestamp / 1000)}:R>` : '—', inline: true },
            { name: 'Niveau', value: `${lv.level} · ${lv.xp} XP`, inline: true },
            { name: 'Avertissements', value: String(warns), inline: true },
            { name: 'Rôles', value: m ? (m.roles.cache.filter(r => r.id !== g.id).map(r => r.toString()).join(' ') || '—').slice(0, 1024) : '—' });
        return i.reply({ embeds: [e] });
      }
      case 'avertir': {
        const u = opt.getUser('membre');
        const r = await mod().warn(g, u.id, actor, reason());
        return ok(i, `⚠️ <@${u.id}> a reçu un avertissement (${r.count} actif${r.count > 1 ? 's' : ''})${r.auto ? ` → **${r.auto}** automatique` : ''}.`, 0xF59E0B);
      }
      case 'sanctions': {
        const u = opt.getUser('membre');
        const list = store.sanctions(g.id, u.id, 15);
        const e = new EmbedBuilder().setColor(bot.color(g.id)).setTitle(`Sanctions de ${u.tag || u.username}`)
          .setDescription(list.length ? list.map(s => `\`#${s.id}\` **${mod().LABEL[s.kind] || s.kind}**${s.active ? '' : ' (levée)'} · <t:${Math.floor(s.created_at / 1000)}:d>${s.reason ? ' — ' + s.reason.slice(0, 80) : ''}`).join('\n') : 'Aucune sanction.');
        return i.reply(Object.assign({ embeds: [e] }, EPH));
      }
      case 'pardonner': { const u = opt.getUser('membre'); store.clearWarns(g.id, u.id); bot.event(g.id, 'mod.pardon', u.id, {}); return ok(i, `🕊️ Avertissements de <@${u.id}> effacés.`); }
      case 'exclure': {
        const u = opt.getUser('membre');
        const ms = U.parseDuration(opt.getString('duree'));
        if (!ms) return reply(i, 'Durée invalide. Exemples : 10m, 2h, 1j.');
        await mod().timeout(g, u.id, actor, ms, reason());
        return ok(i, `⏳ <@${u.id}> est exclu pour **${U.human(ms)}**.`, 0xF97316);
      }
      case 'reintegrer': { const u = opt.getUser('membre'); await mod().untimeout(g, u.id, actor, null); return ok(i, `✅ <@${u.id}> peut de nouveau parler.`); }
      case 'expulser': { const u = opt.getUser('membre'); await mod().kick(g, u.id, actor, reason()); return ok(i, `👢 ${u.tag || u.username} a été expulsé.`, 0xEF4444); }
      case 'bannir': {
        const u = opt.getUser('membre');
        const d = opt.getString('duree');
        const ms = d ? U.parseDuration(d) : 0;
        if (d && !ms) return reply(i, 'Durée invalide.');
        await mod().ban(g, u.id, actor, reason(), opt.getInteger('messages') || 0, ms || null);
        return ok(i, `🔨 ${u.tag || u.username} a été banni${ms ? ' pour ' + U.human(ms) : ''}.`, 0xB91C1C);
      }
      case 'debannir': { await mod().unban(g, opt.getString('id').replace(/\D/g, ''), actor, reason()); return ok(i, '🕊️ Bannissement levé.'); }
      case 'purger': {
        await i.deferReply(EPH);
        const n = await mod().purge(i.channel, opt.getInteger('nombre'), opt.getUser('membre') ? opt.getUser('membre').id : null);
        return i.editReply(`🧹 ${n} message${n > 1 ? 's' : ''} supprimé${n > 1 ? 's' : ''}.`);
      }
      case 'lenteur': { const s = opt.getInteger('secondes'); await mod().slowmode(i.channel, s); return ok(i, s ? `🐢 Mode lent : ${s} s.` : 'Mode lent désactivé.'); }
      case 'verrouiller': await mod().lock(i.channel, true, reason()); return ok(i, '🔒 Salon verrouillé.');
      case 'deverrouiller': await mod().lock(i.channel, false); return ok(i, '🔓 Salon déverrouillé.');
      case 'ticket': return ticketCmd(i);
      case 'rang': {
        const u = opt.getUser('membre') || i.user;
        const c = bot.m.levels.card(g, u.id);
        const pct = Math.round(c.into / c.need * 100);
        const bar = '▰'.repeat(Math.round(pct / 10)) + '▱'.repeat(10 - Math.round(pct / 10));
        return i.reply({ embeds: [new EmbedBuilder().setColor(bot.color(g.id)).setAuthor({ name: u.globalName || u.username, iconURL: u.displayAvatarURL({ size: 64 }) })
          .setDescription(`**Niveau ${c.level}** · rang #${c.rank}\n${bar} ${c.into} / ${c.need} XP\n${c.messages} messages · ${c.xp} XP au total`)] });
      }
      case 'classement': {
        const top = store.leaderboard(g.id, 10);
        const medal = ['🥇', '🥈', '🥉'];
        return i.reply({ embeds: [new EmbedBuilder().setColor(bot.color(g.id)).setTitle(`Classement de ${g.name}`)
          .setDescription(top.length ? top.map((r, n) => `${medal[n] || `\`${n + 1}.\``} <@${r.user_id}> · niveau **${U.levelOf(r.xp).level}** · ${r.xp} XP`).join('\n') : 'Personne n’a encore d’XP.')], allowedMentions: { parse: [] } });
      }
      case 'suggestion': { const id = await bot.m.community.sgCreate(g, i.user, opt.getString('idee')); return ok(i, `💡 Suggestion #${id} publiée, merci !`); }
      case 'giveaway': {
        const sub = opt.getSubcommand();
        if (sub === 'lancer') {
          const ch = opt.getChannel('salon') || i.channel;
          const id = await bot.m.community.gwCreate(g, { channel: ch.id, prize: opt.getString('lot'), durationText: opt.getString('duree'), winners: opt.getInteger('gagnants') || 1 }, actor);
          return ok(i, `🎉 Giveaway #${id} lancé dans ${ch}.`);
        }
        const w = await bot.m.community.gwEnd(opt.getInteger('id'), sub === 'relancer');
        return ok(i, w && w.length ? `Gagnant${w.length > 1 ? 's' : ''} : ${w.map(x => `<@${x}>`).join(', ')}` : 'Aucun participant.');
      }
      case 'sondage': {
        const d = opt.getString('duree');
        const id = await bot.m.community.pollCreate(g, i.channelId, opt.getString('question'), opt.getString('reponses').split(';'), d ? U.parseDuration(d) : 0);
        return ok(i, `📊 Sondage #${id} publié.`);
      }
      case 'annonce': {
        const ch = opt.getChannel('salon') || i.channel;
        const role = opt.getRole('mention');
        await bot.m.scheduler.send(g, ch.id, { ping: role ? role.id : '', embed: { title: opt.getString('titre'), description: opt.getString('message').replace(/\\n/g, '\n'), timestamp: true, footer: g.name } });
        return ok(i, `📣 Annonce publiée dans ${ch}.`);
      }
      case 'fivem': {
        const f = bot.cfg(g.id).fivem;
        if (!f.address) return reply(i, 'Aucun serveur FiveM n’est configuré dans Rempart.');
        await i.deferReply();
        const s = await bot.m.scheduler.fivemStatus(f.address);
        return i.editReply({ embeds: [new EmbedBuilder().setColor(s.online ? 0x22C55E : 0xEF4444).setTitle(f.title || s.name || 'Serveur FiveM')
          .setDescription(s.online ? `🟢 En ligne · **${s.players.length}${s.max ? ' / ' + s.max : ''}** joueurs${f.connect ? '\n`' + f.connect + '`' : ''}` : '🔴 Hors ligne')] });
      }
      default: return reply(i, 'Commande inconnue.');
    }
  }

  async function ticketCmd(i) {
    const T = bot.m.tickets;
    const sub = i.options.getSubcommand();
    if (sub === 'panneau') {
      if (!i.memberPermissions.has(P.ManageGuild)) return reply(i, 'Réservé aux gestionnaires du serveur.');
      await T.publishPanel(i.guild, i.channelId);
      return ok(i, 'Panneau publié.');
    }
    const t = T.ensure(i.channel);
    if (!t) return reply(i, 'Utilise cette commande dans un ticket.');
    if (sub === 'fermer') {
      if (i.user.id !== t.user_id && !T.staff(i.member, i.guild)) return reply(i, 'Seuls le demandeur et l’équipe peuvent fermer ce ticket.');
      await i.deferReply(EPH);
      await T.closeCore(i.guild, i.channel, i.user, i.options.getString('raison'));
      return i.editReply('Ticket fermé.').catch(() => {});
    }
    if (!T.staff(i.member, i.guild)) return reply(i, 'Réservé à l’équipe.');
    if (sub === 'ajouter') { await T.addMember(i.guild, i.channel, i.options.getUser('membre').id); return ok(i, 'Membre ajouté.'); }
    if (sub === 'retirer') { await T.removeMember(i.guild, i.channel, i.options.getUser('membre').id); return ok(i, 'Membre retiré.'); }
    if (sub === 'renommer') { await T.rename(i.guild, i.channel, i.options.getString('nom')); return ok(i, 'Ticket renommé.'); }
    if (sub === 'priorite') { await T.setPriority(i.guild, i.channel, i.options.getString('niveau')); return ok(i, 'Priorité mise à jour.'); }
    return undefined;
  }

  async function autocomplete(i) { return i.respond([]).catch(() => {}); }
  async function component() { return undefined; }

  return { register, run, autocomplete, component, CATALOG };
};
