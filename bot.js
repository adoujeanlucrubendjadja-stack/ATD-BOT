// =====================================================================
//  REATD-BOT v11 — LICENCE 1 REATD-U CI
//  Basé sur ta v10 + corrections (voir notes dans la conversation)
// =====================================================================
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const { Client, LocalAuth } = require('whatsapp-web.js');
const QRCode = require('qrcode');
// KEEP ALIVE pour Render - empêche de dormir
const PORT = process.env.PORT || 3000;
http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('ATD-BOT est en ligne ✅');
}).listen(PORT, () => console.log('Serveur web en ligne sur ' + PORT));
try {
  for (const l of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
    const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch (e) {}

// Dossier de données : mets un Volume Railway sur /data et DATA_DIR=/data
// pour garder la session WhatsApp et data.json après chaque déploiement.
const DATA_DIR = process.env.DATA_DIR || __dirname;
try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) {}

// ---------- SERVEUR QR EN VRAIE IMAGE ----------
const QR_KEY = process.env.QR_KEY || '';
let dernierQR = '';
const serveur = http.createServer(async (req, res) => {
  if (!dernierQR) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end('<h1>Bot en ligne ✅ ou en attente...</h1><p>Rafraichis la page.</p><script>setTimeout(()=>location.reload(), 5000)</script>');
  }
  try {
    // Protection : si QR_KEY est défini, l'adresse doit finir par ?cle=TON_CODE
    const cle = new URL(req.url, 'http://localhost').searchParams.get('cle') || '';
    if (QR_KEY && cle !== QR_KEY) {
      res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end('<h1>Accès refusé</h1><p>Ajoute ?cle=TON_CODE à la fin de l\'adresse.</p>');
    }
    const img = await QRCode.toDataURL(dernierQR, { width: 400, margin: 2 });
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<div style="text-align:center;font-family:sans-serif"><h1>Scanne ce QR avec WhatsApp</h1><img src="${img}" style="width:350px;height:350px"><p>WhatsApp > Appareils connectés > Connecter un appareil</p><p>La page se recharge toute seule.</p><script>setTimeout(()=>location.reload(), 10000)</script></div>`);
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
// Super-admin "officiel" = défini dans Railway (ADMINS / ADMIN_LIDS)
const estSuper = (numero, auteur) => SUPER_ADMINS.has(numero) || ADMIN_LIDS.has(numero) || ADMIN_LIDS.has(numDe(auteur));

const FICHIER = path.join(DATA_DIR, 'data.json');
const data = {
  avertissements: {},
  motsInterdits: ['betclic', '1xbet', 'paris sportif', 'vente cheveux', 'promo', 'politique'],
  antilink: true,
  antispam: true,
  welcome: true,
  fun: true,
  antiflood: false,
  reouvertures: {},
  ignores: {},
  compteur: 0,
  rappels: [],
  faq: {},
  cours: {},
  mutes: {},
  bannis: {},
  ordres: {},
  logs: [],
  fermes: {},
  adminsLids: [],
};
try { Object.assign(data, JSON.parse(fs.readFileSync(FICHIER, 'utf8'))); } catch (e) {}
if (!Array.isArray(data.adminsLids)) data.adminsLids = [];
function sauver() {
  try { fs.writeFileSync(FICHIER + '.tmp', JSON.stringify(data)); fs.renameSync(FICHIER + '.tmp', FICHIER); }
  catch (e) { console.log('Sauvegarde impossible :', e.message); }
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

const client = new Client({
  authStrategy: new LocalAuth({ clientId: 'atd-bot-v5', dataPath: path.join(DATA_DIR, '.wwebjs_auth') }),
  puppeteer: {
    headless: true,
    protocolTimeout: 180000,
    timeout: 120000,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--disable-extensions', '--no-zygote', '--single-process', '--disable-background-networking']
  },
  authTimeoutMs: 0,
  qrMaxRetries: 0,
  takeoverOnConflict: true,
  takeoverTimeoutMs: 0,
});

let botPret = false;

client.on('qr', async (qr) => {
  dernierQR = qr;
  console.log('Nouveau QR généré. Ouvre le lien Railway pour le scanner.');
});
client.on('ready', () => {
  botPret = true;
  dernierQR = '';
  console.log('Bot REATD-U CI en ligne ✅');
  verifierHeureGroupe();
});
client.on('auth_failure', (m) => {
  console.log('Auth fail', m);
  botPret = false;
});
client.on('disconnected', (r) => {
  console.log('Déconnecté :', r);
  botPret = false;
  // On quitte : Railway relance le bot automatiquement (nouveau QR si la session est perdue)
  setTimeout(() => process.exit(1), 3000);
});
process.on('unhandledRejection', (e) => console.log('Rejet non géré :', e && e.message ? e.message : e));
process.on('uncaughtException', (e) => console.log('Exception :', e && e.message ? e.message : e));

function estAdmin(chat, numero, id) {
  if (SUPER_ADMINS.has(numero)) return true;
  if (ADMIN_LIDS.has(numero)) return true;
  if (ADMIN_LIDS.has(numDe(id))) return true;
  if ((data.adminsLids || []).includes(numDe(id))) return true;
  if ((data.adminsLids || []).includes(numero)) return true;
  return (chat.participants || []).some((p) => p.isAdmin && (numDe(p.id._serialized) === numero || p.id._serialized === id || numDe(p.id._serialized) === numDe(id)));
}

const INSULTES = ['idiot', 'con', 'imbecile', 'bete', 'fdp', 'pute', 'merde', 'connard', 'batard'];
function contientMot(t, liste) {
  return liste.some((m) => new RegExp(`(^|[^a-z0-9])${echap(norm(m))}s?([^a-z0-9]|$)`).test(t));
}

function logAction(type, chat, par, cible, raison) {
  data.logs.push({ t: Date.now(), chat: chat && chat.id ? chat.id._serialized : '', type, par: par ? numDe(par) || String(par) : 'auto', cible: cible ? numDe(cible) : '', raison: raison || '' });
  while (data.logs.length > 300) data.logs.shift();
  sauver();
}
async function ajouterAvertissement(userId, chat, raison, par = 'auto') {
  logAction('avertissement', chat, par, userId, raison);
  const cle = chat.id._serialized + '|' + userId;
  const nb = (data.avertissements[cle] || 0) + 1;
  const nom = numDe(userId);
  if (nb >= 3) {
    await chat.sendMessage(`🚨 @${nom} 3/3 avertissements (${raison}). Expulsion.`, { mentions: [userId] });
    try { await chat.removeParticipants([userId]); } catch (e) { console.log('Expulsion impossible (bot pas admin ?)'); }
    delete data.avertissements[cle];
    logAction('expulsion (3 avertissements)', chat, 'auto', userId, raison);
  } else {
    data.avertissements[cle] = nb;
    await chat.sendMessage(`⚠️ Avertissement ${nb}/3 pour @${nom} : ${raison}`, { mentions: [userId] });
  }
  sauver();
}

function heureAbidjan() {
  const h = new Intl.DateTimeFormat('fr-FR', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Africa/Abidjan' }).format(new Date());
  return parseInt(h, 10) % 24;
}
async function verifierHeureGroupe() {
  let chats;
  try { chats = await client.getChats(); } catch (e) { return; }
  const heure = heureAbidjan();
  const nuit = heure >= 22 || heure < 6;
  for (const chat of chats) {
    if (!chat.isGroup) continue;
    const id = chat.id._serialized;
    try {
      if (nuit && !data.fermes[id]) {
        await chat.setMessagesAdminsOnly(true);
        data.fermes[id] = true; sauver();
        await chat.sendMessage("🌙 *GROUPE FERMÉ* 🌙\nIl est 22h. Fermé jusqu'à 6h. Seuls les admins peuvent parler.");
      } else if (!nuit && data.fermes[id]) {
        await chat.setMessagesAdminsOnly(false);
        delete data.fermes[id]; sauver();
        await chat.sendMessage('☀️ *GROUPE OUVERT* ☀️\nIl est 6h. Vous pouvez parler !');
      }
    } catch (e) { console.log('Fermeture/ouverture impossible pour', chat.name, '(bot pas admin ?)'); }
  }
}
setInterval(verifierHeureGroupe, 60 * 1000);

const messageBienvenue = (id) => [
  `Bonjour @${numDe(id)} 👋`,
  `Bienvenue dans le Groupe WhatsApp des Étudiants en _Licence 1 membres du REATD-UVCI_ 🤗`,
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

client.on('group_join', async (n) => {
  try {
    const chat = await n.getChat();
    const bannis = data.bannis[chat.id._serialized] || [];
    for (const id of n.recipientIds) {
      if (bannis.includes(numDe(id))) {
        try {
          await chat.removeParticipants([id]);
          await chat.sendMessage(`🚫 @${numDe(id)} est banni du groupe : expulsé automatiquement.`, { mentions: [id] });
        } catch (e) { console.log('Expulsion d\'un banni impossible (bot pas admin ?)'); }
        continue;
      }
      if (!data.welcome) continue;
      await chat.sendMessage(messageBienvenue(id), { mentions: [id] });
    }
  } catch (e) { console.log('Bienvenue impossible :', e.message); }
});

const BLAGUES = [
  'Pourquoi les plongeurs plongent en arrière ? Sinon ils tombent dans le bateau 😂',
  'Que dit un bit à un autre bit ? On se retrouve dans le bus !',
  'Quel est le comble pour un électricien ? De ne pas être au courant !',
  "Pourquoi les poissons n'aiment pas le foot ? Ils ont peur des filets !",
  "Toto : Maman, à l'école on m'appelle dictionnaire ! Pourquoi ? Parce que je connais tous les mots... sauf les réponses 😅",
  'Pourquoi les développeurs confondent Halloween et Noël ? Parce que Oct 31 = Dec 25 😂',
  "Un SQL entre dans un bar, s'approche de deux tables et demande : je peux vous joindre ? 😄",
  "Pourquoi l'ordinateur est allé chez le médecin ? Il avait un virus 🦠",
  'Quel est le comble pour un jardinier ? De raconter des salades !',
  'Pourquoi les maths sont tristes ? Parce qu\'elles ont trop de problèmes 😅',
];
const DEFIS = [
  'Envoie un vocal où tu chantes 🎤',
  'Change ta photo de profil pendant 1h 😂',
  'Fais un compliment à la personne avant toi ❤️',
  'Écris ton prénom à l\'envers 3 fois',
  'Envoie ta chanson préférée du moment 🎶',
  'Raconte ton souvenir de classe le plus drôle 😂',
  'Parle en nouchi pendant 10 minutes 🇨🇮',
  'Dis 3 qualités de la personne qui a écrit juste avant toi',
];
const QUIZ = [
  { q: "Capitale politique et administrative de la Côte d'Ivoire ?", a: 'Yamoussoukro', opts: ['Abidjan', 'Yamoussoukro', 'Bouaké', 'Korhogo'] },
  { q: '12 x 8 = ?', a: '96', opts: ['86', '96', '108', '88'] },
  { q: 'Plus grand océan ?', a: 'Pacifique', opts: ['Atlantique', 'Indien', 'Pacifique', 'Arctique'] },
  { q: "Monnaie utilisée en Côte d'Ivoire ?", a: 'Franc CFA', opts: ['Euro', 'Franc CFA', 'Dollar', 'Naira'] },
  { q: 'HTML signifie ?', a: 'HyperText Markup Language', opts: ['HyperText Markup Language', 'High Tech Modern Language', 'Home Tool Markup Language', 'Hyper Transfer Markup Link'] },
  { q: 'Racine carrée de 144 ?', a: '12', opts: ['10', '12', '14', '16'] },
  { q: "Symbole chimique de l'or ?", a: 'Au', opts: ['Ag', 'Au', 'Or', 'Fe'] },
  { q: 'Qui a écrit « Les Soleils des indépendances » ?', a: 'Ahmadou Kourouma', opts: ['Ahmadou Kourouma', 'Bernard Dadié', 'Tierno Monénembo', 'Léopold Sédar Senghor'] },
  { q: '2 puissance 10 = ?', a: '1024', opts: ['512', '1024', '2048', '1000'] },
  { q: 'Le nombre binaire 1010 vaut en décimal ?', a: '10', opts: ['8', '10', '12', '14'] },
];
const LANGUES = { anglais: 'en', francais: 'fr', espagnol: 'es', allemand: 'de', arabe: 'ar', italien: 'it', portugais: 'pt', chinois: 'zh', russe: 'ru', japonais: 'ja', turc: 'tr', swahili: 'sw' };
const REGLEMENT = "📜 Règlement : Fermé 22h-6h, pas de paris, pas de TikTok, pas de liens, pas d'insultes, max 3 stickers par minute. 3 avertissements = expulsion.";
function menuAdmin() {
  return `📋 *REATD-BOT - MENU ADMIN*\n\n💬 *PARLER AVEC MOI*\n!ta question (textes longs OK)\n\n🎭 *FUN*\n!blagues !quiz !dice !dare !compatibilite @a @b\n\n🔍 *RECHERCHE*\n!def <mot> — Définition\n!tr <langue> <texte> — Traduire\n!meteo <ville> — Météo\n!stik — Photo en sticker\n\n📅 *AGENDA & RAPPELS*\n!rappel 18h Devoir de maths\n!rappel 25/12 8h Texte\n!agenda — Voir le programme\n!agenda ajouter 20/12 14h Examen d'info\n!agenda supprimer <n>\n\n📚 *INFOS & COURS*\n!faq ajouter <info> | !faq liste | !faq supprimer <n>\n!faq <question>\n!cours ajouter <matière> <notes>\n!cours liste | !cours supprimer <matière>\n!cours <matière> <question>\n!quizcours <matière>\n!resume [nb de messages]\n\n🛡️ *MODÉRATION*\n!mute @membre 1h (10m, 2j, toujours)\n!unmute @membre\n!ban @membre | !unban <numéro> | !banlist\n!warn @membre | !resetwarn @membre | !warnlist\n!kick @membre | !add <num> | !promote | !demote\n!ordre <phrase libre> | !ordres — Ordres (ex : !ordre ferme le groupe 10 minutes, puis !oui)\n!logs — Journal des sanctions\n\n⚙️ *RÉGLAGES*\n!antilink on/off\n!antispam on/off\n!antiflood on/off\n!welcome on/off\n!fun on/off\n!fermer [10m] / !ouvrir — Fermer (durée possible)\n!tagall <texte> — Annonce (notifie tout le monde)\n!groupinfo | !testadmin\n\n🔑 *SUPER-ADMINS*\n!addadmin @personne | !deladmin @personne | !adminlist\n\n🚫 *MOTS INTERDITS*\n!motlist | !addmot <mot> | !delmot <mot>`;
}
function menuText(isAdmin) {
  if (isAdmin) return menuAdmin() + `\n\n👑 Pour toi (admin) : aucune limite, y compris l'IA et les longs textes.`;
  return `📋 *REATD-BOT - MENU*\n\n🎭 *FUN* (pour tout le monde)\n!blagues — Blague\n!quiz — Quiz (réponds avec !rep A)\n!dice — Dé\n!dare — Défi\n!compatibilite @a @b — Amour (tague 2 vrais noms en bleu)\n\nℹ️ *INFOS*\n!reglement — Le règlement\n!avertissements — Tes avertissements\n\n⏳ Une commande fun toutes les ${Math.round(FUN_COOLDOWN / 60000)} minutes par personne.\n🔒 Les autres commandes sont réservées aux admins.`;
}

const memoire = new Map();
const memoireLongue = new Map();
const dernierAppelIA = new Map();
const FUN_COOLDOWN = (parseInt(process.env.FUN_COOLDOWN_SEC, 10) || 300) * 1000;
const dernierFun = new Map();
const plafonner = (map, max) => { while (map.size > max) map.delete(map.keys().next().value); };
const SYSTEME = `Tu es REATD-BOT, bot du groupe LICENCE 1 REATD-U CI en Côte d'Ivoire. Tu es un jeune ivoirien de 20 ans, sympa, drôle, intelligent. Tu parles français + nouchi naturellement (dja, c'est comment, faut pas, tchai, enjailler, go) mais tu restes poli, jamais d'insultes.
REGLES DU GROUPE: fermé de 22h à 6h, pas de paris (1xbet, betclic), pas de TikTok, pas de liens, pas d'insultes, max 3 stickers en 1 min, 3 avertissements = expulsion.
STYLE: Réponds court (2-4 phrases) sauf si un cours est demandé. Si on te demande un cours (maths, info, anglais, compta), explique simplement avec un exemple. Si tu ne sais pas, dis "demande à un admin".`;
const aMot = (t, mots) => mots.some((m) => new RegExp(`(^|[^a-z0-9])${echap(m)}([^a-z0-9]|$)`).test(t));
function repondreSecours(message, prenom) {
  const t = norm(message);
  if (aMot(t, ['bonjour', 'salut', 'yo', 'cc', 'coucou', 'bonsoir'])) return `Salut ${prenom} ! 👋 C'est comment ? Tu vas bien ? Tu as besoin de quoi ?`;
  if (aMot(t, ['ca va'])) return `Je vais bien oh ${prenom}, merci ! Et toi même, c'est comment ? Tu as cours aujourd'hui ?`;
  if (aMot(t, ['qui es tu', 'ton nom'])) return "Moi c'est REATD-BOT 🤖, le bot du groupe LICENCE 1. Tape !menu pour voir tout ce que je sais faire.";
  if (aMot(t, ['merci'])) return `De rien ${prenom} 😊 C'est mon travail.`;
  if (aMot(t, ['cours', 'examen', 'reviser'])) return `Dis-moi c'est quel cours qui te fatigue ${prenom} ? Maths, info, anglais ? Explique-moi ce que tu n'as pas compris.`;
  if (aMot(t, ['blague'])) return '🤣 ' + hasard(BLAGUES);
  if (aMot(t, ['reglement', 'regle', 'regles'])) return REGLEMENT;
  return `Désolé ${prenom}, mon cerveau est en panne là 😅 Réessaie dans un instant, ou tape !menu pour voir mes commandes.`;
}
async function demanderIA(messages, { temperature = 0.7, secours = true } = {}) {
  if (GROQ_KEY) {
    const corps = JSON.stringify({ model: GROQ_MODEL, messages, temperature, max_tokens: 700 });
    for (let essai = 1; essai <= 2; essai++) {
      try {
        const r = await requete('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + GROQ_KEY, 'Content-Length': Buffer.byteLength(corps) },
          body: corps, timeout: 15000,
        });
        if (r.status === 200) {
          const j = JSON.parse(r.body);
          const txt = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
          if (txt && txt.trim().length > 1) return txt.trim();
        } else { console.log(`Groq (essai ${essai}) HTTP`, r.status, r.body.slice(0, 200)); }
      } catch (e) { console.log(`Groq (essai ${essai}) erreur :`, e.message); }
      if (essai === 1) await new Promise((r) => setTimeout(r, 1500));
    }
  }
  if (!secours) return null;
  try {
    const corps = JSON.stringify({ model: 'openai', messages });
    const r = await requete('https://text.pollinations.ai/openai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(corps) },
      body: corps, timeout: 20000,
    });
    if (r.status === 200) {
      const j = JSON.parse(r.body);
      const txt = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
      if (txt && txt.trim().length > 1) return txt.trim();
    } else { console.log('Pollinations HTTP', r.status); }
  } catch (e) { console.log('Pollinations erreur :', e.message); }
  return null;
}
async function parlerIA(userId, prenom, message) {
  if (!memoireLongue.has(userId)) memoireLongue.set(userId, { infos: [] });
  const profil = memoireLongue.get(userId);
  const t = norm(message);
  if (/(^|[^a-z])(je m'?appelle|moi c'?est)([^a-z]|$)/.test(t) || /(^|[^a-z0-9])(je suis en|licence|l1|l2)([^a-z0-9]|$)/.test(t)) {
    profil.infos.push(message.slice(0, 200));
    if (profil.infos.length > 5) profil.infos.shift();
  }
  plafonner(memoireLongue, 500);
  const hist = memoire.get(userId) || [];
  hist.push({ role: 'user', content: `${prenom} : ${message}` });
  while (hist.length > 12) hist.shift();
  memoire.set(userId, hist);
  plafonner(memoire, 500);
  const messages = [{ role: 'system', content: `${SYSTEME}\nPERSONNE: prénom ${prenom}. Infos: ${profil.infos.join(' | ') || 'rien encore'}` }, ...hist];
  const brut = await demanderIA(messages);
  if (!brut) return repondreSecours(message, prenom);
  const reponse = brut.slice(0, 1000);
  hist.push({ role: 'assistant', content: reponse });
  while (hist.length > 12) hist.shift();
  return reponse;
}

