# Vigil

Bot Discord multi-serveurs + application de gestion (Windows / Android / web). Successeur de ZelyRP Control (`01-Applications/ZelyRP-Control`, ne plus le modifier : référence en lecture seule). Dépôt PrimeSyntaxTiktok/VIGIL, appId `com.primesyntax.vigil`.

## Architecture
- `electron/main.js` : fenêtre, barre des tâches, démarrage auto forcé (`--hidden`), mises à jour depuis les releases (`Vigil-Setup-*.exe --update --pid`), notifications.
- `electron/bot/` : bot discord.js (un module par fonction ; `defaults.js` = config par défaut d'un serveur). `electron/store.js` = SQLite (`node:sqlite`) dans userData. Token chiffré (safeStorage) dans `token.bin`.
- `electron/hub.js` + `api.js` : HTTP + WebSocket sur 0.0.0.0:47900, sert `app/`, appairage code 6 chiffres / QR, appels RPC `{t:'rpc', m, a}`.
- `app/` : interface (core.js = utilitaires et formulaires, pages-*.js = pages, app.js = routeur, connect.js = connexion mobile, demo.js = données fictives).
- `installer/` : installateur WPF net48 (payload zip + "VIGILPK1"), clé Run HKCU « Vigil ».
- `android/` : Capacitor (http + cleartext), plugin `VigilNativePlugin`.

## Règles
- Chaque mise à jour = release GitHub : `release-notes/vX.Y.Z.md` puis `python scripts/release.py X.Y.Z`.
- Clé Android `signing/vigil.p12` (alias vigil, mot de passe dans `signing/password.txt`) : ne jamais la régénérer ni la committer.
- Tester avec une instance isolée : `VIGIL_DATA` (dossier temporaire), `VIGIL_PORT`, `VIGIL_NOBOT=1`, `VIGIL_SNAPSHOT=<png>` (+ `VIGIL_QUERY=#demo:0:tickets`, `VIGIL_EVAL=<js>`, `VIGIL_SIZE=1440x900`). Ne jamais lancer l'app installée.
- La démo (`app/js/demo.js`) doit suivre toutes les méthodes de `electron/api.js`.
- Après un changement de `electron/bot/defaults.js` : `npm run version:sync` (régénère `app/js/defaults.js`).
