const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const https = require('https');

const client = new Client({
  authStrategy: new LocalAuth(),
  puppeteer: { headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--disable-extensions'] },
  webVersionCache: { type: 'remote', remotePath: 'https://raw.githubusercontent.com/wppconnect-team/wa-version/main/html/2.2412.54.html' },
  authTimeoutMs: 120000,
  qrMaxRetries: 0
});

const PAIRING_NUMBER = (process.env.PAIRING_NUMBER || '2250508420390').replace(/[^0-9]/g,'');

// === CORRECTION CODE DE JUMELAGE ===
let pairingDemande = false;
client.on('qr', async (qr) => {
  console.log('QR recu, demande du code de jumelage...');
  qrcode.generate(qr, { small: true });
  if (pairingDemande) return;
  pairingDemande = true;
  try {
    await new Promise(r => setTimeout(r, 5000));
    const code = await client.requestPairingCode(PAIRING_NUMBER);
    console.log(`\n====================`);
    console.log(`CODE DE JUMELAGE POUR ${PAIRING_NUMBER} :`);
    console.log(code);
    console.log(`====================\n`);
    console.log(`Sur le telephone : WhatsApp > Appareils lies > Lier avec un numero > entre ce code`);
  } catch(e) {
    console.log('Erreur demande code :', e.message);
    pairingDemande = false;
  }
});
client.on('ready', () => { console.log('Bot REATD-U CI en ligne ✅'); pairingDemande = false; verifierHeureGroupe(); });
client.on('auth_failure', m => console.log('Auth fail', m));
client.on('disconnected', (r) => { console.log('Deconnecte :', r); pairingDemande = false; });

const avertissements = new Map();
const stickersEnvoyes = new Map();
const memoire = new Map();
const memoireLongue = new Map();
const memoireGroupe = new Map();

const ADMINS = ['225702039307@c.us','225502406373@c.us','225143392002@c.us','225758519598@c.us','225798159848@c.us','225102605484@c.us'];
let groupeDejaFerme = false;
let antilinkActif = true;
let antispamActif = true;
let welcomeActif = true;

const INSULTES = ['idiot','con','imbécile','bête','fdp','pute','merde','connard','batard','bâtard'];
const MOTS_INTERDITS = ['betclic','1xbet','paris sportif','vente cheveux','promo','politique'];

function getJSON(url) {
  return new Promise((res, rej) => {
    https.get(url, r => { let d=''; r.on('data',c=>d+=c); r.on('end',()=>{ try{res(JSON.parse(d))}catch(e){res(null)} }); }).on('error', rej);
  });
}
function getText(url) {
  return new Promise((res, rej) => {
    https.get(url, {headers:{'User-Agent':'Mozilla/5.0'}}, r => { let d=''; r.on('data',c=>d+=c); r.on('end',()=>res(d)); }).on('error', rej);
  });
}

// === FIX ADMIN V2 ===
function estAdmin(chat, auteur) {
  try {
    const numAuteur = auteur.split('@')[0].replace(/[^0-9]/g,'');
    for (let p of chat.participants) {
      const numP = (p.id.user || p.id._serialized.split('@')[0]).replace(/[^0-9]/g,'');
      if (numP === numAuteur && p.isAdmin) return true;
      if (p.id._serialized === auteur && p.isAdmin) return true;
    }
    for (let a of ADMINS) { if (a.split('@')[0].replace(/[^0-9]/g,'') === numAuteur) return true; }
  } catch(e){}
  return false;
}
function estSuperAdmin(auteur) {
  try {
    const n = auteur.split('@')[0].replace(/[^0-9]/g,'');
    for (let a of ADMINS) { if (a.split('@')[0].replace(/[^0-9]/g,'') === n) return true; }
  } catch(e){}
  return false;
}

// === CERVEAU IA V2 ===
async function parlerIA(userId, prenom, message) {
  if (!memoireLongue.has(userId)) memoireLongue.set(userId, { prenom: prenom, infos: [] });
  let profil = memoireLongue.get(userId);
  profil.prenom = prenom;
  const t = message.toLowerCase();
  if (t.includes('je m appelle') || t.includes("je m'appelle") || t.includes('moi c est')) profil.infos.push(message);
  if (t.includes('je suis en') || t.includes('licence') || t.includes('l1') || t.includes('l2')) profil.infos.push(message);

  if (!memoire.has(userId)) memoire.set(userId, []);
  let hist = memoire.get(userId);
  hist.push({ role: 'user', content: message });
  if (hist.length > 15) hist = hist.slice(-15);
  memoire.set(userId, hist);

  const contexte = `Tu es REATD-BOT, bot du groupe LICENCE 1 REATD-U CI en Côte d'Ivoire. Tu es un jeune ivoirien de 20 ans, sympa, drôle, intelligent. Tu parles français + nouchi naturellement (dja, c'est comment, faut pas, tchai, enjailler, go) mais tu restes poli, jamais d'insultes.
REGLES: Groupe fermé 22h à 6h, pas de paris (1xbet, betclic), pas de TikTok, pas de liens, pas d'insultes, max 3 stickers en 1 min, 3 avertissements = expulsion.
PERSONNE: Prénom ${profil.prenom}, Infos: ${profil.infos.join(' | ') || 'Rien encore'}
STYLE: Réponds court 2-4 phrases sauf si cours demandé. Si cours (maths, info, anglais, compta), explique simplement avec un exemple. Ne dis JAMAIS "en tant qu'IA". Si tu ne sais pas, dis "demande à un admin".
Conversation:\n` + hist.map(m => `${m.role === 'user' ? profil.prenom : 'BOT'}: ${m.content}`).join('\n') + `\nBOT:`;

  try {
    const rep = await getText(`https://text.pollinations.ai/${encodeURIComponent(contexte)}?model=openai`);
    let reponse = (rep || '').trim().slice(0, 1000);
    if (!reponse || reponse.length < 2 || reponse.toLowerCase().includes('404') || reponse.toLowerCase().includes('not found')) throw new Error('vide');
    hist.push({ role: 'assistant', content: reponse });
    memoire.set(userId, hist);
    return reponse;
  } catch(e) {
    if (t.includes('bonjour') || t.includes('salut') || t.includes('yo') || t.includes('cc')) return `Salut ${profil.prenom} ! 👋 C'est comment ? Tu vas bien ? Tu as besoin de quoi ?`;
    if (t.includes('ça va') || t.includes('ca va')) return `Je vais bien oh ${profil.prenom}, merci ! Et toi même, c'est comment ? Tu as cours aujourd'hui ?`;
    if (t.includes('qui es tu') || t.includes('ton nom')) return `Moi c'est REATD-BOT 🤖, le bot du groupe LICENCE 1. Tape !menu pour voir tout ce que je sais faire.`;
    if (t.includes('merci')) return `De rien ${profil.prenom} 😊 C'est mon travail.`;
    if (t.includes('cours') || t.includes('examen') || t.includes('reviser') || t.includes('réviser')) return `Dis-moi c'est quel cours qui te fatigue ${profil.prenom} ? Maths, info, anglais ? Explique-moi ce que tu n'as pas compris.`;
    if (t.includes('blague')) return `Pourquoi les poissons n'aiment pas le foot ? Ils ont peur des filets ! 😂 Tu veux une autre ?`;
    if (t.includes('reglement') || t.includes('règlement') || t.includes('regle')) return `📜 Règlement : Fermé 22h-6h, pas de paris, pas de TikTok, pas d'insultes, max 3 stickers. 3 avertissements = expulsion.`;
    return `Ah je vois ${profil.prenom}... Explique-moi un peu plus, je veux bien comprendre pour t'aider.`;
  }
}

async function ajouterAvertissement(userId, chat, raison) {
  let nb = (avertissements.get(chat.id._serialized + '_' + userId) || 0) + 1;
  avertissements.set(chat.id._serialized + '_' + userId, nb);
  if (nb >= 3) {
    await chat.sendMessage(`🚨 @${userId.split('@')[0]} 3/3 avertissements (${raison}). Expulsion.`, { mentions: [userId] });
    try { await chat.removeParticipants([userId]); } catch(e){}
    avertissements.delete(chat.id._serialized + '_' + userId);
  } else {
    await chat.sendMessage(`⚠️ Avertissement ${nb}/3 pour @${userId.split('@')[0]} : ${raison}`, { mentions: [userId] });
  }
}

async function verifierHeureGroupe() {
  try {
    const chats = await client.getChats();
    for (let chat of chats) {
      if (!chat.isGroup) continue;
      const heure = new Date().getHours();
      const doitEtreFerme = (heure >= 22 || heure < 6);
      if (doitEtreFerme && !groupeDejaFerme) {
        await chat.setMessagesAdminsOnly(true);
        await chat.sendMessage('🌙 *GROUPE FERMÉ* 🌙\nIl est 22h. Fermé jusqu\'à 6h. Seuls les admins peuvent parler.');
        groupeDejaFerme = true;
      }
      if (!doitEtreFerme && groupeDejaFerme) {
        await chat.setMessagesAdminsOnly(false);
        await chat.sendMessage('☀️ *GROUPE OUVERT* ☀️\nIl est 6h. Vous pouvez parler !');
        groupeDejaFerme = false;
      }
    }
  } catch(e){}
}
setInterval(verifierHeureGroupe, 60*1000);

client.on('group_join', async (n) => {
  if (!welcomeActif) return;
  const chat = await n.getChat();
  for (let id of n.recipientIds) chat.sendMessage(`👋 Bienvenue @${id.split('@')[0]} dans LICENCE 1 REATD-U CI !\nPrésente-toi : Nom, Filière.\nGroupe fermé 22h-6h. Tape !menu`, { mentions: [id] });
});

const BLAGUES = ["Pourquoi les plongeurs plongent en arrière ? Sinon ils tombent dans le bateau 😂","Que dit un bit à un autre bit ? On se retrouve dans le bus !","Quel est le comble pour un électricien ? De ne pas être au courant !","Pourquoi les poissons n'aiment pas le foot ? Ils ont peur des filets !","Toto : Maman à l'école on m'appelle dictionnaire ! Pourquoi ? Parce que je connais tous les mots... sauf les réponses 😅"];
const DEFIS = ["Envoie un vocal où tu chantes 🎤","Change ta photo de profil pendant 1h 😂","Fais un compliment à la personne avant toi ❤️","Écris ton prénom à l'envers 3 fois"];
const QUIZ = [
  {q:"Capitale de la Côte d'Ivoire ?", a:"Yamoussoukro", opts:["Abidjan","Yamoussoukro","Bouaké","Korhogo"]},
  {q:"12 x 8 = ?", a:"96", opts:["86","96","108","88"]},
  {q:"Plus grand océan ?", a:"Pacifique", opts:["Atlantique","Indien","Pacifique","Arctique"]},
];

function menuText() {
  return `📋 *REATD-BOT - MENU*\n\n💬 *DISCUSSION*\nParle-moi normalement ! En privé je réponds à tout.\nDans le groupe : @Bot + ta question\n🤖 *!ai <question>* — Parler à l'IA\n📋 *!resume* — Résumer le groupe\n🔍 *!testadmin* — Vérifier si tu es admin\n\n🎭 *!blagues* — Blague\n❓ *!quiz* — Quiz\n🎲 *!dice* — Dé\n💘 *!compatibilite @a @b*\n🎯 *!dare* — Défi\n📖 *!def <mot>* — Définition\n🌐 *!tr <langue> <texte>* — Traduire\n🎭 *!stik* — Photo en sticker\n🌤️ *!meteo <ville>* — Météo\n\n🛡️ *ADMIN*\n📢 *!tagall* | 👢 *!kick @membre* | ➕ *!add <num>*\n👑 *!promote / !demote* | 📊 *!groupinfo*\n⚠️ *!warn @membre* | 🔄 *!resetwarn @membre* | 📋 *!warnlist*\n🔗 *!antilink on/off* | ⚡ *!antispam on/off*\n👋 *!welcome on/off* | 🔒 *!fermer* | 🔓 *!ouvrir*`;
}

client.on('message', async (msg) => {
  if (msg.fromMe) return;
  const chat = await msg.getChat();
  const auteur = msg.author || msg.from;
  const body = msg.body.trim();
  const texte = body.toLowerCase();
  const contact = await msg.getContact();
  const prenom = contact.pushname || contact.name || 'mon frère';

  if (chat.isGroup && !body.startsWith('!') && !body.startsWith('.')) {
    if (!memoireGroupe.has(chat.id._serialized)) memoireGroupe.set(chat.id._serialized, []);
    let arr = memoireGroupe.get(chat.id._serialized);
    arr.push(`${prenom}: ${body.slice(0,150)}`);
    if (arr.length > 100) arr = arr.slice(-100);
    memoireGroupe.set(chat.id._serialized, arr);
  }

  if (!chat.isGroup) {
    if (texte === '!menu' || texte === '.menu') { msg.reply(menuText()); return; }
    if (body.startsWith('!') || body.startsWith('.')) { if (await gererCommandes(msg, chat, auteur, body, texte)) return; }
    await chat.sendStateTyping();
    const rep = await parlerIA(auteur, prenom, body);
    msg.reply(rep);
    return;
  }

  let isAdmin = estAdmin(chat, auteur);
  let isSuperAdmin = estSuperAdmin(auteur);

  const onLuiParle = msg.mentionedIds.includes(client.info.wid._serialized) || texte.startsWith('bot ') || texte.startsWith('bot,') || texte === 'bot';
  if (onLuiParle && !body.startsWith('!') && !body.startsWith('.')) {
    await chat.sendStateTyping();
    const question = body.replace(/bot/gi, '').trim() || 'salut';
    const rep = await parlerIA(auteur, prenom, question);
    msg.reply(rep);
    return;
  }

  if (body.startsWith('!') || body.startsWith('.')) {
    const cmd = body.split(' ')[0].toLowerCase().replace('!','.'); 
    const args = body.slice(body.split(' ')[0].length).trim();

    if (cmd === '.menu') { msg.reply(menuText()); return; }
    if (cmd === '.ai') {
      if (!args) { msg.reply('Pose une question : !ai C\'est quoi la licence 1 ?'); return; }
      await chat.sendStateTyping();
      const rep = await parlerIA(auteur, prenom, args);
      msg.reply(rep); return;
    }
    if (cmd === '.testadmin') {
      let numMoi = auteur.split('@')[0].replace(/[^0-9]/g,'');
      let trouve = chat.participants.find(p => (p.id.user || '').replace(/[^0-9]/g,'') === numMoi || p.id._serialized === auteur);
      let info = trouve ? `Trouvé : ${trouve.id._serialized} | isAdmin WhatsApp = ${trouve.isAdmin}` : 'PAS TROUVÉ dans participants';
      msg.reply(`🔍 *TEST ADMIN*\n\nTon numéro : ${auteur}\n${info}\nMon calcul : isAdmin = ${isAdmin}\nSuperAdmin = ${isSuperAdmin}\n\nSi isAdmin = true, je te reconnais.`);
      return;
    }
    if (cmd === '.resume' || cmd === '.résumé') {
      let msgs = memoireGroupe.get(chat.id._serialized) || [];
      if (msgs.length === 0) { msg.reply('Aucun message à résumer pour le moment.'); return; }
      await chat.sendStateTyping();
      let promptResume = `Tu es REATD-BOT. Résume cette conversation de groupe en français ivoirien, en 5-6 lignes max, sujets principaux, qui a parlé de quoi, et une petite blague à la fin. Messages:\n${msgs.slice(-50).join('\n')}`;
      try {
        let r = await getText(`https://text.pollinations.ai/${encodeURIComponent(promptResume)}?model=openai`);
        if (!r || r.toLowerCase().includes('404')) throw new Error('vide');
        msg.reply(`📋 *RÉSUMÉ DU GROUPE*\n\n${r.trim().slice(0,1000)}`);
      } catch(e) {
        msg.reply(`📋 *RÉSUMÉ*\n\nIl y a eu ${msgs.length} messages. Derniers sujets :\n${msgs.slice(-10).join('\n')}`);
      }
      return;
    }
    if (cmd === '.tagall') { if(!isAdmin){msg.reply('❌ Admin seulement');return;} let txt=`📢 *ANNONCE*\n${args||'À tous :'}\n\n`; let mentions=[]; for(let p of chat.participants){txt+=`@${p.id.user} `; mentions.push(p.id._serialized);} await chat.sendMessage(txt,{mentions}); return; }
    if (cmd === '.kick') { if(!isAdmin){msg.reply('❌ Admin seulement');return;} let cible=msg.mentionedIds[0]||(args?args.replace(/[^0-9]/g,'')+'@c.us':null); if(!cible){msg.reply('!kick @membre');return;} if(estAdmin(chat, cible)){msg.reply('❌ On ne peut pas expulser un admin');return;} await chat.removeParticipants([cible]); await chat.sendMessage(`👢 @${cible.split('@')[0]} expulsé.`,{mentions:[cible]}); return; }
    if (cmd === '.add') { if(!isAdmin){msg.reply('❌ Admin seulement');return;} let num=args.replace(/[^0-9]/g,''); if(!num){msg.reply('!add 0702039307');return;} try{await chat.addParticipants([num+'@c.us']); msg.reply('➕ Ajouté !');}catch(e){msg.reply('❌ Impossible de l\'ajouter');} return; }
    if (cmd === '.promote' || cmd === '.demote') { if(!isAdmin){msg.reply('❌ Admin seulement');return;} let cible=msg.mentionedIds[0]; if(!cible){msg.reply('!promote @membre');return;} try{if(cmd==='.promote') await chat.promoteParticipants([cible]); else await chat.demoteParticipants([cible]); msg.reply('✅ Fait !');}catch(e){msg.reply('❌ Erreur, je dois être admin');} return; }
    if (cmd === '.groupinfo') { let admins=chat.participants.filter(p=>p.isAdmin).map(p=>`@${p.id.user}`).join(', '); msg.reply(`📊 *INFOS*\nNom : ${chat.name}\nMembres : ${chat.participants.length}\nAdmins : ${admins}`); return; }
    if (cmd === '.antilink'){ if(!isAdmin)return; antilinkActif=args==='on'; msg.reply(`🔗 Anti-lien ${antilinkActif?'ON ✅':'OFF ❌'}`); return; }
    if (cmd === '.antispam'){ if(!isAdmin)return; antispamActif=args==='on'; msg.reply(`⚡ Anti-spam ${antispamActif?'ON ✅':'OFF ❌'}`); return; }
    if (cmd === '.welcome'){ if(!isAdmin)return; welcomeActif=args==='on'; msg.reply(`👋 Bienvenue ${welcomeActif?'ON ✅':'OFF ❌'}`); return; }
    if (cmd === '.warn') { if(!isAdmin){msg.reply('❌ Admin seulement');return;} let cible=msg.mentionedIds[0]; if(!cible){msg.reply('!warn @membre');return;} await ajouterAvertissement(cible, chat, 'Avertissement admin'); return; }
    if (cmd === '.resetwarn') { if(!isAdmin){msg.reply('❌ Admin seulement');return;} let cible=msg.mentionedIds[0]; if(!cible){msg.reply('!resetwarn @membre');return;} avertissements.delete(chat.id._serialized + '_' + cible); msg.reply(`✅ Warns de @${cible.split('@')[0]} réinitialisés.`,{mentions:[cible]}); return; }
    if (cmd === '.warnlist') { if(!isAdmin){msg.reply('❌ Admin seulement');return;} let txt='📋 *WARNLIST*\n\n'; let found=false; for(let [k,v] of avertissements){ if(k.startsWith(chat.id._serialized)){ let uid=k.split('_')[1]; txt+=`@${uid.split('@')[0]} : ${v}/3\n`; found=true; } } if(!found) txt+='Aucun avertissement.'; msg.reply(txt); return; }
    if (cmd === '.fermer'){ if(!isAdmin)return; await chat.setMessagesAdminsOnly(true); msg.reply('🔒 Fermé'); return; }
    if (cmd === '.ouvrir'){ if(!isAdmin)return; await chat.setMessagesAdminsOnly(false); msg.reply('🔓 Ouvert'); return; }
    if (cmd === '.reglement'){ msg.reply('📜 Règlement : Fermé 22h-6h, pas de paris, pas de TikTok, pas d\'insultes, max 3 stickers. 3 avertissements = expulsion.'); return; }
    if (cmd === '.avertissements'){ msg.reply(`Tu as ${avertissements.get(chat.id._serialized + '_' + auteur)||0}/3 avertissements.`); return; }
    if (await gererCommandes(msg, chat, auteur, body, texte)) return;
  }

  if (!isAdmin) {
    if (msg.type === 'sticker' && antispamActif) {
      let liste = stickersEnvoyes.get(auteur) || []; let now = Date.now();
      liste = liste.filter(t => now - t < 60000); liste.push(now); stickersEnvoyes.set(auteur, liste);
      if (liste.length > 3) { await msg.delete(true); chat.sendMessage(`🚫 @${prenom} Plus de 3 stickers en 1 min !`, { mentions: [auteur] }); ajouterAvertissement(auteur, chat, 'Spam stickers'); stickersEnvoyes.set(auteur, []); }
      return;
    }
    if (antilinkActif && (texte.includes('http://') || texte.includes('https://') || texte.includes('tiktok.com') || texte.includes('vt.tiktok'))) { await msg.delete(true); ajouterAvertissement(auteur, chat, 'Lien interdit'); return; }
    for (let m of MOTS_INTERDITS) if (texte.includes(m)) { await msg.delete(true); ajouterAvertissement(auteur, chat, 'Hors-sujet'); return; }
    for (let i of INSULTES) if (texte.includes(i)) { await msg.delete(true); ajouterAvertissement(auteur, chat, 'Insulte'); return; }
  }
});

async function gererCommandes(msg, chat, auteur, body, texte) {
  const cmd = body.split(' ')[0].toLowerCase().replace('!','.');
  const args = body.slice(body.split(' ')[0].length).trim();
  if (cmd === '.blagues') { msg.reply('🤣 ' + BLAGUES[Math.floor(Math.random()*BLAGUES.length)]); return true; }
  if (cmd === '.dice') { const n=Math.floor(Math.random()*6)+1; msg.reply(`🎲 Tu as fait *${n}* ${n===6?'🎉 JACKPOT !':''}`); return true; }
  if (cmd === '.dare') { msg.reply('🎯 *DÉFI :*\n' + DEFIS[Math.floor(Math.random()*DEFIS.length)]); return true; }
  if (cmd === '.quiz') { const q=QUIZ[Math.floor(Math.random()*QUIZ.length)]; let txt=`❓ *QUIZ*\n\n${q.q}\n\n`; q.opts.forEach((o,i)=> txt+=`${['A','B','C','D'][i]}. ${o}\n`); msg.reply(txt); setTimeout(()=> msg.reply(`✅ Réponse : *${q.a}*`),10000); return true; }
  if (cmd === '.compatibilite') { const m=msg.mentionedIds; if(m.length<2){msg.reply('!compatibilite @a @b');return true;} const s=Math.floor(Math.random()*101); msg.reply(`💘 *COMPATIBILITÉ*\n@${m[0].split('@')[0]} ❤️ @${m[1].split('@')[0]}\n\n*${s}%* ${s>80?'Faits l\'un pour l\'autre 😍':s>50?'Il y a quelque chose 👀':'Juste amis 😅'}`); return true; }
  if (cmd === '.stik') { if(msg.hasMedia){const media=await msg.downloadMedia(); await chat.sendMessage(media,{sendMediaAsSticker:true});} else if(msg.hasQuotedMsg){const q=await msg.getQuotedMessage(); if(q.hasMedia){const media=await q.downloadMedia(); await chat.sendMessage(media,{sendMediaAsSticker:true});}} else msg.reply('Envoie une photo avec !stik'); return true; }
  if (cmd === '.def') { if(!args){msg.reply('!def informatique');return true;} const d=await getJSON(`https://fr.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(args)}`); if(!d||!d.extract) msg.reply('❌ Pas trouvé'); else msg.reply(`📖 *${d.title}*\n\n${d.extract.slice(0,800)}`); return true; }
  if (cmd === '.tr') { const p=args.split(' '); if(p.length<2){msg.reply('!tr en Bonjour');return true;} const lang=p[0]; const txt=p.slice(1).join(' '); try{const d=await getJSON(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${lang}&dt=t&q=${encodeURIComponent(txt)}`); msg.reply(`🌐 (${lang}) :\n${d[0][0][0]}`);}catch(e){msg.reply('❌ Erreur');} return true; }
  if (cmd === '.meteo') { if(!args){msg.reply('!meteo Abidjan');return true;} try{const d=await getJSON(`https://wttr.in/${encodeURIComponent(args)}?format=j1`); const c=d.current_condition[0]; msg.reply(`🌤️ *Météo ${args}*\n🌡️ ${c.temp_C}°C\n💧 Humidité ${c.humidity}%\n☁️ ${c.weatherDesc[0].value}`);}catch(e){msg.reply('❌ Ville introuvable');} return true; }
  return false;
}

client.initialize();
