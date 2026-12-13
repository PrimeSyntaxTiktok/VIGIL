// Rempart — le bot Discord : connexion, événements, interactions et tâches de fond. Gère autant de serveurs que nécessaire.
'use strict';
const { EventEmitter } = require('events');
const { Client, GatewayIntentBits, Partials, Events, ActivityType, PermissionFlagsBits, OAuth2Scopes } = require('discord.js');
const util = require('./util');

const MODULES = ['tickets', 'moderation', 'automod', 'welcome', 'logs', 'levels', 'roles', 'community', 'scheduler', 'commands'];

const INTENT_SETS = [
  { name: 'complet', missing: [], list: ['Guilds', 'GuildMembers', 'GuildModeration', 'GuildMessages', 'MessageContent', 'GuildVoiceStates', 'GuildPresences', 'GuildMessageReactions', 'GuildInvites', 'DirectMessages'] },
  { name: 'sans présences', missing: ['presences'], list: ['Guilds', 'GuildMembers', 'GuildModeration', 'GuildMessages', 'MessageContent', 'GuildVoiceStates', 'GuildMessageReactions', 'GuildInvites', 'DirectMessages'] },
  { name: 'minimal', missing: ['presences', 'members', 'content'], list: ['Guilds', 'GuildModeration', 'GuildMessages', 'GuildVoiceStates', 'GuildMessageReactions', 'GuildInvites', 'DirectMessages'] },
];

const ACTIVITY = { playing: ActivityType.Playing, watching: ActivityType.Watching, listening: ActivityType.Listening, competing: ActivityType.Competing, custom: ActivityType.Custom, streaming: ActivityType.Streaming };

class Bot extends EventEmitter {
  constructor(store, opts) {
    super();
    this.store = store;
    this.opts = opts || {};
    this.client = null;
    this.state = 'stopped';     // stopped | connecting | online | error
    this.error = null;
    this.missing = [];
    this.token = null;
    this.startedAt = 0;
    this.presence = Object.assign({ status: 'online', type: 'watching', texts: ['{servers} serveurs', '{members} membres'], interval: 30 }, this.opts.presence || {});
    this.presenceIndex = 0;
    this.m = {};
    for (const name of MODULES) this.m[name] = require('./' + name)(this);
    // Latence : Discord ne la mesure qu'au fil des battements de cœur, on la renvoie quand elle change.
    this.lastPing = null;
    setInterval(() => {
      if (!this.ready) return;
      const p = this.client.ws.ping >= 0 ? Math.round(this.client.ws.ping) : null;
      if (p !== this.lastPing) { this.lastPing = p; this.emit('status', this.status()); }
    }, 10000).unref();
  }

  cfg(gid) { return this.store.config(gid); }
  get ready() { return this.state === 'online' && this.client && this.client.isReady(); }
  guild(gid) { return this.ready ? this.client.guilds.cache.get(String(gid)) || null : null; }
  color(gid, own) { return util.guildColor(this.cfg(gid), own); }

  setStatus(state, error) {
    this.state = state;
    this.error = error || null;
    this.emit('status', this.status());
  }
  status() {
    const c = this.client;
    const ready = this.ready;
    return {
      state: this.state,
      error: this.error,
      missing: this.missing,
      user: ready ? { id: c.user.id, name: c.user.username, tag: c.user.tag, avatar: c.user.displayAvatarURL({ size: 128 }) } : null,
      appId: ready ? c.application.id : null,
      guilds: ready ? c.guilds.cache.size : 0,
      members: ready ? c.guilds.cache.reduce((n, g) => n + (g.memberCount || 0), 0) : 0,
      ping: ready && c.ws.ping >= 0 ? Math.round(c.ws.ping) : null,
      since: this.startedAt || null,
      hasToken: !!this.token,
      presence: this.presence,
    };
  }

  /* ───────── Connexion ───────── */
  async start(token) {
    if (token) this.token = token;
    if (!this.token) { this.setStatus('stopped', 'Aucun token : colle le token de ton bot dans Rempart.'); return; }
    await this.stop(true);
    this.setStatus('connecting');
    for (let i = 0; i < INTENT_SETS.length; i++) {
      const set = INTENT_SETS[i];
      const client = this.makeClient(set.list);
      try {
        await client.login(this.token);
        this.client = client;
        this.missing = set.missing;
        return;
      } catch (e) {
        try { await client.destroy(); } catch (er) { /* déjà détruit */ }
        const msg = String(e && (e.message || e.code) || e);
        if (/disallowed intents|4014/i.test(msg) && i < INTENT_SETS.length - 1) continue;
        if (/TokenInvalid|invalid token|401|An invalid token/i.test(msg)) { this.setStatus('error', 'Token refusé par Discord. Vérifie-le dans le portail développeur.'); return; }
        this.setStatus('error', 'Connexion impossible : ' + msg.slice(0, 200));
        this.scheduleRetry();
        return;
      }
    }
  }

  scheduleRetry() {
    clearTimeout(this.retryT);
    this.retryT = setTimeout(() => { if (this.state === 'error' && this.token) this.start(); }, 30000);
  }

