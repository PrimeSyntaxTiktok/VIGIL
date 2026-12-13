/* Rempart — connexion d'un téléphone ou d'un navigateur au PC. */
(function () {
  'use strict';
  const { $, $$, esc, I, h, toast } = V;
  let el = null;

  function hide() { if (el) { el.classList.add('out'); const e = el; setTimeout(() => e.remove(), 300); el = null; } }

  /**
   * st = { status: choose | connecting | pairing | needpair | error, error, name, host }
   */
  function show(st) {
    st = st || {};
    if (!el) { el = h('<div class="connect"><div class="connect-in"></div></div>'); document.body.appendChild(el); }
    const box = $('.connect-in', el);
    box.innerHTML = '';
    box.classList.remove('enter'); void box.offsetWidth;
    box.appendChild(h(`<div class="c-hero"><div class="lg">${window.Mark(50)}</div><h1>Rempart</h1><p>${Platform.hosted ? 'Le bot Discord qui veille sur tous tes serveurs.' : 'Pilote ton bot Discord depuis ton téléphone.'}</p></div>`));
    if (st.status === 'connecting' || st.status === 'pairing') {
      box.appendChild(h(`<div class="card" style="text-align:center;padding:30px"><div class="loader" style="padding:0 0 14px"><i></i></div><b>${st.status === 'pairing' ? 'Appairage…' : 'Connexion au PC…'}</b><div class="muted small mono" style="margin-top:4px">${esc(st.host || '')}</div><button class="btn ghost sm" type="button" style="margin-top:16px">Annuler</button></div>`));
      $('.card button', box).addEventListener('click', () => { Link.close(true); show({ status: 'choose' }); });
      V.stagger(box); return;
    }
    if (Platform.hosted && !Link.hosts().length) { hostedHome(box); V.stagger(box); return; }

    const saved = Link.hosts();
    if (saved.length) {
      const c = h(`<div class="card"><div class="card-h"><span class="card-ic">${I('monitor')}</span><div><h2>Mes PC</h2></div></div><div class="list"></div></div>`);
      saved.forEach(s => {
        const it = h(`<div class="item click"><span class="av sq">${I('monitor')}</span><div class="tx"><b>${esc(s.name || 'PC')}</b><small class="mono">${esc(s.host)}${s.token ? '' : ' · à appairer'}</small></div><div class="rt"><button class="btn ghost icon xs" type="button" title="Oublier">${I('x')}</button>${I('chevron')}</div></div>`);
        it.addEventListener('click', e => {
          if (e.target.closest('button')) { Link.forget(s.id); show(st); return; }
          if (s.token) Link.connect({ host: s.host, token: s.token });
          else pairForm(s.host, s.name);
        });
        $('.list', c).appendChild(it);
      });
      box.appendChild(c);
    }
    if (st.error) box.appendChild(h(`<div class="note bad"><span>${I('alert')}</span><div class="grow">${esc(st.error)}</div></div>`));

    const add = h(`<div class="card"><div class="card-h"><span class="card-ic green">${I('plus')}</span><div><h2>${saved.length ? 'Ajouter un PC' : 'Relier ce téléphone au PC'}</h2><div class="sub">Ouvre Rempart sur le PC > Appareils</div></div></div>
      <div class="stack" style="gap:10px">
        ${Platform.kind === 'android' || (navigator.mediaDevices && window.isSecureContext) ? `<button class="btn primary lg block" type="button" data-qr>${I('qr')}Scanner le QR code</button>` : ''}
        ${Platform.kind === 'android' ? `<button class="btn lg block" type="button" data-scan>${I('wifi')}Chercher sur le Wi-Fi</button><div data-found class="list"></div><div class="progress" hidden><i></i></div>` : ''}
        <button class="btn ghost block" type="button" data-man>${I('edit')}Saisir l’adresse</button>
      </div></div>`);
    box.appendChild(add);
    const qr = $('[data-qr]', add); if (qr) qr.addEventListener('click', scanQr);
    $('[data-man]', add).addEventListener('click', () => pairForm(''));
    const sc = $('[data-scan]', add);
    if (sc) sc.addEventListener('click', async () => {
      sc.disabled = true; sc.innerHTML = `<span class="spin"></span>Recherche…`;
      const pr = $('.progress', add), list = $('[data-found]', add);
      pr.hidden = false; list.innerHTML = '';
      const found = await Link.scan(r => {
        const it = h(`<div class="item click" style="animation:rise .4s var(--ease)"><span class="av sq" style="color:var(--ok)">${I('monitor')}</span><div class="tx"><b>${esc(r.name)}</b><small class="mono">${esc(r.host)}</small></div>${I('chevron')}</div>`);
        it.addEventListener('click', () => { const s = Link.hosts().find(x => x.id === r.id && x.token); if (s) Link.connect({ host: r.host, token: s.token }); else pairForm(r.host, r.name); });
        list.appendChild(it);
      }, p => { $('i', pr).style.width = Math.round(p * 100) + '%'; });
      pr.hidden = true; sc.disabled = false; sc.innerHTML = `${I('wifi')}Chercher de nouveau`;
      if (!found.length) toast('Aucun PC trouvé : vérifie que Rempart est ouvert sur le PC et que vous êtes sur le même Wi-Fi.', 'error');
    });
    if (st.status === 'needpair' && st.host) pairForm(st.host, st.name, st.error);
    if (!Platform.hosted) {
      const demo = h(`<button class="btn ghost sm" type="button" style="align-self:center;color:var(--text3)">${I('eye')}Voir la démo</button>`);
      demo.addEventListener('click', () => App.startDemo());
      box.appendChild(demo);
    }
    V.stagger(box);
  }

  function hostedHome(box) {
    const dl = h(`<div class="card"><div class="card-h"><span class="card-ic">${I('download')}</span><div><h2>Installer Rempart</h2><div class="sub">Le bot tourne sur ton PC, tu le pilotes de partout.</div></div></div>
      <div class="stack" style="gap:10px"><button class="btn primary lg block" type="button" data-w>${I('windows')}Windows</button><button class="btn lg block" type="button" data-a>${I('android')}Android</button></div></div>`);
    const open = async (re) => { try { const r = await Platform.latestRelease(); const u = Platform.asset(r, re); Platform.openExternal(u || r.html_url); } catch (e) { Platform.openExternal(`https://github.com/${Platform.repo}/releases/latest`); } };
    $('[data-w]', dl).addEventListener('click', () => open(/Setup.*\.exe$/i));
    $('[data-a]', dl).addEventListener('click', () => open(/\.apk$/i));
    box.appendChild(dl);
    const feats = h(`<div class="card"><div class="grid g2" style="gap:12px">${[['layers', 'Multi-serveurs'], ['ticket', 'Tickets'], ['shield', 'Modération'], ['zap', 'AutoMod'], ['trophy', 'Niveaux'], ['gift', 'Giveaways'], ['shieldCheck', 'Vérification'], ['game', 'Statut FiveM']].map(([i, l]) => `<div class="row" style="gap:10px"><span class="card-ic" style="width:32px;height:32px">${I(i)}</span><b class="small">${l}</b></div>`).join('')}</div></div>`);
    box.appendChild(feats);
    const demo = h(`<button class="btn block" type="button">${I('eye')}Voir la démo</button>`);
    demo.addEventListener('click', () => App.startDemo());
    box.appendChild(demo);
  }

  function pairForm(host, name, error) {
    const body = h(`<div class="stack">
      <div class="field"><label>Adresse du PC</label><input class="input mono" data-h placeholder="192.168.1.20" inputmode="url" autocapitalize="off"></div>
      <div class="field"><label>Code à 6 chiffres</label><div class="code-boxes">${'<input inputmode="numeric" maxlength="1">'.repeat(6)}</div></div>
      <div class="err">${esc(error || '')}</div></div>`);
    const hi = $('[data-h]', body);
    hi.value = host ? host.replace(/:47900$/, '') : '';
    const boxes = $$('.code-boxes input', body);
    boxes.forEach((b, i) => {
      b.addEventListener('input', () => {
        const v = b.value.replace(/\D/g, '');
        if (v.length > 1) { v.split('').slice(0, 6 - i).forEach((c, k) => { boxes[i + k].value = c; }); boxes[Math.min(5, i + v.length - 1)].focus(); }
        else { b.value = v; if (v && i < 5) boxes[i + 1].focus(); }
        if (boxes.every(x => x.value)) go();
      });
      b.addEventListener('keydown', e => { if (e.key === 'Backspace' && !b.value && i) boxes[i - 1].focus(); });
    });
    const m = V.modal({ title: name ? 'Appairer ' + name : 'Relier au PC', icon: 'link', body, foot: `<button class="btn primary block" data-y type="button">${I('link')}Se connecter</button>` });
    setTimeout(() => (host ? boxes[0] : hi).focus(), 80);
    function go() {
      const code = boxes.map(b => b.value).join('');
      if (!hi.value.trim()) { $('.err', body).textContent = 'Indique l’adresse affichée sur le PC'; return; }
      if (code.length !== 6) { $('.err', body).textContent = 'Le code fait 6 chiffres'; return; }
      m.close();
      Link.connect({ host: hi.value.trim(), code });
    }
    $('[data-y]', m.el).addEventListener('click', go);
  }

  function loadJsQR() {
    if (window.jsQR) return Promise.resolve();
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'js/vendor/jsQR.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  }
  async function scanQr() {
    let stream;
    try {
      await loadJsQR();
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    } catch (e) { toast('Caméra indisponible : autorise-la dans les réglages du téléphone.', 'error'); return; }
    const ov = h(`<div class="scanner"><video playsinline muted></video><div class="frame"></div><div class="bar"><span>Vise le QR code affiché dans Rempart sur le PC</span><button class="btn" type="button" style="min-width:200px">Annuler</button></div></div>`);
    document.body.appendChild(ov);
    const video = $('video', ov);
    video.srcObject = stream;
    await video.play().catch(() => {});
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let done = false;
    const stop = () => { done = true; stream.getTracks().forEach(t => t.stop()); ov.remove(); };
    $('button', ov).addEventListener('click', stop);
    const tick = () => {
      if (done) return;
      if (video.readyState >= 2 && video.videoWidth) {
        const w = 640, hh = Math.round(640 * video.videoHeight / video.videoWidth);
        canvas.width = w; canvas.height = hh;
        ctx.drawImage(video, 0, 0, w, hh);
        const r = window.jsQR(ctx.getImageData(0, 0, w, hh).data, w, hh, { inversionAttempts: 'dontInvert' });
        const mm = r && /^https?:\/\/([^/#]+)\/?#p=(\d{6})/.exec(r.data);
        if (mm) { stop(); if (navigator.vibrate) navigator.vibrate(30); Link.connect({ host: mm[1], code: mm[2] }); return; }
      }
      setTimeout(tick, 120);
    };
    tick();
  }

  window.Connect = { show, hide, get open() { return !!el; } };
})();