const quizActifs = new Map();
const stickersEnvoyes = new Map();
async function moderer(msg, chat, auteur, body) {
  const supprimer = async () => { try { await msg.delete(true); } catch (e) { console.log('Suppression impossible (bot pas admin ?)'); } };
  const num = numDe(auteur);
  if (msg.type === 'sticker') {
    if (!data.antispam) return false;
    const cle = chat.id._serialized + '|' + auteur;
    const now = Date.now();
    const liste = (stickersEnvoyes.get(cle) || []).filter((x) => now - x < 60000);
    liste.push(now);
    stickersEnvoyes.set(cle, liste);
    if (liste.length > 3) {
      await supprimer();
      await chat.sendMessage(`🚫 @${num} Plus de 3 stickers en 1 min !`, { mentions: [auteur] });
      await ajouterAvertissement(auteur, chat, 'Spam stickers');
      stickersEnvoyes.delete(cle);
      return true;
    }
    return false;
  }
  if (data.antiflood) {
    const cleF = chat.id._serialized + '|' + auteur;
    const maintenant = Date.now();
    const rafale = (floodMap.get(cleF) || []).filter((x) => maintenant - x < 10000);
    rafale.push(maintenant);
    floodMap.set(cleF, rafale);
    plafonner(floodMap, 3000);
    if (rafale.length > 6) {
      await supprimer();
      if (rafale.length === 7) {
        await chat.sendMessage(`🌊 @${num} Doucement, trop de messages d'un coup !`, { mentions: [auteur] });
        await ajouterAvertissement(auteur, chat, 'Flood');
      }
      return true;
    }
  }
  const t = norm(body);
  if (!t) return false;
  if (data.antilink && /(https?:\/\/|tiktok\.com|vt\.tiktok)/.test(t)) { await supprimer(); await ajouterAvertissement(auteur, chat, 'Lien interdit'); return true; }
  if (contientMot(t, data.motsInterdits)) { await supprimer(); await ajouterAvertissement(auteur, chat, 'Hors-sujet'); return true; }
  if (contientMot(t, INSULTES)) { await supprimer(); await ajouterAvertissement(auteur, chat, 'Insulte'); return true; }
  return false;
}

