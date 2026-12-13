// Rempart — processus principal Electron (Windows) : fenêtre, zone de notification, bot Discord, hub local et mises à jour.
'use strict';
const { app, BrowserWindow, ipcMain, protocol, net, shell, Menu, Tray, nativeImage, nativeTheme, safeStorage, Notification, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const https = require('https');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

const APP_DIR = path.join(__dirname, '..', 'app');
const REPO = 'PrimeSyntaxTiktok/VIGIL';
const VERSION = app.getVersion();
const HIDDEN = process.argv.includes('--hidden');
const TEST = !!process.env.VIGIL_DATA;
let win = null, tray = null, bot = null, hub = null, api = null, store = null, quitting = false;

app.setAppUserModelId('com.primesyntax.vigil');
if (process.env.VIGIL_DATA) app.setPath('userData', process.env.VIGIL_DATA);
else migrateLegacyData();

/** L'app s'appelait « Vigil » jusqu'à la 1.0.2 : on reprend son dossier de données (token, réglages, base, appareils). */
function migrateLegacyData() {
  try {
    const appData = app.getPath('appData');
    const oldDir = path.join(appData, 'Vigil'), newDir = app.getPath('userData');
    if (!fs.existsSync(path.join(oldDir, 'data')) || fs.existsSync(path.join(newDir, 'data'))) return;
    try { if (!fs.existsSync(newDir)) { fs.renameSync(oldDir, newDir); return; } } catch (e) { /* dossier occupé : copie */ }
    fs.cpSync(oldDir, newDir, { recursive: true, force: true });
  } catch (e) { /* on démarre à neuf */ }
}
nativeTheme.themeSource = 'dark';

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

if (!TEST && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
}

/* ───────── Réglages de l'application ───────── */
const SETTINGS = () => path.join(app.getPath('userData'), 'desktop.json');
const DEFAULTS = { notify: true, presence: null };
function readSettings() { try { return Object.assign({}, DEFAULTS, JSON.parse(fs.readFileSync(SETTINGS(), 'utf8'))); } catch (e) { return Object.assign({}, DEFAULTS); } }
function writeSettings(s) { try { fs.writeFileSync(SETTINGS(), JSON.stringify(s, null, 2)); } catch (e) { /* lecture seule */ } }
function setSetting(key, value) {
  const s = readSettings();
  if (key === 'notify') s.notify = !!value;
  writeSettings(s);
  return info();
}

/** Démarrage avec Windows : toujours actif (exigé), réappliqué à chaque lancement. */
function forceAutostart() {
  if (!app.isPackaged || TEST) return;
  try { app.setLoginItemSettings({ openAtLogin: true, enabled: true, name: 'Rempart', path: process.execPath, args: ['--hidden'] }); } catch (e) { /* registre indisponible */ }
}

/* ───────── Jeton du bot (chiffré par Windows) ───────── */
const SECRET = () => path.join(app.getPath('userData'), 'token.bin');
function saveToken(t) {
  const buf = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(t) : Buffer.from('plain:' + t, 'utf8');
  fs.writeFileSync(SECRET(), buf);
}
function loadToken() {
  try {
    const buf = fs.readFileSync(SECRET());
    if (buf.slice(0, 6).toString() === 'plain:') return buf.slice(6).toString('utf8');
    return safeStorage.decryptString(buf);
  } catch (e) { return ''; }
}

/* ───────── Mises à jour (installateur Rempart) ───────── */
let upd = { status: 'idle' };
function sendUpd(patch) {
  upd = Object.assign({}, upd, patch);
  if (win && !win.isDestroyed()) win.webContents.send('vigil:update', upd);
}
function cmp(a, b) {
  const pa = String(a).replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}
function getJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'Rempart-Desktop', Accept: 'application/vnd.github+json' } }, res => {
      if (res.statusCode !== 200) { res.resume(); reject(new Error('HTTP ' + res.statusCode)); return; }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', c => { body += c; });
      res.on('end', () => { try { resolve(JSON.parse(body)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}
async function checkUpdate() {
  if (!app.isPackaged) { sendUpd({ status: 'uptodate' }); return; }
  if (upd.status === 'downloading' || upd.status === 'ready') { sendUpd({}); return; }
  sendUpd({ status: 'checking' });
  try {
    const rel = await getJson(`https://api.github.com/repos/${REPO}/releases/latest`);
    const asset = (rel.assets || []).find(a => /^Rempart-Setup-.*\.exe$/i.test(a.name));
    if (!asset || cmp(rel.tag_name, VERSION) <= 0) { sendUpd({ status: 'uptodate' }); return; }
    await download(asset, rel.tag_name.replace(/^v/, ''));
  } catch (e) { sendUpd({ status: 'error', message: 'Mise à jour impossible' }); }
}
function download(asset, version) {
  return new Promise((resolve, reject) => {
    const dir = path.join(os.tmpdir(), 'Rempart-update');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, asset.name);
    sendUpd({ status: 'downloading', version, percent: 0 });
    const get = (url, hops) => {
      https.get(url, { headers: { 'User-Agent': 'Rempart-Desktop', Accept: 'application/octet-stream' } }, res => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 8) { res.resume(); get(res.headers.location, hops + 1); return; }
        if (res.statusCode !== 200) { res.resume(); reject(new Error('HTTP ' + res.statusCode)); return; }
        const total = Number(res.headers['content-length']) || asset.size || 0;
        let done = 0, last = -1;
        const hash = crypto.createHash('sha256');
        const out = fs.createWriteStream(file);
        res.on('data', c => {
          done += c.length; hash.update(c);
          const p = total ? Math.floor(done * 100 / total) : 0;
          if (p !== last) { last = p; sendUpd({ status: 'downloading', version, percent: p }); }
        });
        res.pipe(out);
        out.on('finish', () => {
          const digest = 'sha256:' + hash.digest('hex');
          if (asset.digest && asset.digest !== digest) { fs.rmSync(file, { force: true }); reject(new Error('Empreinte invalide')); return; }
          sendUpd({ status: 'ready', version, file });
          resolve();
        });
        out.on('error', reject);
      }).on('error', reject);
    };
    get(asset.browser_download_url, 0);
  });
}
function installUpdate() {
  if (upd.status !== 'ready' || !upd.file || !fs.existsSync(upd.file)) return;
  installUpdate.done = true;
  spawn(upd.file, ['--update', '--pid', String(process.pid)], { detached: true, stdio: 'ignore' }).unref();
  quitting = true;
  setTimeout(() => app.quit(), 200);
}

/* ───────── Bot + hub ───────── */
function info() {
  const s = readSettings();
  return {
    version: VERSION, autostart: app.isPackaged && !TEST ? app.getLoginItemSettings({ path: process.execPath, args: ['--hidden'] }).openAtLogin : true,
    data: app.getPath('userData'), notify: s.notify, port: hub ? hub.port : null, hubError, hostname: os.hostname(),
  };
}
let hubError = null;
function startCore() {
  const { Store } = require('./store');
  const { Bot } = require('./bot');
  const { Hub } = require('./hub');
  const { createApi } = require('./api');
  store = new Store(path.join(app.getPath('userData'), 'data'));
  const s = readSettings();
  bot = new Bot(store, { presence: s.presence || undefined });
  api = createApi({
    bot, store, hub: () => hub,
    host: {
      saveToken,
      savePresence: p => { const x = readSettings(); x.presence = p; writeSettings(x); },
      info,
      openPath: what => {
        if (what === 'data') return shell.openPath(app.getPath('userData'));
        if (what === 'transcripts') return shell.openPath(store.transcripts);
        if (what && fs.existsSync(what) && what.startsWith(store.transcripts)) return shell.openPath(what);
        return null;
      },
    },
  });
  hub = new Hub({ appDir: APP_DIR, dataDir: app.getPath('userData'), version: VERSION, port: process.env.VIGIL_PORT, api });
  hub.on('log', m => log(m));
  hub.on('clients', () => updateTray());

  // Bot → interfaces
  let gT = null;
  bot.on('status', st => { hub.broadcast({ t: 'bot', data: st }); updateTray(); });
  bot.on('guilds', () => { clearTimeout(gT); gT = setTimeout(() => hub.broadcast({ t: 'guilds', data: api.guildList() }), 400); });
  const who = ev => {
    try {
      const g = bot.client && bot.client.guilds.cache.get(ev.guild);
      const m = g && ev.user && g.members.cache.get(ev.user);
      if (m) return { id: m.id, name: m.displayName, avatar: m.displayAvatarURL({ size: 64 }) };
      const u = ev.user && bot.client.users.cache.get(ev.user);
      return u ? { id: u.id, name: u.globalName || u.username, avatar: u.displayAvatarURL({ size: 64 }) } : null;
    } catch (e) { return null; }
  };
  bot.on('event', ev => { hub.broadcast({ t: 'event', data: Object.assign({ who: who(ev) }, ev) }); notify(ev); });
  bot.on('ticketMessage', m => hub.broadcast({ t: 'ticketMessage', data: m }));
  bot.on('guildChanged', g => hub.broadcast({ t: 'meta', data: { g } }));
  bot.on('log', m => log(m));

  const listen = tries => hub.start().then(() => { hubError = null; }).catch(e => {
    hubError = e.code === 'EADDRINUSE' ? `Le port ${hub.port} est déjà utilisé` : e.message;
    if (tries < 40) setTimeout(() => { try { hub.server.close(); } catch (er) { /* */ } listen(tries + 1); }, 3000);
  });
  listen(0);

  const token = process.env.VIGIL_NOBOT ? '' : loadToken();
  if (token) bot.start(token);
  else bot.setStatus('stopped', null);
}
const logFile = () => path.join(app.getPath('userData'), 'vigil.log');
function log(m) {
  const line = `[${new Date().toISOString()}] ${m}\n`;
  if (!app.isPackaged) process.stdout.write(line);
  try {
    const f = logFile();
    if (fs.existsSync(f) && fs.statSync(f).size > 2e6) fs.renameSync(f, f + '.1');
    fs.appendFileSync(f, line);
  } catch (e) { /* disque plein */ }
}

/** Notification Windows pour ce qui demande une réaction (fenêtre cachée ou non au premier plan). */
function notify(ev) {
  if (!readSettings().notify || !Notification.isSupported()) return;
  if (win && !win.isDestroyed() && win.isVisible() && win.isFocused()) return;
  const g = bot.client && bot.client.guilds.cache.get(ev.guild);
  const gname = g ? g.name : 'Serveur';
  const d = ev.data || {};
  let title = null, body = '';
  if (ev.kind === 'ticket.open') { title = `Nouveau ticket · ${gname}`; body = `#${String(d.number || '').padStart(4, '0')} ${d.type || ''} ${d.subject ? '— ' + d.subject : ''}`.trim(); }
  if (ev.kind === 'automod.raid') { title = `Alerte · ${gname}`; body = 'Activité suspecte détectée.'; }
  if (!title) return;
  const n = new Notification({ title, body, icon: path.join(APP_DIR, 'img', 'icon-192.png'), silent: false });
  n.on('click', () => { showWindow(); if (win) win.webContents.send('vigil:goto', { g: ev.guild, page: 'tickets' }); });
  n.show();
}

/* ───────── Zone de notification ───────── */
let trayKey = '';
const STATE_LABEL = { online: 'En ligne', connecting: 'Connexion…', error: 'Erreur', stopped: 'Arrêté' };
function trayIcon(state) {
  const f = path.join(APP_DIR, 'img', state === 'online' ? 'tray-on.png' : 'tray-off.png');
  const img = nativeImage.createFromPath(fs.existsSync(f) ? f : path.join(APP_DIR, 'img', 'favicon.png'));
  return img.isEmpty() ? img : img.resize({ width: 16, height: 16 });
}
function updateTray() {
  if (!tray || !bot) return;
  const st = bot.status();
  const remotes = hub ? hub.remotes() : 0;
  const key = [st.state, st.guilds, remotes, st.user && st.user.tag].join('|');
  if (key === trayKey) return;
  trayKey = key;
  tray.setImage(trayIcon(st.state));
  tray.setToolTip(`Rempart — ${st.user ? st.user.name + ' · ' : ''}${STATE_LABEL[st.state] || st.state}${st.state === 'online' ? ` · ${st.guilds} serveur${st.guilds > 1 ? 's' : ''}` : ''}${remotes ? ` · ${remotes} appareil${remotes > 1 ? 's' : ''}` : ''}`);
  const on = st.state === 'online' || st.state === 'connecting';
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Ouvrir Rempart', click: showWindow },
    { type: 'separator' },
    { label: `${st.user ? st.user.name : 'Bot'} · ${STATE_LABEL[st.state] || st.state}`, enabled: false },
    { label: on ? 'Arrêter le bot' : 'Démarrer le bot', enabled: on || st.hasToken, click: () => (on ? bot.stop() : bot.start()) },
    { label: 'Redémarrer le bot', enabled: st.hasToken, click: () => bot.start() },
    { label: 'Inviter le bot sur un serveur', enabled: st.state === 'online', click: () => { const u = bot.inviteUrl(); if (u) shell.openExternal(u); } },
    { type: 'separator' },
    { label: 'Quitter Rempart', click: () => { quitting = true; app.quit(); } },
  ]));
}
function createTray() {
  tray = new Tray(trayIcon('stopped'));
  tray.on('click', showWindow);
  trayKey = '';
  updateTray();
}

