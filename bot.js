// =====================================================================
//  REATD-BOT v10 — LICENCE 1 REATD-U CI
//  Fix démarrage 30000ms + Session v5 neuve
// =====================================================================
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const { Client, LocalAuth } = require('whatsapp-web.js');
const QRCode = require('qrcode');

try {
  for (const l of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
    const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch (e) {}

// ---------- SERVEUR QR EN VRAIE IMAGE ----------
let dernierQR = '';
const serveur = http.createServer(async (req, res) => {
  if (!dernierQR) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end('<h1>Bot en ligne ✅ ou en attente...</h1><p>Rafraichis la page.</p><script>setTimeout(()=>location.reload(), 5000)</script>');
  }
  try {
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
const ADMIN_LIDS = new Set((process.env.ADMIN_LIDS || '').split(',').map(s => s.trim()).filter(Boolean));
const GROQ_KEY = process.env.GROQ_API_KEY || process.env.AI_KEY || '';

const FICHIER = path.join(__dirname, 'data.json');
const data = {
  avertissements: {},
  motsInterdits: ['betclic', '1xbet', 'paris sportif', 'vente cheveux', 'promo', 'politique'],
  antilink: true,
  antispam: true,
  welcome: true,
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
  authStrategy: new LocalAuth({ clientId: 'atd-bot-v5' }),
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
  console.log('Rouvre le lien Railway pour rescanner le QR.');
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

async function ajouterAvertissement(userId, chat, raison) {
  const cle = chat.id._serialized + '|' + userId;
  const nb = (data.avertissements[cle] || 0) + 1;
  const nom = numDe(userId);
  if (nb >= 3) {
    await chat.sendMessage(`🚨 @${nom} 3/3 avertissements (${raison}). Expulsion.`, { mentions: [userId] });
    try { await chat.removeParticipants([userId]); } catch (e) { console.log('Expulsion impossible (bot pas admin ?)'); }
    delete data.avertissements[cle];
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

client.on('group_join', async (n) => {
  try {
    if (!data.welcome) return;
    const chat = await n.getChat();
    for (const id of n.recipientIds) {
      await chat.sendMessage(`👋 Bienvenue @${numDe(id)} dans LICENCE 1 REATD-U CI !\nPrésente-toi : Nom, Filière.\nGroupe fermé 22h-6h. Tape !menu`, { mentions: [id] });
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
function menuText() {
  return `📋 *REATD-BOT - MENU*\n\n💬 *POUR PARLER AVEC MOI*\nMets ! devant ta phrase\nEx : !salut tu vas bien ?\nEx : !c'est quoi la licence 1 ?\n\n🎭 *FUN*\n!blagues — Blague\n!quiz — Quiz (réponds avec !rep A)\n!dice — Dé\n!dare — Défi\n!compatibilite @a @b — Amour (tague 2 vrais noms en bleu)\n\n🔍 *MOTEUR DE RECHERCHE*\n!def <mot> — Définition\n!tr <langue> <texte> — Traduire (ex : !tr anglais Bonjour)\n!meteo <ville> — Météo\n!stik — Photo en sticker\n\n🛡️ *ADMIN*\n!tagall — Appeler tout le monde\n!kick @membre — Expulser\n!add <num> — Ajouter\n!promote / !demote\n!groupinfo — Infos groupe\n!warn @membre — Avertir\n!resetwarn @membre\n!warnlist — Liste warns\n!testadmin — Vérifier admin\n!addadmin @personne — Rendre admin du bot\n!deladmin @personne — Enlever admin du bot\n!adminlist — Voir les admins du bot\n!antilink on/off\n!antispam on/off\n!welcome on/off\n!fermer / !ouvrir\n!reglement\n\n🚫 *MOTS INTERDITS*\n!motlist — Voir mots interdits\n!addmot <mot> — Ajouter mot interdit\n!delmot <mot> — Enlever mot interdit`;
}

const memoire = new Map();
const memoireLongue = new Map();
const dernierAppelIA = new Map();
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
  return `Ah je vois ${prenom}... Explique-moi un peu plus, je veux bien comprendre pour t'aider. Tu parles du groupe ou de tes cours ?`;
}
async function demanderIA(messages) {
  if (GROQ_KEY) {
    try {
      const corps = JSON.stringify({ model: 'llama-3.3-70b-versatile', messages, temperature: 0.7, max_tokens: 500 });
      const r = await requete('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + GROQ_KEY, 'Content-Length': Buffer.byteLength(corps) },
        body: corps, timeout: 20000,
      });
      if (r.status === 200) {
        const j = JSON.parse(r.body);
        const txt = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
        if (txt && txt.trim().length > 1) return txt.trim();
      } else { console.log('Groq erreur status:', r.status); }
    } catch (e) { console.log('Groq erreur:', e.message); }
  }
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
    }
  } catch (e) {}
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
def('menu', {}, async ({ rep }) => rep(menuText()));
def('reglement', {}, async ({ rep }) => rep(REGLEMENT));
def('ai', {}, async ({ rep, args, auteur, prenom, chat }) => {
  if (!args) return rep('Pose une question : !salut tu vas bien ?');
  await repondreIA({ rep, chat, auteur, prenom }, args);
});
def('blagues', {}, async ({ rep }) => rep('🤣 ' + hasard(BLAGUES)));
def('dice', {}, async ({ rep }) => { const n = Math.floor(Math.random() * 6) + 1; rep(`🎲 Tu as fait *${n}* ${n === 6 ? '🎉 JACKPOT !' : ''}`); });
def('dare', {}, async ({ rep }) => rep('🎯 *DÉFI :*\n' + hasard(DEFIS)));
def('quiz', {}, async ({ rep, chat }) => {
  const id = chat.id._serialized;
  if (quizActifs.has(id)) return rep('Un quiz est déjà en cours ! Réponds avec !rep A, B, C ou D.');
  const q = hasard(QUIZ);
  const opts = [...q.opts].sort(() => Math.random() - 0.5);
  const lettre = 'ABCD'[opts.indexOf(q.a)];
  let txt = `❓ *QUIZ*\n\n${q.q}\n\n`;
  opts.forEach((o, i) => (txt += `${'ABCD'[i]}. ${o}\n`));
  txt += '\nRéponds avec *!rep A* (ou B, C, D) — 30 secondes ⏳';
  const quiz = { lettre, reponse: q.a };
  quizActifs.set(id, quiz);
  await rep(txt);
  setTimeout(() => {
    if (quizActifs.get(id) === quiz) { quizActifs.delete(id); chat.sendMessage(`⏰ Temps écoulé ! La réponse était : *${lettre}. ${quiz.reponse}*`).catch(() => {}); }
  }, 30000);
});
def('rep', {}, async ({ rep, chat, args, prenom }) => {
  const quiz = quizActifs.get(chat.id._serialized);
  if (!quiz) return rep("Pas de quiz en cours. Tape !quiz pour en lancer un.");
  const l = args.trim().toUpperCase().charAt(0);
  if (!'ABCD'.includes(l) || !l) return rep('Réponds avec !rep A, B, C ou D.');
  if (l === quiz.lettre) { quizActifs.delete(chat.id._serialized); rep(`🎉 Bravo ${prenom} ! C'était *${quiz.lettre}. ${quiz.reponse}*`); }
  else rep(`❌ Raté ${prenom}, essaie encore !`);
});
def('compatibilite', { groupe: true }, async ({ msg, rep }) => {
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
  if (!args) return rep('!def informatique');
  try {
    const { status, data: d } = await getJSON(`https://fr.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(args)}`);
    if (status === 404 || !d || !d.extract) return rep(`Désolé, je n'ai pas trouvé "${args}". Essaie un autre mot.`);
    if (d.type === 'disambiguation') return rep(`"${args}" a plusieurs sens. Précise un peu plus (ex : ${args} informatique).`);
    rep(`📖 *${d.title}*\n\n${d.extract.slice(0, 800)}`);
  } catch (e) { rep('Je n\'arrive pas à chercher pour le moment, réessaie plus tard.'); }
});
def('tr', {}, async ({ args, rep }) => {
  const p = args.split(/\s+/);
  if (p.length < 2) return rep('!tr anglais Bonjour tout le monde');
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
  if (!args) return rep('!meteo Abidjan');
  try {
    const { data: d } = await getJSON(`https://wttr.in/${encodeURIComponent(args)}?format=j1`);
    if (!d || !d.current_condition) return rep(`Je ne trouve pas la ville "${args}". Essaie Abidjan.`);
    const c = d.current_condition[0];
    rep(`🌤️ *Météo ${args}*\n🌡️ ${c.temp_C}°C\n💧 Humidité ${c.humidity}%\n☁️ ${c.weatherDesc[0].value}`);
  } catch (e) { rep('Le service météo ne répond pas, réessaie dans un moment.'); }
});
def('avertissements', { groupe: true }, async ({ chat, auteur, rep }) => rep(`Tu as ${data.avertissements[chat.id._serialized + '|' + auteur] || 0}/3 avertissements.`));
def('groupinfo', { groupe: true }, async ({ chat, rep }) => {
  const admins = chat.participants.filter((p) => p.isAdmin);
  rep(`📊 *INFOS*\nNom : ${chat.name}\nMembres : ${chat.participants.length}\nAdmins : ${admins.map((p) => '@' + numDe(p.id._serialized)).join(', ')}`, admins.map((p) => p.id._serialized));
});
def('testadmin', { groupe: true }, async ({ chat, numero, auteur, isAdmin, rep }) => {
  const p = chat.participants.find((x) => numDe(x.id._serialized) === numero || x.id._serialized === auteur);
  rep(`🔍 *TEST ADMIN*\n\nTon numéro : ${numero}\nTon LID : ${numDe(auteur)}\n${p ? `Trouvé : ${p.id._serialized} | admin WhatsApp = ${p.isAdmin}` : 'PAS TROUVÉ dans le groupe'}\nSuper-admin = ${SUPER_ADMINS.has(numero) || ADMIN_LIDS.has(numero) || ADMIN_LIDS.has(numDe(auteur)) || (data.adminsLids || []).includes(numDe(auteur))}\nRésultat : isAdmin = ${isAdmin}\nGroq = ${GROQ_KEY ? 'ON ✅' : 'OFF ❌ - ajoute GROQ_API_KEY'}`);
});
const ADM = { admin: true, groupe: true };
def('tagall', ADM, async ({ chat, args }) => {
  let txt = `📢 *ANNONCE*\n${args || 'À tous :'}\n\n`;
  const mentions = [];
  for (const p of chat.participants) { txt += `@${numDe(p.id._serialized)} `; mentions.push(p.id._serialized); }
  await chat.sendMessage(txt, { mentions });
});
def('kick', ADM, async ({ msg, chat, args, rep }) => {
  const cible = msg.mentionedIds[0] || (args ? numeroVersId(args) : null);
  if (!cible) return rep('!kick @membre - tague une vraie personne en bleu, pas @a');
  if (client.info && cible === client.info.wid._serialized) return rep('Je ne peux pas m\'expulser moi-même 😅');
  if (estAdmin(chat, numDe(cible), cible)) return rep('❌ On ne peut pas expulser un admin');
  try { await chat.removeParticipants([cible]); await chat.sendMessage(`👢 @${numDe(cible)} expulsé.`, { mentions: [cible] }); }
  catch (e) { rep('❌ Impossible (je dois être admin du groupe).'); }
});
def('add', ADM, async ({ chat, args, rep }) => {
  const num = normNum(args);
  if (!num) return rep('!add 0702039307');
  try { await chat.addParticipants([num + '@c.us']); rep('➕ Ajouté !'); } catch (e) { rep("❌ Impossible de l'ajouter (numéro invalide, ou je ne suis pas admin)."); }
});
for (const nom of ['promote', 'demote']) {
  def(nom, ADM, async ({ msg, chat, rep }) => {
    const cible = msg.mentionedIds[0];
    if (!cible) return rep(`!${nom} @membre - tague une vraie personne en bleu`);
    try { if (nom === 'promote') await chat.promoteParticipants([cible]); else await chat.demoteParticipants([cible]); rep('✅ Fait !'); }
    catch (e) { rep('❌ Erreur, je dois être admin'); }
  });
}
def('warn', ADM, async ({ msg, chat, rep }) => {
  const cible = msg.mentionedIds[0];
  if (!cible) return rep('!warn @membre - tague une vraie personne en bleu');
  await ajouterAvertissement(cible, chat, 'Avertissement admin');
});
def('resetwarn', ADM, async ({ msg, chat, rep }) => {
  const cible = msg.mentionedIds[0];
  if (!cible) return rep('!resetwarn @membre');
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
def('addadmin', ADM, async ({ msg, chat, rep }) => {
  const cible = msg.mentionedIds[0];
  if (!cible) return rep('Usage : !addadmin @personne - tague une vraie personne en bleu, pas @a');
  const lid = numDe(cible);
  if (!data.adminsLids) data.adminsLids = [];
  if (data.adminsLids.includes(lid) || ADMIN_LIDS.has(lid)) return rep(`@${lid} est déjà admin du bot.`, [cible]);
  data.adminsLids.push(lid); sauver();
  rep(`✅ @${lid} est maintenant super-admin du bot !\nIl peut utiliser toutes les commandes admin.`, [cible]);
});
def('deladmin', ADM, async ({ msg, chat, rep }) => {
  const cible = msg.mentionedIds[0];
  if (!cible) return rep('Usage : !deladmin @personne');
  const lid = numDe(cible);
  if (!data.adminsLids || !data.adminsLids.includes(lid)) return rep(`@${lid} n'est pas dans la liste des admins ajoutés.`, [cible]);
  data.adminsLids = data.adminsLids.filter(x => x !== lid); sauver();
  rep(`❌ @${lid} n'est plus super-admin du bot.`, [cible]);
});
def('adminlist', ADM, async ({ rep }) => {
  const tous = [...new Set([...(data.adminsLids || []), ...ADMIN_LIDS])];
  if (!tous.length) return rep('Aucun super-admin ajouté avec !addadmin.\nSeuls les ADMINS de Railway sont actifs.');
  let txt = `👑 *SUPER-ADMINS DU BOT (${tous.length})*\n\n`;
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
def('fermer', ADM, async ({ chat, rep }) => { try { await chat.setMessagesAdminsOnly(true); rep('🔒 Fermé'); } catch (e) { rep('❌ Je dois être admin.'); } });
def('ouvrir', ADM, async ({ chat, rep }) => { try { await chat.setMessagesAdminsOnly(false); rep('🔓 Ouvert'); } catch (e) { rep('❌ Je dois être admin.'); } });
def('motlist', ADM, async ({ rep }) => rep(`🚫 *MOTS INTERDITS (${data.motsInterdits.length})*\n\n${data.motsInterdits.map((m) => `• ${m}`).join('\n')}\n\nPour ajouter : !addmot <mot>\nPour enlever : !delmot <mot>`));
def('addmot', ADM, async ({ args, rep }) => {
  const mot = args.toLowerCase().trim();
  if (!mot) return rep('!addmot paris');
  if (data.motsInterdits.includes(mot)) return rep(`Le mot "${mot}" est déjà interdit.`);
  data.motsInterdits.push(mot); sauver();
  rep(`✅ Mot ajouté : "${mot}"\nMaintenant si quelqu'un l'écrit, il aura un avertissement.`);
});
def('delmot', ADM, async ({ args, rep }) => {
  const mot = args.toLowerCase().trim();
  if (!mot) return rep('!delmot paris');
  if (!data.motsInterdits.includes(mot)) return rep(`Le mot "${mot}" n'est pas dans la liste.`);
  data.motsInterdits = data.motsInterdits.filter((m) => m !== mot); sauver();
  rep(`✅ Mot enlevé : "${mot}"`);
});

async function repondreIA({ rep, chat, auteur, prenom }, question) {
  const maintenant = Date.now();
  if (maintenant - (dernierAppelIA.get(auteur) || 0) < 8000) return rep('Doucement ' + prenom + ' ⏳ attends quelques secondes avant ta prochaine question.');
  dernierAppelIA.set(auteur, maintenant);
  plafonner(dernierAppelIA, 1000);
  try { await chat.sendStateTyping(); } catch (e) {}
  rep(await parlerIA(auteur, prenom, question));
}

client.on('message', async (msg) => {
  try { await traiter(msg); } catch (e) { console.log('Erreur message :', e.message); }
});
client.on('message_create', async (msg) => {
  if (!msg.fromMe) return;
  try { await traiter(msg); } catch (e) { console.log('Erreur message_create :', e.message); }
});
async function traiter(msg) {
  if (msg.isStatus || msg.from === 'status@broadcast') return;
  let body = (msg.body || '').trim();
  if (body.startsWith('! ')) body = '!' + body.slice(2).trimStart();
  console.log('MESSAGE RECU :', body.slice(0, 50));
  if (msg.fromMe && !body.startsWith('!')) return;
  const chat = await msg.getChat();
  const auteur = msg.author || msg.from;
  const contact = await msg.getContact();
  const prenom = contact.pushname || contact.name || 'mon frère';
  const numero = normNum(contact.number || numDe(auteur));
  const estGroupe = chat.isGroup;
  const isAdmin = estGroupe ? estAdmin(chat, numero, auteur) : (SUPER_ADMINS.has(numero) || ADMIN_LIDS.has(numero) || ADMIN_LIDS.has(numDe(auteur)) || (data.adminsLids || []).includes(numDe(auteur)));
  const rep = (texte, mentions) => msg.reply(texte, undefined, mentions ? { mentions } : {});
  if (estGroupe && !isAdmin) { if (await moderer(msg, chat, auteur, body)) return; }
  if (!body.startsWith('!')) return;
  const premier = body.split(/\s+/)[0];
  const nom = premier.slice(1).toLowerCase();
  const args = body.slice(premier.length).trim();
  const cmd = COMMANDES.get(nom);
  if (!cmd) {
    const question = body.slice(1).trim();
    if (question.length < 2) return;
    return repondreIA({ rep, chat, auteur, prenom }, question);
  }
  if (cmd.groupe && !estGroupe) return rep('Cette commande marche seulement dans un groupe.');
  if (cmd.admin && !isAdmin) return rep('❌ Admin seulement');
  await cmd.run({ msg, chat, auteur, numero, prenom, args, isAdmin, rep });
}
client.initialize().catch((e) => console.log('Échec du démarrage :', e.message));
