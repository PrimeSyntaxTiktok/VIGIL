// Rempart — stockage local (SQLite intégré à Node) : configuration de chaque serveur, tickets, sanctions, niveaux, statistiques…
'use strict';
const fs = require('fs');
const path = require('path');

// node:sqlite est encore marqué « expérimental » : on masque l'avertissement au démarrage.
const emitWarning = process.emitWarning;
process.emitWarning = function (w, ...rest) { if (String(w && w.message || w).includes('SQLite')) return; return emitWarning.call(process, w, ...rest); };
const { DatabaseSync } = require('node:sqlite');

const { defaults, merge } = require('./bot/defaults');

const DATA_TABLES = ['tickets', 'sanctions', 'events', 'stats', 'levels', 'giveaways', 'suggestions', 'scheduled', 'panels', 'notes', 'polls'];
const now = () => Date.now();
const day = (t) => new Date(t || Date.now()).toISOString().slice(0, 10);

class Store {
  constructor(dir) {
    fs.mkdirSync(dir, { recursive: true });
    this.dir = dir;
    this.transcripts = path.join(dir, 'transcripts');
    fs.mkdirSync(this.transcripts, { recursive: true });
    this.db = new DatabaseSync(path.join(dir, 'vigil.db'));
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
    this.migrate();
    this.cache = new Map();
    this.st = {};
  }

  migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS guilds (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS tickets (
        id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, channel_id TEXT UNIQUE NOT NULL, user_id TEXT NOT NULL,
        number INTEGER NOT NULL DEFAULT 0, type TEXT, subject TEXT, answers TEXT, status TEXT NOT NULL DEFAULT 'open', priority TEXT NOT NULL DEFAULT 'normal',
        claimed_by TEXT, created_at INTEGER NOT NULL, closed_at INTEGER, closed_by TEXT, close_reason TEXT, transcript TEXT,
        rating INTEGER, last_activity INTEGER, messages INTEGER NOT NULL DEFAULT 0, members TEXT);
      CREATE INDEX IF NOT EXISTS tickets_guild ON tickets(guild_id, status);
      CREATE TABLE IF NOT EXISTS sanctions (
        id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, user_id TEXT NOT NULL, user_tag TEXT, mod_id TEXT, kind TEXT NOT NULL,
        reason TEXT, duration INTEGER, created_at INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1);
      CREATE INDEX IF NOT EXISTS sanctions_user ON sanctions(guild_id, user_id);
      CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, kind TEXT NOT NULL, user_id TEXT, data TEXT, created_at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS events_guild ON events(guild_id, id);
      CREATE TABLE IF NOT EXISTS stats (guild_id TEXT NOT NULL, day TEXT NOT NULL, joins INTEGER NOT NULL DEFAULT 0, leaves INTEGER NOT NULL DEFAULT 0,
        messages INTEGER NOT NULL DEFAULT 0, tickets INTEGER NOT NULL DEFAULT 0, sanctions INTEGER NOT NULL DEFAULT 0, voice INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (guild_id, day));
      CREATE TABLE IF NOT EXISTS levels (guild_id TEXT NOT NULL, user_id TEXT NOT NULL, xp INTEGER NOT NULL DEFAULT 0, level INTEGER NOT NULL DEFAULT 0,
        messages INTEGER NOT NULL DEFAULT 0, last_xp INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (guild_id, user_id));
      CREATE TABLE IF NOT EXISTS giveaways (id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, channel_id TEXT NOT NULL, message_id TEXT,
        prize TEXT NOT NULL, description TEXT, winners INTEGER NOT NULL DEFAULT 1, ends_at INTEGER NOT NULL, host_id TEXT, role_id TEXT,
        entrants TEXT NOT NULL DEFAULT '[]', ended INTEGER NOT NULL DEFAULT 0, winner_ids TEXT NOT NULL DEFAULT '[]', created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS suggestions (id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, channel_id TEXT, message_id TEXT, user_id TEXT NOT NULL,
        content TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', up TEXT NOT NULL DEFAULT '[]', down TEXT NOT NULL DEFAULT '[]', response TEXT, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS scheduled (id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, channel_id TEXT NOT NULL, payload TEXT NOT NULL,
        next_at INTEGER NOT NULL, repeat TEXT NOT NULL DEFAULT 'none', enabled INTEGER NOT NULL DEFAULT 1, last_at INTEGER, label TEXT);
      CREATE TABLE IF NOT EXISTS panels (id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, kind TEXT NOT NULL, ref TEXT, channel_id TEXT NOT NULL, message_id TEXT NOT NULL,
        UNIQUE (channel_id, message_id));
      CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, user_id TEXT NOT NULL, author TEXT, text TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS polls (id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, channel_id TEXT, message_id TEXT, question TEXT NOT NULL,
        options TEXT NOT NULL, votes TEXT NOT NULL DEFAULT '{}', ends_at INTEGER, ended INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
    `);
  }

  q(sql) { return this.st[sql] || (this.st[sql] = this.db.prepare(sql)); }
  all(sql, ...a) { return this.q(sql).all(...a); }
  get(sql, ...a) { return this.q(sql).get(...a); }
  run(sql, ...a) { return this.q(sql).run(...a); }

  /* ───────── Configuration par serveur ───────── */
  config(gid) {
    gid = String(gid);
    if (this.cache.has(gid)) return this.cache.get(gid);
    const row = this.get('SELECT data FROM guilds WHERE id = ?', gid);
    let data = {};
    try { data = row ? JSON.parse(row.data) : {}; } catch (e) { data = {}; }
    const cfg = merge(defaults(), data);
    this.cache.set(gid, cfg);
    return cfg;
  }
  hasConfig(gid) { return !!this.get('SELECT 1 AS x FROM guilds WHERE id = ?', String(gid)); }
  saveConfig(gid, cfg) {
    gid = String(gid);
    const clean = merge(defaults(), cfg);
    this.cache.set(gid, clean);
    this.run('INSERT INTO guilds (id, data, updated) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated = excluded.updated', gid, JSON.stringify(clean), now());
    return clean;
  }
  patchConfig(gid, section, value) {
    const cfg = this.config(gid);
    if (!(section in cfg)) throw new Error('Section inconnue : ' + section);
    const next = Object.assign({}, cfg, { [section]: merge(cfg[section], value) });
    if (Array.isArray(cfg[section])) next[section] = Array.isArray(value) ? value : cfg[section];
    return this.saveConfig(gid, next);
  }

  /* ───────── Journal d'activité et statistiques ───────── */
  event(gid, kind, userId, data) {
    this.run('INSERT INTO events (guild_id, kind, user_id, data, created_at) VALUES (?, ?, ?, ?, ?)', String(gid), kind, userId ? String(userId) : null, data ? JSON.stringify(data) : null, now());
  }
  events(gid, limit = 60, before = 0, kinds = null) {
    const rows = before
      ? this.all('SELECT * FROM events WHERE guild_id = ? AND id < ? ORDER BY id DESC LIMIT ?', String(gid), before, Math.min(500, limit * (kinds ? 6 : 1)))
      : this.all('SELECT * FROM events WHERE guild_id = ? ORDER BY id DESC LIMIT ?', String(gid), Math.min(500, limit * (kinds ? 6 : 1)));
    return rows.filter(r => !kinds || kinds.includes(r.kind)).slice(0, limit).map(r => Object.assign(r, { data: r.data ? JSON.parse(r.data) : null }));
  }
  bump(gid, field, n = 1) {
    if (!['joins', 'leaves', 'messages', 'tickets', 'sanctions', 'voice'].includes(field)) return;
    this.run(`INSERT INTO stats (guild_id, day, ${field}) VALUES (?, ?, ?) ON CONFLICT(guild_id, day) DO UPDATE SET ${field} = ${field} + excluded.${field}`, String(gid), day(), n);
  }
  stats(gid, days = 30) {
    const out = [];
    const rows = new Map(this.all('SELECT * FROM stats WHERE guild_id = ? AND day >= ?', String(gid), day(Date.now() - days * 864e5)).map(r => [r.day, r]));
    for (let i = days - 1; i >= 0; i--) {
      const d = day(Date.now() - i * 864e5);
      const r = rows.get(d) || {};
      out.push({ day: d, joins: r.joins || 0, leaves: r.leaves || 0, messages: r.messages || 0, tickets: r.tickets || 0, sanctions: r.sanctions || 0, voice: r.voice || 0 });
    }
    return out;
  }

  /* ───────── Tickets ───────── */
  ticketCreate(t) {
    const n = (this.get('SELECT MAX(number) AS n FROM tickets WHERE guild_id = ?', String(t.guild_id)).n || 0) + 1;
    this.run(`INSERT INTO tickets (guild_id, channel_id, user_id, number, type, subject, answers, status, created_at, last_activity, members)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, '[]')`, String(t.guild_id), String(t.channel_id), String(t.user_id), n, t.type || null, t.subject || null,
      JSON.stringify(t.answers || []), now(), now());
    this.bump(t.guild_id, 'tickets');
    return this.ticket(t.channel_id);
  }
  nextTicketNumber(gid) { return (this.get('SELECT MAX(number) AS n FROM tickets WHERE guild_id = ?', String(gid)).n || 0) + 1; }
  ticket(channelId) {
    const r = this.get('SELECT * FROM tickets WHERE channel_id = ?', String(channelId));
    return r ? this.ticketRow(r) : null;
  }
  ticketById(id) { const r = this.get('SELECT * FROM tickets WHERE id = ?', Number(id)); return r ? this.ticketRow(r) : null; }
  ticketRow(r) {
    try { r.answers = JSON.parse(r.answers || '[]'); } catch (e) { r.answers = []; }
    try { r.members = JSON.parse(r.members || '[]'); } catch (e) { r.members = []; }
    return r;
  }
  ticketUpdate(channelId, values) {
    const allowed = ['status', 'priority', 'claimed_by', 'closed_at', 'closed_by', 'close_reason', 'transcript', 'rating', 'last_activity', 'subject', 'members', 'type'];
    const keys = Object.keys(values).filter(k => allowed.includes(k));
    if (!keys.length) return;
    const vals = keys.map(k => k === 'members' ? JSON.stringify(values[k]) : values[k]);
    this.db.prepare(`UPDATE tickets SET ${keys.map(k => k + ' = ?').join(', ')} WHERE channel_id = ?`).run(...vals, String(channelId));
  }
  ticketTouch(channelId) { this.run('UPDATE tickets SET last_activity = ?, messages = messages + 1 WHERE channel_id = ?', now(), String(channelId)); }
  tickets(gid, status, limit = 300) {
    const rows = status === 'open'
      ? this.all("SELECT * FROM tickets WHERE guild_id = ? AND status IN ('open','claimed') ORDER BY id DESC LIMIT ?", String(gid), limit)
      : status === 'closed'
        ? this.all("SELECT * FROM tickets WHERE guild_id = ? AND status IN ('closed','deleted') ORDER BY id DESC LIMIT ?", String(gid), limit)
        : this.all('SELECT * FROM tickets WHERE guild_id = ? ORDER BY id DESC LIMIT ?', String(gid), limit);
    return rows.map(r => this.ticketRow(r));
  }
  ticketsOpenOf(gid, uid) { return this.all("SELECT * FROM tickets WHERE guild_id = ? AND user_id = ? AND status IN ('open','claimed')", String(gid), String(uid)); }
  ticketsInactive(before) { return this.all("SELECT * FROM tickets WHERE status IN ('open','claimed') AND last_activity < ?", before); }
  ticketStats(gid) {
    const s = { open: 0, claimed: 0, closed: 0, total: 0, rating: null, avgClose: null };
    for (const r of this.all('SELECT status, COUNT(*) AS n FROM tickets WHERE guild_id = ? GROUP BY status', String(gid))) { s[r.status === 'deleted' ? 'closed' : r.status] += r.n; s.total += r.n; }
    const a = this.get('SELECT AVG(rating) AS r, AVG(closed_at - created_at) AS d FROM tickets WHERE guild_id = ? AND closed_at IS NOT NULL', String(gid));
    s.rating = a && a.r ? Math.round(a.r * 10) / 10 : null;
    s.avgClose = a && a.d ? Math.round(a.d) : null;
    return s;
  }

  /* ───────── Sanctions et notes ───────── */
  sanction(s) {
    const r = this.run('INSERT INTO sanctions (guild_id, user_id, user_tag, mod_id, kind, reason, duration, created_at, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)',
      String(s.guild_id), String(s.user_id), s.user_tag || null, s.mod_id ? String(s.mod_id) : null, s.kind, s.reason || null, s.duration || null, now());
    this.bump(s.guild_id, 'sanctions');
    return Number(r.lastInsertRowid);
  }
  sanctions(gid, uid, limit = 200) {
    return uid
      ? this.all('SELECT * FROM sanctions WHERE guild_id = ? AND user_id = ? ORDER BY id DESC LIMIT ?', String(gid), String(uid), limit)
      : this.all('SELECT * FROM sanctions WHERE guild_id = ? ORDER BY id DESC LIMIT ?', String(gid), limit);
  }
  activeWarns(gid, uid) { return this.get("SELECT COUNT(*) AS n FROM sanctions WHERE guild_id = ? AND user_id = ? AND kind = 'warn' AND active = 1", String(gid), String(uid)).n; }
  sanctionRevoke(gid, id) { this.run('UPDATE sanctions SET active = 0 WHERE guild_id = ? AND id = ?', String(gid), Number(id)); }
  clearWarns(gid, uid) { this.run("UPDATE sanctions SET active = 0 WHERE guild_id = ? AND user_id = ? AND kind = 'warn'", String(gid), String(uid)); }
  notes(gid, uid) { return this.all('SELECT * FROM notes WHERE guild_id = ? AND user_id = ? ORDER BY id DESC', String(gid), String(uid)); }
  addNote(gid, uid, author, text) { this.run('INSERT INTO notes (guild_id, user_id, author, text, created_at) VALUES (?, ?, ?, ?, ?)', String(gid), String(uid), author || null, text, now()); }
  delNote(gid, id) { this.run('DELETE FROM notes WHERE guild_id = ? AND id = ?', String(gid), Number(id)); }

  /* ───────── Niveaux ───────── */
  level(gid, uid) { return this.get('SELECT * FROM levels WHERE guild_id = ? AND user_id = ?', String(gid), String(uid)) || { guild_id: String(gid), user_id: String(uid), xp: 0, level: 0, messages: 0, last_xp: 0 }; }
  setLevel(r) {
    this.run(`INSERT INTO levels (guild_id, user_id, xp, level, messages, last_xp) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(guild_id, user_id) DO UPDATE SET xp = excluded.xp, level = excluded.level, messages = excluded.messages, last_xp = excluded.last_xp`,
    String(r.guild_id), String(r.user_id), r.xp, r.level, r.messages, r.last_xp);
  }
  leaderboard(gid, limit = 50) { return this.all('SELECT * FROM levels WHERE guild_id = ? ORDER BY xp DESC LIMIT ?', String(gid), limit); }
  rank(gid, uid) { const me = this.level(gid, uid); return this.get('SELECT COUNT(*) AS n FROM levels WHERE guild_id = ? AND xp > ?', String(gid), me.xp).n + 1; }
  resetLevels(gid, uid) { uid ? this.run('DELETE FROM levels WHERE guild_id = ? AND user_id = ?', String(gid), String(uid)) : this.run('DELETE FROM levels WHERE guild_id = ?', String(gid)); }

  /* ───────── Panneaux publiés (tickets, vérification, rôles) ───────── */
  panel(gid, kind, ref, channelId, messageId) {
    this.run('INSERT OR REPLACE INTO panels (guild_id, kind, ref, channel_id, message_id) VALUES (?, ?, ?, ?, ?)', String(gid), kind, ref || null, String(channelId), String(messageId));
  }
  panels(gid, kind) { return kind ? this.all('SELECT * FROM panels WHERE guild_id = ? AND kind = ?', String(gid), kind) : this.all('SELECT * FROM panels WHERE guild_id = ?', String(gid)); }
  forgetPanel(channelId, messageId) { this.run('DELETE FROM panels WHERE channel_id = ? AND message_id = ?', String(channelId), String(messageId)); }

  /* ───────── Giveaways, suggestions, sondages, messages programmés ───────── */
  json(r, ...keys) { if (r) for (const k of keys) { try { r[k] = JSON.parse(r[k]); } catch (e) { /* brut */ } } return r; }
  giveaways(gid) { return this.all('SELECT * FROM giveaways WHERE guild_id = ? ORDER BY id DESC LIMIT 100', String(gid)).map(r => this.json(r, 'entrants', 'winner_ids')); }
  giveaway(id) { return this.json(this.get('SELECT * FROM giveaways WHERE id = ?', Number(id)), 'entrants', 'winner_ids'); }
  giveawaysDue() { return this.all('SELECT * FROM giveaways WHERE ended = 0 AND ends_at <= ?', now()).map(r => this.json(r, 'entrants', 'winner_ids')); }
  suggestions(gid) { return this.all('SELECT * FROM suggestions WHERE guild_id = ? ORDER BY id DESC LIMIT 200', String(gid)).map(r => this.json(r, 'up', 'down')); }
  suggestion(id) { return this.json(this.get('SELECT * FROM suggestions WHERE id = ?', Number(id)), 'up', 'down'); }
  polls(gid) { return this.all('SELECT * FROM polls WHERE guild_id = ? ORDER BY id DESC LIMIT 100', String(gid)).map(r => this.json(r, 'options', 'votes')); }
  poll(id) { return this.json(this.get('SELECT * FROM polls WHERE id = ?', Number(id)), 'options', 'votes'); }
  pollsDue() { return this.all('SELECT * FROM polls WHERE ended = 0 AND ends_at IS NOT NULL AND ends_at <= ?', now()).map(r => this.json(r, 'options', 'votes')); }
  scheduled(gid) { return this.all('SELECT * FROM scheduled WHERE guild_id = ? ORDER BY next_at', String(gid)).map(r => this.json(r, 'payload')); }
  scheduledDue() { return this.all('SELECT * FROM scheduled WHERE enabled = 1 AND next_at <= ?', now()).map(r => this.json(r, 'payload')); }

  /* ───────── Données d'un serveur ───────── */
  forgetGuild(gid) {
    gid = String(gid);
    for (const t of ['guilds', ...DATA_TABLES]) {
      this.db.prepare(`DELETE FROM ${t} WHERE ${t === 'guilds' ? 'id' : 'guild_id'} = ?`).run(gid);
    }
    this.cache.delete(gid);
  }
  /* ───────── Sauvegarde d'un serveur (fichier .json) ───────── */
  guildIds() {
    const ids = new Set(this.all('SELECT id FROM guilds').map(r => r.id));
    for (const t of DATA_TABLES) for (const r of this.all(`SELECT DISTINCT guild_id FROM ${t}`)) ids.add(r.guild_id);
    return [...ids];
  }
  counts(gid) {
    const n = t => this.get(`SELECT COUNT(*) AS n FROM ${t} WHERE guild_id = ?`, String(gid)).n;
    return { config: this.hasConfig(gid), tickets: n('tickets'), sanctions: n('sanctions'), levels: n('levels'), scheduled: n('scheduled'), events: n('events') };
  }
  exportGuild(gid, info) {
    gid = String(gid);
    const row = this.get('SELECT data FROM guilds WHERE id = ?', gid);
    const tables = {};
    for (const t of DATA_TABLES) {
      tables[t] = t === 'events'
        ? this.all('SELECT * FROM events WHERE guild_id = ? ORDER BY id DESC LIMIT 20000', gid)
        : this.all(`SELECT * FROM ${t} WHERE guild_id = ?`, gid);
    }
    // Transcripts HTML des tickets, pour une sauvegarde complète
    const files = {};
    let size = 0;
    for (const tk of tables.tickets) {
      if (!tk.transcript) continue;
      const f = path.join(this.transcripts, path.basename(tk.transcript));
      try { const html = fs.readFileSync(f, 'utf8'); if (size + html.length < 40e6) { files[path.basename(f)] = html; size += html.length; } } catch (e) { /* fichier absent */ }
    }
    return Object.assign({ format: 'rempart-backup', version: 1, exportedAt: now(), guild: gid }, info || {}, {
      config: row ? JSON.parse(row.data) : null, tables, files,
    });
  }
  /** Remplace toutes les données du serveur `gid` par celles de la sauvegarde (qui peut venir d'un autre serveur). */
  importGuild(gid, b) {
    gid = String(gid);
    if (!b || b.format !== 'rempart-backup' || !b.tables) throw new Error('Ce fichier n’est pas une sauvegarde Rempart.');
    const cols = {};
    for (const t of DATA_TABLES) cols[t] = new Set(this.all(`PRAGMA table_info(${t})`).map(c => c.name));
    const counts = {};
    this.db.exec('BEGIN');
    try {
      this.forgetGuild(gid);
      if (b.config) this.run('INSERT INTO guilds (id, data, updated) VALUES (?, ?, ?)', gid, JSON.stringify(merge(defaults(), b.config)), now());
      for (const t of DATA_TABLES) {
        const rows = Array.isArray(b.tables[t]) ? b.tables[t] : [];
        counts[t] = 0;
        for (const r0 of rows) {
          const r = {};
          for (const [k, v] of Object.entries(r0 || {})) if (cols[t].has(k)) r[k] = v === undefined ? null : v;
          r.guild_id = gid;
          if (t === 'tickets' && r.transcript) r.transcript = path.join(this.transcripts, path.basename(String(r.transcript)));
          // Les identifiants servent dans les boutons déjà publiés (giveaways, sondages…) : on les garde s'ils sont libres.
          if ('id' in r && r.id != null && this.get(`SELECT 1 AS x FROM ${t} WHERE id = ?`, r.id)) delete r.id;
          const keys = Object.keys(r);
          try {
            this.db.prepare(`INSERT OR REPLACE INTO ${t} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...keys.map(k => r[k]));
            counts[t]++;
          } catch (e) { /* ligne invalide ignorée */ }
        }
      }
      this.db.exec('COMMIT');
    } catch (e) { try { this.db.exec('ROLLBACK'); } catch (x) { /* */ } throw e; }
    for (const [name, html] of Object.entries(b.files || {})) {
      const f = path.join(this.transcripts, path.basename(name));
      try { if (!fs.existsSync(f)) fs.writeFileSync(f, String(html)); } catch (e) { /* disque */ }
    }
    this.cache.delete(gid);
    return { config: !!b.config, tickets: counts.tickets || 0, sanctions: counts.sanctions || 0, levels: counts.levels || 0 };
  }
  close() { try { this.db.close(); } catch (e) { /* déjà fermée */ } }
}

module.exports = { Store, day };
