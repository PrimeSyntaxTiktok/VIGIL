// Rempart — hub local : sert l'interface (HTTP) et la relie au bot (WebSocket) pour le PC et les téléphones appairés du réseau local.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { WebSocketServer } = require('ws');
const QRCode = require('qrcode');

const DEFAULT_PORT = 47900;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.webp': 'image/webp',
};
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const uid = (n = 9) => crypto.randomBytes(n).toString('base64url');
const isLoopback = a => /^(::1|127\.|::ffff:127\.)/.test(a || '');
const str = (v, max = 60) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, '').trim().slice(0, max);

class Hub extends EventEmitter {
  constructor(opts) {
    super();
    this.appDir = path.resolve(opts.appDir);
    this.file = path.join(opts.dataDir, 'hub.json');
    this.version = opts.version || '0.0.0';
    this.api = opts.api;
    this.cfg = this.load();
    this.port = Number(opts.port) || this.cfg.port || DEFAULT_PORT;
    this.name = os.hostname();
    this.localToken = uid(32);
    this.code = this.newCode();
    this.clients = new Set();
    this.fails = new Map();
    this.failTotal = 0;
  }

  load() {
    let c = {};
    try { c = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch (e) { /* premier lancement */ }
    return { id: c.id || uid(8), port: Number(c.port) || 0, devices: Array.isArray(c.devices) ? c.devices : [] };
  }
  save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.cfg, null, 2));
      fs.renameSync(this.file + '.tmp', this.file);
    } catch (e) { this.emit('log', 'hub.json : ' + e.message); }
  }
  newCode() { return String(crypto.randomInt(0, 1e6)).padStart(6, '0'); }

  start() {
    this.server = http.createServer((req, res) => this.http(req, res));
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 });
    this.server.on('upgrade', (req, sock, head) => {
      if (new URL(req.url, 'http://x').pathname !== '/ws') { sock.destroy(); return; }
      this.wss.handleUpgrade(req, sock, head, ws => this.connect(ws, req));
    });
    return new Promise((resolve, reject) => {
      const onErr = e => { this.server.off('listening', onOk); reject(e); };
      const onOk = () => { this.server.off('error', onErr); this.server.on('error', e => this.emit('log', 'serveur : ' + e.message)); resolve(this.port); };
      this.server.once('error', onErr);
      this.server.once('listening', onOk);
      this.server.listen(this.port, '0.0.0.0');
    });
  }
  stop() {
    for (const c of this.clients) { try { c.ws.close(); } catch (e) { /* déjà fermé */ } }
    try { this.server && this.server.close(); } catch (e) { /* déjà fermé */ }
  }

  /* ───────── Appairage ───────── */
  addresses() {
    const out = [];
    for (const [name, list] of Object.entries(os.networkInterfaces())) {
      for (const a of list || []) {
        if (a.family !== 'IPv4' || a.internal || /^169\.254\./.test(a.address)) continue;
        const virt = /vEthernet|VirtualBox|VMware|Hyper-V|WSL|Loopback|ZeroTier|Hamachi|vpn/i.test(name);
        const tail = /Tailscale/i.test(name);
        const score = (virt ? 0 : tail ? 4 : 10) + (/^192\.168\./.test(a.address) ? 3 : /^10\./.test(a.address) ? 2 : /^172\.(1[6-9]|2\d|3[01])\./.test(a.address) ? 1 : 0) + (/wi-?fi|wlan|sans fil|ethernet/i.test(name) ? 1 : 0);
        out.push({ ip: a.address, name, score, tailscale: tail });
      }
    }
    return out.sort((a, b) => b.score - a.score);
  }
  async pairInfo() {
    const ips = this.addresses();
    const best = ips[0] ? ips[0].ip : '127.0.0.1';
    const url = `http://${best}:${this.port}/#p=${this.code}`;
    let qr = '';
    try { qr = await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0d0a1c', light: '#ffffff' } }); } catch (e) { /* QR indisponible */ }
    return {
      code: this.code, url, qr, port: this.port, ips: ips.map(i => ({ ip: i.ip, name: i.name, tailscale: i.tailscale })),
      devices: this.cfg.devices.map(d => ({ id: d.id, name: d.name, created: d.created, seen: d.seen, online: [...this.clients].some(c => c.device === d.id) })),
    };
  }
  async pushPairInfo() {
    const info = await this.pairInfo();
    for (const c of this.clients) if (c.auth && c.local) c.send({ t: 'pair', data: info });
  }
  renewCode() { this.code = this.newCode(); this.pushPairInfo(); }
  removeDevice(id) {
    this.cfg.devices = this.cfg.devices.filter(d => d.id !== id);
    this.save();
    for (const c of this.clients) if (c.device === id) { try { c.ws.close(4003, 'revoked'); } catch (e) { /* */ } }
    this.pushPairInfo();
  }
  renameDevice(id, name) {
    const d = this.cfg.devices.find(x => x.id === id);
    if (d) { d.name = str(name, 40) || d.name; this.save(); this.pushPairInfo(); }
  }

  tryPair(c, code, deviceName) {
    const f = this.fails.get(c.ip) || { n: 0, until: 0 };
    if (f.until > Date.now()) return { ok: false, error: 'Trop d’essais. Réessaie dans une minute.' };
    if (!/^\d{6}$/.test(String(code || '')) || !crypto.timingSafeEqual(Buffer.from(String(code)), Buffer.from(this.code))) {
      f.n++;
      if (f.n >= 5) { f.n = 0; f.until = Date.now() + 60000; }
      this.fails.set(c.ip, f);
      if (++this.failTotal >= 25) { this.failTotal = 0; this.renewCode(); }
      return { ok: false, error: 'Code incorrect' };
    }
    this.fails.delete(c.ip);
    const token = uid(32);
    const dev = { id: uid(6), name: str(deviceName, 40) || 'Appareil', hash: sha(token), created: Date.now(), seen: Date.now() };
    this.cfg.devices.push(dev);
    while (this.cfg.devices.length > 20) this.cfg.devices.shift();
    this.save();
    this.code = this.newCode();
    this.emit('paired', dev);
    return { ok: true, token, device: dev.id };
  }
  checkToken(tok, ip) {
    tok = String(tok || '');
    if (!tok) return null;
    if (tok.length === this.localToken.length && crypto.timingSafeEqual(Buffer.from(tok), Buffer.from(this.localToken)) && isLoopback(ip)) return { local: true };
    const h = sha(tok);
    const dev = this.cfg.devices.find(d => d.hash === h);
    return dev ? { device: dev } : null;
  }

  /* ───────── WebSocket ───────── */
  connect(ws, req) {
    const c = {
      ws, ip: req.socket.remoteAddress || '', auth: false, local: false, device: null, deviceName: '',
      sendRaw: raw => { if (ws.readyState === 1 && ws.bufferedAmount < 4e6) ws.send(raw); },
    };
    c.send = msg => c.sendRaw(JSON.stringify(msg));
    this.clients.add(c);
    const authTimer = setTimeout(() => { if (!c.auth) ws.close(4001, 'auth'); }, 15000);
    let alive = true;
    ws.on('pong', () => { alive = true; });
    const ping = setInterval(() => { if (!alive) { ws.terminate(); return; } alive = false; try { ws.ping(); } catch (e) { /* fermé */ } }, 15000);
    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      let m; try { m = JSON.parse(String(data)); } catch (e) { return; }
      if (!m || typeof m !== 'object') return;
      if (!c.auth) { this.login(c, m); return; }
      if (m.t === 'rpc') this.rpc(c, m);
    });
    ws.on('close', () => {
      clearTimeout(authTimer); clearInterval(ping);
      this.clients.delete(c);
      this.emitClients();
    });
    c.send({ t: 'hello', app: 'vigil', name: this.name, version: this.version, id: this.cfg.id });
  }

  login(c, m) {
    if (m.t === 'auth') {
      const ok = this.checkToken(m.token, c.ip);
      if (!ok) { c.send({ t: 'auth', ok: false, error: 'unknown' }); return; }
      if (ok.local) { c.local = true; this.authed(c); return; }
      ok.device.seen = Date.now(); this.save();
      c.device = ok.device.id; c.deviceName = ok.device.name;
      this.authed(c);
      return;
    }
    if (m.t === 'pair') {
      const r = this.tryPair(c, m.code, m.device);
      if (!r.ok) { c.send({ t: 'auth', ok: false, error: r.error }); return; }
      c.device = r.device; c.deviceName = str(m.device, 40) || 'Appareil';
      c.send({ t: 'paired', token: r.token });
      this.authed(c);
      this.pushPairInfo();
    }
  }

  async authed(c) {
    c.auth = true;
    c.send({ t: 'auth', ok: true, local: c.local });
    try { c.send({ t: 'state', data: await this.api.snapshot(c) }); } catch (e) { this.emit('log', 'état : ' + e.message); }
    if (c.local) this.pairInfo().then(info => c.send({ t: 'pair', data: info }));
    this.emitClients();
  }

  async rpc(c, m) {
    const id = m.id;
    try {
      const data = await this.api.call(String(m.m || ''), m.a && typeof m.a === 'object' ? m.a : {}, { local: c.local, device: c.device, deviceName: c.deviceName, client: c });
      c.send({ t: 'res', id, ok: true, data: data === undefined ? null : data });
    } catch (e) {
      const msg = e && e.code === 50013 ? 'Permission manquante sur Discord pour faire ça.' : e && e.code === 50001 ? 'Le bot n’a pas accès à ce salon.' : String(e && e.message || e).slice(0, 300);
      c.send({ t: 'res', id, ok: false, error: msg });
      if (!(e && e.expected)) this.emit('log', `rpc ${m.m} : ${e && e.stack || e}`);
    }
  }

  /** Diffusion à toutes les interfaces connectées (filtre optionnel). */
  broadcast(msg, filter) {
    const raw = JSON.stringify(msg);
    for (const c of this.clients) if (c.auth && (!filter || filter(c))) c.sendRaw(raw);
  }
  remotes() { return [...this.clients].filter(c => c.auth && !c.local).length; }
  emitClients() {
    this.emit('clients', this.remotes());
    if ([...this.clients].some(c => c.local)) this.pushPairInfo();
  }

  /* ───────── HTTP : interface web (téléphone), découverte ───────── */
  http(req, res) {
    const u = new URL(req.url, 'http://x');
    const headers = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
    if (u.pathname === '/api/hello') {
      res.writeHead(200, Object.assign(headers, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }));
      res.end(JSON.stringify({ app: 'vigil', name: this.name, version: this.version, id: this.cfg.id, port: this.port }));
      return;
    }
    if (u.pathname.startsWith('/transcript/')) { this.transcript(req, res, u, headers); return; }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, headers); res.end(); return; }
    let rel;
    try { rel = decodeURIComponent(u.pathname).replace(/^\/+/, '') || 'index.html'; } catch (e) { res.writeHead(400, headers); res.end(); return; }
    const file = path.normalize(path.join(this.appDir, rel));
    if (!file.startsWith(this.appDir + path.sep)) { res.writeHead(403, headers); res.end(); return; }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404, headers); res.end('Introuvable'); return; }
      res.writeHead(200, Object.assign(headers, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'Content-Length': st.size }));
      if (req.method === 'HEAD') { res.end(); return; }
      fs.createReadStream(file).pipe(res);
    });
  }

  /** Transcription HTML d'un ticket : /transcript/<id>?k=<jeton> */
  transcript(req, res, u, headers) {
    if (!this.checkToken(u.searchParams.get('k'), req.socket.remoteAddress)) { res.writeHead(401, headers); res.end('Non autorisé'); return; }
    const file = this.api.transcriptFile(u.pathname.split('/')[2]);
    if (!file || !fs.existsSync(file)) { res.writeHead(404, headers); res.end('Transcription introuvable'); return; }
    res.writeHead(200, Object.assign(headers, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; img-src * data:; style-src 'unsafe-inline'" }));
    fs.createReadStream(file).pipe(res);
  }
}

module.exports = { Hub, DEFAULT_PORT };
