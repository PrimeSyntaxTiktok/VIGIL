// Rempart — configuration par défaut d'un serveur. Chaque module peut être activé, désactivé et réglé depuis l'app.
'use strict';

function defaults() {
  return {
    general: {
      color: '#8B5CF6',
      staffRoles: [],          // rôles considérés comme « staff » (tickets, commandes de modération)
      nickname: '',
      footer: '',
    },
    welcome: {
      enabled: false,
      channel: '',
      message: 'Bienvenue {user} sur **{server}** ! Tu es notre {count}e membre.',
      embed: true,
      title: 'Bienvenue !',
      image: '',
      color: '',
      dm: { enabled: false, message: 'Bienvenue sur {server} ! Pense à lire le règlement.' },
      goodbye: { enabled: false, channel: '', message: '**{username}** a quitté le serveur. Nous sommes désormais {count}.' },
    },
    autorole: { enabled: false, roles: [], botRoles: [], delay: 0 },
    verification: {
      enabled: false,
      channel: '',
      role: '',
      removeRole: '',
      title: 'Vérification',
      text: 'Pour accéder au serveur, confirme que tu acceptes le règlement.',
      button: 'Accepter le règlement',
      emoji: '✅',
      color: '',
      image: '',
    },
    tickets: {
      enabled: false,
      panelChannel: '',
      category: '',
      archiveCategory: '',
      staffRoles: [],
      logChannel: '',
      maxOpen: 2,
      naming: '{type}-{user}',
      transcripts: true,
      deleteOnClose: false,
      deleteDelay: 10,
      confirmClose: true,
      reasonOnClose: false,
      rating: true,
      pingStaff: true,
      autoClose: { enabled: false, hours: 72 },
      welcome: 'Bonjour {user}, merci pour ta demande. Un membre de l’équipe va te répondre rapidement.',
      panel: {
        title: '🎫 Centre de support',
        description: 'Choisis le motif de ta demande ci-dessous.\nUn salon privé sera créé pour toi et l’équipe.',
        color: '',
        image: '',
        style: 'select',
        placeholder: 'Choisis le type de ta demande',
      },
      types: [
        { id: 'support', label: 'Assistance', emoji: '🛠️', description: 'Une question ou un problème', questions: [] },
        { id: 'bug', label: 'Signaler un bug', emoji: '🐛', description: 'Un dysfonctionnement à nous remonter',
          questions: [
            { label: 'Résumé du problème', style: 'short', required: true, placeholder: '' },
            { label: 'Comment reproduire le bug ?', style: 'paragraph', required: true, placeholder: '' },
            { label: 'Captures, lieu, heure (optionnel)', style: 'paragraph', required: false, placeholder: '' },
          ] },
        { id: 'report', label: 'Signalement', emoji: '🚨', description: 'Signaler un membre', questions: [] },
        { id: 'other', label: 'Autre demande', emoji: '🎫', description: '', questions: [] },
      ],
    },
    moderation: {
      logChannel: '',
      dmOnAction: true,
      appealText: '',
      thresholds: [
        { count: 3, action: 'timeout', minutes: 60 },
        { count: 5, action: 'kick', minutes: 0 },
      ],
    },
    automod: {
      enabled: false,
      exemptRoles: [],
      exemptChannels: [],
      invites: true,
      links: false,
      allowedDomains: ['tenor.com', 'giphy.com', 'youtube.com', 'youtu.be'],
      everyone: true,
      mentions: { enabled: true, max: 5 },
      caps: { enabled: false, percent: 70, min: 12 },
      spam: { enabled: true, count: 6, seconds: 6 },
      words: { enabled: false, list: [] },
      zalgo: false,
      mediaOnly: [],
      action: 'delete',          // delete | warn | timeout
      timeoutMinutes: 10,
      notify: true,
    },
    logs: {
      enabled: false,
      channel: '',
      events: {
        messageDelete: true, messageEdit: true, memberJoin: true, memberLeave: true, memberRoles: true, nickname: true,
        ban: true, voice: false, channels: true, roles: true, moderation: true, tickets: true, invites: false,
      },
      ignoreChannels: [],
    },
    levels: {
      enabled: false,
      min: 15, max: 25, cooldown: 60,
      voiceXp: false,
      announce: 'same',          // same | channel | dm | off
      channel: '',
      message: '🎉 Bravo {user}, tu passes niveau **{level}** !',
      rewards: [],               // [{ level, role }]
      stack: true,
      noXpChannels: [],
      noXpRoles: [],
      multipliers: [],           // [{ role, x }]
    },
    roles: { panels: [] },       // [{ id, title, description, color, style, channel, message, mode, roles:[{ role, label, emoji, description }] }]
    suggestions: { enabled: false, channel: '', threads: true, anonymous: false, reviewChannel: '' },
    giveaways: { color: '', emoji: '🎉', pingRole: '' },
    counters: { enabled: false, items: [] },   // [{ channel, template }]
    fivem: { enabled: false, address: '', channel: '', message: '', interval: 60, connect: '', title: '', image: '' },
    commands: [],                // [{ name, description, response, embed, ephemeral, title, color, image }]
    disabledCommands: [],
  };
}

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

/** Fusion profonde : la base fixe la forme, la valeur enregistrée garde ses réglages (types vérifiés). */
function merge(base, over) {
  if (over === undefined || over === null) return clone(base);
  if (Array.isArray(base)) return Array.isArray(over) ? clone(over) : clone(base);
  if (isObj(base)) {
    if (!isObj(over)) return clone(base);
    const out = {};
    for (const k of Object.keys(base)) out[k] = merge(base[k], over[k]);
    // Clés inconnues de la base (ex. dictionnaires) : on garde ce qui est enregistré
    for (const k of Object.keys(over)) if (!(k in base)) out[k] = clone(over[k]);
    return out;
  }
  if (typeof base === 'boolean') return typeof over === 'boolean' ? over : over === 'true' ? true : over === 'false' ? false : base;
  if (typeof base === 'number') { const n = Number(over); return Number.isFinite(n) ? n : base; }
  if (typeof base === 'string') return typeof over === 'string' ? over.slice(0, 4000) : (typeof over === 'number' ? String(over) : base);
  return over;
}
function clone(v) { return v === undefined ? v : JSON.parse(JSON.stringify(v)); }

module.exports = { defaults, merge, clone };