const COMMANDES = new Map();
function def(noms, opts, run) { for (const n of [].concat(noms)) COMMANDES.set(n, { ...opts, run }); }
const numeroVersId = (n) => normNum(n) + '@c.us';
def('menu', { pub: true }, async ({ rep, isAdmin }) => rep(menuText(isAdmin)));
def('reglement', { pub: true }, async ({ rep }) => rep(REGLEMENT));
def('ai', {}, async ({ rep, args, auteur, prenom, chat }) => {
  if (!args) return rep('Pose une question : !salut tu vas bien ?');
  await repondreIA({ rep, chat, auteur, prenom }, args);
});
def('blagues', { pub: true, fun: true }, async ({ rep }) => rep('🤣 ' + hasard(BLAGUES)));
def('dice', { pub: true, fun: true }, async ({ rep }) => { const n = Math.floor(Math.random() * 6) + 1; rep(`🎲 Tu as fait *${n}* ${n === 6 ? '🎉 JACKPOT !' : ''}`); });
def('dare', { pub: true, fun: true }, async ({ rep }) => rep('🎯 *DÉFI :*\n' + hasard(DEFIS)));
async function demarrerQuiz(rep, chat, q, secondes = 30) {
  const id = chat.id._serialized;
  const opts = [...q.opts].sort(() => Math.random() - 0.5);
  const lettre = 'ABCD'[opts.indexOf(q.a)];
  let txt = `❓ *QUIZ*\n\n${q.q}\n\n`;
  opts.forEach((o, i) => (txt += `${'ABCD'[i]}. ${o}\n`));
  txt += `\nRéponds avec *!rep A* (ou B, C, D) — ${secondes} secondes ⏳`;
  const quiz = { lettre, reponse: q.a };
  quizActifs.set(id, quiz);
  await rep(txt);
  setTimeout(() => {
    if (quizActifs.get(id) === quiz) { quizActifs.delete(id); chat.sendMessage(`⏰ Temps écoulé ! La réponse était : *${lettre}. ${quiz.reponse}*`).catch(() => {}); }
  }, secondes * 1000);
}
def('quiz', { pub: true, fun: true }, async ({ rep, chat }) => {
  if (quizActifs.has(chat.id._serialized)) return rep('Un quiz est déjà en cours ! Réponds avec !rep A, B, C ou D.');
  await demarrerQuiz(rep, chat, hasard(QUIZ));
});
def('rep', { pub: true }, async ({ rep, chat, args, prenom }) => {
  const quiz = quizActifs.get(chat.id._serialized);
  if (!quiz) return rep("Pas de quiz en cours. Tape !quiz pour en lancer un.");
  const l = args.trim().toUpperCase().charAt(0);
  if (!l || !'ABCD'.includes(l)) return rep('Réponds avec !rep A, B, C ou D.');
  if (l === quiz.lettre) { quizActifs.delete(chat.id._serialized); rep(`🎉 Bravo ${prenom} ! C'était *${quiz.lettre}. ${quiz.reponse}*`); }
  else rep(`❌ Raté ${prenom}, essaie encore !`);
});
def('compatibilite', { groupe: true, pub: true, fun: true }, async ({ msg, rep }) => {
  const m = msg.mentionedIds;
  if (m.length < 2) return rep('❌ Tu dois taguer 2 VRAIES personnes, pas écrire @a @b.\nExemple : tape !compatibilite puis @ et clique sur 2 noms, ils doivent devenir bleus.');
  const s = Math.floor(Math.random() * 101);
  rep(`💘 *COMPATIBILITÉ*\n@${numDe(m[0])} ❤️ @${numDe(m[1])}\n\n*${s}%* ${s > 80 ? "Faits l'un pour l'autre 😍" : s > 50 ? 'Il y a quelque chose 👀' : 'Juste amis 😅'}`, [m[0], m[1]]);
});
def('stik', {}, async ({ msg, chat, rep }) => {
  try {
    const source = msg.hasMedia ? msg : msg.hasQuotedMsg ? await msg.getQuotedMessage() : null;
    if (!source || !source.hasMedia) return rep('Envoie ou cite une image avec !stik');
    const media = await source.downloadMedia();
    await chat.sendMessage(media, { sendMediaAsSticker: true, stickerName: 'REATD-BOT', stickerAuthor: 'L1 REATD-U CI' });
  } catch (e) { rep("❌ Impossible de créer le sticker (essaie avec une image).") ; }
});
def('def', {}, async ({ args, rep }) => {
  if (!args) return rep('Utilise : !def informatique');
  try {
    const { status, data: d } = await getJSON(`https://fr.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(args)}`);
    if (status === 404 || !d || !d.extract) return rep(`Désolé, je n'ai pas trouvé "${args}". Essaie un autre mot.`);
    if (d.type === 'disambiguation') return rep(`"${args}" a plusieurs sens. Précise un peu plus (ex : ${args} informatique).`);
    rep(`📖 *${d.title}*\n\n${d.extract.slice(0, 800)}`);
  } catch (e) { rep('Je n\'arrive pas à chercher pour le moment, réessaie plus tard.'); }
});
def('tr', {}, async ({ args, rep }) => {
  const p = args.split(/\s+/);
  if (p.length < 2) return rep('Utilise : !tr anglais Bonjour tout le monde');
  const l = norm(p[0]);
  const code = LANGUES[l] || (/^[a-z]{2}(-[a-z]{2})?$/.test(l) ? l : null);
  if (!code) return rep(`Langue inconnue. Essaie : ${Object.keys(LANGUES).join(', ')} (ou un code comme en, es).`);
  try {
    const { data: d } = await getJSON(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${code}&dt=t&q=${encodeURIComponent(p.slice(1).join(' '))}`);
    if (!d || !Array.isArray(d[0])) throw new Error('vide');
    rep(`🌐 (${code}) :\n${d[0].map((x) => x[0]).join('')}`);
  } catch (e) { rep('Désolé, traduction impossible pour le moment.'); }
});
def('meteo', {}, async ({ args, rep }) => {
  if (!args) return rep('Utilise : !meteo Abidjan');
  try {
    const { data: d } = await getJSON(`https://wttr.in/${encodeURIComponent(args)}?format=j1`);
    if (!d || !d.current_condition) return rep(`Je ne trouve pas la ville "${args}". Essaie Abidjan.`);
    const c = d.current_condition[0];
    rep(`🌤️ *Météo ${args}*\n🌡️ ${c.temp_C}°C\n💧 Humidité ${c.humidity}%\n☁️ ${c.weatherDesc[0].value}`);
  } catch (e) { rep('Le service météo ne répond pas, réessaie dans un moment.'); }
});
def('avertissements', { groupe: true, pub: true }, async ({ chat, auteur, rep }) => rep(`Tu as ${data.avertissements[chat.id._serialized + '|' + auteur] || 0}/3 avertissements.`));
def('groupinfo', { groupe: true }, async ({ chat, rep }) => {
  const admins = chat.participants.filter((p) => p.isAdmin);
  rep(`📊 *INFOS*\nNom : ${chat.name}\nMembres : ${chat.participants.length}\nAdmins : ${admins.map((p) => '@' + numDe(p.id._serialized)).join(', ')}`, admins.map((p) => p.id._serialized));
});
def('testadmin', { groupe: true, pub: true }, async ({ chat, numero, auteur, isAdmin, rep }) => {
  const p = chat.participants.find((x) => numDe(x.id._serialized) === numero || x.id._serialized === auteur);
  rep(`🔍 *TEST ADMIN*\n\nTon numéro : ${numero}\nTon LID : ${numDe(auteur)}\n${p ? `Trouvé : ${p.id._serialized} | admin WhatsApp = ${p.isAdmin}` : 'PAS TROUVÉ dans le groupe'}\nSuper-admin = ${estSuper(numero, auteur) || (data.adminsLids || []).includes(numDe(auteur))}\nRésultat : isAdmin = ${isAdmin}\nGroq = ${GROQ_KEY ? 'ON ✅' : 'OFF ❌ - ajoute GROQ_API_KEY'}`);
});
const ADM = { admin: true, groupe: true };
def('tagall', ADM, async ({ chat, args }) => {
  // Tout le monde est notifié, mais la liste des noms n'apparaît plus sous le message
  const mentions = chat.participants.map((p) => p.id._serialized);
  await chat.sendMessage(`📢 *ANNONCE*\n${args || 'À tous :'}`, { mentions });
});
def('kick', ADM, async ({ msg, chat, args, rep, numero }) => {
  const num = args ? normNum(args) : '';
  const cible = msg.mentionedIds[0] || (num ? num + '@c.us' : null);
  if (!cible) return rep('Utilise : !kick @membre - tague une vraie personne en bleu, pas @a');
  if (client.info && cible === client.info.wid._serialized) return rep('Je ne peux pas m\'expulser moi-même 😅');
  if (estAdmin(chat, numDe(cible), cible)) return rep('❌ On ne peut pas expulser un admin');
  try { await chat.removeParticipants([cible]); logAction('kick', chat, numero, cible, ''); await chat.sendMessage(`👢 @${numDe(cible)} expulsé.`, { mentions: [cible] }); }
  catch (e) { rep('❌ Impossible (je dois être admin du groupe).'); }
});
def('add', ADM, async ({ chat, args, rep }) => {
  const num = normNum(args);
  if (!num) return rep('Utilise : !add 0702039307');
  try { await chat.addParticipants([num + '@c.us']); rep('➕ Ajouté !'); } catch (e) { rep("❌ Impossible de l'ajouter (numéro invalide, ou je ne suis pas admin)."); }
});
for (const nom of ['promote', 'demote']) {
  def(nom, ADM, async ({ msg, chat, rep }) => {
    const cible = msg.mentionedIds[0];
    if (!cible) return rep(`Utilise : !${nom} @membre - tague une vraie personne en bleu`);
    try { if (nom === 'promote') await chat.promoteParticipants([cible]); else await chat.demoteParticipants([cible]); rep('✅ Fait !'); }
    catch (e) { rep('❌ Erreur, je dois être admin'); }
  });
}
def('warn', ADM, async ({ msg, chat, rep, numero }) => {
  const cible = msg.mentionedIds[0];
  if (!cible) return rep('Utilise : !warn @membre - tague une vraie personne en bleu');
  await ajouterAvertissement(cible, chat, 'Avertissement admin', numero);
});
def('resetwarn', ADM, async ({ msg, chat, rep }) => {
  const cible = msg.mentionedIds[0];
  if (!cible) return rep('Utilise : !resetwarn @membre');
  delete data.avertissements[chat.id._serialized + '|' + cible]; sauver();
  rep(`✅ Warns de @${numDe(cible)} réinitialisés.`, [cible]);
});
def('warnlist', ADM, async ({ chat, rep }) => {
  let txt = '📋 *WARNLIST*\n\n';
  const mentions = [];
  for (const [k, v] of Object.entries(data.avertissements)) {
    const [cid, uid] = k.split('|');
    if (cid === chat.id._serialized) { txt += `@${numDe(uid)} : ${v}/3\n`; mentions.push(uid); }
  }
  if (!mentions.length) txt += 'Aucun avertissement.';
  rep(txt, mentions);
});
// !addadmin / !deladmin : réservés aux super-admins définis dans Railway
// (sinon n'importe quel admin du groupe pourrait se créer des "super-admins" du bot)
def('addadmin', ADM, async ({ msg, rep, numero, auteur }) => {
  if (!estSuper(numero, auteur)) return rep('❌ Seuls les super-admins (définis dans Railway) peuvent utiliser cette commande.');
  const cible = msg.mentionedIds[0];
  if (!cible) return rep('Utilise : !addadmin @personne - tague une vraie personne en bleu, pas @a');
  const lid = numDe(cible);
  if (!data.adminsLids) data.adminsLids = [];
  if (data.adminsLids.includes(lid) || ADMIN_LIDS.has(lid)) return rep(`@${lid} est déjà admin du bot.`, [cible]);
  data.adminsLids.push(lid); sauver();
  rep(`✅ @${lid} est maintenant admin du bot !\nIl peut utiliser toutes les commandes admin.`, [cible]);
});
def('deladmin', ADM, async ({ msg, rep, numero, auteur }) => {
  if (!estSuper(numero, auteur)) return rep('❌ Seuls les super-admins (définis dans Railway) peuvent utiliser cette commande.');
  const cible = msg.mentionedIds[0];
  if (!cible) return rep('Utilise : !deladmin @personne');
  const lid = numDe(cible);
  if (!data.adminsLids || !data.adminsLids.includes(lid)) return rep(`@${lid} n'est pas dans la liste des admins ajoutés.`, [cible]);
  data.adminsLids = data.adminsLids.filter((x) => x !== lid); sauver();
  rep(`❌ @${lid} n'est plus admin du bot.`, [cible]);
});
def('adminlist', ADM, async ({ rep }) => {
  const tous = [...new Set([...(data.adminsLids || []), ...ADMIN_LIDS])];
  if (!tous.length) return rep('Aucun admin ajouté avec !addadmin.\nSeuls les ADMINS de Railway sont actifs.');
  let txt = `👑 *ADMINS DU BOT (${tous.length})*\n\n`;
  const mentions = [];
  for (const lid of tous) { txt += `• @${lid}\n`; mentions.push(lid + '@lid'); }
  txt += `\nPour ajouter : !addadmin @personne\nPour enlever : !deladmin @personne`;
  rep(txt, mentions);
});
function basculer(nom, cle, libelle) {
  def(nom, ADM, async ({ args, rep }) => {
    const a = args.toLowerCase().trim();
    if (a !== 'on' && a !== 'off') return rep(`Utilise : !${nom} on  ou  !${nom} off`);
    data[cle] = a === 'on'; sauver();
    rep(`${libelle} ${data[cle] ? 'ON ✅' : 'OFF ❌'}`);
  });
}
basculer('antilink', 'antilink', '🔗 Anti-lien');
basculer('antispam', 'antispam', '⚡ Anti-spam');
basculer('welcome', 'welcome', '👋 Bienvenue');
basculer('fun', 'fun', '🎭 Commandes fun');
async function fermerGroupe({ chat, args, rep, numero }) {
  const m = norm(args).match(/(\d+)\s*(min|m|h|j|d)\b/);
  try {
    await chat.setMessagesAdminsOnly(true);
    if (!m) return rep('🔒 Fermé (jusqu\'à !ouvrir ou la réouverture automatique du matin)');
    const ms = parseDuree(args);
    data.reouvertures[chat.id._serialized] = Date.now() + ms; sauver();
    logAction('fermeture temporaire', chat, numero, '', `${Math.round(ms / 60000)} min`);
    const heure = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Abidjan' }).format(new Date(Date.now() + ms));
    await chat.sendMessage(`🔒 *GROUPE FERMÉ* pour ${Math.round(ms / 60000)} min.\nRéouverture automatique à ${heure}.`);
  } catch (e) { rep('❌ Je dois être admin.'); }
}
async function ouvrirGroupe({ chat, rep }) {
  try {
    await chat.setMessagesAdminsOnly(false);
    delete data.reouvertures[chat.id._serialized]; sauver();
    rep('🔓 Ouvert');
  } catch (e) { rep('❌ Je dois être admin.'); }
}
def('fermer', ADM, fermerGroupe);
def('ouvrir', ADM, ouvrirGroupe);
def('motlist', ADM, async ({ rep }) => rep(`🚫 *MOTS INTERDITS (${data.motsInterdits.length})*\n\n${data.motsInterdits.map((m) => `• ${m}`).join('\n')}\n\nPour ajouter : !addmot <mot>\nPour enlever : !delmot <mot>`));
def('addmot', ADM, async ({ args, rep }) => {
  const mot = args.toLowerCase().trim();
  if (!mot) return rep('Utilise : !addmot paris');
  if (data.motsInterdits.includes(mot)) return rep(`Le mot "${mot}" est déjà interdit.`);
  data.motsInterdits.push(mot); sauver();
  rep(`✅ Mot ajouté : "${mot}"\nMaintenant si quelqu'un l'écrit, il aura un avertissement.`);
});
def('delmot', ADM, async ({ args, rep }) => {
  const mot = args.toLowerCase().trim();
  if (!mot) return rep('Utilise : !delmot paris');
  if (!data.motsInterdits.includes(mot)) return rep(`Le mot "${mot}" n'est pas dans la liste.`);
  data.motsInterdits = data.motsInterdits.filter((m) => m !== mot); sauver();
  rep(`✅ Mot enlevé : "${mot}"`);
});


// =====================================================================
//  NOUVELLES FONCTIONS (admins) : agenda, FAQ, cours, résumé, mute, ban, ordres, logs
// =====================================================================
const floodMap = new Map();
const tampons = new Map();      // derniers messages de chaque groupe (en mémoire seulement)
const dernierOrdre = new Map();

const fmtDate = (ms) => new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Abidjan' }).format(new Date(ms));

// "18h Texte" | "25/12 8h Texte" | "25/12/2026 14h30 Texte" | "demain 7h Texte"  (heure d'Abidjan = UTC)
function parseQuand(args) {
  let t = (args || '').trim();
  const now = new Date();
  let y = now.getUTCFullYear(), mo = now.getUTCMonth(), d = now.getUTCDate();
  let aDate = false, aHeure = false, anneeAuto = false, h = 8, mi = 0;
  const md = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s*/);
  if (md) {
    d = +md[1]; mo = +md[2] - 1;
    if (md[3]) { y = +md[3]; if (y < 100) y += 2000; } else anneeAuto = true;
    t = t.slice(md[0].length); aDate = true;
  } else if (/^demain\b/i.test(t)) {
    const dem = new Date(Date.UTC(y, mo, d + 1));
    y = dem.getUTCFullYear(); mo = dem.getUTCMonth(); d = dem.getUTCDate();
    t = t.replace(/^demain\s*/i, ''); aDate = true;
  }
  const mh = t.match(/^(\d{1,2})\s*(?:h|:)\s*(\d{2})?\s*/i);
  if (mh) { h = +mh[1]; mi = mh[2] ? +mh[2] : 0; t = t.slice(mh[0].length); aHeure = true; }
  if (!aDate && !aHeure) return null;
  if (h > 23 || mi > 59 || d < 1 || d > 31 || mo < 0 || mo > 11) return null;
  let quand = Date.UTC(y, mo, d, h, mi);
  if (!aDate && quand <= Date.now()) quand += 24 * 3600 * 1000;
  if (anneeAuto && quand <= Date.now()) quand = Date.UTC(y + 1, mo, d, h, mi);
  if (new Date(quand).getUTCDate() !== d && aDate) return null; // date impossible (31/02...)
  return { quand, texte: t.trim() };
}

