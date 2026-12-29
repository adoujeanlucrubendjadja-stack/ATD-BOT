// =====================================================================
//  REATD-BOT v18.1 — COMMUNAUTÉ REATD-UVCI — BAILEYS
//  v18 + !ouvrir manuel pendant la nuit reste ouvert jusqu'à 6h
// =====================================================================
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const baileys = require('@whiskeysockets/baileys');
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  downloadMediaMessage
} = baileys;
const normaliser = typeof baileys.normalizeMessageContent === 'function' ? baileys.normalizeMessageContent : (x) => x;
const pino = require('pino');
const QRCode = require('qrcode');
let Sticker = null;
try { Sticker = require('wa-sticker-formatter').Sticker; } catch (e) {}

try {
  for (const l of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
    const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch (e) {}

const DATA_DIR = process.env.DATA_DIR || __dirname;
try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) {}

const SESSION_DIR = path.join(DATA_DIR, 'session');
if (process.env.RESET_SESSION === '1' || process.env.RESET_SESSION === 'true') {
  try { fs.rmSync(SESSION_DIR, { recursive: true, force: true }); console.log('🗑️ Session supprimée'); } catch (e) {}
}

// ---------- SERVEUR QR ----------
const QR_KEY = process.env.QR_KEY || '';
let dernierQR = '';
let statusBot = 'En attente...';

const serveur = http.createServer(async (req, res) => {
  try {
    const cle = new URL(req.url, 'http://localhost').searchParams.get('cle') || '';
    if (QR_KEY && cle !== QR_KEY) {
      res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end('<h1>Accès refusé</h1>');
    }
    if (!dernierQR) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(`<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="8"></head><body style="text-align:center;font-family:sans-serif;padding:20px"><h1>Bot en ligne ✅ ou en attente...</h1><p>Status: ${statusBot}</p></body></html>`);
    }
    const img = await QRCode.toDataURL(dernierQR, { width: 400, margin: 2 });
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="8"></head><body style="text-align:center;font-family:sans-serif;padding:20px"><h1>Scanne ce QR avec WhatsApp</h1><img src="${img}" style="width:350px;height:350px"><p>WhatsApp → Appareils connectés → Connecter un appareil</p></body></html>`);
  } catch (e) { res.writeHead(200); res.end('Erreur QR'); }
});
serveur.listen(process.env.PORT || 3000, () => console.log('Serveur QR sur port', process.env.PORT || 3000));

const UA = 'Mozilla/5.0';
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const echap = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasard = (tab) => tab[Math.floor(Math.random() * tab.length)];
const numDe = (id) => String(id || '').split('@')[0].split(':')[0].replace(/\D/g, '');
function normNum(n) {
  let d = String(n || '').replace(/\D/g, '');
  if (d.length === 10 && d.startsWith('0')) d = '225' + d;
  else if (d.length === 12 && d.startsWith('225')) d = '2250' + d.slice(3);
  return d;
}
function memeId(a, b) {
  const na = numDe(a);
  const nb = numDe(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length >= 8 && nb.length >= 8 && (na.endsWith(nb.slice(-8)) || nb.endsWith(na.slice(-8)))) return true;
  return false;
}
function jidDe(id) {
  const s = String(id || '');
  if (s.endsWith('@lid')) return s;
  return numDe(s) + '@s.whatsapp.net';
}

const SUPER_ADMINS = new Set((process.env.ADMINS || '').split(',').map(normNum).filter(Boolean));
const ADMIN_LIDS = new Set((process.env.ADMIN_LIDS || '').split(',').map((s) => s.replace(/\D/g, '')).filter(Boolean));
const GROQ_KEY = process.env.GROQ_API_KEY || process.env.AI_KEY || '';
const GROQ_MODEL = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
const MISTRAL_KEY = process.env.MISTRAL_API_KEY || '';
const MISTRAL_MODEL = process.env.MISTRAL_MODEL || 'mistral-small-latest';
const CREATEUR = process.env.CREATEUR || 'un admin de la communauté REATD-UVCI';
const estSuper = (numero, auteur) =>
  SUPER_ADMINS.has(numero) ||
  [...ADMIN_LIDS].some((x) => memeId(x, numero) || memeId(x, auteur)) ||
  [...SUPER_ADMINS].some((x) => memeId(x, numero));

const FICHIER = path.join(DATA_DIR, 'data.json');
const data = {
  avertissements: {}, motsInterdits: ['betclic', '1xbet', 'paris sportif', 'vente cheveux', 'promo', 'politique'],
  antilink: true, antispam: true, welcome: true, fun: true, antiflood: false,
  reouvertures: {}, ignores: {}, compteur: 0, rappels: [], faq: {}, cours: {}, mutes: {}, bannis: {}, ordres: {}, logs: [], fermes: {}, adminsLids: [], noms: {},
  ouverturesManuelles: {}, // [NOUVEAU v18.1]
};
try { Object.assign(data, JSON.parse(fs.readFileSync(FICHIER, 'utf8'))); } catch (e) {}
if (!Array.isArray(data.adminsLids)) data.adminsLids = [];
if (!data.noms || typeof data.noms !== 'object') data.noms = {};
if (!data.ouverturesManuelles || typeof data.ouverturesManuelles !== 'object') data.ouverturesManuelles = {};

function purgerNoms() {
  const keys = Object.keys(data.noms);
  if (keys.length > 500) {
    for (const k of keys.slice(0, 100)) delete data.noms[k];
  }
}

let sauvegardeEnCours = false;
let sauvegardeAttendue = false;
function sauver() {
  purgerNoms();
  if (sauvegardeEnCours) { sauvegardeAttendue = true; return; }
  sauvegardeEnCours = true;
  try {
    fs.writeFileSync(FICHIER + '.tmp', JSON.stringify(data));
    fs.renameSync(FICHIER + '.tmp', FICHIER);
  } catch (e) { console.log('Sauvegarde impossible :', e.message); }
  finally {
    sauvegardeEnCours = false;
    if (sauvegardeAttendue) { sauvegardeAttendue = false; sauver(); }
  }
}

function requete(url, { method = 'GET', headers = {}, body = null, timeout = 25000, redirections = 3 } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request(u, { method, headers: { 'User-Agent': UA, ...headers } }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && redirections > 0) {
        res.resume();
        return resolve(requete(new URL(res.headers.location, u).toString(), { method, headers, body, timeout, redirections: redirections - 1 }));
      }
      let d = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (d += c));
      res.on('end', () => resolve({ status: res.statusCode, body: d }));
    });
    req.setTimeout(timeout, () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}
async function getJSON(url) {
  const r = await requete(url);
  let d = null;
  try { d = JSON.parse(r.body); } catch (e) {}
  return { status: r.status, data: d };
}

// ---------- CONNEXION BAILEYS ----------
let sock;
let botPret = false;
let client;
let botJid = '';

function nomMembre(id, pushName, chat) {
  const num = numDe(id);
  if (pushName && pushName !== 'mon frère') {
    if (num) data.noms[num] = pushName;
    return pushName;
  }
  if (data.noms[num] && data.noms[num] !== 'mon frère') return data.noms[num];
  if (chat) {
    const p = (chat.participants || []).find(x => memeId(x.id._serialized, id) || (x.lid && memeId(x.lid, id)));
    if (p && p.name && p.name !== 'mon frère') return p.name;
  }
  return num || 'Membre';
}

function texteMention(id, pushName, chat) {
  const num = numDe(id);
  const nom = nomMembre(id, pushName, chat);
  if (!nom || nom === 'mon frère' || nom === num) return `membre (${num || '?'})`;
  return `@${nom}`;
}

const cacheMeta = new Map();
async function getGroupMetadata(jid) {
  const now = Date.now();
  const c = cacheMeta.get(jid);
  if (c && now - c.t < 60000) return c.meta;
  try {
    const meta = await sock.groupMetadata(jid);
    cacheMeta.set(jid, { t: now, meta });
    if (cacheMeta.size > 100) cacheMeta.clear();
    return meta;
  } catch (e) { return c ? c.meta : { participants: [], subject: jid }; }
}

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState(SESSION_DIR);
  const { version } = await fetchLatestBaileysVersion();
  sock = makeWASocket({
    version, auth: state,
    logger: pino({ level: process.env.LOG_LEVEL || 'warn' }),
    printQRInTerminal: false,
    browser: ['REATD-BOT', 'Chrome', '1.0.0']
  });
  client = sock;
  client.info = { wid: { _serialized: botJid } };
  client.getChats = getAllGroupChats;
  client.getChatById = async (id) => { const meta = await getGroupMetadata(id); return adaptChat(id, meta); };
  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('group-participants.update', async (u) => {
    try {
      if (u.action !== 'add') return;
      cacheMeta.delete(u.id);
      groupesCache.t = 0;
      const chat = adaptChat(u.id, await getGroupMetadata(u.id));
      for (const p of (u.participants || [])) {
        const pid = typeof p === 'string' ? p : (p.id || p.phoneNumber || '');
        if (!pid) continue;
        const id = pid.includes('@') ? pid : pid + '@s.whatsapp.net';
        const bannis = data.bannis[chat.id._serialized] || [];
        if (bannis.some((x) => memeId(x, numDe(id)))) {
          try {
            await chat.sendMessage(`🚫 ${texteMention(id, null, chat)} est banni : expulsé.`, { mentions: [id] });
            await chat.removeParticipants([id]);
          } catch (e) {}
          continue;
        }
        if (!data.welcome) continue;
        await chat.sendMessage(messageBienvenue(id, chat), { mentions: [id] });
      }
    } catch (e) { console.log('Bienvenue impossible :', e.message); }
  });

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) { dernierQR = qr; console.log('📱 Nouveau QR généré.'); }
    if (connection === 'open') {
      botPret = true; dernierQR = ''; statusBot = 'Connecté ✅';
      if (sock.user) { botJid = sock.user.id; client.info.wid._serialized = botJid; }
      console.log('✅ Bot REATD-U CI en ligne !', botJid);
      verifierHeureGroupe();
    }
    if (connection === 'close') {
      botPret = false; statusBot = 'Déconnecté';
      const code = lastDisconnect?.error?.output?.statusCode;
      console.log('❌ Connexion fermée, code:', code);
      if (code !== DisconnectReason.loggedOut) {
        setTimeout(() => { startBot().catch((e) => console.log('Erreur reconnexion:', e.message)); }, 5000);
      } else {
        try { fs.rmSync(SESSION_DIR, { recursive: true, force: true }); } catch (e) {}
        setTimeout(() => { startBot().catch((e) => console.log('Erreur reconnexion:', e.message)); }, 5000);
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if ((type !== 'notify' && type !== 'append') || !botPret) return;
    for (const m of messages) {
      const ts = Number(m.messageTimestamp) || 0;
      if (ts && Date.now() / 1000 - ts > 120) continue;
      try { await traiter(adaptMsg(m)); } catch (e) { console.log('Erreur message :', e.message); }
    }
  });
}

process.on('unhandledRejection', (e) => console.log('Rejet non géré :', e && e.message ? e.message : e));
process.on('uncaughtException', (e) => { console.log('Exception fatale :', e && e.stack ? e.stack : e); });

// ---------- ADAPTATEUR ----------
function adaptChat(jid, meta) {
  const participants = (meta?.participants || []).map(p => {
    const rawId = p.id || '';
    return {
      id: { _serialized: rawId.includes('@') ? rawId : rawId + '@s.whatsapp.net' },
      lid: p.lid || (rawId.endsWith('@lid') ? rawId : null),
      phone: p.phoneNumber || null,
      name: p.name || p.notify || null,
      isAdmin: p.admin === 'admin' || p.admin === 'superadmin'
    };
  });
  return {
    id: { _serialized: jid }, isGroup: jid.endsWith('@g.us'), name: meta?.subject || jid, participants,
    sendMessage: async (texte, opts) => {
      if (typeof texte !== 'string') return;
      await sock.sendMessage(jid, { text: texte, mentions: (opts?.mentions || []).map(jidDe) });
    },
    removeParticipants: async (ids) => { await sock.groupParticipantsUpdate(jid, ids.map(jidDe), 'remove'); },
    addParticipants: async (ids) => { await sock.groupParticipantsUpdate(jid, ids.map(jidDe), 'add'); },
    promoteParticipants: async (ids) => { await sock.groupParticipantsUpdate(jid, ids.map(jidDe), 'promote'); },
    demoteParticipants: async (ids) => { await sock.groupParticipantsUpdate(jid, ids.map(jidDe), 'demote'); },
    setMessagesAdminsOnly: async (v) => { await sock.groupSettingUpdate(jid, v ? 'announcement' : 'not_announcement'); },
    sendStateTyping: async () => { await sock.sendPresenceUpdate('composing', jid); }
  };
}

function adaptMsg(m) {
  const jid = m.key.remoteJid;
  const isGroup = jid.endsWith('@g.us');
  const contenu = normaliser(m.message) || {};
  const ext = contenu.extendedTextMessage;
  const body = contenu.conversation || ext?.text || contenu.imageMessage?.caption || contenu.videoMessage?.caption || '';
  const ctxInfo = ext?.contextInfo || contenu.imageMessage?.contextInfo || contenu.videoMessage?.contextInfo || {};
  const mentioned = ctxInfo.mentionedJid || [];
  const pushName = m.pushName || '';
  const auteurRaw = isGroup ? (m.key.participantPn || m.key.participantAlt || m.key.participant || '') : jid;
  if (pushName) { const num = numDe(auteurRaw); if (num) data.noms[num] = pushName; }

  const quotedMsg = ctxInfo.quotedMessage || null;
  const quotedNorm = quotedMsg ? (normaliser(quotedMsg) || quotedMsg) : null;
  const quotedParticipant = ctxInfo.participant || null;
  const quotedBody = quotedNorm ? (quotedNorm.conversation || quotedNorm.extendedTextMessage?.text || quotedNorm.imageMessage?.caption || '') : '';
  const quotedNom = quotedParticipant ? nomMembre(quotedParticipant) : '';

  return {
    _raw: m, body, from: jid, author: auteurRaw,
    fromMe: !!m.key.fromMe, isStatus: jid === 'status@broadcast',
    type: contenu.stickerMessage ? 'sticker' : 'chat',
    hasMedia: !!(contenu.imageMessage || contenu.videoMessage),
    hasQuotedMsg: !!quotedMsg,
    quotedBody, quotedParticipant, quotedNom,
    mentionedIds: mentioned.slice(),
    id: m.key,
    reply: async (texte, mentions) => {
      const t = String(texte).startsWith('!') ? '👉 ' + texte : texte;
      await sock.sendMessage(jid, { text: t, mentions: (mentions || []).map(jidDe) }, { quoted: m });
    },
    replySansQuote: async (texte, mentions) => {
      await sock.sendMessage(jid, { text: String(texte), mentions: (mentions || []).map(jidDe) });
    },
    delete: async () => { await sock.sendMessage(jid, { delete: m.key }); },
    getChat: async () => { const meta = isGroup ? await getGroupMetadata(jid) : null; return adaptChat(jid, meta); },
    getContact: async () => {
      const num = numDe(auteurRaw);
      return { pushname: pushName || data.noms[num] || 'mon frère', name: pushName || data.noms[num] || '', number: num };
    },
    getQuotedMessage: async () => {
      if (!quotedMsg) return { hasMedia: false, downloadMedia: async () => null };
      return {
        _raw: { key: { remoteJid: jid, id: ctxInfo.stanzaId }, message: quotedMsg },
        body: quotedBody,
        hasMedia: !!(quotedNorm?.imageMessage || quotedNorm?.videoMessage),
        downloadMedia: async () => {
          try {
            const normQ = normaliser(quotedMsg) || quotedMsg;
            return await downloadMediaMessage({ key: { remoteJid: jid, id: ctxInfo.stanzaId }, message: normQ }, 'buffer', {}, { logger: pino({ level: 'silent' }) });
          } catch (e) { return null; }
        }
      };
    },
    downloadMedia: async () => {
      try { return await downloadMediaMessage(m, 'buffer', {}, { logger: pino({ level: 'silent' }) }); }
      catch (e) { return null; }
    },
  };
}

let groupesCache = { t: 0, liste: [] };
async function getAllGroupChats() {
  if (Date.now() - groupesCache.t < 10 * 60 * 1000 && groupesCache.liste.length) return groupesCache.liste;
  const groups = await sock.groupFetchAllParticipating();
  groupesCache = { t: Date.now(), liste: Object.keys(groups).map((jid) => adaptChat(jid, groups[jid])) };
  return groupesCache.liste;
}

// ---------- FONCTIONS DU BOT ----------
function estAdmin(chat, numero, id) {
  if (estSuper(numero, id)) return true;
  if ((data.adminsLids || []).some((x) => memeId(x, numero) || memeId(x, id))) return true;
  const idNorm = String(id || '');
  return (chat.participants || []).some((p) => {
    if (!p.isAdmin) return false;
    const pid = p.id._serialized || '';
    const pLid = p.lid || '';
    const pPhone = p.phone || '';
    return memeId(numDe(pid), numero)
      || memeId(pid, idNorm)
      || (pLid && (memeId(pLid, idNorm) || memeId(numDe(pLid), numero)))
      || (pPhone && (memeId(pPhone, numero) || memeId(pPhone, idNorm)));
  });
}

function resoudreCible(chat, cible) {
  const numCible = numDe(cible);
  const p = (chat.participants || []).find(x => {
    const pid = x.id._serialized || '';
    return memeId(numDe(pid), numCible) || memeId(pid, cible) || (x.lid && memeId(x.lid, cible));
  });
  return p ? p.id._serialized : cible;
}

const INSULTES = ['idiot', 'con', 'imbecile', 'bete', 'fdp', 'pute', 'merde', 'connard', 'batard'];
function contientMot(t, liste) { return liste.some((m) => new RegExp(`(^|[^a-z0-9])${echap(norm(m))}s?([^a-z0-9]|$)`).test(t)); }
function logAction(type, chat, par, cible, raison) {
  data.logs.push({ t: Date.now(), chat: chat && chat.id ? chat.id._serialized : '', type, par: par ? numDe(par) || String(par) : 'auto', cible: cible ? numDe(cible) : '', raison: raison || '' });
  while (data.logs.length > 300) data.logs.shift(); sauver();
}
function cleWarn(chatId, userId) { return chatId + '|' + numDe(userId); }

async function ajouterAvertissement(userId, chat, raison, par = 'auto') {
  logAction('avertissement', chat, par, userId, raison);
  const cle = cleWarn(chat.id._serialized, userId);
  const nb = (data.avertissements[cle] || 0) + 1;
  const cible = resoudreCible(chat, userId);
  const mention = texteMention(cible, null, chat);
  if (nb >= 3) {
    await chat.sendMessage(`🚨 ${mention} a eu 3/3 avertissements (${raison}). Expulsion.`, { mentions: [cible] });
    try { await chat.removeParticipants([cible]); } catch (e) {}
    delete data.avertissements[cle]; logAction('expulsion (3 avertissements)', chat, 'auto', userId, raison);
  } else {
    data.avertissements[cle] = nb;
    await chat.sendMessage(`⚠️ Avertissement ${nb}/3 pour ${mention} : ${raison}`, { mentions: [cible] });
  }
  sauver();
}

function heureAbidjan() { const h = new Intl.DateTimeFormat('fr-FR', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Africa/Abidjan' }).format(new Date()); return parseInt(h, 10) % 24; }

// [v18.1] verifierHeureGroupe respecte les ouvertures manuelles nocturnes
async function verifierHeureGroupe() {
  let chats; try { chats = await getAllGroupChats(); } catch (e) { return; }
  const heure = heureAbidjan();
  const nuit = heure >= 22 || heure < 6;
  const maintenant = Date.now();

  for (const chat of chats) {
    if (!chat.isGroup) continue;
    const id = chat.id._serialized;

    // Nettoie les ouvertures manuelles expirées
    if (data.ouverturesManuelles[id]) {
      const ts = data.ouverturesManuelles[id];
      if (maintenant > ts || !nuit) {
        delete data.ouverturesManuelles[id];
        sauver();
      } else {
        // L'admin a ouvert pendant la nuit : on ne touche pas
        continue;
      }
    }

    try {
      if (nuit && !data.fermes[id] && !data.reouvertures[id]) {
        await chat.setMessagesAdminsOnly(true);
        data.fermes[id] = true; sauver();
        await chat.sendMessage("🌙 *GROUPE FERMÉ* 🌙\nIl est 22h. Fermé jusqu'à 6h. Seuls les admins peuvent parler.");
      }
      else if (!nuit && data.fermes[id]) {
        await chat.setMessagesAdminsOnly(false);
        delete data.fermes[id]; sauver();
        await chat.sendMessage('☀️ *GROUPE OUVERT* ☀️\nIl est 6h. Vous pouvez parler !');
      }
    } catch (e) { console.log('Fermeture/ouverture impossible pour', chat.name); }
  }
}
function planifierVerification() {
  const now = new Date();
  const ms = (60 - now.getSeconds()) * 1000 - now.getMilliseconds();
  setTimeout(() => { verifierHeureGroupe().catch(() => {}); planifierVerification(); }, Math.max(ms, 1000));
}
planifierVerification();

const messageBienvenue = (id, chat) => {
  const num = numDe(id);
  const nom = nomMembre(id, null, chat);
  const salutation = (nom && nom !== 'mon frère' && nom !== num) ? `Bonjour @${nom} 👋` : `Bonjour 👋`;
  const nomGroupe = chat?.name || 'le groupe';
  return [
    salutation,
    `Bienvenue dans le groupe WhatsApp *${nomGroupe}* de la communauté REATD-UVCI 🤗`,
    '',
    `Fais comme chez toi, sens-toi libre de prendre part aux échanges.`,
    '',
    `Petit rappel : n'oublie pas de respecter le règlement du groupe pour garder une bonne ambiance 😁`,
    '',
    `Et surtout, prends le temps de lire les messages épinglés 📌, ils contiennent toutes les infos importantes du moment `,
    '',
    `On est ravis de t'avoir parmi nous ! N'hésite pas à te présenter : Nom, Prénom avec une p'tite photo en vue unique 🙂`,
    '',
    `Bienvenue dans la famille REATD ! 🚀✨`,
  ].join('\n');
};

const BLAGUES = ['Pourquoi les plongeurs plongent en arrière ? Sinon ils tombent dans le bateau 😂','Que dit un bit à un autre bit ? On se retrouve dans le bus !','Quel est le comble pour un électricien ? De ne pas être au courant !','Pourquoi les poissons n\'aiment pas le foot ? Ils ont peur des filets !',"Toto : Maman, à l'école on m'appelle dictionnaire ! Pourquoi ? Parce que je connais tous les mots... sauf les réponses 😅",'Pourquoi les développeurs confondent Halloween et Noël ? Parce que Oct 31 = Dec 25 😂',"Un SQL entre dans un bar, s'approche de deux tables et demande : je peux vous joindre ? 😄","Pourquoi l'ordinateur est allé chez le médecin ? Il avait un virus 🦠",'Quel est le comble pour un jardinier ? De raconter des salades !','Pourquoi les maths sont tristes ? Parce qu\'elles ont trop de problèmes 😅'];
const DEFIS = ['Envoie un vocal où tu chantes 🎤','Change ta photo de profil pendant 1h 😂','Fais un compliment à la personne avant toi ❤️','Écris ton prénom à l\'envers 3 fois','Envoie ta chanson préférée du moment 🎶','Raconte ton souvenir de classe le plus drôle 😂','Parle en nouchi pendant 10 minutes 🇨🇮','Dis 3 qualités de la personne qui a écrit juste avant toi'];
const QUIZ = [{ q: "Capitale politique et administrative de la Côte d'Ivoire ?", a: 'Yamoussoukro', opts: ['Abidjan', 'Yamoussoukro', 'Bouaké', 'Korhogo'] },{ q: '12 x 8 = ?', a: '96', opts: ['86', '96', '108', '88'] },{ q: 'Plus grand océan ?', a: 'Pacifique', opts: ['Atlantique', 'Indien', 'Pacifique', 'Arctique'] },{ q: "Monnaie utilisée en Côte d'Ivoire ?", a: 'Franc CFA', opts: ['Euro', 'Franc CFA', 'Dollar', 'Naira'] },{ q: 'HTML signifie ?', a: 'HyperText Markup Language', opts: ['HyperText Markup Language', 'High Tech Modern Language', 'Home Tool Markup Language', 'Hyper Transfer Markup Link'] },{ q: 'Racine carrée de 144 ?', a: '12', opts: ['10', '12', '14', '16'] },{ q: "Symbole chimique de l'or ?", a: 'Au', opts: ['Ag', 'Au', 'Or', 'Fe'] },{ q: 'Qui a écrit « Les Soleils des indépendances » ?', a: 'Ahmadou Kourouma', opts: ['Ahmadou Kourouma', 'Bernard Dadié', 'Tierno Monénembo', 'Léopold Sédar Senghor'] },{ q: '2 puissance 10 = ?', a: '1024', opts: ['512', '1024', '2048', '1000'] },{ q: 'Le nombre binaire 1010 vaut en décimal ?', a: '10', opts: ['8', '10', '12', '14'] }];
const LANGUES = { anglais: 'en', francais: 'fr', espagnol: 'es', allemand: 'de', arabe: 'ar', italien: 'it', portugais: 'pt', chinois: 'zh', russe: 'ru', japonais: 'ja', turc: 'tr', swahili: 'sw' };
const REGLEMENT = "📜 Règlement : Fermé 22h-6h, pas de paris, pas de TikTok, pas de liens, pas d'insultes, max 3 stickers par minute. 3 avertissements = expulsion.";

function menuAdmin() { return `📋 *REATD-BOT - MENU ADMIN*\n\n💬 *PARLER AVEC MOI*\n!ta question\n\n🎭 *FUN*\n!blagues !quiz !dice !dare !compatibilite @a @b\n\n🔍 *RECHERCHE*\n!def <mot> | !tr <langue> <texte> | !meteo <ville> | !stik\n\n📅 *AGENDA*\n!rappel 18h Devoir | !agenda | !agenda ajouter 20/12 14h Examen\n\n📚 *COURS*\n!faq ajouter <info> | !faq liste | !cours ajouter <matière> <notes> | !cours liste | !quizcours <matière> | !resume\n\n🛡️ *MODÉRATION*\n!mute @membre 1h | !unmute @membre | !ban @membre | !unban <num> | !banlist | !warn @membre | !resetwarn @membre | !warnlist | !kick @membre | !add <num> | !promote | !demote | !ordre <phrase> | !ordres | !logs\n\n⚙️ *RÉGLAGES*\n!antilink on/off | !antispam on/off | !antiflood on/off | !welcome on/off | !fun on/off | !fermer [10m] / !ouvrir | !tagall <texte> | !groupinfo | !testadmin\n\n🔑 *SUPER-ADMINS*\n!addadmin @personne | !deladmin @personne | !adminlist\n\n🚫 *MOTS INTERDITS*\n!motlist | !addmot <mot> | !delmot <mot>`; }
function menuText(isAdmin) { if (isAdmin) return menuAdmin() + `\n\n👑 Pour toi (admin) : aucune limite.`; return `📋 *REATD-BOT - MENU*\n\n🎭 *FUN*\n!blagues | !quiz | !dice | !dare | !compatibilite @a @b\n\nℹ️ *INFOS*\n!reglement | !avertissements\n\n💬 *DISCUTER AVEC MOI*\n!ta question (ex: !salut ça va ?)`; }

const memoire = new Map(); const memoireLongue = new Map(); const dernierAppelIA = new Map();
const verrouIA = new Set();
const DUREE_MEMOIRE_MS = 10 * 60 * 1000;
const FUN_COOLDOWN = (parseInt(process.env.FUN_COOLDOWN_SEC, 10) || 300) * 1000; const dernierFun = new Map();
const plafonner = (map, max) => { while (map.size > max) map.delete(map.keys().next().value); };

// [v18] Prompt système dynamique selon le groupe
function systemePourGroupe(chat) {
  const nomGroupe = chat?.name || 'un groupe WhatsApp';
  return `Tu es REATD-BOT, un membre du groupe WhatsApp "${nomGroupe}" de la communauté REATD-UVCI en Côte d'Ivoire. Tu parles comme un vrai jeune ivoirien de 20 ans : sympa, drôle, naturel, parfois un peu taquin, mais toujours respectueux, jamais vulgaire. Tu utilises le français et un peu de nouchi quand c'est naturel (dja, c'est comment, faut pas, tchai, enjailler, go), sans en faire trop.
Ton créateur est ${CREATEUR}. Si on te demande qui t'a créé, réponds exactement : "J'ai été créé par ${CREATEUR}."
REGLES DU GROUPE : fermé de 22h à 6h, pas de paris (betclic, 1xbet), pas de TikTok, pas de liens, pas d'insultes, max 3 stickers par minute, 3 avertissements = expulsion.
COMPORTEMENT DE DISCUSSION :
- Tu parles TOUJOURS à la personne qui t'écrit, en l'appelant par son prénom quand tu le connais.
- Si on te cite un message (contexte), tu réponds en tenant compte de ce message cité.
- Tu ne répètes pas ce que tu as déjà dit. Tu ne reviens pas sur un vieux sujet si le message actuel n'a aucun rapport.
- Si le message est court ("ok", "merci", "ça va"), tu réponds court et naturel, sans ressortir le passé.
- Si on te demande un cours, tu expliques simplement avec un exemple concret.
- Si tu ne sais pas, tu le dis honnêtement ("demande à un admin" ou "je ne sais pas").
STYLE : 2-4 phrases maximum, sauf si on te demande une explication longue. Pas de listes à puces sauf si nécessaire. Pas de formules robotiques comme "En tant qu'IA".`;
}

const aMot = (t, mots) => mots.some((m) => new RegExp(`(^|[^a-z0-9])${echap(m)}([^a-z0-9]|$)`).test(t));
function repondreSecours(message, prenom) {
  const t = norm(message);
  // [v18] Détection de la question sur le créateur
  if (aMot(t, ['qui ta cree', 'qui t\'a cree', 'qui ta fait', 'qui t\'a fait', 'createur', 'créateur', 'qui est ton createur', 'qui est ton créateur', 'cree par', 'créé par'])) {
    return `J'ai été créé par ${CREATEUR} 🛠️`;
  }
  if (aMot(t, ['bonjour', 'salut', 'yo', 'cc', 'coucou', 'bonsoir'])) return `Salut ${prenom} ! 👋 C'est comment ?`;
  if (aMot(t, ['ca va'])) return `Je vais bien oh ${prenom}, merci ! Et toi ?`;
  if (aMot(t, ['qui es tu', 'ton nom'])) return "Moi c'est REATD-BOT 🤖, tape !menu.";
  if (aMot(t, ['merci'])) return `De rien ${prenom} 😊`;
  if (aMot(t, ['cours', 'examen', 'reviser'])) return `Dis-moi c'est quel cours qui te fatigue ${prenom} ?`;
  if (aMot(t, ['blague'])) return '🤣 ' + hasard(BLAGUES);
  if (aMot(t, ['reglement', 'regle', 'regles'])) return REGLEMENT;
  return `Désolé ${prenom}, mon cerveau est en panne 😅 Tape !menu.`;
}

async function demanderIA(messages, { temperature = 0.7, secours = true } = {}) {
  if (GROQ_KEY) {
    const corps = JSON.stringify({ model: GROQ_MODEL, messages, temperature, max_tokens: 500 });
    for (let essai = 1; essai <= 2; essai++) {
      try {
        const r = await requete('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + GROQ_KEY, 'Content-Length': Buffer.byteLength(corps) },
          body: corps, timeout: 25000
        });
        if (r.status === 200) {
          const j = JSON.parse(r.body);
          const txt = j?.choices?.[0]?.message?.content;
          if (txt?.trim().length > 1) return txt.trim();
        } else console.log('Groq HTTP', r.status);
      } catch (e) { console.log('Groq erreur :', e.message); }
      if (essai === 1) await new Promise((r) => setTimeout(r, 1500));
    }
  }
  if (MISTRAL_KEY) {
    const corps = JSON.stringify({ model: MISTRAL_MODEL, messages, temperature, max_tokens: 500 });
    try {
      const r = await requete('https://api.mistral.ai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + MISTRAL_KEY, 'Content-Length': Buffer.byteLength(corps) },
        body: corps, timeout: 25000
      });
      if (r.status === 200) {
        const j = JSON.parse(r.body);
        const txt = j?.choices?.[0]?.message?.content;
        if (txt?.trim().length > 1) return txt.trim();
      } else console.log('Mistral HTTP', r.status);
    } catch (e) { console.log('Mistral erreur :', e.message); }
  }
  if (!secours) return null;
  try {
    const corps = JSON.stringify({ model: 'openai', messages });
    const r = await requete('https://text.pollinations.ai/openai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(corps) },
      body: corps, timeout: 30000
    });
    if (r.status === 200) {
      const j = JSON.parse(r.body);
      const txt = j?.choices?.[0]?.message?.content;
      if (txt?.trim().length > 1) return txt.trim();
    } else console.log('Pollinations HTTP', r.status);
  } catch (e) { console.log('Pollinations erreur :', e.message); }
  return null;
}

