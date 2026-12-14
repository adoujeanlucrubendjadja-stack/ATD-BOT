// =====================================================================
//  REATD-BOT v11 — LICENCE 1 REATD-U CI — VERSION BAILEYS
// =====================================================================
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const pino = require('pino');
const QRCode = require('qrcode');

try {
  for (const l of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
    const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch (e) {}

const DATA_DIR = process.env.DATA_DIR || __dirname;
try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) {}

// [FIX] Suppression automatique de la session si RESET_SESSION=1
const SESSION_DIR = path.join(DATA_DIR, 'session');
if (process.env.RESET_SESSION === '1' || process.env.RESET_SESSION === 'true') {
  try {
    fs.rmSync(SESSION_DIR, { recursive: true, force: true });
    console.log('🗑️ Session supprimée (RESET_SESSION activé)');
  } catch (e) { console.log('Erreur suppression session:', e.message); }
}

// ---------- SERVEUR QR / CODE ----------
const QR_KEY = process.env.QR_KEY || '';
let dernierQR = '';
let pairingCode = '';
let codeExpireA = 0;
let statusBot = 'En attente...';

const serveur = http.createServer(async (req, res) => {
  // [FIX] Code de couplage avec compte à rebours
  if (pairingCode) {
    const secondesRestantes = Math.max(0, Math.floor((codeExpireA - Date.now()) / 1000));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(`<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="5"></head><body style="text-align:center;font-family:sans-serif;padding:20px">
      <h1>CODE DE COUPLAGE</h1>
      <h1 style="font-size:60px;letter-spacing:8px;color:#25D366;">${pairingCode}</h1>
      <p style="font-size:18px;color:#e67e22;">⏳ Expire dans <b>${secondesRestantes}s</b></p>
      <p>WhatsApp → Appareils liés → Lier avec un numéro de téléphone</p>
      <p style="font-size:12px;color:#888;">La page se rafraîchit automatiquement. Si le code expire, un nouveau sera généré automatiquement.</p>
    </body></html>`);
  }
  if (!dernierQR) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(`<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="5"></head><body style="text-align:center;font-family:sans-serif;padding:20px">
      <h1>Bot en ligne ✅ ou en attente...</h1>
      <p>Status: ${statusBot}</p>
      <p>Rafraîchis la page.</p>
    </body></html>`);
  }
  try {
    const cle = new URL(req.url, 'http://localhost').searchParams.get('cle') || '';
    if (QR_KEY && cle !== QR_KEY) {
      res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end('<h1>Accès refusé</h1>');
    }
    const img = await QRCode.toDataURL(dernierQR, { width: 400, margin: 2 });
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="10"></head><body style="text-align:center;font-family:sans-serif;padding:20px">
      <h1>Scanne ce QR avec WhatsApp</h1>
      <img src="${img}" style="width:350px;height:350px">
      <p>WhatsApp → Appareils connectés → Connecter un appareil</p>
    </body></html>`);
  } catch (e) { res.end('Erreur QR'); }
});
serveur.listen(process.env.PORT || 3000, () => console.log('Serveur QR sur port', process.env.PORT || 3000));

const UA = 'Mozilla/5.0';
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const echap = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasard = (tab) => tab[Math.floor(Math.random() * tab.length)];
const numDe = (id) => String(id || '').split('@')[0].replace(/\D/g, '');
function normNum(n) {
  let d = String(n || '').replace(/\D/g, '');
  if (d.length === 10 && d.startsWith('0')) d = '225' + d;
  else if (d.length === 12 && d.startsWith('225')) d = '2250' + d.slice(3);
  return d;
}
const SUPER_ADMINS = new Set((process.env.ADMINS || '').split(',').map(normNum).filter(Boolean));
const ADMIN_LIDS = new Set((process.env.ADMIN_LIDS || '').split(',').map((s) => s.replace(/\D/g, '')).filter(Boolean));
const GROQ_KEY = process.env.GROQ_API_KEY || process.env.AI_KEY || '';
const GROQ_MODEL = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
const estSuper = (numero, auteur) => SUPER_ADMINS.has(numero) || ADMIN_LIDS.has(numero) || ADMIN_LIDS.has(numDe(auteur));

const FICHIER = path.join(DATA_DIR, 'data.json');
const data = {
  avertissements: {}, motsInterdits: ['betclic', '1xbet', 'paris sportif', 'vente cheveux', 'promo', 'politique'],
  antilink: true, antispam: true, welcome: true, fun: true, antiflood: false,
  reouvertures: {}, ignores: {}, compteur: 0, rappels: [], faq: {}, cours: {}, mutes: {}, bannis: {}, ordres: {}, logs: [], fermes: {}, adminsLids: [],
};
try { Object.assign(data, JSON.parse(fs.readFileSync(FICHIER, 'utf8'))); } catch (e) {}
if (!Array.isArray(data.adminsLids)) data.adminsLids = [];

let sauvegardeEnCours = false;
let sauvegardeAttendue = false;
function sauver() {
  if (sauvegardeEnCours) { sauvegardeAttendue = true; return; }
  sauvegardeEnCours = true;
  try {
    fs.writeFileSync(FICHIER + '.tmp', JSON.stringify(data));
    fs.renameSync(FICHIER + '.tmp', FICHIER);
  } catch (e) {
    console.log('Sauvegarde impossible :', e.message);
  } finally {
    sauvegardeEnCours = false;
    if (sauvegardeAttendue) { sauvegardeAttendue = false; sauver(); }
  }
}

function requete(url, { method = 'GET', headers = {}, body = null, timeout = 10000, redirections = 3 } = {}) {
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
let generationCodeEnCours = false;

async function demanderNouveauCode() {
  if (generationCodeEnCours) return;
  if (!process.env.PAIRING_NUMBER) return;
  if (!sock || !sock.authState) return;
  if (sock.authState.creds.registered) return;
  generationCodeEnCours = true;
  try {
    pairingCode = await sock.requestPairingCode(process.env.PAIRING_NUMBER);
    codeExpireA = Date.now() + 55000;
    console.log('🔑 CODE DE COUPLAGE:', pairingCode);
    statusBot = 'Code généré - expire dans 55s';
  } catch (e) {
    console.log('Erreur génération code:', e.message);
    pairingCode = '';
  } finally {
    generationCodeEnCours = false;
  }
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
  client.getChatById = async (id) => {
    const meta = await getGroupMetadata(id);
    return adaptChat(id, meta);
  };
  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('group-participants.update', async (u) => {
    try {
      if (u.action !== 'add') return;
      const chat = adaptChat(u.id, await getGroupMetadata(u.id));
      for (const pid of u.participants) {
        const id = pid.split('@')[0] + '@c.us';
        const bannis = data.bannis[chat.id._serialized] || [];
        if (bannis.includes(numDe(id))) {
          try {
            await chat.removeParticipants([id]);
            await chat.sendMessage(`🚫 @${numDe(id)} est banni : expulsé.`, { mentions: [id] });
          } catch (e) {}
          continue;
        }
        if (!data.welcome) continue;
        await chat.sendMessage(messageBienvenue(id), { mentions: [id] });
      }
    } catch (e) { console.log('Bienvenue impossible :', e.message); }
  });

  // [FIX] Génération automatique + régénération du code de couplage
  if (!sock.authState.creds.registered && process.env.PAIRING_NUMBER) {
    setTimeout(async () => {
      await demanderNouveauCode();
      // Régénère automatiquement le code toutes les 45 secondes si non connecté
      const intervalCode = setInterval(async () => {
        if (sock && sock.authState && sock.authState.creds.registered) {
          clearInterval(intervalCode);
          pairingCode = '';
          return;
        }
        if (!botPret) {
          await demanderNouveauCode();
        } else {
          clearInterval(intervalCode);
        }
      }, 45000);
    }, 3000);
  }

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) { dernierQR = qr; console.log('📱 Nouveau QR généré.'); }
    if (connection === 'open') {
      botPret = true; dernierQR = ''; pairingCode = ''; statusBot = 'Connecté ✅';
      if (sock.user) { botJid = sock.user.id; client.info.wid._serialized = botJid; }
      console.log('✅ Bot REATD-U CI en ligne !', botJid);
      verifierHeureGroupe();
    }
    if (connection === 'close') {
      botPret = false; statusBot = 'Déconnecté';
      const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
      if (shouldReconnect) {
        console.log('🔄 Reconnexion...');
        setTimeout(() => startBot(), 3000);
      } else {
        console.log('❌ Déconnecté (loggedOut). Supprime le dossier session et redéploie.');
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages }) => {
    for (const m of messages) {
      try { await traiter(adaptMsg(m)); } catch (e) { console.log('Erreur message :', e.message); }
    }
  });
}

process.on('unhandledRejection', (e) => console.log('Rejet non géré :', e && e.message ? e.message : e));
process.on('uncaughtException', (e) => {
  console.log('Exception fatale :', e && e.stack ? e.stack : e);
  process.exit(1);
});

// ---------- ADAPTATEUR ----------
async function getGroupMetadata(jid) {
  try { return await sock.groupMetadata(jid); } catch (e) { return { participants: [], subject: jid }; }
}
function adaptChat(jid, meta) {
  const participants = (meta?.participants || []).map(p => ({
    id: { _serialized: p.id.split('@')[0] + '@c.us' }, isAdmin: p.admin === 'admin' || p.admin === 'superadmin'
  }));
  return {
    id: { _serialized: jid }, isGroup: jid.endsWith('@g.us'), name: meta?.subject || jid, participants,
    sendMessage: async (texte, opts) => {
      if (typeof texte !== 'string') return;
      await sock.sendMessage(jid, { text: texte, mentions: opts?.mentions || [] });
    },
    removeParticipants: async (ids) => { await sock.groupParticipantsUpdate(jid, ids.map(id => String(id).split('@')[0] + '@s.whatsapp.net'), 'remove'); },
    addParticipants: async (ids) => { await sock.groupParticipantsUpdate(jid, ids.map(id => String(id).split('@')[0] + '@s.whatsapp.net'), 'add'); },
    promoteParticipants: async (ids) => { await sock.groupParticipantsUpdate(jid, ids.map(id => String(id).split('@')[0] + '@s.whatsapp.net'), 'promote'); },
    demoteParticipants: async (ids) => { await sock.groupParticipantsUpdate(jid, ids.map(id => String(id).split('@')[0] + '@s.whatsapp.net'), 'demote'); },
    setMessagesAdminsOnly: async (v) => { await sock.groupSettingUpdate(jid, v ? 'announcement' : 'not_announcement'); },
    sendStateTyping: async () => { await sock.sendPresenceUpdate('composing', jid); }
  };
}
function adaptMsg(m) {
  const jid = m.key.remoteJid;
  const isGroup = jid.endsWith('@g.us');
  const body = m.message?.conversation || m.message?.extendedTextMessage?.text || m.message?.imageMessage?.caption || m.message?.videoMessage?.caption || '';
  const mentioned = m.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
  return {
    _raw: m, body, from: jid, author: isGroup ? (m.key.participant || '') : jid,
    fromMe: !!m.key.fromMe, isStatus: jid === 'status@broadcast',
    type: m.message?.stickerMessage ? 'sticker' : 'chat',
    hasMedia: !!(m.message?.imageMessage || m.message?.videoMessage),
    hasQuotedMsg: !!m.message?.extendedTextMessage?.contextInfo?.quotedMessage,
    mentionedIds: mentioned.map(id => id.split('@')[0] + '@c.us'),
    id: m.key,
    delete: async () => { try { await sock.sendMessage(jid, { delete: m.key }); } catch (e) {} },
    reply: async (texte, _a, opts) => { await sock.sendMessage(jid, { text: String(texte), mentions: opts?.mentions || [], quoted: m }); },
    getChat: async () => { const meta = isGroup ? await getGroupMetadata(jid) : null; return adaptChat(jid, meta); },
    getContact: async () => { const num = isGroup ? (m.key.participant || '').split('@')[0] : jid.split('@')[0]; return { pushname: m.pushName || 'mon frère', name: m.pushName || '', number: num }; },
    getQuotedMessage: async () => ({ hasMedia: false, downloadMedia: async () => null }),
    downloadMedia: async () => null,
  };
}
async function getAllGroupChats() {
  const groups = await sock.groupFetchAllParticipating();
  const list = [];
  for (const jid of Object.keys(groups)) list.push(adaptChat(jid, groups[jid]));
  return list;
}

// ---------- FONCTIONS DU BOT ----------
function estAdmin(chat, numero, id) {
  if (SUPER_ADMINS.has(numero)) return true;
  if (ADMIN_LIDS.has(numero)) return true;
  if (ADMIN_LIDS.has(numDe(id))) return true;
  if ((data.adminsLids || []).includes(numDe(id))) return true;
  if ((data.adminsLids || []).includes(numero)) return true;
  return (chat.participants || []).some((p) => p.isAdmin && (numDe(p.id._serialized) === numero || p.id._serialized === id || numDe(p.id._serialized) === numDe(id)));
}
const INSULTES = ['idiot', 'con', 'imbecile', 'bete', 'fdp', 'pute', 'merde', 'connard', 'batard'];
function contientMot(t, liste) { return liste.some((m) => new RegExp(`(^|[^a-z0-9])${echap(norm(m))}s?([^a-z0-9]|$)`).test(t)); }
function logAction(type, chat, par, cible, raison) {
  data.logs.push({ t: Date.now(), chat: chat && chat.id ? chat.id._serialized : '', type, par: par ? numDe(par) || String(par) : 'auto', cible: cible ? numDe(cible) : '', raison: raison || '' });
  while (data.logs.length > 300) data.logs.shift(); sauver();
}
async function ajouterAvertissement(userId, chat, raison, par = 'auto') {
  logAction('avertissement', chat, par, userId, raison);
  const cle = chat.id._serialized + '|' + userId;
  const nb = (data.avertissements[cle] || 0) + 1;
  const nom = numDe(userId);
  if (nb >= 3) {
    await chat.sendMessage(`🚨 @${nom} 3/3 avertissements (${raison}). Expulsion.`, { mentions: [userId] });
    try { await chat.removeParticipants([userId]); } catch (e) { console.log('Expulsion impossible (bot pas admin ?)'); }
    delete data.avertissements[cle]; logAction('expulsion (3 avertissements)', chat, 'auto', userId, raison);
  } else { data.avertissements[cle] = nb; await chat.sendMessage(`⚠️ Avertissement ${nb}/3 pour @${nom} : ${raison}`, { mentions: [userId] }); }
  sauver();
}
function heureAbidjan() { const h = new Intl.DateTimeFormat('fr-FR', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Africa/Abidjan' }).format(new Date()); return parseInt(h, 10) % 24; }
async function verifierHeureGroupe() {
  let chats; try { chats = await getAllGroupChats(); } catch (e) { return; }
  const heure = heureAbidjan(); const nuit = heure >= 22 || heure < 6;
  for (const chat of chats) {
    if (!chat.isGroup) continue; const id = chat.id._serialized;
    try {
      if (nuit && !data.fermes[id]) { await chat.setMessagesAdminsOnly(true); data.fermes[id] = true; sauver(); await chat.sendMessage("🌙 *GROUPE FERMÉ* 🌙\nIl est 22h. Fermé jusqu'à 6h. Seuls les admins peuvent parler."); }
      else if (!nuit && data.fermes[id]) { await chat.setMessagesAdminsOnly(false); delete data.fermes[id]; sauver(); await chat.sendMessage('☀️ *GROUPE OUVERT* ☀️\nIl est 6h. Vous pouvez parler !'); }
    } catch (e) { console.log('Fermeture/ouverture impossible pour', chat.name); }
  }
}
setInterval(verifierHeureGroupe, 60 * 1000);

const messageBienvenue = (id) => [`Bonjour @${numDe(id)} 👋`,`Bienvenue dans le Groupe WhatsApp des Étudiants en _Licence 1 membres du REATD-UVCI_ 🤗`,'','Fais comme chez toi, sens-toi libre de prendre part aux échanges.','','Petit rappel : n\'oublie pas de respecter le règlement du groupe pour garder une bonne ambiance 😁','','Et surtout, prends le temps de lire les messages épinglés 📌, ils contiennent toutes les infos importantes du moment ','','On est ravis de t\'avoir parmi nous ! N\'hésite pas à te présenter : Nom, Prénom avec une p\'tite photo en vue unique 🙂','','Bienvenue dans la famille REATD ! 🚀✨',].join('\n');

const BLAGUES = ['Pourquoi les plongeurs plongent en arrière ? Sinon ils tombent dans le bateau 😂','Que dit un bit à un autre bit ? On se retrouve dans le bus !','Quel est le comble pour un électricien ? De ne pas être au courant !','Pourquoi les poissons n\'aiment pas le foot ? Ils ont peur des filets !',"Toto : Maman, à l'école on m'appelle dictionnaire ! Pourquoi ? Parce que je connais tous les mots... sauf les réponses 😅",'Pourquoi les développeurs confondent Halloween et Noël ? Parce que Oct 31 = Dec 25 😂',"Un SQL entre dans un bar, s'approche de deux tables et demande : je peux vous joindre ? 😄","Pourquoi l'ordinateur est allé chez le médecin ? Il avait un virus 🦠",'Quel est le comble pour un jardinier ? De raconter des salades !','Pourquoi les maths sont tristes ? Parce qu\'elles ont trop de problèmes 😅'];
const DEFIS = ['Envoie un vocal où tu chantes 🎤','Change ta photo de profil pendant 1h 😂','Fais un compliment à la personne avant toi ❤️','Écris ton prénom à l\'envers 3 fois','Envoie ta chanson préférée du moment 🎶','Raconte ton souvenir de classe le plus drôle 😂','Parle en nouchi pendant 10 minutes 🇨🇮','Dis 3 qualités de la personne qui a écrit juste avant toi'];
const QUIZ = [{ q: "Capitale politique et administrative de la Côte d'Ivoire ?", a: 'Yamoussoukro', opts: ['Abidjan', 'Yamoussoukro', 'Bouaké', 'Korhogo'] },{ q: '12 x 8 = ?', a: '96', opts: ['86', '96', '108', '88'] },{ q: 'Plus grand océan ?', a: 'Pacifique', opts: ['Atlantique', 'Indien', 'Pacifique', 'Arctique'] },{ q: "Monnaie utilisée en Côte d'Ivoire ?", a: 'Franc CFA', opts: ['Euro', 'Franc CFA', 'Dollar', 'Naira'] },{ q: 'HTML signifie ?', a: 'HyperText Markup Language', opts: ['HyperText Markup Language', 'High Tech Modern Language', 'Home Tool Markup Language', 'Hyper Transfer Markup Link'] },{ q: 'Racine carrée de 144 ?', a: '12', opts: ['10', '12', '14', '16'] },{ q: "Symbole chimique de l'or ?", a: 'Au', opts: ['Ag', 'Au', 'Or', 'Fe'] },{ q: 'Qui a écrit « Les Soleils des indépendances » ?', a: 'Ahmadou Kourouma', opts: ['Ahmadou Kourouma', 'Bernard Dadié', 'Tierno Monénembo', 'Léopold Sédar Senghor'] },{ q: '2 puissance 10 = ?', a: '1024', opts: ['512', '1024', '2048', '1000'] },{ q: 'Le nombre binaire 1010 vaut en décimal ?', a: '10', opts: ['8', '10', '12', '14'] }];
const LANGUES = { anglais: 'en', francais: 'fr', espagnol: 'es', allemand: 'de', arabe: 'ar', italien: 'it', portugais: 'pt', chinois: 'zh', russe: 'ru', japonais: 'ja', turc: 'tr', swahili: 'sw' };
const REGLEMENT = "📜 Règlement : Fermé 22h-6h, pas de paris, pas de TikTok, pas de liens, pas d'insultes, max 3 stickers par minute. 3 avertissements = expulsion.";

function menuAdmin() { return `📋 *REATD-BOT - MENU ADMIN*\n\n💬 *PARLER AVEC MOI*\n!ta question\n\n🎭 *FUN*\n!blagues !quiz !dice !dare !compatibilite @a @b\n\n🔍 *RECHERCHE*\n!def <mot> | !tr <langue> <texte> | !meteo <ville> | !stik\n\n📅 *AGENDA*\n!rappel 18h Devoir | !agenda | !agenda ajouter 20/12 14h Examen\n\n📚 *COURS*\n!faq ajouter <info> | !faq liste | !cours ajouter <matière> <notes> | !cours liste | !quizcours <matière> | !resume\n\n🛡️ *MODÉRATION*\n!mute @membre 1h | !unmute @membre | !ban @membre | !unban <num> | !banlist | !warn @membre | !resetwarn @membre | !warnlist | !kick @membre | !add <num> | !promote | !demote | !ordre <phrase> | !ordres | !logs\n\n⚙️ *RÉGLAGES*\n!antilink on/off | !antispam on/off | !antiflood on/off | !welcome on/off | !fun on/off | !fermer [10m] / !ouvrir | !tagall <texte> | !groupinfo | !testadmin\n\n🔑 *SUPER-ADMINS*\n!addadmin @personne | !deladmin @personne | !adminlist\n\n🚫 *MOTS INTERDITS*\n!motlist | !addmot <mot> | !delmot <mot>`; }
function menuText(isAdmin) { if (isAdmin) return menuAdmin() + `\n\n👑 Pour toi (admin) : aucune limite.`; return `📋 *REATD-BOT - MENU*\n\n🎭 *FUN*\n!blagues | !quiz | !dice | !dare | !compatibilite @a @b\n\nℹ️ *INFOS*\n!reglement | !avertissements\n\n🔒 Les autres commandes sont réservées aux admins.`; }

const memoire = new Map(); const memoireLongue = new Map(); const dernierAppelIA = new Map();
const FUN_COOLDOWN = (parseInt(process.env.FUN_COOLDOWN_SEC, 10) || 300) * 1000; const dernierFun = new Map();
const plafonner = (map, max) => { while (map.size > max) map.delete(map.keys().next().value); };
const SYSTEME = `Tu es REATD-BOT, bot du groupe LICENCE 1 REATD-U CI en Côte d'Ivoire. Tu es un jeune ivoirien de 20 ans, sympa, drôle, intelligent. Tu parles français + nouchi naturellement (dja, c'est comment, faut pas, tchai, enjailler, go) mais tu restes poli, jamais d'insultes. REGLES: fermé 22h-6h, pas de paris, pas de TikTok, pas de liens, pas d'insultes, max 3 stickers en 1 min, 3 avertissements = expulsion. STYLE: Réponds court (2-4 phrases) sauf si un cours est demandé.`;
const aMot = (t, mots) => mots.some((m) => new RegExp(`(^|[^a-z0-9])${echap(m)}([^a-z0-9]|$)`).test(t));
function repondreSecours(message, prenom) { const t = norm(message); if (aMot(t, ['bonjour', 'salut', 'yo', 'cc', 'coucou', 'bonsoir'])) return `Salut ${prenom} ! 👋 C'est comment ?`; if (aMot(t, ['ca va'])) return `Je vais bien oh ${prenom}, merci ! Et toi ?`; if (aMot(t, ['qui es tu', 'ton nom'])) return "Moi c'est REATD-BOT 🤖, tape !menu."; if (aMot(t, ['merci'])) return `De rien ${prenom} 😊`; if (aMot(t, ['cours', 'examen', 'reviser'])) return `Dis-moi c'est quel cours qui te fatigue ${prenom} ?`; if (aMot(t, ['blague'])) return '🤣 ' + hasard(BLAGUES); if (aMot(t, ['reglement', 'regle', 'regles'])) return REGLEMENT; return `Désolé ${prenom}, mon cerveau est en panne 😅 Tape !menu.`; }
async function demanderIA(messages, { temperature = 0.7, secours = true } = {}) {
  if (GROQ_KEY) { const corps = JSON.stringify({ model: GROQ_MODEL, messages, temperature, max_tokens: 700 }); for (let essai = 1; essai <= 2; essai++) { try { const r = await requete('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + GROQ_KEY, 'Content-Length': Buffer.byteLength(corps) }, body: corps, timeout: 15000 }); if (r.status === 200) { const j = JSON.parse(r.body); const txt = j?.choices?.[0]?.message?.content; if (txt?.trim().length > 1) return txt.trim(); } } catch (e) { console.log('Groq erreur :', e.message); } if (essai === 1) await new Promise((r) => setTimeout(r, 1500)); } }
  if (!secours) return null;
  try { const corps = JSON.stringify({ model: 'openai', messages }); const r = await requete('https://text.pollinations.ai/openai', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(corps) }, body: corps, timeout: 20000 }); if (r.status === 200) { const j = JSON.parse(r.body); const txt = j?.choices?.[0]?.message?.content; if (txt?.trim().length > 1) return txt.trim(); } } catch (e) { console.log('Pollinations erreur :', e.message); }
  return null;
}
async function parlerIA(userId, prenom, message) {
  if (!memoireLongue.has(userId)) memoireLongue.set(userId, { infos: [] }); const profil = memoireLongue.get(userId);
  const t = norm(message); if (/(je m'?appelle|moi c'?est)/.test(t)) { profil.infos.push(message.slice(0, 200)); if (profil.infos.length > 5) profil