  async stop(silent) {
    clearTimeout(this.retryT);
    clearInterval(this.tickT);
    clearInterval(this.presenceT);
    clearInterval(this.slowT);
    const c = this.client;
    this.client = null;
    if (c) { try { await c.destroy(); } catch (e) { /* déjà fermé */ } }
    if (!silent) this.setStatus('stopped');
  }

  makeClient(intentNames) {
    const client = new Client({
      intents: intentNames.map(n => GatewayIntentBits[n]),
      partials: [Partials.Message, Partials.Channel, Partials.GuildMember, Partials.User, Partials.Reaction],
      allowedMentions: { parse: ['users', 'roles'], repliedUser: false },
    });
    const safe = (name, fn) => async (...a) => { try { await fn(...a); } catch (e) { this.emit('log', `${name} : ${e && e.stack || e}`); } };

    client.once(Events.ClientReady, safe('ready', async () => {
      this.startedAt = Date.now();
      try { await client.application.fetch(); } catch (e) { /* facultatif */ }
      this.setStatus('online');
      this.emit('log', `Connecté : ${client.user.tag} — ${client.guilds.cache.size} serveur(s)`);
      for (const g of client.guilds.cache.values()) await this.prepareGuild(g);
      this.applyPresence();
      this.presenceT = setInterval(() => this.applyPresence(), Math.max(15, this.presence.interval || 30) * 1000);
      this.tickT = setInterval(() => this.tick(), 15000);
      this.slowT = setInterval(() => this.slowTick(), 5 * 60000);
      this.tick();
      setTimeout(() => this.slowTick(), 20000);
      this.emit('guilds');
    }));
    client.on(Events.ShardDisconnect, () => { if (this.client === client) this.setStatus('connecting'); });
    client.on(Events.ShardReconnecting, () => { if (this.client === client) this.setStatus('connecting'); });
    client.on(Events.ShardResume, () => { if (this.client === client) this.setStatus('online'); });
    client.on(Events.ShardReady, () => { if (this.client === client && this.startedAt) this.setStatus('online'); });
    client.on(Events.Error, e => this.emit('log', 'client : ' + e.message));

    client.on(Events.GuildCreate, safe('guildCreate', async g => {
      await this.prepareGuild(g);
      this.event(g.id, 'bot.join', null, { name: g.name });
      this.emit('guilds');
    }));
    client.on(Events.GuildDelete, safe('guildDelete', async g => { this.emit('log', 'Retiré du serveur ' + (g.name || g.id)); this.emit('guilds'); }));
    client.on(Events.GuildUpdate, () => this.emit('guilds'));

    client.on(Events.InteractionCreate, safe('interaction', i => this.interaction(i)));
    client.on(Events.MessageCreate, safe('message', m => this.message(m)));
    client.on(Events.GuildMemberAdd, safe('memberAdd', m => this.m.welcome.join(m)));
    client.on(Events.GuildMemberRemove, safe('memberRemove', m => this.m.welcome.leave(m)));
    client.on(Events.GuildMemberUpdate, safe('memberUpdate', (a, b) => this.m.logs.memberUpdate(a, b)));
    client.on(Events.MessageDelete, safe('messageDelete', m => this.m.logs.messageDelete(m)));
    client.on(Events.MessageBulkDelete, safe('bulkDelete', (list, ch) => this.m.logs.bulkDelete(list, ch)));
    client.on(Events.MessageUpdate, safe('messageUpdate', (a, b) => this.m.logs.messageUpdate(a, b)));
    client.on(Events.GuildBanAdd, safe('banAdd', b => this.m.logs.ban(b, true)));
    client.on(Events.GuildBanRemove, safe('banRemove', b => this.m.logs.ban(b, false)));
    client.on(Events.VoiceStateUpdate, safe('voice', (a, b) => this.m.logs.voice(a, b)));
    client.on(Events.ChannelCreate, safe('channelCreate', c => this.m.logs.channel(c, 'create')));
    client.on(Events.ChannelDelete, safe('channelDelete', c => { this.m.tickets.channelDeleted(c); return this.m.logs.channel(c, 'delete'); }));
    client.on(Events.GuildRoleCreate, safe('roleCreate', r => this.m.logs.role(r, 'create')));
    client.on(Events.GuildRoleDelete, safe('roleDelete', r => this.m.logs.role(r, 'delete')));
    // Rôles déplacés ou renommés, rôles du bot changés : l'app recharge la liste des rôles.
    client.on(Events.GuildRoleUpdate, safe('roleUpdate', r => this.emit('guildChanged', r.guild.id)));
    client.on(Events.ChannelUpdate, safe('channelUpdate', c => c.guild && this.emit('guildChanged', c.guild.id)));
    client.on(Events.GuildMemberUpdate, safe('meUpdate', (a, b) => { if (b.id === client.user.id) this.emit('guildChanged', b.guild.id); }));
    client.on(Events.InviteCreate, safe('inviteCreate', inv => this.m.logs.invite(inv)));
    return client;
  }