// [v18] parlerIA reçoit le chat pour adapter le prompt au groupe
async function parlerIA(userId, prenom, message, quoted = null, chat = null) {
  if (!memoireLongue.has(userId)) memoireLongue.set(userId, { infos: [], nom: prenom });
  const profil = memoireLongue.get(userId);
  if (prenom && prenom !== 'mon frère') profil.nom = prenom;
  const t = norm(message);
  if (/(je m'?appelle|moi c'?est)/.test(t)) { profil.infos.push(message.slice(0, 200)); if (profil.infos.length > 5) profil.infos.shift(); }
  plafonner(memoireLongue, 500);

  const maintenant = Date.now();
  let entree = memoire.get(userId);
  if (!entree || maintenant - (entree.derniere || 0) > DUREE_MEMOIRE_MS) {
    entree = { hist: [], derniere: maintenant };
    memoire.set(userId, entree);
  }
  entree.derniere = maintenant;

  let contenu = `${prenom} : ${message}`;
  if (quoted && quoted.quotedBody) {
    contenu = `[${prenom} répond à un message de ${quoted.quotedNom || 'quelqu\'un'} qui disait : "${quoted.quotedBody.slice(0, 300)}"]\n${prenom} : ${message}`;
  }
  const hist = entree.hist;
  hist.push({ role: 'user', content: contenu });
  while (hist.length > 8) hist.shift();
  plafonner(memoire, 500);

  const messages = [
    {
      role: 'system',
      content: `${systemePourGroupe(chat)}
Tu discutes avec ${prenom} (${profil.nom || 'membre du groupe'}).
Infos mémorisées sur lui : ${profil.infos.join(' | ') || 'aucune'}.
${quoted && quoted.quotedBody ? `Il te répond en citant ce message : "${quoted.quotedBody.slice(0, 300)}". Tiens-en compte.` : ''}
Ne reviens JAMAIS sur un sujet précédent si le message actuel n'a aucun rapport.`
    },
    ...hist
  ];

  const brut = await demanderIA(messages, { temperature: 0.85 });
  if (!brut) return repondreSecours(message, prenom);
  const reponse = brut.slice(0, 1000);
  hist.push({ role: 'assistant', content: reponse });
  return reponse;
}