/* ───────── Fenêtre ───────── */
function showWindow() {
  if (!win || win.isDestroyed()) { createWindow(false); return; }
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
}
function createWindow(hidden) {
  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 380, minHeight: 560,
    backgroundColor: '#08070F',
    title: 'Rempart',
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#a29fbf', height: 40 },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, backgroundThrottling: !process.env.VIGIL_SNAPSHOT,
      devTools: !app.isPackaged || !!process.env.VIGIL_DEVTOOLS,
    },
  });
  Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => {
    if (process.env.VIGIL_SNAPSHOT) { win.setPosition(-4000, 0); win.showInactive(); return; }
    if (!hidden) win.show();
  });
  win.on('close', e => {
    if (quitting || process.env.VIGIL_SNAPSHOT) return;
    e.preventDefault();
    win.hide();
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (input.control && input.shift && input.key.toLowerCase() === 'i' && (!app.isPackaged || process.env.VIGIL_DEVTOOLS)) { win.webContents.toggleDevTools(); e.preventDefault(); }
  });
  win.loadURL('app://vigil/index.html' + (process.env.VIGIL_QUERY || ''));

  if (TEST) win.webContents.on('console-message', (e) => { const m = e.message || ''; if (e.level === 'error' || e.level === 3 || /error/i.test(m)) process.stdout.write('[page] ' + m + '\n'); });
  if (process.env.VIGIL_SNAPSHOT) {
    if (process.env.VIGIL_SIZE) { const [w, h] = process.env.VIGIL_SIZE.split('x').map(Number); win.setContentSize(w, h); }
    if (TEST && process.env.VIGIL_EVAL) win.webContents.once('did-finish-load', () => setTimeout(() => win.webContents.executeJavaScript(process.env.VIGIL_EVAL).catch(e => process.stdout.write('[eval] ' + e.message + '\n')), 1800));
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      const img = await win.webContents.capturePage();
      fs.writeFileSync(process.env.VIGIL_SNAPSHOT, img.toPNG());
      quitting = true;
      app.quit();
    }, Number(process.env.VIGIL_SNAPSHOT_DELAY) || 4000));
  }
}