async function verifierRappels() {
  const now = Date.now();
  let change = false;
  for (const r of [...data.rappels]) {
    try {
      if (r.type === 'echeance' && !r.prevenu && now >= r.quand - 24 * 3600 * 1000 && now < r.quand) {
        r.prevenu = true; change = true;
        const chat = await client.getChatById(r.chatId);
        await chat.sendMessage(`⏰ *Bientôt*\n${r.texte}\n🗓️ ${fmtDate(r.quand)}`);
      }
      if (now >= r.quand) {
        data.rappels = data.rappels.filter((x) => x.id !== r.id); change = true;
        if (now - r.quand < 6 * 3600 * 1000) {
          const chat = await client.getChatById(r.chatId);
          await chat.sendMessage(`📣 *${r.type === 'echeance' ? "C'est maintenant" : 'Rappel'}*\n${r.texte}`);
        }
      }
    } catch (e) { console.log('Rappel impossible :', e.message); }
  }
  for (const [id, t] of Object.entries(data.reouvertures)) {
    if (now < t) continue;
    delete data.reouvertures[id]; change = true;
    try {
      const h = heureAbidjan();
      if (h >= 22 || h < 6) continue; // la nuit, le groupe reste fermé (fermeture automatique)
      const chat = await client.getChatById(id);
      await chat.setMessagesAdminsOnly(false);
      await chat.sendMessage('🔓 *GROUPE ROUVERT* 🔓\nVous pouvez de nouveau écrire.');
    } catch (e) { console.log('Réouverture impossible :', e.message); }
  }
  if (change) sauver();
}
setInterval(verifierRappels, 30 * 1000);