async function repondreIA({ rep, chat, auteur, prenom, quoted }, question) {
  if (verrouIA.has(auteur)) return rep('⏳ Patiente, je suis encore en train de répondre à ton message précédent...');
  const maintenant = Date.now();
  if (maintenant - (dernierAppelIA.get(auteur) || 0) < 3000) return rep('Doucement ' + prenom + ' ⏳ attends 3 secondes.');
  verrouIA.add(auteur);
  dernierAppelIA.set(auteur, maintenant);
  try {
    try { await chat.sendStateTyping(); } catch (e) {}
    const cleMemoire = numDe(auteur) || auteur;
    const reponse = await parlerIA(cleMemoire, prenom, question, quoted, chat);
    rep(reponse);
  } catch (e) {
    console.log('Erreur IA :', e.message);
    rep('😅 Petit souci technique, réessaie dans un instant.');
  } finally {
    verrouIA.delete(auteur);
  }
}

const quizActifs = new Map(); const stickersEnvoyes = new Map(); const floodMap = new Map(); const tampons = new Map(); const dernierOrdre = new Map(); const enAttente = new Map();
async function moderer(msg, chat, auteur, body) {
  const supprimer = async () => { try { await msg.delete(); } catch (e) { console.log('Suppression impossible (bot pas admin ?) :', e.message); } };
  if (msg.type === 'sticker') { if (!data.antispam) return false; const cle = chat.id._serialized + '|' + auteur; const now = Date.now(); const liste = (stickersEnvoyes.get(cle) || []).filter((x) => now - x < 60000); liste.push(now); stickersEnvoyes.set(cle, liste); if (liste.length > 3) { await supprimer(); await chat.sendMessage(`🚫 ${texteMention(auteur, null, chat)} Plus de 3 stickers en 1 min !`, { mentions: [auteur] }); await ajouterAvertissement(auteur, chat, 'Spam stickers'); stickersEnvoyes.delete(cle); return true; } return false; }
  if (data.antiflood) { const cleF = chat.id._serialized + '|' + auteur; const maintenant = Date.now(); const rafale = (floodMap.get(cleF) || []).filter((x) => maintenant - x < 10000); rafale.push(maintenant); floodMap.set(cleF, rafale); plafonner(floodMap, 3000); if (rafale.length > 6) { await supprimer(); if (rafale.length === 7) { await chat.sendMessage(`🌊 ${texteMention(auteur, null, chat)} Doucement !`, { mentions: [auteur] }); await ajouterAvertissement(auteur, chat, 'Flood'); } return true; } }
  const t = norm(body); if (!t) return false;
  if (data.antilink && /(https?:\/\/|tiktok\.com|vt\.tiktok)/.test(t)) { await supprimer(); await ajouterAvertissement(auteur, chat, 'Lien interdit'); return true; }
  if (contientMot(t, data.motsInterdits)) { await supprimer(); await ajouterAvertissement(auteur, chat, 'Hors-sujet'); return true; }
  if (contientMot(t, INSULTES)) { await supprimer(); await ajouterAvertissement(auteur, chat, 'Insulte'); return true; }
  return false;
}

