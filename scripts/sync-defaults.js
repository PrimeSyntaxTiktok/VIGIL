// Copie la configuration par défaut du bot dans app/js/defaults.js (utilisée par la démo).
const fs = require('fs');
const path = require('path');
const { defaults } = require('../electron/bot/defaults');
const out = path.join(__dirname, '..', 'app', 'js', 'defaults.js');
fs.writeFileSync(out, '/* Généré par scripts/sync-defaults.js */\nwindow.VIGIL_DEFAULTS = ' + JSON.stringify(defaults(), null, 1) + ';\n');