app.whenReady().then(() => {
  protocol.handle('app', req => {
    const { pathname } = new URL(req.url);
    const rel = decodeURIComponent(pathname).replace(/^\/+/, '') || 'index.html';
    const file = path.normalize(path.join(APP_DIR, rel));
    if (!file.startsWith(APP_DIR)) return new Response('Interdit', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });

  forceAutostart();
  startCore();

  ipcMain.handle('vigil:info', () => ({ port: hub.port, token: hub.localToken, error: hubError }));
  ipcMain.handle('vigil:settings', () => info());
  ipcMain.handle('vigil:set', (e, key, value) => setSetting(String(key), value));
  ipcMain.handle('vigil:save', async (e, name, text) => {
    const file = String(name || 'sauvegarde.json').replace(/[\\/:*?"<>|]+/g, '_');
    const r = await dialog.showSaveDialog(win, { title: 'Enregistrer la sauvegarde', defaultPath: path.join(app.getPath('documents'), file), filters: [{ name: 'Sauvegarde Rempart', extensions: ['json'] }] });
    if (r.canceled || !r.filePath) return null;
    fs.writeFileSync(r.filePath, String(text));
    return { where: r.filePath };
  });
  ipcMain.handle('vigil:open', (e, url) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); });
  ipcMain.handle('vigil:update', (e, action) => {
    if (action === 'check') return checkUpdate();
    if (action === 'install') return installUpdate();
    return upd;
  });

  createTray();
  createWindow(HIDDEN);
  if (app.isPackaged && !TEST) { setTimeout(() => checkUpdate(), 30000); setInterval(() => checkUpdate(), 4 * 60 * 60 * 1000); }
});

let stopping = false;
app.on('before-quit', e => {
  quitting = true;
  if (stopping || !bot) return;
  e.preventDefault();
  stopping = true;
  try { hub.stop(); } catch (er) { /* */ }
  Promise.race([bot.stop(true), new Promise(r => setTimeout(r, 2500))]).finally(() => { try { store.close(); } catch (er) { /* */ } app.quit(); });
});
app.on('window-all-closed', () => { if (quitting) app.quit(); });
// Une mise à jour téléchargée s'installe quand on quitte Rempart.
app.on('will-quit', () => {
  if (upd.status === 'ready' && upd.file && fs.existsSync(upd.file) && !installUpdate.done) {
    installUpdate.done = true;
    spawn(upd.file, ['--update', '--pid', String(process.pid), '--quiet'], { detached: true, stdio: 'ignore' }).unref();
  }
});