  async prepareGuild(g) {
    if (!this.store.hasConfig(g.id)) this.store.saveConfig(g.id, this.cfg(g.id));
    try { await this.m.commands.register(g); } catch (e) { this.emit('log', `commandes de ${g.name} : ${e.message}`); }
    const cfg = this.cfg(g.id);
    if (cfg.general.nickname && g.members.me && g.members.me.nickname !== cfg.general.nickname) {
      try { await g.members.me.setNickname(cfg.general.nickname); } catch (e) { /* permission */ }
    }
    try { await this.m.tickets.refreshPanels(g); } catch (e) { this.emit('log', `panneaux de ${g.name} : ${e.message}`); }
  }

  applyPresence() {
    if (!this.ready) return;
    const p = this.presence;
    const texts = (p.texts || []).filter(Boolean);
    const ctx = { servers: this.client.guilds.cache.size, members: this.client.guilds.cache.reduce((n, g) => n + (g.memberCount || 0), 0) };
    const raw = texts.length ? texts[this.presenceIndex++ % texts.length] : '';
    const name = raw.replace(/\{servers\}/g, ctx.servers).replace(/\{members\}/g, ctx.members).slice(0, 128);
    const type = ACTIVITY[p.type] !== undefined ? ACTIVITY[p.type] : ActivityType.Watching;
    try {
      this.client.user.setPresence({
        status: ['online', 'idle', 'dnd', 'invisible'].includes(p.status) ? p.status : 'online',
        activities: name ? [type === ActivityType.Custom ? { name: 'custom', state: name, type } : { name, type, url: type === ActivityType.Streaming ? 'https://twitch.tv/discord' : undefined }] : [],
      });
    } catch (e) { /* présence refusée */ }
  }
  setPresence(p) {
    this.presence = Object.assign({}, this.presence, p);
    this.presenceIndex = 0;
    clearInterval(this.presenceT);
    if (this.ready) {
      this.applyPresence();
      this.presenceT = setInterval(() => this.applyPresence(), Math.max(15, this.presence.interval || 30) * 1000);
    }
    this.emit('status', this.status());
  }

  inviteUrl() {
    const id = this.ready ? this.client.application.id : null;
    if (!id) return null;
    const perms = PermissionFlagsBits.Administrator;
    return `https://discord.com/oauth2/authorize?client_id=${id}&permissions=${perms}&scope=${OAuth2Scopes.Bot}%20${OAuth2Scopes.ApplicationsCommands}`;
  }

  /* ───────── Journal (app + salon de journaux) ───────── */
  event(gid, kind, userId, data) {
    try { this.store.event(gid, kind, userId, data); } catch (e) { /* base occupée */ }
    this.emit('event', { guild: String(gid), kind, user: userId ? String(userId) : null, data: data || null, at: Date.now() });
  }

  /* ───────── Messages ───────── */
  async message(msg) {
    if (!msg.guild) return;
    if (msg.author && msg.author.bot) return;
    this.store.bump(msg.guild.id, 'messages');
    if (await this.m.automod.check(msg)) return;
    this.m.tickets.onMessage(msg);
    await this.m.levels.onMessage(msg);
  }

  /* ───────── Interactions ───────── */
  async interaction(i) {
    if (i.isChatInputCommand()) return this.m.commands.run(i);
    if (i.isAutocomplete()) return this.m.commands.autocomplete(i);
    const id = i.customId || '';
    // Anciens panneaux ZelyRP Control (toujours fonctionnels après la migration)
    if (id === 'zely:verify:v1') return this.m.welcome.verify(i);
    if (id === 'zely:ticket:type:v2') return this.m.tickets.fromSelect(i, true);
    if (id === 'zely:ticket:claim:v2') return this.m.tickets.claim(i);
    if (id === 'zely:ticket:close:v2') return this.m.tickets.askClose(i);
    if (id === 'zely:ticket:transcript:v2') return this.m.tickets.transcriptButton(i);

    if (!id.startsWith('vg:')) return;
    const [, area] = id.split(':');
    switch (area) {
      case 'verify': return this.m.welcome.verify(i);
      case 'tk': return this.m.tickets.component(i);
      case 'rate': return this.m.tickets.rate(i);
      case 'role': case 'rolesel': return this.m.roles.component(i);
      case 'gw': case 'sg': case 'poll': return this.m.community.component(i);
      case 'cmd': return this.m.commands.component(i);
      default: return undefined;
    }
  }

  /* ───────── Tâches de fond ───────── */
  async tick() {
    if (!this.ready) return;
    const jobs = [() => this.m.community.tick(), () => this.m.scheduler.tick()];
    for (const j of jobs) { try { await j(); } catch (e) { this.emit('log', 'tâche : ' + e.message); } }
  }
  async slowTick() {
    if (!this.ready) return;
    const jobs = [() => this.m.scheduler.counters(), () => this.m.scheduler.fivem(), () => this.m.tickets.autoClose()];
    for (const j of jobs) { try { await j(); } catch (e) { this.emit('log', 'tâche : ' + e.message); } }
  }
}

module.exports = { Bot };