def('rappel', ADM, async ({ chat, args, rep }) => {
  const p = parseQuand(args);
  if (!p || !p.texte) return rep('Utilise : !rappel 18h Devoir de maths\nou : !rappel 25/12 8h Texte\nou : !rappel demain 7h30 Texte');
  if (p.quand <= Date.now()) return rep('Cette date est déjà passée 😅');
  data.compteur += 1;
  data.rappels.push({ id: data.compteur, chatId: chat.id._serialized, quand: p.quand, texte: p.texte, type: 'rappel', prevenu: true });
  sauver();
  rep(`✅ Rappel programmé pour ${fmtDate(p.quand)} :\n${p.texte}`);
});

def('agenda', ADM, async ({ chat, args, rep }) => {
  const id = chat.id._serialized;
  const liste = () => data.rappels.filter((r) => r.chatId === id).sort((a, b) => a.quand - b.quand);
  const premier = args.split(/\s+/)[0] || '';
  const reste = args.slice(premier.length).trim();
  const sub = norm(premier);
  if (sub === 'ajouter') {
    const p = parseQuand(reste);
    if (!p || !p.texte) return rep("Utilise : !agenda ajouter 20/12 14h Examen d'info");
    if (p.quand <= Date.now()) return rep('Cette date est déjà passée 😅');
    data.compteur += 1;
    data.rappels.push({ id: data.compteur, chatId: id, quand: p.quand, texte: p.texte, type: 'echeance', prevenu: p.quand - Date.now() < 24 * 3600 * 1000 });
    sauver();
    return rep(`✅ Ajouté à l'agenda : ${fmtDate(p.quand)}\n${p.texte}\n(Je préviendrai la veille, puis à l'heure.)`);
  }
  if (sub === 'supprimer' || sub === 'retirer') {
    const item = liste()[parseInt(reste, 10) - 1];
    if (!item) return rep('Utilise : !agenda supprimer <numéro> (voir !agenda)');
    data.rappels = data.rappels.filter((x) => x.id !== item.id); sauver();
    return rep(`🗑️ Supprimé : ${item.texte}`);
  }
  const l = liste();
  if (!l.length) return rep("📅 Rien de prévu pour l'instant.\nAjoute avec !agenda ajouter 20/12 14h Examen.");
  rep('📅 *AGENDA*\n\n' + l.map((r, i) => `${i + 1}. ${r.type === 'echeance' ? '📌' : '🔔'} ${fmtDate(r.quand)} — ${r.texte}`).join('\n'));
});

// ----- Sélection des passages utiles (pour limiter les erreurs de l'IA et sa consommation) -----
function choisirExtraits(notes, question, max) {
  const mots = norm(question).split(/[^a-z0-9]+/).filter((w) => w.length > 3);
  const paras = notes.flatMap((n) => String(n).split(/\n+/)).map((x) => x.trim()).filter(Boolean);
  const scores = paras.map((p, i) => ({ p, i, s: mots.length ? mots.filter((w) => norm(p).includes(w)).length : Math.random() }));
  scores.sort((a, b) => b.s - a.s || a.i - b.i);
  let total = 0;
  const pris = [];
  for (const x of scores) { if (total + x.p.length > max) continue; pris.push(x); total += x.p.length; }
  if (!pris.length && paras.length) return paras[0].slice(0, max);
  return pris.sort((a, b) => a.i - b.i).map((x) => x.p).join('\n');
}

