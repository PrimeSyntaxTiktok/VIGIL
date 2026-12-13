# Rempart

Le bot Discord qui veille sur tous tes serveurs, piloté depuis une application Windows et Android.

- **Bot** (discord.js, dans le processus Electron) : tickets, modération, AutoMod, accueil et vérification, niveaux, giveaways, suggestions, sondages, rôles à choisir, messages programmés, commandes personnalisées, compteurs, statut FiveM, journaux. Multi-serveurs.
- **Windows** : l'app lance le bot, reste dans la barre des tâches et démarre avec Windows.
- **Android / navigateur** : se connecte au PC sur le réseau local (QR code ou code à 6 chiffres).

## Développement
```
npm install
npm start
```
Instance isolée pour tester : `VIGIL_DATA=<dossier temporaire> VIGIL_PORT=479xx VIGIL_NOBOT=1 npm start`. Démo sans bot : ouvrir l'app avec `#demo`.

## Publication
`python scripts/release.py X.Y.Z` (notes en français dans `release-notes/vX.Y.Z.md`). GitHub Actions compile l'installateur Windows et l'APK puis publie la release.
