// Rempart — import depuis l'ancien bot « ZelyRP Control » (Python) : jeton, réglages des serveurs, tickets, avertissements, panneaux publiés.
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');
const { DatabaseSync } = require('node:sqlite');
const { defaults, merge } = require('./bot/defaults');
const U = require('./bot/util');

const DEFAULT_DIR = path.join(os.homedir(), 'Desktop', 'PROJETS', '01-Applications', 'ZelyRP-Control');

function readEnv(dir) {
  const out = {};
  try {
    for (const line of fs.readFileSync(path.join(dir, '.env'), 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch (e) { /* pas de .env */ }
  return out;
}
function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; } }
const ids = (s) => String(s || '').split(/[,;\s]+/).filter(x => /^\d{15,21}$/.test(x));
const on = (v) => String(v).toLowerCase() === 'true';

function openDb(dir) {
  const file = path.join(dir, 'data', 'zelyrp.db');
  if (!fs.existsSync(file)) return null;
  try { return new DatabaseSync(file, { readOnly: true }); } catch (e) { return null; }
}

/** Ce qu'on trouve dans le dossier de l'ancien bot (sans jamais renvoyer le jeton). */
function detect(dir = DEFAULT_DIR) {
  if (!fs.existsSync(path.join(dir, 'bot.py'))) return { found: false, dir };
  const env = readEnv(dir);
  const conf = readJson(path.join(dir, 'config_serveurs.json')) || {};
  const guilds = Object.keys(conf.guilds || {});
  if (!guilds.length && env.GUILD_ID) guilds.push(env.GUILD_ID);
  let tickets = 0, warnings = 0;
  const db = openDb(dir);
  if (db) {
    try { tickets = db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n; } catch (e) { /* table absente */ }
    try { warnings = db.prepare('SELECT COUNT(*) AS n FROM warnings').get().n; } catch (e) { /* table absente */ }
    db.close();
  }
  return { found: true, dir, hasToken: !!env.DISCORD_TOKEN, guilds, tickets, warnings };
}

/** Traduit la configuration d'un serveur de l'ancien format vers celui de Rempart. */
function convert(old, env) {
  const c = defaults();
  const staff = ids(old.ticket_support_role_id);
  c.general.staffRoles = staff;
  c.welcome.enabled = on(old.welcome_enabled) && !!old.welcome_channel_id;
  c.welcome.channel = old.welcome_channel_id || '';
  if (old.welcome_message) c.welcome.message = `{user}\n${old.welcome_message}`;
  c.autorole.enabled = on(old.autorole_enabled) && !!old.unverified_role_id;
  c.autorole.roles = ids(old.unverified_role_id);
  c.verification.enabled = on(old.verification_enabled);
  c.verification.channel = old.verification_channel_id || '';
  c.verification.role = old.verified_role_id || '';
  c.verification.removeRole = old.unverified_role_id || '';
  if (old.verification_title) c.verification.title = old.verification_title;
  if (old.verification_text) c.verification.text = old.verification_text;
  const t = c.tickets;
  t.enabled = on(old.tickets_enabled);
  t.panelChannel = old.ticket_channel_id || '';
  t.category = old.ticket_category_id || '';
  t.archiveCategory = old.ticket_archive_category_id || '';
  t.staffRoles = staff;
  t.logChannel = old.logs_channel_id || '';
  t.maxOpen = Number(old.ticket_max_open) || 2;
  t.transcripts = old.ticket_transcripts_enabled === undefined ? true : on(old.ticket_transcripts_enabled);
  t.deleteOnClose = on(old.ticket_delete_on_close);
  if (old.ticket_types) {
    const types = String(old.ticket_types).split(';').map(s => s.trim()).filter(Boolean).map(s => {
      const [label, emoji] = s.split('|');
      const lab = (label || '').trim();
      const tpl = /bug|technique/i.test(lab) ? defaults().tickets.types.find(x => x.id === 'bug').questions : [];
      return { id: U.slug(lab).slice(0, 24) || 'demande', label: lab.slice(0, 80), emoji: (emoji || '🎫').trim(), description: '', questions: tpl };
    });
    if (types.length) t.types = types;
  }
  c.moderation.logChannel = old.logs_channel_id || '';
  c.logs.enabled = on(old.logs_enabled) && !!old.logs_channel_id;
  c.logs.channel = old.logs_channel_id || '';
  c.automod.enabled = on(old.automod_enabled);
  c.automod.links = on(old.automod_links_enabled);
  c.automod.mediaOnly = ids(old.media_only_channel_ids);
  const fivem = old.fivem_status_url || env.FIVEM_STATUS_URL || '';
  if (fivem) { c.fivem.address = fivem.replace(/\/(info|players|dynamic)\.json$/i, ''); }
  return c;
}

/**
 * Importe tout dans le stockage de Rempart. Renvoie le jeton (à chiffrer par l'appelant) et un résumé.
 * overwrite : remplace la configuration d'un serveur déjà réglé dans Rempart.
 */
function run(store, dir = DEFAULT_DIR, overwrite = false) {
  const info = detect(dir);
  if (!info.found) throw new Error('Dossier de ZelyRP Control introuvable.');
  const env = readEnv(dir);
  const conf = readJson(path.join(dir, 'config_serveurs.json')) || { guilds: {} };
  const summary = { guilds: 0, tickets: 0, warnings: 0, panels: 0, skipped: [] };
  const mainGuild = env.GUILD_ID || info.guilds[0];

  for (const gid of info.guilds) {
    const old = (conf.guilds || {})[gid] || {};
    if (store.hasConfig(gid) && !overwrite) { summary.skipped.push(gid); continue; }
    store.saveConfig(gid, merge(defaults(), convert(old, env)));
    summary.guilds++;
    for (const p of Array.isArray(old.panel_messages) ? old.panel_messages : []) {
      if (!p || !p.channel_id || !p.message_id) continue;
      const kind = p.kind === 'verification' ? 'verify' : p.kind === 'ticket' ? 'ticket' : null;
      if (kind) { store.panel(gid, kind, null, p.channel_id, p.message_id); summary.panels++; }
    }
  }

  const db = openDb(dir);
  if (db) {
    try {
      const rows = db.prepare('SELECT * FROM tickets ORDER BY id').all();
      for (const r of rows) {
        const gid = r.guild_id || mainGuild;
        if (!gid || store.ticket(r.channel_id)) continue;
        const status = ['open', 'claimed', 'closed'].includes(r.status) ? r.status : 'closed';
        const n = store.nextTicketNumber(gid);
        const ms = (s) => (s ? (s < 1e12 ? s * 1000 : s) : null);
        store.run(`INSERT INTO tickets (guild_id, channel_id, user_id, number, type, subject, answers, status, claimed_by, created_at, closed_at, closed_by, last_activity, members)
          VALUES (?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, ?, ?, '[]')`, String(gid), String(r.channel_id), String(r.user_id), n, null, r.subject || null, status,
          r.claimed_by || null, ms(r.created_at) || Date.now(), ms(r.closed_at), r.closed_by || null, ms(r.closed_at || r.created_at) || Date.now());
        summary.tickets++;
      }
    } catch (e) { /* table absente */ }
    try {
      for (const w of db.prepare('SELECT * FROM warnings ORDER BY id').all()) {
        if (!mainGuild) break;
        store.run('INSERT INTO sanctions (guild_id, user_id, user_tag, mod_id, kind, reason, duration, created_at, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)',
          String(mainGuild), String(w.user_id), null, String(w.moderator_id), 'warn', w.reason || null, null, (w.created_at < 1e12 ? w.created_at * 1000 : w.created_at));
        summary.warnings++;
      }
    } catch (e) { /* table absente */ }
    db.close();
  }
  return { token: env.DISCORD_TOKEN || '', summary };
}

/** Coupe le démarrage automatique de l'ancien bot et arrête ses processus (sur action explicite de l'utilisateur). */
function disableLegacy(dir = DEFAULT_DIR) {
  return new Promise((resolve) => {
    const ps = `$ErrorActionPreference='SilentlyContinue';
Remove-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -Name 'ZelyRP_Control';
$d = '${dir.replace(/'/g, "''")}';
Get-CimInstance Win32_Process | Where-Object { ($_.Name -match '^pythonw?\\.exe$') -and $_.CommandLine -and $_.CommandLine.Contains($d) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force; $_.ProcessId }`;
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 20000 }, (err, stdout) => {
      resolve({ stopped: String(stdout || '').split(/\s+/).filter(Boolean).length });
    });
  });
}

module.exports = { DEFAULT_DIR, detect, run, convert, disableLegacy };