def('faq', ADM, async ({ chat, args, rep }) => {
  const id = chat.id._serialized;
  if (!data.faq[id]) data.faq[id] = [];
  const liste = data.faq[id];
  const premier = args.split(/\s+/)[0] || '';
  const reste = args.slice(premier.length).trim();
  const sub = norm(premier);
  if (sub === 'ajouter') {
    if (!reste) return rep('Utilise : !faq ajouter Les cours commencent à 8h');
    liste.push(reste.slice(0, 1500)); sauver();
    return rep(`✅ Info ajoutée (${liste.length} au total).`);
  }
  if (sub === 'liste') {
    if (!liste.length) return rep('Aucune info enregistrée.');
    return rep('📖 *FAQ DU GROUPE*\n\n' + liste.map((x, i) => `${i + 1}. ${x}`).join('\n'));
  }
  if (sub === 'supprimer') {
    const n = parseInt(reste, 10);
    if (!liste[n - 1]) return rep('Utilise : !faq supprimer <numéro> (voir !faq liste)');
    const [x] = liste.splice(n - 1, 1); sauver();
    return rep(`🗑️ Supprimé : ${x}`);
  }
  if (!args) return rep('Utilise : !faq ta question\nou : !faq ajouter <info> | !faq liste | !faq supprimer <n>');
  if (!liste.length) return rep('Aucune info enregistrée. Ajoute-en avec !faq ajouter <info>');
  const extraits = choisirExtraits(liste, args, 6000);
  const messages = [
    { role: 'system', content: `Tu es l'assistant d'un groupe d'étudiants. Réponds en français, court et clair, UNIQUEMENT à partir des informations ci-dessous. N'invente rien. Si la réponse n'y est pas, réponds exactement : "Ce n'est pas dans les infos enregistrées, demande à un admin."\n\nINFORMATIONS :\n${extraits}` },
    { role: 'user', content: args },
  ];
  try { await chat.sendStateTyping(); } catch (e) {}
  const r = await demanderIA(messages, { temperature: 0.1, secours: false });
  rep(r || "Je n'arrive pas à répondre pour le moment (IA indisponible).");
});

def('cours', ADM, async ({ args, rep, chat }) => {
  const a = args.trim();
  const mAj = a.match(/^ajouter\s+(\S+)\s+([\s\S]+)$/i);
  if (mAj) {
    const mat = norm(mAj[1]).replace(/[^a-z0-9-]/g, '');
    if (!mat || ['liste', 'ajouter', 'supprimer'].includes(mat)) return rep('Nom de matière invalide.');
    if (!data.cours[mat]) data.cours[mat] = [];
    data.cours[mat].push(mAj[2].trim().slice(0, 20000)); sauver();
    return rep(`✅ Notes ajoutées à *${mat}* (${data.cours[mat].length} bloc(s)).`);
  }
  if (/^liste$/i.test(a)) {
    const mats = Object.keys(data.cours);
    if (!mats.length) return rep('Aucun cours enregistré. Ajoute avec !cours ajouter maths <notes>');
    return rep('📚 *COURS ENREGISTRÉS*\n\n' + mats.map((m) => `• ${m} (${data.cours[m].length} bloc(s))`).join('\n'));
  }
  const mSup = a.match(/^supprimer\s+(\S+)/i);
  if (mSup) {
    const mat = norm(mSup[1]);
    if (!data.cours[mat]) return rep('Matière introuvable (voir !cours liste).');
    delete data.cours[mat]; sauver();
    return rep(`🗑️ Notes de *${mat}* supprimées.`);
  }
  const mQ = a.match(/^(\S+)\s+([\s\S]+)$/);
  if (!mQ) return rep('Utilise : !cours maths ta question\nou : !cours ajouter <matière> <notes> | !cours liste | !cours supprimer <matière>');
  const mat = norm(mQ[1]);
  if (!data.cours[mat]) return rep(`Matière inconnue. Matières enregistrées : ${Object.keys(data.cours).join(', ') || 'aucune'}`);
  const extraits = choisirExtraits(data.cours[mat], mQ[2], 7000);
  const messages = [
    { role: 'system', content: `Tu es un assistant de révision. Réponds en français UNIQUEMENT à partir des NOTES DE COURS ci-dessous, sans rien ajouter de ton savoir extérieur. Explique simplement avec les termes des notes. Si la réponse n'est pas dans les notes, réponds exactement : "Ce n'est pas dans les cours enregistrés, demande à un admin ou au professeur."\n\nNOTES (${mat}) :\n${extraits}` },
    { role: 'user', content: mQ[2] },
  ];
  try { await chat.sendStateTyping(); } catch (e) {}
  const r = await demanderIA(messages, { temperature: 0.1, secours: false });
  if (!r) return rep("Je n'arrive pas à répondre pour le moment (IA indisponible).");
  rep(r.includes("Ce n'est pas dans les cours") ? r : `${r}\n\n📚 D'après les notes enregistrées (${mat}). À vérifier avec ton cours.`);
});

def('quizcours', ADM, async ({ chat, args, rep }) => {
  const mat = norm(args.trim().split(/\s+/)[0] || '');
  const notes = data.cours[mat];
  if (!mat || !notes || !notes.length) return rep(`Utilise : !quizcours maths\nMatières enregistrées : ${Object.keys(data.cours).join(', ') || 'aucune'}`);
  if (quizActifs.has(chat.id._serialized)) return rep('Un quiz est déjà en cours !');
  const extraits = choisirExtraits(notes, '', 5000);
  const consigne = `À partir UNIQUEMENT de ces notes de cours, écris UNE question à choix multiple (4 propositions) pour tester un étudiant. La bonne réponse doit figurer explicitement dans les notes. Réponds UNIQUEMENT par du JSON, sans texte autour : {"q":"...","opts":["...","...","...","..."],"a":0} où "a" est l'index (0 à 3) de la bonne réponse.\n\nNOTES :\n${extraits}`;
  const brut = await demanderIA([{ role: 'user', content: consigne }], { temperature: 0.4, secours: false });
  let q = null;
  try {
    const j = JSON.parse((brut || '').match(/\{[\s\S]*\}/)[0]);
    if (typeof j.q === 'string' && Array.isArray(j.opts) && j.opts.length === 4 && new Set(j.opts).size === 4 && Number.isInteger(j.a) && j.a >= 0 && j.a < 4) q = { q: j.q, opts: j.opts.map(String), a: String(j.opts[j.a]) };
  } catch (e) {}
  if (!q) return rep("Je n'ai pas réussi à créer une bonne question, réessaie.");
  await demarrerQuiz(rep, chat, q, 60);
});

// ----- Résumé des derniers messages (gardés en mémoire seulement) -----
function noterPourResume(chat, prenom, texte) {
  const id = chat.id._serialized;
  const l = tampons.get(id) || [];
  l.push({ prenom, texte: texte.slice(0, 500) });
  while (l.length > 200) l.shift();
  tampons.set(id, l);
  plafonner(tampons, 50);
}
def('resume', ADM, async ({ chat, args, rep }) => {
  const l = tampons.get(chat.id._serialized) || [];
  if (l.length < 5) return rep("Je n'ai pas assez de messages en mémoire (je ne garde que ceux reçus depuis mon dernier démarrage).");
  const n = Math.min(Math.max(parseInt(args, 10) || 80, 10), 200);
  const extrait = l.slice(-n).map((x) => `${x.prenom} : ${x.texte}`).join('\n').slice(-9000);
  const messages = [
    { role: 'system', content: "Tu résumes les discussions d'un groupe d'étudiants. Écris en français, en 4 à 7 puces courtes. Ne mentionne que ce qui figure dans les messages (décisions, dates, devoirs, questions sans réponse). N'invente rien." },
    { role: 'user', content: extrait },
  ];
  try { await chat.sendStateTyping(); } catch (e) {}
  const r = await demanderIA(messages, { temperature: 0.3, secours: false });
  rep(r ? `📝 *Résumé des ${Math.min(n, l.length)} derniers messages*\n\n${r}` : "Je n'arrive pas à faire le résumé pour le moment (IA indisponible).");
});

// ----- Mute / ban / ordres / logs -----
function estMute(chatId, userId) {
  const k = chatId + '|' + numDe(userId);
  const e = data.mutes[k];
  if (!e) return false;
  if (e <= Date.now()) { delete data.mutes[k]; sauver(); return false; }
  return true;
}
function parseDuree(args) {
  const t = norm(String(args || '').replace(/@\S+/g, ''));
  if (/(toujours|definitiv|indefini)/.test(t)) return 365 * 24 * 3600 * 1000;
  const m = t.match(/(\d+)\s*(min|m|h|j|d)\b/);
  if (!m) return 3600 * 1000;
  const ms = m[2] === 'h' ? 3600e3 : (m[2] === 'j' || m[2] === 'd') ? 86400e3 : 60e3;
  return Math.min(+m[1] * ms, 30 * 86400e3);
}
async function muter({ msg, chat, args, rep, numero }) {
  const cible = msg.mentionedIds[0];
  if (!cible) return rep('Utilise : !mute @membre 1h (ou 10m, 2j, toujours)\nTague une vraie personne en bleu.');
  if (estAdmin(chat, numDe(cible), cible)) return rep('❌ On ne peut pas rendre muet un admin');
  const ms = parseDuree(args);
  data.mutes[chat.id._serialized + '|' + numDe(cible)] = Date.now() + ms;
  logAction('mute', chat, numero, cible, ms >= 365 * 86400e3 ? 'sans limite' : `${Math.round(ms / 60000)} min`);
  rep(`🔇 @${numDe(cible)} est muet jusqu'au ${fmtDate(Date.now() + ms)}. Ses messages seront supprimés (je dois être admin du groupe).`, [cible]);
}
async function demuter({ msg, chat, rep, numero }) {
  const cible = msg.mentionedIds[0];
  if (!cible) return rep('Utilise : !unmute @membre');
  const k = chat.id._serialized + '|' + numDe(cible);
  if (!data.mutes[k]) return rep(`@${numDe(cible)} n'est pas muet.`, [cible]);
  delete data.mutes[k];
  logAction('unmute', chat, numero, cible, '');
  rep(`🔊 @${numDe(cible)} peut de nouveau écrire.`, [cible]);
}
def('mute', ADM, muter);
def('unmute', ADM, demuter);