const COMMANDES = new Map(); function def(noms, opts, run) { for (const n of [].concat(noms)) COMMANDES.set(n, { ...opts, run }); }
const numeroVersId = (n) => normNum(n) + '@s.whatsapp.net';
def('menu', { pub: true }, async ({ rep, isAdmin }) => rep(menuText(isAdmin)));
def('reglement', { pub: true }, async ({ rep }) => rep(REGLEMENT));
def('ai', { pub: true }, async ({ rep, args, auteur, prenom, chat, quoted }) => { if (!args) return rep('Pose une question : !salut tu vas bien ?'); await repondreIA({ rep, chat, auteur, prenom, quoted }, args); });
def('blagues', { pub: true, fun: true }, async ({ rep }) => rep('🤣 ' + hasard(BLAGUES)));
def('dice', { pub: true, fun: true }, async ({ rep }) => { const n = Math.floor(Math.random() * 6) + 1; rep(`🎲 Tu as fait *${n}* ${n === 6 ? '🎉 JACKPOT !' : ''}`); });
def('dare', { pub: true, fun: true }, async ({ rep }) => rep('🎯 *DÉFI :*\n' + hasard(DEFIS)));
async function demarrerQuiz(rep, chat, q, secondes = 30) { const id = chat.id._serialized; const opts = [...q.opts].sort(() => Math.random() - 0.5); const lettre = 'ABCD'[opts.indexOf(q.a)]; let txt = `❓ *QUIZ*\n\n${q.q}\n\n`; opts.forEach((o, i) => (txt += `${'ABCD'[i]}. ${o}\n`)); txt += `\nRéponds avec *!rep A* — ${secondes}s ⏳`; const quiz = { lettre, reponse: q.a }; quizActifs.set(id, quiz); await rep(txt); setTimeout(() => { if (quizActifs.get(id) === quiz) { quizActifs.delete(id); chat.sendMessage(`⏰ Temps écoulé ! Réponse : *${lettre}. ${quiz.reponse}*`).catch(() => {}); } }, secondes * 1000); }
def('quiz', { pub: true, fun: true }, async ({ rep, chat }) => { if (quizActifs.has(chat.id._serialized)) return rep('Un quiz est déjà en cours !'); await demarrerQuiz(rep, chat, hasard(QUIZ)); });
def('rep', { pub: true }, async ({ rep, chat, args, prenom }) => { const quiz = quizActifs.get(chat.id._serialized); if (!quiz) return rep("Pas de quiz en cours. Tape !quiz."); const l = args.trim().toUpperCase().charAt(0); if (!l || !'ABCD'.includes(l)) return rep('Réponds avec !rep A, B, C ou D.'); if (l === quiz.lettre) { quizActifs.delete(chat.id._serialized); rep(`🎉 Bravo ${prenom} ! C'était *${quiz.lettre}. ${quiz.reponse}*`); } else rep(`❌ Raté ${prenom}, essaie encore !`); });
def('compatibilite', { groupe: true, pub: true, fun: true }, async ({ msg, chat, rep }) => { const m = msg.mentionedIds; if (m.length < 2) return rep('❌ Tague 2 VRAIES personnes en bleu.'); const s = Math.floor(Math.random() * 101); rep(`💘 *COMPATIBILITÉ*\n${texteMention(m[0], null, chat)} ❤️ ${texteMention(m[1], null, chat)}\n\n*${s}%* ${s > 80 ? "Faits l'un pour l'autre 😍" : s > 50 ? 'Il y a quelque chose 👀' : 'Juste amis 😅'}`, [m[0], m[1]]); });
def('stik', {}, async ({ msg, chat, rep }) => {
  try {
    const source = msg.hasMedia ? msg : msg.hasQuotedMsg ? await msg.getQuotedMessage() : null;
    if (!source || !source.hasMedia) return rep('Envoie ou cite une image avec !stik');
    if (!Sticker) return rep("❌ Sticker indisponible : ajoute le paquet wa-sticker-formatter (npm i wa-sticker-formatter).");
    const media = await source.downloadMedia();
    if (!media) return rep('❌ Impossible de télécharger le média.');
    const st = new Sticker(media, { pack: 'REATD-BOT', author: 'L1 REATD-U CI', type: 'full', quality: 60 });
    const buf = await st.toBuffer();
    await sock.sendMessage(chat.id._serialized, { sticker: buf });
  } catch (e) { console.log('Sticker erreur:', e.message); rep("❌ Impossible de créer le sticker."); }
});
def('def', {}, async ({ args, rep }) => { if (!args) return rep('Utilise : !def informatique'); try { const { status, data: d } = await getJSON(`https://fr.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(args)}`); if (status === 404 || !d?.extract) return rep(`Pas trouvé "${args}".`); rep(`📖 *${d.title}*\n\n${d.extract.slice(0, 800)}`); } catch (e) { rep('Réessaie plus tard.'); } });
def('tr', {}, async ({ args, rep }) => { const p = args.split(/\s+/); if (p.length < 2) return rep('Utilise : !tr anglais Bonjour'); const l = norm(p[0]); const code = LANGUES[l] || (/^[a-z]{2}(-[a-z]{2})?$/.test(l) ? l : null); if (!code) return rep(`Langue inconnue. Essaie : ${Object.keys(LANGUES).join(', ')}`); try { const { data: d } = await getJSON(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${code}&dt=t&q=${encodeURIComponent(p.slice(1).join(' '))}`); if (!d?.[0]) throw new Error('vide'); rep(`🌐 (${code}) :\n${d[0].map((x) => x[0]).join('')}`); } catch (e) { rep('Traduction impossible.'); } });
def('meteo', {}, async ({ args, rep }) => { if (!args) return rep('Utilise : !meteo Abidjan'); try { const { data: d } = await getJSON(`https://wttr.in/${encodeURIComponent(args)}?format=j1`); if (!d?.current_condition) return rep(`Ville "${args}" introuvable.`); const c = d.current_condition[0]; rep(`🌤️ *Météo ${args}*\n🌡️ ${c.temp_C}°C\n💧 Humidité ${c.humidity}%\n☁️ ${c.weatherDesc[0].value}`); } catch (e) { rep('Météo indisponible.'); } });
def('avertissements', { groupe: true, pub: true }, async ({ chat, auteur, rep }) => {
  const chatId = chat.id._serialized;
  const num = numDe(auteur);
  let total = 0;
  for (const [cle, val] of Object.entries(data.avertissements)) {
    const [cid, uid] = cle.split('|');
    if (cid === chatId && memeId(uid, num)) total = Math.max(total, val);
  }
  rep(`Tu as ${total}/3 avertissements.`);
});
def('groupinfo', { groupe: true }, async ({ chat, rep }) => { const admins = chat.participants.filter((p) => p.isAdmin); rep(`📊 *INFOS*\nNom : ${chat.name}\nMembres : ${chat.participants.length}\nAdmins : ${admins.map((p) => nomMembre(p.id._serialized, null, chat)).join(', ')}`, admins.map((p) => p.id._serialized)); });
def('testadmin', { groupe: true, pub: true }, async ({ chat, numero, auteur, isAdmin, rep }) => { const p = chat.participants.find((x) => numDe(x.id._serialized) === numero || x.id._serialized === auteur); rep(`🔍 *TEST ADMIN*\nGroupe : ${chat.name}\nNuméro : ${numero}\nLID : ${numDe(auteur)}\n${p ? `Trouvé : ${p.id._serialized} | admin = ${p.isAdmin}` : 'PAS TROUVÉ'}\nSuper-admin = ${estSuper(numero, auteur)}\nRésultat : isAdmin = ${isAdmin}\nGroq = ${GROQ_KEY ? 'ON ✅' : 'OFF ❌'}\nMistral = ${MISTRAL_KEY ? 'ON ✅' : 'OFF ❌'}\nCréateur = ${CREATEUR}`); });
const ADM = { admin: true, groupe: true };
def('tagall', ADM, async ({ chat, args }) => { const mentions = chat.participants.map((p) => p.id._serialized); await chat.sendMessage(`📢 *ANNONCE*\n${args || 'À tous :'}`, { mentions }); });
def('kick', ADM, async ({ msg, chat, args, rep, numero }) => { const num = args ? normNum(args) : ''; let cible = msg.mentionedIds[0] || (num ? num + '@s.whatsapp.net' : null); if (!cible) return rep('Utilise : !kick @membre'); cible = resoudreCible(chat, cible); if (botJid && memeId(cible, botJid)) return rep("Je ne peux pas m'expulser 😅"); if (estAdmin(chat, numDe(cible), cible)) return rep('❌ On ne peut pas expulser un admin'); try { await chat.removeParticipants([cible]); logAction('kick', chat, numero, cible, ''); await chat.sendMessage(`👢 ${texteMention(cible, null, chat)} expulsé.`, { mentions: [cible] }); } catch (e) { console.log('Erreur kick :', e.message); rep('❌ Impossible (je dois être admin).'); } });
def('add', ADM, async ({ chat, args, rep }) => { const num = normNum(args); if (!num) return rep('Utilise : !add 0702039307'); try { await chat.addParticipants([num + '@s.whatsapp.net']); rep('➕ Ajouté !'); } catch (e) { rep("❌ Impossible de l'ajouter."); } });
for (const nom of ['promote', 'demote']) { def(nom, ADM, async ({ msg, chat, rep }) => { let cible = msg.mentionedIds[0]; if (!cible) return rep(`Utilise : !${nom} @membre`); cible = resoudreCible(chat, cible); try { if (nom === 'promote') await chat.promoteParticipants([cible]); else await chat.demoteParticipants([cible]); cacheMeta.clear(); groupesCache.t = 0; rep('✅ Fait !'); } catch (e) { rep('❌ Erreur, je dois être admin'); } }); }
def('warn', ADM, async ({ msg, chat, args, rep, numero }) => {
  let cible = msg.mentionedIds[0] || (args ? normNum(args) + '@s.whatsapp.net' : null);
  if (!cible) return rep('Utilise : !warn @membre (ou !warn 0707000000)');
  cible = resoudreCible(chat, cible);
  await ajouterAvertissement(cible, chat, 'Avertissement admin', numero);
});
def('resetwarn', ADM, async ({ msg, chat, args, rep }) => {
  let cible = msg.mentionedIds[0] || (args ? normNum(args) + '@s.whatsapp.net' : null);
  if (!cible) return rep('Utilise : !resetwarn @membre (ou !resetwarn 0707000000)');
  cible = resoudreCible(chat, cible);
  const chatId = chat.id._serialized;
  const numCible = numDe(cible);
  let supprime = 0;
  for (const cle of Object.keys(data.avertissements)) {
    const [cid, uid] = cle.split('|');
    if (cid !== chatId) continue;
    if (memeId(uid, numCible) || memeId(uid, cible)) { delete data.avertissements[cle]; supprime++; }
  }
  if (supprime === 0) {
    for (const cle of Object.keys(data.avertissements)) {
      const [cid, uid] = cle.split('|');
      if (cid === chatId && (String(uid).includes(numCible) || String(uid).includes(numDe(cible)))) { delete data.avertissements[cle]; supprime++; }
    }
  }
  sauver();
  const nomAffiche = texteMention(cible, null, chat);
  if (supprime === 0) return rep(`${nomAffiche} n'avait aucun avertissement.`, [cible]);
  rep(`✅ Warns de ${nomAffiche} réinitialisés (${supprime} entrée${supprime > 1 ? 's' : ''} supprimée${supprime > 1 ? 's' : ''}).`, [cible]);
});
def('warnlist', ADM, async ({ chat, rep }) => {
  const chatId = chat.id._serialized;
  let txt = '📋 *WARNLIST*\n\n';
  const mentions = [];
  for (const [k, v] of Object.entries(data.avertissements)) {
    const [cid, uid] = k.split('|');
    if (cid !== chatId) continue;
    txt += `${texteMention(uid, null, chat)} : ${v}/3\n`;
    mentions.push(jidDe(uid));
  }
  if (!mentions.length) txt += 'Aucun avertissement.';
  rep(txt, mentions);
});
def('addadmin', ADM, async ({ msg, rep, numero, auteur }) => { if (!estSuper(numero, auteur)) return rep('❌ Seuls les super-admins peuvent utiliser cette commande.'); const cible = msg.mentionedIds[0]; if (!cible) return rep('Utilise : !addadmin @personne'); const id = numDe(cible); if (!data.adminsLids) data.adminsLids = []; if (data.adminsLids.some((x) => memeId(x, id)) || [...ADMIN_LIDS].some((x) => memeId(x, id))) return rep(`${texteMention(cible)} est déjà admin.`, [cible]); data.adminsLids.push(id); sauver(); rep(`✅ ${texteMention(cible)} est maintenant admin du bot !`, [cible]); });
def('deladmin', ADM, async ({ msg, rep, numero, auteur }) => { if (!estSuper(numero, auteur)) return rep('❌ Seuls les super-admins.'); const cible = msg.mentionedIds[0]; if (!cible) return rep('Utilise : !deladmin @personne'); const id = numDe(cible); const avant = (data.adminsLids || []).length; data.adminsLids = (data.adminsLids || []).filter((x) => !memeId(x, id)); if (data.adminsLids.length === avant) return rep(`${texteMention(cible)} n'est pas admin.`, [cible]); sauver(); rep(`❌ ${texteMention(cible)} n'est plus admin.`, [cible]); });
def('adminlist', ADM, async ({ rep }) => {
  const tous = [...new Set([...(data.adminsLids || []), ...ADMIN_LIDS])];
  if (!tous.length) return rep('Aucun admin ajouté.');
  let txt = `👑 *ADMINS DU BOT (${tous.length})*\n\n`;
  const mentions = [];
  for (const lid of tous) {
    txt += `• ${texteMention(lid)}\n`;
    mentions.push(jidDe(lid));
  }
  rep(txt, mentions);
});
function basculer(nom, cle, libelle) { def(nom, ADM, async ({ args, rep }) => { const a = args.toLowerCase().trim(); if (a !== 'on' && a !== 'off') return rep(`Utilise : !${nom} on ou off`); data[cle] = a === 'on'; sauver(); rep(`${libelle} ${data[cle] ? 'ON ✅' : 'OFF ❌'}`); }); }
basculer('antilink', 'antilink', '🔗 Anti-lien'); basculer('antispam', 'antispam', '⚡ Anti-spam'); basculer('welcome', 'welcome', '👋 Bienvenue'); basculer('fun', 'fun', '🎭 Fun'); basculer('antiflood', 'antiflood', '🌊 Anti-flood');
function parseDuree(args) { const t = norm(String(args || '').replace(/@\S+/g, '')); if (/(toujours|definitiv|indefini)/.test(t)) return 365 * 24 * 3600 * 1000; const m = t.match(/(\d+)\s*(min|m|h|j|d)\b/); if (!m) return 3600 * 1000; const ms = m[2] === 'h' ? 3600e3 : (m[2] === 'j' || m[2] === 'd') ? 86400e3 : 60e3; return Math.min(+m[1] * ms, 30 * 86400e3); }
const fmtDate = (ms) => new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Abidjan' }).format(new Date(ms));

async function fermerGroupe({ chat, args, rep, numero }) {
  const m = norm(args).match(/(\d+)\s*(min|m|h|j|d)\b/);
  try {
    await chat.setMessagesAdminsOnly(true);
    if (!m) {
      data.fermes[chat.id._serialized] = true;
      sauver();
      return rep('🔒 Fermé (jusqu\'à !ouvrir)');
    }
    const ms = parseDuree(args);
    data.reouvertures[chat.id._serialized] = Date.now() + ms;
    sauver();
    logAction('fermeture', chat, numero, '', `${Math.round(ms / 60000)} min`);
    const heure = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Abidjan' }).format(new Date(Date.now() + ms));
    await chat.sendMessage(`🔒 *GROUPE FERMÉ* pour ${Math.round(ms / 60000)} min.\nRéouverture à ${heure}.`);
  } catch (e) { rep('❌ Je dois être admin.'); }
}

// [v18.1] !ouvrir pendant la nuit reste ouvert jusqu'à 6h
async function ouvrirGroupe({ chat, rep }) {
  try {
    await chat.setMessagesAdminsOnly(false);
    delete data.reouvertures[chat.id._serialized];
    delete data.fermes[chat.id._serialized];
    const heure = heureAbidjan();
    const nuit = heure >= 22 || heure < 6;
    if (nuit) {
      const demain = new Date();
      demain.setUTCHours(6, 0, 0, 0);
      if (heure >= 22) demain.setUTCDate(demain.getUTCDate() + 1);
      data.ouverturesManuelles[chat.id._serialized] = demain.getTime();
    }
    sauver();
    rep('🔓 Ouvert (le bot ne refermera pas automatiquement cette nuit).');
  } catch (e) { rep('❌ Je dois être admin.'); }
}
def('fermer', ADM, fermerGroupe); def('ouvrir', ADM, ouvrirGroupe);
def('motlist', ADM, async ({ rep }) => rep(`🚫 *MOTS INTERDITS*\n\n${data.motsInterdits.map((m) => `• ${m}`).join('\n')}`));
def('addmot', ADM, async ({ args, rep }) => { const mot = args.toLowerCase().trim(); if (!mot) return rep('Utilise : !addmot paris'); if (data.motsInterdits.includes(mot)) return rep('Déjà interdit.'); data.motsInterdits.push(mot); sauver(); rep(`✅ Mot ajouté : "${mot}"`); });
def('delmot', ADM, async ({ args, rep }) => { const mot = args.toLowerCase().trim(); if (!data.motsInterdits.includes(mot)) return rep('Pas dans la liste.'); data.motsInterdits = data.motsInterdits.filter((m) => m !== mot); sauver(); rep(`✅ Mot enlevé : "${mot}"`); });
function parseQuand(args) { let t = (args || '').trim(); const now = new Date(); let y = now.getUTCFullYear(), mo = now.getUTCMonth(), d = now.getUTCDate(); let aDate = false, aHeure = false, anneeAuto = false, h = 8, mi = 0; const md = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s*/); if (md) { d = +md[1]; mo = +md[2] - 1; if (md[3]) { y = +md[3]; if (y < 100) y += 2000; } else anneeAuto = true; t = t.slice(md[0].length); aDate = true; } else if (/^demain\b/i.test(t)) { const dem = new Date(Date.UTC(y, mo, d + 1)); y = dem.getUTCFullYear(); mo = dem.getUTCMonth(); d = dem.getUTCDate(); t = t.replace(/^demain\s*/i, ''); aDate = true; } const mh = t.match(/^(\d{1,2})\s*(?:h|:)\s*(\d{2})?\s*/i); if (mh) { h = +mh[1]; mi = mh[2] ? +mh[2] : 0; t = t.slice(mh[0].length); aHeure = true; } if (!aDate && !aHeure) return null; if (h > 23 || mi > 59 || d < 1 || d > 31 || mo < 0 || mo > 11) return null; let quand = Date.UTC(y, mo, d, h, mi); if (!aDate && quand <= Date.now()) quand += 24 * 3600 * 1000; if (anneeAuto && quand <= Date.now()) quand = Date.UTC(y + 1, mo, d, h, mi); if (aDate && quand <= Date.now()) quand += 24 * 3600 * 1000; return { quand, texte: t.trim() }; }
async function verifierRappels() { const now = Date.now(); let change = false; for (const r of [...data.rappels]) { try { if (r.type === 'echeance' && !r.prevenu && now >= r.quand - 24 * 3600 * 1000 && now < r.quand) { r.prevenu = true; change = true; const chat = adaptChat(r.chatId, await getGroupMetadata(r.chatId)); await chat.sendMessage(`⏰ *Bientôt*\n${r.texte}\n🗓️ ${fmtDate(r.quand)}`); } if (now >= r.quand) { data.rappels = data.rappels.filter((x) => x.id !== r.id); change = true; if (now - r.quand < 6 * 3600 * 1000) { const chat = adaptChat(r.chatId, await getGroupMetadata(r.chatId)); await chat.sendMessage(`📣 *${r.type === 'echeance' ? "C'est maintenant" : 'Rappel'}*\n${r.texte}`); } } } catch (e) { console.log('Rappel impossible :', e.message); } } for (const [id, t] of Object.entries(data.reouvertures)) { if (now < t) continue; delete data.reouvertures[id]; change = true; try { const h = heureAbidjan(); if (h >= 22 || h < 6) continue; const chat = adaptChat(id, await getGroupMetadata(id)); await chat.setMessagesAdminsOnly(false); await chat.sendMessage('🔓 *GROUPE ROUVERT* 🔓'); } catch (e) {} } if (change) sauver(); }
setInterval(() => { if (botPret) verifierRappels().catch(() => {}); }, 30 * 1000);
def('rappel', ADM, async ({ chat, args, rep }) => { const p = parseQuand(args); if (!p || !p.texte) return rep('Utilise : !rappel 18h Devoir'); if (p.quand <= Date.now()) return rep('Date passée 😅'); data.compteur += 1; data.rappels.push({ id: data.compteur, chatId: chat.id._serialized, quand: p.quand, texte: p.texte, type: 'rappel', prevenu: true }); sauver(); rep(`✅ Rappel pour ${fmtDate(p.quand)} :\n${p.texte}`); });
def('agenda', ADM, async ({ chat, args, rep }) => { const id = chat.id._serialized; const liste = () => data.rappels.filter((r) => r.chatId === id).sort((a, b) => a.quand - b.quand); const premier = args.split(/\s+/)[0] || ''; const reste = args.slice(premier.length).trim(); const sub = norm(premier); if (sub === 'ajouter') { const p = parseQuand(reste); if (!p || !p.texte) return rep("Utilise : !agenda ajouter 20/12 14h Examen"); if (p.quand <= Date.now()) return rep('Date passée 😅'); data.compteur += 1; data.rappels.push({ id: data.compteur, chatId: id, quand: p.quand, texte: p.texte, type: 'echeance', prevenu: p.quand - Date.now() < 24 * 3600 * 1000 }); sauver(); return rep(`✅ Ajouté : ${fmtDate(p.quand)}\n${p.texte}`); } if (sub === 'supprimer' || sub === 'retirer') { const item = liste()[parseInt(reste, 10) - 1]; if (!item) return rep('Utilise : !agenda supprimer <n>'); data.rappels = data.rappels.filter((x) => x.id !== item.id); sauver(); return rep(`🗑️ Supprimé : ${item.texte}`); } const l = liste(); if (!l.length) return rep("📅 Rien de prévu.\nAjoute avec !agenda ajouter 20/12 14h Examen."); rep('📅 *AGENDA*\n\n' + l.map((r, i) => `${i + 1}. ${r.type === 'echeance' ? '📌' : '🔔'} ${fmtDate(r.quand)} — ${r.texte}`).join('\n')); });
function choisirExtraits(notes, question, max) { const mots = norm(question).split(/[^a-z0-9]+/).filter((w) => w.length > 3); const paras = notes.flatMap((n) => String(n).split(/\n+/)).map((x) => x.trim()).filter(Boolean); const scores = paras.map((p, i) => ({ p, i, s: mots.length ? mots.filter((w) => norm(p).includes(w)).length : Math.random() })); scores.sort((a, b) => b.s - a.s || a.i - b.i); let total = 0; const pris = []; for (const x of scores) { if (total + x.p.length > max) continue; pris.push(x); total += x.p.length; } if (!pris.length && paras.length) return paras[0].slice(0, max); return pris.sort((a, b) => a.i - b.i).map((x) => x.p).join('\n'); }
def('faq', ADM, async ({ chat, args, rep }) => { const id = chat.id._serialized; if (!data.faq[id]) data.faq[id] = []; const liste = data.faq[id]; const premier = args.split(/\s+/)[0] || ''; const reste = args.slice(premier.length).trim(); const sub = norm(premier); if (sub === 'ajouter') { if (!reste) return rep('Utilise : !faq ajouter Les cours commencent à 8h'); liste.push(reste.slice(0, 1500)); sauver(); return rep(`✅ Info ajoutée (${liste.length} au total).`); } if (sub === 'liste') { if (!liste.length) return rep('Aucune info.'); return rep('📖 *FAQ*\n\n' + liste.map((x, i) => `${i + 1}. ${x}`).join('\n')); } if (sub === 'supprimer') { const n = parseInt(reste, 10); if (!liste[n - 1]) return rep('Utilise : !faq supprimer <n>'); const [x] = liste.splice(n - 1, 1); sauver(); return rep(`🗑️ Supprimé : ${x}`); } if (!args) return rep('Utilise : !faq ta question'); if (!liste.length) return rep('Aucune info. Ajoute avec !faq ajouter'); const extraits = choisirExtraits(liste, args, 6000); const messages = [{ role: 'system', content: `Réponds en français, court, UNIQUEMENT à partir de ces infos. Si pas dedans, réponds exactement : "Ce n'est pas dans les infos enregistrées, demande à un admin."\n\nINFOS:\n${extraits}` }, { role: 'user', content: args }]; try { await chat.sendStateTyping(); } catch (e) {} const r = await demanderIA(messages, { temperature: 0.1, secours: false }); rep(r || "IA indisponible."); });
def('cours', ADM, async ({ args, rep, chat }) => { const a = args.trim(); const mAj = a.match(/^ajouter\s+(\S+)\s+([\s\S]+)$/i); if (mAj) { const mat = norm(mAj[1]).replace(/[^a-z0-9-]/g, ''); if (!mat || ['liste', 'ajouter', 'supprimer'].includes(mat)) return rep('Nom de matière invalide.'); if (!data.cours[mat]) data.cours[mat] = []; data.cours[mat].push(mAj[2].trim().slice(0, 20000)); sauver(); return rep(`✅ Notes ajoutées à *${mat}* (${data.cours[mat].length} bloc(s)).`); } if (/^liste$/i.test(a)) { const mats = Object.keys(data.cours); if (!mats.length) return rep('Aucun cours.'); return rep('📚 *COURS*\n\n' + mats.map((m) => `• ${m} (${data.cours[m].length} bloc(s))`).join('\n')); } const mSup = a.match(/^supprimer\s+(\S+)/i); if (mSup) { const mat = norm(mSup[1]); if (!data.cours[mat]) return rep('Matière introuvable.'); delete data.cours[mat]; sauver(); return rep(`🗑️ Notes de *${mat}* supprimées.`); } const mQ = a.match(/^(\S+)\s+([\s\S]+)$/); if (!mQ) return rep('Utilise : !cours maths ta question'); const mat = norm(mQ[1]); if (!data.cours[mat]) return rep(`Matière inconnue : ${Object.keys(data.cours).join(', ') || 'aucune'}`); const extraits = choisirExtraits(data.cours[mat], mQ[2], 7000); const messages = [{ role: 'system', content: `Réponds UNIQUEMENT à partir des NOTES ci-dessous, sans ajouter ton savoir. Si pas dedans, réponds exactement : "Ce n'est pas dans les cours enregistrés, demande à un admin."\n\nNOTES (${mat}):\n${extraits}` }, { role: 'user', content: mQ[2] }]; try { await chat.sendStateTyping(); } catch (e) {} const r = await demanderIA(messages, { temperature: 0.1, secours: false }); if (!r) return rep("IA indisponible."); rep(r.includes("Ce n'est pas dans les cours") ? r : `${r}\n\n📚 D'après les notes (${mat}).`); });
def('quizcours', ADM, async ({ chat, args, rep }) => { const mat = norm(args.trim().split(/\s+/)[0] || ''); const notes = data.cours[mat]; if (!mat || !notes?.length) return rep(`Utilise : !quizcours maths\nMatières : ${Object.keys(data.cours).join(', ') || 'aucune'}`); if (quizActifs.has(chat.id._serialized)) return rep('Un quiz est déjà en cours !'); const extraits = choisirExtraits(notes, '', 5000); const consigne = `À partir UNIQUEMENT de ces notes, écris UNE question QCM (4 propositions). Réponds UNIQUEMENT par JSON : {"q":"...","opts":["...","...","...","..."],"a":0}\n\nNOTES:\n${extraits}`; const brut = await demanderIA([{ role: 'user', content: consigne }], { temperature: 0.4, secours: false }); let q = null; try { const j = JSON.parse((brut || '').match(/\{[\s\S]*\}/)[0]); if (typeof j.q === 'string' && Array.isArray(j.opts) && j.opts.length === 4 && Number.isInteger(j.a) && j.a >= 0 && j.a < 4) q = { q: j.q, opts: j.opts.map(String), a: String(j.opts[j.a]) }; } catch (e) {} if (!q) return rep("Je n'ai pas réussi, réessaie."); await demarrerQuiz(rep, chat, q, 60); });
function noterPourResume(chat, prenom, texte) { const id = chat.id._serialized; const l = tampons.get(id) || []; l.push({ prenom, texte: texte.slice(0, 500) }); while (l.length > 200) l.shift(); tampons.set(id, l); plafonner(tampons, 50); }
def('resume', ADM, async ({ chat, args, rep }) => { const l = tampons.get(chat.id._serialized) || []; if (l.length < 5) return rep("Pas assez de messages en mémoire."); const n = Math.min(Math.max(parseInt(args, 10) || 80, 10), 200); const extrait = l.slice(-n).map((x) => `${x.prenom} : ${x.texte}`).join('\n').slice(-9000); const messages = [{ role: 'system', content: "Résume en français, 4 à 7 puces courtes. Ne mentionne que ce qui figure dans les messages. N'invente rien." }, { role: 'user', content: extrait }]; try { await chat.sendStateTyping(); } catch (e) {} const r = await demanderIA(messages, { temperature: 0.3, secours: false }); rep(r ? `📝 *Résumé*\n\n${r}` : "IA indisponible."); });
function estMute(chatId, userId) { const num = numDe(userId); for (const k of Object.keys(data.mutes)) { const [cid, uid] = k.split('|'); if (cid === chatId && memeId(uid, num)) { if (data.mutes[k] <= Date.now()) { delete data.mutes[k]; sauver(); return false; } return true; } } return false; }
async function muter({ msg, chat, args, rep, numero }) { let cible = msg.mentionedIds[0]; if (!cible) return rep('Utilise : !mute @membre 1h'); cible = resoudreCible(chat, cible); if (estAdmin(chat, numDe(cible), cible)) return rep('❌ On ne peut pas rendre muet un admin'); const ms = parseDuree(args); data.mutes[chat.id._serialized + '|' + numDe(cible)] = Date.now() + ms; sauver(); logAction('mute', chat, numero, cible, ''); rep(`🔇 ${texteMention(cible, null, chat)} est muet jusqu'au ${fmtDate(Date.now() + ms)}.`, [cible]); }
async function demuter({ msg, chat, rep, numero }) { let cible = msg.mentionedIds[0]; if (!cible) return rep('Utilise : !unmute @membre'); cible = resoudreCible(chat, cible); const chatId = chat.id._serialized; const numCible = numDe(cible); let trouve = false; for (const k of Object.keys(data.mutes)) { const [cid, uid] = k.split('|'); if (cid === chatId && memeId(uid, numCible)) { delete data.mutes[k]; trouve = true; } } sauver(); if (!trouve) return rep(`${texteMention(cible, null, chat)} n'est pas muet.`, [cible]); logAction('unmute', chat, numero, cible, ''); rep(`🔊 ${texteMention(cible, null, chat)} peut de nouveau écrire.`, [cible]); }
def('mute', ADM, muter); def('unmute', ADM, demuter);
def('ban', ADM, async ({ msg, chat, args, rep, numero }) => { const cle = chat.id._serialized; const num = args ? normNum(args) : ''; let cible = msg.mentionedIds[0] || (num ? num + '@s.whatsapp.net' : null); if (!cible) return rep('Utilise : !ban @membre'); cible = resoudreCible(chat, cible); if (botJid && memeId(cible, botJid)) return rep('Je ne peux pas me bannir 😅'); if (estAdmin(chat, numDe(cible), cible)) return rep('❌ On ne peut pas bannir un admin'); const numCible = normNum(numDe(cible)); const liste = data.bannis[cle] || []; if (!liste.some((x) => memeId(x, numCible))) liste.push(numCible); data.bannis[cle] = liste; sauver(); logAction('ban', chat, numero, cible, ''); try { await chat.removeParticipants([cible]); } catch (e) {} await chat.sendMessage(`🚫 ${texteMention(cible, null, chat)} est banni.`, { mentions: [cible] }); });
def('unban', ADM, async ({ msg, chat, args, rep, numero }) => { const num = msg.mentionedIds[0] ? numDe(msg.mentionedIds[0]) : numDe(normNum(args)); if (!num) return rep('Utilise : !unban 0707000000'); const cle = chat.id._serialized; const liste = data.bannis[cle] || []; const avant = liste.length; data.bannis[cle] = liste.filter((x) => !memeId(x, num)); if (data.bannis[cle].length === avant) return rep("Pas dans la liste."); logAction('unban', chat, numero, num, ''); sauver(); rep(`✅ ${num} n'est plus banni.`); });
def('banlist', ADM, async ({ chat, rep }) => { const l = data.bannis[chat.id._serialized] || []; rep(l.length ? '🚫 *BANNIS*\n\n' + l.map((x) => `• ${texteMention(x, null, chat)}`).join('\n') : 'Aucun banni.'); });
def('logs', ADM, async ({ chat, args, rep }) => { const n = Math.min(Math.max(parseInt(args, 10) || 15, 1), 30); const l = data.logs.filter((x) => x.chat === chat.id._serialized).slice(-n); if (!l.length) return rep('Aucune action.'); rep('📒 *JOURNAL*\n\n' + l.map((x) => `• ${fmtDate(x.t)} — ${x.type} : ${x.cible ? texteMention(x.cible, null, chat) : '-'}${x.raison ? ' (' + x.raison + ')' : ''} — par ${x.par && x.par !== 'auto' ? texteMention(x.par, null, chat) : 'auto'}`).join('\n')); });
async function appliquerOrdres(msg, chat, auteur, body, isAdmin) { const liste = data.ordres[chat.id._serialized] || []; if (!liste.length) return false; const t = norm(body); for (const o of liste) { if (!contientMot(t, [o.mot])) continue; if (o.type === 'interdire') { if (isAdmin) continue; try { await msg.delete(); } catch (e) {} if (o.action === 'avertir') await ajouterAvertissement(auteur, chat, 'Message interdit'); return true; } if (o.type === 'repondre') { const k = chat.id._serialized + '|' + o.id; if (Date.now() - (dernierOrdre.get(k) || 0) < 60000) continue; dernierOrdre.set(k, Date.now()); plafonner(dernierOrdre, 500); await msg.reply(String(o.reponse).startsWith('!') ? '👉 ' + o.reponse : o.reponse); } } return false; }
def('ordre', ADM, async (ctx) => {
  const { chat, args, rep } = ctx; const id = chat.id._serialized; if (!data.ordres[id]) data.ordres[id] = []; const liste = data.ordres[id];
  const a = args.replace(/[“”«»]/g, '"').trim(); const premier = a.split(/\s+/)[0] || ''; const reste = a.slice(premier.length).trim(); const sub = norm(premier);
  if (sub === 'repondre') { const m = reste.match(/^"([^"]+)"\s+"([^"]+)"$/); if (!m) return rep('Utilise : !ordre repondre "mot" "réponse"'); data.compteur += 1; liste.push({ id: data.compteur, type: 'repondre', mot: m[1], reponse: m[2] }); sauver(); return rep(`✅ Ordre ajouté : quand quelqu'un écrit "${m[1]}", je réponds.`); }
  if (sub === 'interdire') { const m = reste.match(/^"?([^"]+?)"?(?:\s+(avertir|supprimer))?$/i); if (!m || !m[1].trim()) return rep('Utilise : !ordre interdire "mot" supprimer'); data.compteur += 1; liste.push({ id: data.compteur, type: 'interdire', mot: m[1].trim(), action: (m[2] || 'avertir').toLowerCase() }); sauver(); return rep(`✅ Ordre ajouté : "${m[1].trim()}" interdit.`); }
  if (sub === 'ignorer') { const cible = ctx.msg.mentionedIds[0]; if (!cible) return rep('Utilise : !ordre ignorer @membre'); if (estAdmin(chat, numDe(cible), cible)) return rep('❌ On ne peut pas ignorer un admin'); data.ignores[id + '|' + numDe(cible)] = true; sauver(); logAction('ignorer', chat, ctx.numero, cible, ''); return rep(`🙉 Je n'écouterai plus ${texteMention(cible, null, chat)}. Pour annuler : !ordre ecouter @membre`, [cible]); }
  if (sub === 'ecouter') { const cible = ctx.msg.mentionedIds[0]; if (!cible) return rep('Utilise : !ordre ecouter @membre'); for (const k of Object.keys(data.ignores)) { const [cid, uid] = k.split('|'); if (cid === id && memeId(uid, numDe(cible))) delete data.ignores[k]; } sauver(); logAction('ecouter', chat, ctx.numero, cible, ''); return rep(`👂 Je réponds de nouveau à ${texteMention(cible, null, chat)}.`, [cible]); }
  if (sub === 'fermer') return fermerGroupe({ ...ctx, args: reste });
  if (sub === 'ouvrir') return ouvrirGroupe(ctx);
  if (sub === 'silence') return muter({ ...ctx, args: reste });
  if (sub === 'libre') return demuter(ctx);
  if (sub === 'supprimer') { const n = parseInt(reste, 10); if (!liste[n - 1]) return rep('Utilise : !ordre supprimer <n>'); liste.splice(n - 1, 1); sauver(); return rep('🗑️ Ordre supprimé.'); }
  if (a) return ordreLibre(ctx, a);
  rep('Utilise :\n!ordre repondre "mot" "réponse"\n!ordre interdire "mot" supprimer|avertir\n!ordre silence @membre 2h\n!ordre libre @membre\n!ordre ignorer @membre\n!ordre ecouter @membre\n!ordre fermer 10m | !ordre ouvrir\n!ordre supprimer <n>\n!ordres — voir la liste\nOu écris : !ordre ferme le groupe 10 minutes');
});
def('ordres', ADM, async ({ chat, rep }) => { const l = data.ordres[chat.id._serialized] || []; if (!l.length) return rep('Aucun ordre.'); rep('📜 *ORDRES*\n\n' + l.map((o, i) => o.type === 'repondre' ? `${i + 1}. 🗨️ "${o.mot}" → "${o.reponse}"` : `${i + 1}. 🚫 "${o.mot}" → ${o.action}`).join('\n')); });
const DUREE_OK = /^\d{1,3}\s*(m|min|h|j|d)$/i; const nettoyer = (x, n) => String(x || '').replace(/["“”«»\n\r]+/g, ' ').trim().slice(0, n);
async function ordreLibre(ctx, texte) {
  const { chat, rep, numero, msg } = ctx; if (!GROQ_KEY && !MISTRAL_KEY) return rep("IA indisponible. Utilise les commandes précises.");
  const cible = (msg.mentionedIds || [])[0] || null;
  const consigne = `Transforme un ordre admin en JSON. Réponds UNIQUEMENT par JSON. Actions: {"action":"silence","duree":"10m"} | {"action":"libre"} | {"action":"ignorer"} | {"action":"ecouter"} | {"action":"fermer","duree":"10m"} | {"action":"ouvrir"} | {"action":"interdire","mot":"...","mode":"supprimer"} | {"action":"repondre","mot":"...","reponse":"..."} | {"action":"rappel","quand":"18h","texte":"..."} | Sinon {"action":"inconnu"}. Ne mets jamais le nom du membre dans le JSON.`;
  try { await chat.sendStateTyping(); } catch (e) {}
  const brut = await demanderIA([{ role: 'system', content: consigne }, { role: 'user', content: texte.replace(/@\d+/g, '@membre').slice(0, 600) }], { temperature: 0, secours: false });
  let o = null; try { o = JSON.parse((brut || '').match(/\{[\s\S]*\}/)[0]); } catch (e) {}
  if (!o || !o.action || o.action === 'inconnu') return rep("Je n'ai pas compris 😅 Reformule ou utilise une commande précise.");
  if (['silence', 'libre', 'ignorer', 'ecouter'].includes(o.action) && !cible) return rep("Tague la personne en bleu et réécris l'ordre.");
  const nom = cible ? `${nomMembre(cible, null, chat)}` : ''; const duree = o.duree ? String(o.duree).trim() : ''; let cmd, cargs = '', resume;
  switch (o.action) {
    case 'silence': if (duree && !DUREE_OK.test(duree) && !/^toujours$/i.test(duree)) return rep("Durée incomprise. Ex: 10m, 2h, 1j."); cmd = 'mute'; cargs = duree; resume = `🔇 Rendre muet ${nom} ${duree ? 'pendant ' + duree : 'pendant 1h'}`; break;
    case 'libre': cmd = 'unmute'; resume = `🔊 Rendre la parole à ${nom}`; break;
    case 'ignorer': cmd = 'ordre'; cargs = 'ignorer'; resume = `🙉 Ne plus répondre à ${nom}`; break;
    case 'ecouter': cmd = 'ordre'; cargs = 'ecouter'; resume = `👂 Répondre de nouveau à ${nom}`; break;
    case 'fermer': if (duree && !DUREE_OK.test(duree)) return rep("Durée incomprise."); cmd = 'fermer'; cargs = duree; resume = duree ? `🔒 Fermer ${duree}` : "🔒 Fermer jusqu'à !ouvrir"; break;
    case 'ouvrir': cmd = 'ouvrir'; resume = '🔓 Rouvrir'; break;
    case 'interdire': { const mot = nettoyer(o.mot, 60); if (!mot) return rep("Mot incompris."); const mode = o.mode === 'supprimer' ? 'supprimer' : 'avertir'; cmd = 'ordre'; cargs = `interdire "${mot}" ${mode}`; resume = `🚫 Interdire « ${mot} » (${mode})`; break; }
    case 'repondre': { const mot = nettoyer(o.mot, 60), reponse = nettoyer(o.reponse, 300); if (!mot || !reponse) return rep("Mot ou réponse incompris."); cmd = 'ordre'; cargs = `repondre "${mot}" "${reponse}"`; resume = `🗨️ Quand « ${mot} », répondre « ${reponse} »`; break; }
    case 'rappel': { const quand = nettoyer(o.quand, 30), t = nettoyer(o.texte, 300); const p = parseQuand(`${quand} ${t}`); if (!p || !p.texte || p.quand <= Date.now()) return rep("Date incomprise."); cmd = 'rappel'; cargs = `${quand} ${t}`; resume = `🔔 Annonce le ${fmtDate(p.quand)} : « ${p.texte} »`; break; }
    default: return rep("Je n'ai pas compris 😅");
  }
  enAttente.set(chat.id._serialized + '|' + numero, { cmd, args: cargs, cible, expire: Date.now() + 120000 }); plafonner(enAttente, 200);
  rep(`🧠 J'ai compris :\n${resume}\n\nTape *!oui* pour confirmer ou *!non* pour annuler (2 min).`, cible ? [cible] : undefined);
}
def('oui', ADM, async (ctx) => { const k = ctx.chat.id._serialized + '|' + ctx.numero; const p = enAttente.get(k); enAttente.delete(k); if (!p || p.expire < Date.now()) return ctx.rep('Rien à confirmer.'); try { await COMMANDES.get(p.cmd).run({ ...ctx, msg: { mentionedIds: p.cible ? [p.cible] : [] }, args: p.args }); } catch (e) { ctx.rep("❌ Impossible."); } });
def('non', ADM, async ({ chat, numero, rep }) => { const k = chat.id._serialized + '|' + numero; if (!enAttente.has(k)) return rep('Rien à annuler.'); enAttente.delete(k); rep('👍 Ordre annulé.'); });

async function traiter(msg) {
  if (msg.isStatus || msg.from === 'status@broadcast') return;
  let body = (msg.body || '').replace(/\u00a0/g, ' ').trim();
  body = body.replace(/^!\s+/, '!');
  if (msg.fromMe && !body.startsWith('!')) return;
  if (body.startsWith('!')) console.log('COMMANDE :', body.slice(0, 50));
  const chat = await msg.getChat(); const auteur = msg.author || msg.from; const contact = await msg.getContact();
  const prenom = contact.pushname || contact.name || 'mon frère'; const numero = normNum(contact.number || numDe(auteur));
  if (contact.pushname && numero) data.noms[numero] = contact.pushname;
  const estGroupe = chat.isGroup; const isAdmin = estGroupe ? estAdmin(chat, numero, auteur) : (estSuper(numero, auteur) || (data.adminsLids || []).some((x) => memeId(x, auteur)));

  const rep = (texte, mentions) => msg.reply(texte, mentions);

  if (estGroupe && !isAdmin) { if (estMute(chat.id._serialized, auteur)) { try { await msg.delete(); } catch (e) {} return; } if (await moderer(msg, chat, auteur, body)) return; }
  if (estGroupe && !msg.fromMe && body && !body.startsWith('!')) noterPourResume(chat, prenom, body);
  if (estGroupe && !isAdmin) { const ignore = Object.entries(data.ignores).some(([k, v]) => { const [cid, uid] = k.split('|'); return v && cid === chat.id._serialized && memeId(uid, numDe(auteur)); }); if (ignore) return; }
  if (estGroupe && !msg.fromMe && body && !body.startsWith('!')) { if (await appliquerOrdres(msg, chat, auteur, body, isAdmin)) return; }
  if (!body.startsWith('!')) return;
  const premier = body.split(/\s+/)[0]; const nom = premier.slice(1).toLowerCase(); const args = body.slice(premier.length).trim(); const cmd = COMMANDES.get(nom);
  if (!cmd) {
    const question = body.slice(1).trim();
    if (question.length < 2) return;
    return repondreIA({ rep, chat, auteur, prenom, quoted: msg }, question);
  }
  if (cmd.groupe && !estGroupe) return rep('Cette commande marche seulement dans un groupe.');
  let autorise = cmd.pub || isAdmin;
  if (!autorise && (nom === 'oui' || nom === 'non')) {
    const k = chat.id._serialized + '|' + numero;
    const k2 = chat.id._serialized + '|' + numDe(auteur);
    if (enAttente.has(k) || enAttente.has(k2)) autorise = true;
  }
  if (!autorise) return rep('🔒 Cette commande est réservée aux admins.');
  if (cmd.fun && !isAdmin) { if (!data.fun) return rep('🤫 Les commandes fun sont coupées.'); const reste = FUN_COOLDOWN - (Date.now() - (dernierFun.get(auteur) || 0)); if (reste > 0) return rep(`⏳ Doucement ! Prochaine commande fun dans ${Math.ceil(reste / 60000)} min.`); dernierFun.set(auteur, Date.now()); plafonner(dernierFun, 2000); }
  await cmd.run({ msg, chat, auteur, numero, prenom, args, isAdmin, rep, quoted: msg });
}

console.log('=== ATD-BOT v18.1 démarrage ===');
console.log('DATA_DIR :', DATA_DIR);
console.log('GROQ_KEY :', GROQ_KEY ? 'ON ✅' : 'OFF ❌');
console.log('MISTRAL_KEY :', MISTRAL_KEY ? 'ON ✅' : 'OFF ❌');
console.log('CREATEUR :', CREATEUR);
console.log('SUPER_ADMINS :', SUPER_ADMINS.size, 'admin(s)');
console.log('QR_KEY :', QR_KEY ? 'ON ✅' : 'OFF ⚠️');
console.log('Stickers :', Sticker ? 'ON ✅' : 'OFF (npm i wa-sticker-formatter)');
startBot().catch((e) => console.log('Échec du démarrage :', e.message));