def('ban', ADM, async ({ msg, chat, args, rep, numero }) => {
  const cle = chat.id._serialized;
  const num = args ? normNum(args) : '';
  const cible = msg.mentionedIds[0] || (num ? num + '@c.us' : null);
  if (!cible) return rep('Utilise : !ban @membre\n(ou !ban 0707000000)');
  if (client.info && cible === client.info.wid._serialized) return rep('Je ne peux pas me bannir moi-même 😅');
  if (estAdmin(chat, numDe(cible), cible)) return rep('❌ On ne peut pas bannir un admin');
  const liste = data.bannis[cle] || [];
  if (!liste.includes(numDe(cible))) liste.push(numDe(cible));
  data.bannis[cle] = liste;
  logAction('ban', chat, numero, cible, '');
  try { await chat.removeParticipants([cible]); } catch (e) {}
  await chat.sendMessage(`🚫 @${numDe(cible)} est banni du groupe. S'il revient, il sera expulsé automatiquement.`, { mentions: [cible] });
});
def('unban', ADM, async ({ msg, chat, args, rep, numero }) => {
  const num = msg.mentionedIds[0] ? numDe(msg.mentionedIds[0]) : normNum(args);
  if (!num) return rep('Utilise : !unban 0707000000 (voir !banlist)');
  const cle = chat.id._serialized;
  const liste = data.bannis[cle] || [];
  if (!liste.includes(num)) return rep("Ce numéro n'est pas dans la liste des bannis.");
  data.bannis[cle] = liste.filter((x) => x !== num);
  logAction('unban', chat, numero, num, '');
  rep(`✅ ${num} n'est plus banni.`);
});
def('banlist', ADM, async ({ chat, rep }) => {
  const l = data.bannis[chat.id._serialized] || [];
  rep(l.length ? '🚫 *BANNIS*\n\n' + l.map((x) => `• ${x}`).join('\n') : 'Aucun banni.');
});

def('logs', ADM, async ({ chat, args, rep }) => {
  const n = Math.min(Math.max(parseInt(args, 10) || 15, 1), 30);
  const l = data.logs.filter((x) => x.chat === chat.id._serialized).slice(-n);
  if (!l.length) return rep('Aucune action enregistrée.');
  rep('📒 *JOURNAL*\n\n' + l.map((x) => `• ${fmtDate(x.t)} — ${x.type} : ${x.cible || '-'}${x.raison ? ' (' + x.raison + ')' : ''} — par ${x.par}`).join('\n'));
});

// ----- Ordres : règles automatiques du groupe -----
def('ordre', ADM, async (ctx) => {
  const { chat, args, rep } = ctx;
  const id = chat.id._serialized;
  if (!data.ordres[id]) data.ordres[id] = [];
  const liste = data.ordres[id];
  const a = args.replace(/[“”«»]/g, '"').trim();
  const premier = a.split(/\s+/)[0] || '';
  const reste = a.slice(premier.length).trim();
  const sub = norm(premier);
  if (sub === 'repondre') {
    const m = reste.match(/^"([^"]+)"\s+"([^"]+)"$/);
    if (!m) return rep('Utilise : !ordre repondre "horaire" "Les cours sont à 8h"');
    data.compteur += 1;
    liste.push({ id: data.compteur, type: 'repondre', mot: m[1], reponse: m[2] }); sauver();
    return rep(`✅ Ordre ajouté : quand quelqu'un écrit "${m[1]}", je réponds.`);
  }
  if (sub === 'interdire') {
    const m = reste.match(/^"?([^"]+?)"?(?:\s+(avertir|supprimer))?$/i);
    if (!m || !m[1].trim()) return rep('Utilise : !ordre interdire "examen corrigé" supprimer\n(ou avertir, par défaut)');
    data.compteur += 1;
    liste.push({ id: data.compteur, type: 'interdire', mot: m[1].trim(), action: (m[2] || 'avertir').toLowerCase() }); sauver();
    return rep(`✅ Ordre ajouté : "${m[1].trim()}" est interdit (${(m[2] || 'avertir').toLowerCase()}).`);
  }
  if (sub === 'ignorer') {
    const cible = ctx.msg.mentionedIds[0];
    if (!cible) return rep('Utilise : !ordre ignorer @membre\nTague une vraie personne en bleu.');
    if (estAdmin(chat, numDe(cible), cible)) return rep('❌ On ne peut pas ignorer un admin');
    data.ignores[id + '|' + numDe(cible)] = true;
    logAction('ignorer', chat, ctx.numero, cible, '');
    return rep(`🙉 Je n'écouterai plus @${numDe(cible)} (ni commandes, ni réponses). Pour annuler : !ordre ecouter @membre`, [cible]);
  }
  if (sub === 'ecouter') {
    const cible = ctx.msg.mentionedIds[0];
    if (!cible) return rep('Utilise : !ordre ecouter @membre');
    delete data.ignores[id + '|' + numDe(cible)];
    logAction('ecouter', chat, ctx.numero, cible, '');
    return rep(`👂 Je réponds de nouveau à @${numDe(cible)}.`, [cible]);
  }
  if (sub === 'fermer') return fermerGroupe({ ...ctx, args: reste });
  if (sub === 'ouvrir') return ouvrirGroupe(ctx);
  if (sub === 'silence') return muter({ ...ctx, args: reste });
  if (sub === 'libre') return demuter(ctx);
  if (sub === 'supprimer') {
    const n = parseInt(reste, 10);
    if (!liste[n - 1]) return rep('Utilise : !ordre supprimer <numéro> (voir !ordres)');
    liste.splice(n - 1, 1); sauver();
    return rep('🗑️ Ordre supprimé.');
  }
  if (a) return ordreLibre(ctx, a);
  rep('Utilise :\n!ordre repondre "mot" "réponse"\n!ordre interdire "mot" supprimer|avertir\n!ordre silence @membre 2h (supprime ses messages)\n!ordre libre @membre\n!ordre ignorer @membre (je ne lui réponds plus)\n!ordre ecouter @membre\n!ordre fermer 10m | !ordre ouvrir\n!ordre supprimer <n>\n!ordres — voir la liste\n(Pour une annonce programmée : !rappel)\nOu écris simplement, par exemple :\n!ordre ferme le groupe 10 minutes');
});
def('ordres', ADM, async ({ chat, rep }) => {
  const l = data.ordres[chat.id._serialized] || [];
  if (!l.length) return rep('Aucun ordre. Voir !ordre');
  rep('📜 *ORDRES*\n\n' + l.map((o, i) => o.type === 'repondre' ? `${i + 1}. 🗨️ "${o.mot}" → "${o.reponse}"` : `${i + 1}. 🚫 "${o.mot}" → ${o.action}`).join('\n'));
});
async function appliquerOrdres(msg, chat, auteur, body, isAdmin) {
  const liste = data.ordres[chat.id._serialized] || [];
  if (!liste.length) return false;
  const t = norm(body);
  for (const o of liste) {
    if (!contientMot(t, [o.mot])) continue;
    if (o.type === 'interdire') {
      if (isAdmin) continue;
      try { await msg.delete(true); } catch (e) {}
      if (o.action === 'avertir') await ajouterAvertissement(auteur, chat, 'Message interdit');
      return true;
    }
    if (o.type === 'repondre') {
      const k = chat.id._serialized + '|' + o.id;
      if (Date.now() - (dernierOrdre.get(k) || 0) < 60000) continue;
      dernierOrdre.set(k, Date.now());
      plafonner(dernierOrdre, 500);
      await msg.reply(String(o.reponse).startsWith('!') ? '👉 ' + o.reponse : o.reponse);
    }
  }
  return false;
}

// ----- Ordres en langage libre : l'IA comprend, TU confirmes avec !oui -----
const enAttente = new Map();
const DUREE_OK = /^\d{1,3}\s*(m|min|h|j|d)$/i;
const nettoyer = (x, n) => String(x || '').replace(/["“”«»\n\r]+/g, ' ').trim().slice(0, n);
async function ordreLibre(ctx, texte) {
  const { chat, rep, numero, msg } = ctx;
  if (!GROQ_KEY) return rep("L'IA n'est pas disponible. Utilise les commandes précises (voir !ordre).");
  const cible = (msg.mentionedIds || [])[0] || null;
  const consigne = `Tu transformes un ordre donné par un admin de groupe WhatsApp en JSON. Réponds UNIQUEMENT par du JSON, sans texte autour.
Actions possibles :
- {"action":"silence","duree":"10m"} : supprimer les messages d'un membre pendant un temps (duree = nombre + m, h ou j, ex 10m, 2h, 1j, ou "toujours"). Pour "faire taire", "empêcher d'écrire", "supprimer ses messages".
- {"action":"libre"} : rendre la parole à un membre.
- {"action":"ignorer"} : le bot ne répond plus à un membre ("ne réponds plus à", "ignore").
- {"action":"ecouter"} : le bot répond de nouveau à un membre.
- {"action":"fermer","duree":"10m"} : fermer le groupe (duree optionnelle).
- {"action":"ouvrir"} : rouvrir le groupe.
- {"action":"interdire","mot":"...","mode":"supprimer"} : interdire un mot ou une expression (mode = "supprimer" ou "avertir").
- {"action":"repondre","mot":"...","reponse":"..."} : répondre automatiquement quand un mot est écrit.
- {"action":"rappel","quand":"18h","texte":"..."} : programmer une annonce (quand = "18h", "25/12 8h" ou "demain 7h30").
Si l'ordre ne correspond à aucune de ces actions (ou demande d'expulser, bannir, effacer des données...), réponds {"action":"inconnu"}.
Le nom du membre est remplacé par @membre : ne l'inclus jamais dans le JSON. N'invente aucun paramètre absent de l'ordre.`;
  try { await chat.sendStateTyping(); } catch (e) {}
  const brut = await demanderIA([{ role: 'system', content: consigne }, { role: 'user', content: texte.replace(/@\d+/g, '@membre').slice(0, 600) }], { temperature: 0, secours: false });
  let o = null;
  try { o = JSON.parse((brut || '').match(/\{[\s\S]*\}/)[0]); } catch (e) {}
  if (!o || !o.action || o.action === 'inconnu') return rep("Je n'ai pas compris cet ordre 😅\nReformule, ou utilise une commande précise (tape !ordre pour la liste).");
  if (['silence', 'libre', 'ignorer', 'ecouter'].includes(o.action) && !cible) return rep("Tague la personne concernée (elle doit apparaître en bleu) et réécris l'ordre.");
  const nom = cible ? `@${numDe(cible)}` : '';
  const duree = o.duree ? String(o.duree).trim() : '';
  let cmd, cargs = '', resume;
  switch (o.action) {
    case 'silence':
      if (duree && !DUREE_OK.test(duree) && !/^toujours$/i.test(duree)) return rep("Je n'ai pas compris la durée. Exemple : 10m, 2h, 1j.");
      cmd = 'mute'; cargs = duree;
      resume = `🔇 Rendre muet ${nom} ${duree ? (/^toujours$/i.test(duree) ? 'sans limite de temps' : 'pendant ' + duree) : 'pendant 1h'} (ses messages seront supprimés)`;
      break;
    case 'libre': cmd = 'unmute'; resume = `🔊 Rendre la parole à ${nom}`; break;
    case 'ignorer': cmd = 'ordre'; cargs = 'ignorer'; resume = `🙉 Ne plus répondre à ${nom} (ni commandes, ni réponses automatiques)`; break;
    case 'ecouter': cmd = 'ordre'; cargs = 'ecouter'; resume = `👂 Répondre de nouveau à ${nom}`; break;
    case 'fermer':
      if (duree && !DUREE_OK.test(duree)) return rep("Je n'ai pas compris la durée. Exemple : 5m, 10m, 1h.");
      cmd = 'fermer'; cargs = duree;
      resume = duree ? `🔒 Fermer le groupe pendant ${duree} (réouverture automatique)` : "🔒 Fermer le groupe jusqu'à !ouvrir";
      break;
    case 'ouvrir': cmd = 'ouvrir'; resume = '🔓 Rouvrir le groupe'; break;
    case 'interdire': {
      const mot = nettoyer(o.mot, 60);
      if (!mot) return rep("Je n'ai pas compris le mot à interdire.");
      const mode = o.mode === 'supprimer' ? 'supprimer' : 'avertir';
      cmd = 'ordre'; cargs = `interdire "${mot}" ${mode}`;
      resume = `🚫 Interdire « ${mot} » (${mode === 'supprimer' ? 'message supprimé' : 'message supprimé + avertissement'})`;
      break;
    }
    case 'repondre': {
      const mot = nettoyer(o.mot, 60), reponse = nettoyer(o.reponse, 300);
      if (!mot || !reponse) return rep("Je n'ai pas compris le mot ou la réponse.");
      cmd = 'ordre'; cargs = `repondre "${mot}" "${reponse}"`;
      resume = `🗨️ Quand quelqu'un écrit « ${mot} », répondre : « ${reponse} »`;
      break;
    }
    case 'rappel': {
      const quand = nettoyer(o.quand, 30), t = nettoyer(o.texte, 300);
      const p = parseQuand(`${quand} ${t}`);
      if (!p || !p.texte || p.quand <= Date.now()) return rep("Je n'ai pas compris la date ou l'heure du rappel (ou elle est passée).");
      cmd = 'rappel'; cargs = `${quand} ${t}`;
      resume = `🔔 Annonce le ${fmtDate(p.quand)} : « ${p.texte} »`;
      break;
    }
    default: return rep("Je n'ai pas compris cet ordre 😅");
  }
  enAttente.set(chat.id._serialized + '|' + numero, { cmd, args: cargs, cible, expire: Date.now() + 120000 });
  plafonner(enAttente, 200);
  rep(`🧠 J'ai compris :\n${resume}\n\nTape *!oui* pour confirmer ou *!non* pour annuler (2 min).`, cible ? [cible] : undefined);
}
def('oui', ADM, async (ctx) => {
  const k = ctx.chat.id._serialized + '|' + ctx.numero;
  const p = enAttente.get(k);
  enAttente.delete(k);
  if (!p || p.expire < Date.now()) return ctx.rep('Rien à confirmer (ou la demande a expiré).');
  try { await COMMANDES.get(p.cmd).run({ ...ctx, msg: { mentionedIds: p.cible ? [p.cible] : [] }, args: p.args }); }
  catch (e) { console.log('Ordre libre :', e.message); ctx.rep("❌ Impossible d'exécuter cet ordre."); }
});
def('non', ADM, async ({ chat, numero, rep }) => {
  const k = chat.id._serialized + '|' + numero;
  if (!enAttente.has(k)) return rep('Rien à annuler.');
  enAttente.delete(k);
  rep('👍 Ordre annulé.');
});
basculer('antiflood', 'antiflood', '🌊 Anti-flood');


async function repondreIA({ rep, chat, auteur, prenom }, question) {
  const maintenant = Date.now();
  if (maintenant - (dernierAppelIA.get(auteur) || 0) < 3000) return rep('Doucement ' + prenom + ' ⏳ attends 3 secondes avant ta prochaine question.');
  dernierAppelIA.set(auteur, maintenant);
  plafonner(dernierAppelIA, 1000);
  try { await chat.sendStateTyping(); } catch (e) {}
  rep(await parlerIA(auteur, prenom, question));
}

client.on('message', async (msg) => {
  try { await traiter(msg); } catch (e) { console.log('Erreur message :', e.message); }
});
// Messages envoyés depuis le compte du bot lui-même (toi, si le bot tourne sur ton numéro)
client.on('message_create', async (msg) => {
  if (!msg.fromMe) return;
  try { await traiter(msg); } catch (e) { console.log('Erreur message_create :', e.message); }
});
async function traiter(msg) {
  if (msg.isStatus || msg.from === 'status@broadcast') return;
  let body = (msg.body || '').trim();
  if (body.startsWith('! ')) body = '!' + body.slice(2).trimStart();
  // Les messages du bot lui-même ne sont traités que s'ils sont des commandes tapées par toi
  if (msg.fromMe && !body.startsWith('!')) return;
  if (body.startsWith('!')) console.log('COMMANDE :', body.slice(0, 50));
  const chat = await msg.getChat();
  const auteur = msg.author || msg.from;
  const contact = await msg.getContact();
  const prenom = contact.pushname || contact.name || 'mon frère';
  const numero = normNum(contact.number || numDe(auteur));
  const estGroupe = chat.isGroup;
  const isAdmin = estGroupe ? estAdmin(chat, numero, auteur) : (estSuper(numero, auteur) || (data.adminsLids || []).includes(numDe(auteur)));
  // Un message du bot qui commencerait par "!" serait relu comme une commande : on le préfixe
  const rep = (texte, mentions) => msg.reply(String(texte).startsWith('!') ? '👉 ' + texte : texte, undefined, mentions ? { mentions } : {});
  if (estGroupe && !isAdmin) {
    if (estMute(chat.id._serialized, auteur)) { try { await msg.delete(true); } catch (e) {} return; }
    if (await moderer(msg, chat, auteur, body)) return;
  }
  if (estGroupe && !msg.fromMe && body && !body.startsWith('!')) noterPourResume(chat, prenom, body);
  if (estGroupe && !isAdmin && data.ignores[chat.id._serialized + '|' + numDe(auteur)]) return;
  if (estGroupe && !msg.fromMe && body && !body.startsWith('!')) {
    if (await appliquerOrdres(msg, chat, auteur, body, isAdmin)) return;
  }
  if (!body.startsWith('!')) return;
  const premier = body.split(/\s+/)[0];
  const nom = premier.slice(1).toLowerCase();
  const args = body.slice(premier.length).trim();
  const cmd = COMMANDES.get(nom);
  if (!cmd) {
    const question = body.slice(1).trim();
    if (question.length < 2) return;
    if (!isAdmin) return rep('🔒 Je réponds seulement aux commandes fun. Tape !menu pour les voir.');
    return repondreIA({ rep, chat, auteur, prenom }, question);
  }
  if (cmd.groupe && !estGroupe) return rep('Cette commande marche seulement dans un groupe.');
  // Membres : seulement les commandes "pub" (fun + menu). Admins : tout, sans limite.
  if (!cmd.pub && !isAdmin) return rep('🔒 Cette commande est réservée aux admins.');
  if (cmd.fun && !isAdmin) {
    if (!data.fun) return rep('🤫 Les commandes fun sont coupées pour le moment.');
    const reste = FUN_COOLDOWN - (Date.now() - (dernierFun.get(auteur) || 0));
    if (reste > 0) return rep(`⏳ Doucement ! Prochaine commande fun dans ${Math.ceil(reste / 60000)} min.`);
    dernierFun.set(auteur, Date.now());
    plafonner(dernierFun, 2000);
  }
  await cmd.run({ msg, chat, auteur, numero, prenom, args, isAdmin, rep });
}
client.initialize().catch((e) => console.log('Échec du démarrage :', e.message));
