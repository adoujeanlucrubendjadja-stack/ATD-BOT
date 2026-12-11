const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const https = require('https');

const NUMERO_BOT = '2250508420390';

const client = new Client({
  authStrategy: new LocalAuth(),
  puppeteer: { 
    headless: true,
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--no-first-run', '--disable-extensions']
  }
});

let codeDemande = false;
client.on('qr', async (qr) => { 
  console.log('QR_CODE_A_SCANNER:');
  console.log('OUVRE CE LIEN POUR VOIR LE QR PROPRE :');
  console.log('https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=' + encodeURIComponent(qr));
  qrcode.generate(qr, { small: true });
  if(!codeDemande){
    codeDemande = true;
    setTimeout(async () => {
      try{
        const code = await client.requestPairingCode(NUMERO_BOT);
        console.log('==========================================');
        console.log('CODE DE JUMELAGE POUR ' + NUMERO_BOT + ' :');
        console.log(code);
        console.log('==========================================');
        console.log('Sur ton téléphone : WhatsApp > ... > Appareils liés > Lier un appareil > Lier avec un numéro de téléphone > Tape ce code');
      }catch(e){ console.log('Erreur code jumelage:', e.message); }
    }, 3000);
  }
});
client.on('ready', () => { console.log('Bot REATD-U CI est en ligne ✅'); verifierHeureGroupe(); });
client.on('disconnected', (reason) => { console.log('Bot déconnecté:', reason, 'Je redémarre...'); });
client.on('code', (code) => { console.log('NOUVEAU CODE DE JUMELAGE :', code); });

const avertissements = new Map();
const raisonAvert = new Map();
const stickersEnvoyes = new Map();
const ADMINS = ['225702039307@c.us','225502406373@c.us','225143392002@c.us','225758519598@c.us','225798159848@c.us','225102605484@c.us'];
let groupeDejaFerme = false;
let antilinkActif = true;
let antispamActif = true;
let welcomeActif = true;

let MOTS_INTERDITS = ['betclic','1xbet','paris sportif','vente cheveux','promo','politique','sucre'];
const memoire = new Map();

function getJSON(url){ return new Promise((res,rej)=>{ https.get(url, r=>{let d=''; r.on('data',c=>d+=c); r.on('end',()=>{try{res(JSON.parse(d))}catch(e){res(null)}});}).on('error',rej); }); }
function getText(url){ return new Promise((res,rej)=>{ https.get(url,{headers:{'User-Agent':'Mozilla/5.0'}}, r=>{let d=''; r.on('data',c=>d+=c); r.on('end',()=>res(d));}).on('error',rej); }); }

async function parlerIA(userId, prenom, message){
  if(!memoire.has(userId)) memoire.set(userId, []);
  let hist = memoire.get(userId);
  hist.push({role:'user', content:message});
  if(hist.length>8) hist=hist.slice(-8);
  memoire.set(userId,hist);
  const contexte = `Tu es REATD-BOT, bot du groupe WhatsApp LICENCE 1 REATD-U CI en Côte d'Ivoire. Tu es un jeune ivoirien sympa, drôle, tu parles comme les jeunes d'Abidjan : "ah", "hein", "dja", "c'est comment". Tu aides les étudiants. Règlement : groupe fermé 22h-6h, pas de paris, pas de TikTok, max 3 stickers, 3 avertissements = expulsion. Réponds court, 2-4 phrases max. L'utilisateur s'appelle ${prenom}.\n` + hist.map(m=>`${m.role==='user'?prenom:'BOT'}: ${m.content}`).join('\n') + `\nBOT:`;
  try{
    const rep = await getText(`https://text.pollinations.ai/${encodeURIComponent(contexte)}?model=openai`);
    let reponse = rep.trim().slice(0,1000);
    if(!reponse || reponse.length<2) throw new Error('vide');
    hist.push({role:'assistant', content:reponse}); memoire.set(userId,hist);
    return reponse;
  }catch(e){
    const t=message.toLowerCase();
    if(t.includes('bonjour')||t.includes('salut')) return `Salut ${prenom} ! 👋 C'est comment ? Tu vas bien ?`;
    if(t.includes('ça va')||t.includes('ca va')) return `Je vais bien oh ${prenom}, et toi même ?`;
    if(t.includes('reglement')) return `📜 Règlement : Fermé 22h-6h, pas de paris, pas de TikTok, max 3 stickers. 3 avertissements = expulsion.`;
    return `Ah je vois ${prenom}... Explique-moi un peu plus, je veux t'aider.`;
  }
}

async function ajouterAvertissement(userId, chat, raison){
  try{
    let nb=(avertissements.get(userId)||0)+1;
    avertissements.set(userId,nb);
    raisonAvert.set(userId,raison);
    if(nb>=3){
      await chat.sendMessage(`🚨 @${userId.split('@')[0]} 3/3 avertissements (${raison}). Expulsion.`,{mentions:[userId]});
      try{ await chat.removeParticipants([userId]); }catch(e){}
      avertissements.delete(userId); raisonAvert.delete(userId);
    }else{
      await chat.sendMessage(`⚠️ Avertissement ${nb}/3 pour @${userId.split('@')[0]} : ${raison}`,{mentions:[userId]});
    }
  }catch(e){ console.log('Erreur avertissement', e.message); }
}

async function verifierHeureGroupe(){
  try{
    const chats=await client.getChats();
    for(let chat of chats){
      if(!chat.isGroup) continue;
      const heure=new Date().getHours();
      const doitEtreFerme=(heure>=22||heure<6);
      if(doitEtreFerme && !groupeDejaFerme){ await chat.setMessagesAdminsOnly(true); await chat.sendMessage('🌙 *GROUPE FERMÉ* 🌙\nIl est 22h. Fermé jusqu\'à 6h.'); groupeDejaFerme=true; }
      if(!doitEtreFerme && groupeDejaFerme){ await chat.setMessagesAdminsOnly(false); await chat.sendMessage('☀️ *GROUPE OUVERT* ☀️\nIl est 6h. Vous pouvez parler !'); groupeDejaFerme=false; }
    }
  }catch(e){}
}
setInterval(verifierHeureGroupe, 60*1000);

client.on('group_join', async (n)=>{ try{ if(!welcomeActif) return; const chat=await n.getChat(); for(let id of n.recipientIds) chat.sendMessage(`👋 Bienvenue @${id.split('@')[0]} dans LICENCE 1 REATD-U CI !\nPrésente-toi : Nom, Filière.\nTape !menu`,{mentions:[id]}); }catch(e){} });

const BLAGUES=["Pourquoi les plongeurs plongent en arrière ? Sinon ils tombent dans le bateau 😂","Que dit un bit à un autre bit ? On se retrouve dans le bus !","Quel est le comble pour un électricien ? De ne pas être au courant !"];
const DEFIS=["Envoie un vocal où tu chantes 🎤","Change ta photo de profil pendant 1h 😂","Fais un compliment à la personne avant toi ❤️"];
const QUIZ=[{q:"Capitale de la Côte d'Ivoire ?",a:"Yamoussoukro",opts:["Abidjan","Yamoussoukro","Bouaké","Korhogo"]},{q:"12 x 8 = ?",a:"96",opts:["86","96","108","88"]}];

async function menuText(){
  return `📋 *REATD-BOT - MENU*\n\n💬 *PARLER AU BOT*\nMets ! devant ce que tu dis\nEx: !salut tu vas bien ?\n\n🎭 *FUN*\n!blagues | !quiz | !dice | !dare\n!compatibilite @a @b | !def <mot>\n!tr <langue> <texte> | !meteo <ville>\n!stik | !give\n\n🛡️ *ADMIN*\n!tagall | !kick @membre | !add <num>\n!promote / !demote | !groupinfo\n!antilink on/off | !antispam on/off\n!welcome on/off | !broadcast\n!fermer / !ouvrir\n\n🚫 *MOTS INTERDITS*\n!addmot <mot> | !delmot <mot> | !listemots\n\n⚠️ *AVERTISSEMENTS*\n!warnlist | !warn @membre | !mesavertissements\n!resetwarn @membre / !pardon @membre`;
}

client.on('message', async (msg)=>{
  try{
    if(msg.fromMe) return;
    const chat=await msg.getChat();
    const auteur=msg.author||msg.from;
    let body=msg.body.trim();
    let texte=body.toLowerCase();
    const contact=await msg.getContact();
    const prenom=contact.pushname||'mon frère';
    const isSuperAdmin=ADMINS.includes(auteur);

    if(!chat.isGroup){
      if(texte==='!menu' || texte==='.menu' || texte==='menu'){ await msg.reply(await menuText()); return; }
      if(body.startsWith('!') || body.startsWith('.')){
        if(body.startsWith('!')){ body='.'+body.slice(1); texte=body.toLowerCase(); }
        if(await gererCommandes(msg,chat,auteur,body,texte)) return;
        const question=body.slice(1).trim();
        if(question && !['menu'].includes(question.split(' ')[0].toLowerCase())){
          await chat.sendStateTyping();
          const rep=await parlerIA(auteur,prenom,question);
          await msg.reply(rep); return;
        }
        return;
      }
      await chat.sendStateTyping();
      const rep=await parlerIA(auteur,prenom,body);
      await msg.reply(rep); return;
    }

    let isAdmin=false;
    try{ const p=chat.participants.find(x=>x.id._serialized===auteur); if(p&&p.isAdmin) isAdmin=true; if(ADMINS.includes(auteur)) isAdmin=true; }catch(e){}

    if(body.startsWith('!')){
      const question = body.slice(1).trim();
      if(!question){ await msg.reply('Oui ? Dis-moi quelque chose après le !\nExemple : !salut tu vas bien ?'); return; }
      const mot = question.split(' ')[0].toLowerCase();
      const commandesAvecPoint = ['menu','reglement','avertissements','mesavertissements','warnlist','warn','tagall','kick','add','promote','demote','groupinfo','antilink','antispam','welcome','broadcast','fermer','ouvrir','blagues','quiz','dice','dare','compatibilite','def','tr','meteo','stik','give','addmot','delmot','listemots','resetwarn','pardon','delwarn','effacer','supprimerwarn','ai','help','aide'];
      if(!commandesAvecPoint.includes(mot)){
        await chat.sendStateTyping();
        const rep = await parlerIA(auteur, prenom, question);
        await msg.reply(rep);
        return;
      }
      body = '.' + question;
      texte = body.toLowerCase();
    }

    const onLuiParle = msg.mentionedIds.includes(client.info.wid._serialized) || texte.startsWith('bot ') || texte.startsWith('bot,') || texte==='bot';
    if(onLuiParle && !body.startsWith('.')){
      await chat.sendStateTyping();
      const question = body.replace(/bot/gi,'').trim() || 'salut';
      const rep = await parlerIA(auteur, prenom, question);
      await msg.reply(rep); return;
    }

    if(body.startsWith('.')){
      const cmd=body.split(' ')[0].toLowerCase();
      const args=body.slice(cmd.length).trim();

      if(cmd==='.menu'){ await msg.reply(await menuText()); return; }
      if(cmd==='.ai'){ if(!args){await msg.reply('Pose une question : !ai C\'est quoi la licence 1 ?');return;} await chat.sendStateTyping(); const rep=await parlerIA(auteur,prenom,args); await msg.reply(rep); return; }

      if(cmd==='.addmot'){
        if(!isSuperAdmin && !isAdmin){ await msg.reply('❌ Seuls les admins peuvent ajouter un mot interdit'); return; }
        if(!args){ await msg.reply('Utilisation : !addmot sucre'); return; }
        const mot=args.toLowerCase();
        if(MOTS_INTERDITS.includes(mot)){ await msg.reply(`Le mot "${mot}" est déjà interdit.`); return; }
        MOTS_INTERDITS.push(mot);
        await msg.reply(`✅ Le mot *"${mot}"* est maintenant interdit !`);
        return;
      }
      if(cmd==='.delmot'){
        if(!isSuperAdmin && !isAdmin){ await msg.reply('❌ Seuls les admins'); return; }
        const mot=args.toLowerCase();
        MOTS_INTERDITS=MOTS_INTERDITS.filter(m=>m!==mot);
        await msg.reply(`✅ Le mot *"${mot}"* n'est plus interdit.`);
        return;
      }
      if(cmd==='.listemots'){ await msg.reply(`🚫 *MOTS INTERDITS (${MOTS_INTERDITS.length})*\n\n${MOTS_INTERDITS.map(m=>`• ${m}`).join('\n')}`); return; }

      if(cmd==='.warnlist' || cmd==='.listewarn' || cmd==='.avertis'){
        if(avertissements.size===0){ await msg.reply('✅ Aucune personne avertie pour le moment.'); return; }
        let txt=`⚠️ *LISTE DES PERSONNES AVERTIES*\n\n`;
        for(let [userId, nb] of avertissements){
          const raison=raisonAvert.get(userId)||'';
          const part=chat.participants.find(p=>p.id._serialized===userId);
          const nom=part ? `@${part.id.user}` : userId.split('@')[0];
          txt+=`${nom} : *${nb}/3* - ${raison}\n`;
        }
        let mentions=[...avertissements.keys()];
        await chat.sendMessage(txt,{mentions});
        return;
      }
      if(cmd==='.warn'){
        if(!isAdmin && !isSuperAdmin){ await msg.reply('❌ Seuls les admins'); return; }
        let cible=msg.mentionedIds[0];
        if(!cible){ await msg.reply('Utilisation : !warn @membre'); return; }
        let nb=avertissements.get(cible)||0;
        let raison=raisonAvert.get(cible)||'Aucun';
        await msg.reply(`⚠️ *Avertissements de @${cible.split('@')[0]}*\n\nNombre : *${nb}/3*\nDernier motif : ${raison}`);
        return;
      }
      if(cmd==='.mesavertissements' || cmd==='.mesavert' || cmd==='.avertissements'){
        let nb=avertissements.get(auteur)||0;
        let raison=raisonAvert.get(auteur)||'Aucun';
        await msg.reply(`🙋 Tu as *${nb}/3* avertissements.\nDernier motif : ${raison}`);
        return;
      }
      if(cmd==='.resetwarn' || cmd==='.pardon' || cmd==='.delwarn' || cmd==='.effacer' || cmd==='.supprimerwarn'){
        if(!isAdmin && !isSuperAdmin){ await msg.reply('❌ Seuls les admins peuvent effacer les avertissements'); return; }
        let cible=msg.mentionedIds[0];
        if(!cible){ await msg.reply('Utilisation : !resetwarn @membre'); return; }
        avertissements.delete(cible); raisonAvert.delete(cible);
        await msg.reply(`✅ Avertissements de @${cible.split('@')[0]} effacés. Il repart à 0.`);
        return;
      }

      if(cmd==='.tagall'){ if(!isSuperAdmin && !isAdmin){await msg.reply('❌ Seuls les administrateurs');return;} let txt=`📢 *ANNONCE*\n${args||'À tous :'}\n\n`; let mentions=[]; for(let p of chat.participants){txt+=`@${p.id.user} `; mentions.push(p.id._serialized);} await chat.sendMessage(txt,{mentions}); return; }
      if(cmd==='.kick'){ if(!isSuperAdmin && !isAdmin){await msg.reply('❌ Admin seulement');return;} let cible=msg.mentionedIds[0]||(args?args.replace(/[^0-9]/g,'')+'@c.us':null); if(!cible){await msg.reply('!kick @membre');return;} if(ADMINS.includes(cible)){await msg.reply('❌ On ne peut pas expulser un admin');return;} await chat.removeParticipants([cible]); await chat.sendMessage(`👢 @${cible.split('@')[0]} expulsé.`,{mentions:[cible]}); return; }
      if(cmd==='.add'){ if(!isSuperAdmin && !isAdmin){await msg.reply('❌ Admin seulement');return;} let num=args.replace(/[^0-9]/g,''); if(!num){await msg.reply('!add 0702039307');return;} try{await chat.addParticipants([num+'@c.us']); await msg.reply('➕ Ajouté !');}catch(e){await msg.reply('❌ Impossible');} return; }
      if(cmd==='.promote'||cmd==='.demote'){ if(!isSuperAdmin && !isAdmin){await msg.reply('❌ Admin seulement');return;} let cible=msg.mentionedIds[0]; if(!cible){await msg.reply('!promote @membre');return;} try{if(cmd==='.promote') await chat.promoteParticipants([cible]); else await chat.demoteParticipants([cible]); await msg.reply('✅ Fait !');}catch(e){await msg.reply('❌ Erreur');} return; }
      if(cmd==='.groupinfo'){ let admins=chat.participants.filter(p=>p.isAdmin).map(p=>`@${p.id.user}`).join(', '); await msg.reply(`📊 *INFOS*\nNom : ${chat.name}\nMembres : ${chat.participants.length}\nAdmins : ${admins}`); return; }
      if(cmd==='.antilink'){ if(!isSuperAdmin && !isAdmin)return; antilinkActif=args==='on'; await msg.reply(`🔗 Anti-lien ${antilinkActif?'ON ✅':'OFF ❌'}`); return; }
      if(cmd==='.antispam'){ if(!isSuperAdmin && !isAdmin)return; antispamActif=args==='on'; await msg.reply(`⚡ Anti-spam ${antispamActif?'ON ✅':'OFF ❌'}`); return; }
      if(cmd==='.welcome'){ if(!isSuperAdmin && !isAdmin)return; welcomeActif=args==='on'; await msg.reply(`👋 Bienvenue ${welcomeActif?'ON ✅':'OFF ❌'}`); return; }
      if(cmd==='.broadcast'){ if(!isSuperAdmin){await msg.reply('❌ Super Admin seulement');return;} if(!args){await msg.reply('!broadcast ton message');return;} const chats=await client.getChats(); let c=0; for(let cc of chats){if(cc.isGroup){await cc.sendMessage(`📣 *ANNONCE REATD-U CI*\n\n${args}`); c++;}} await msg.reply(`✅ Envoyé dans ${c} groupes.`); return; }
      if(cmd==='.fermer'){ if(!isSuperAdmin && !isAdmin)return; await chat.setMessagesAdminsOnly(true); await msg.reply('🔒 Fermé'); return; }
      if(cmd==='.ouvrir'){ if(!isSuperAdmin && !isAdmin)return; await chat.setMessagesAdminsOnly(false); await msg.reply('🔓 Ouvert'); return; }
      if(cmd==='.reglement'){ await msg.reply('📜 Règlement : Fermé 22h-6h, pas de paris, pas de TikTok, max 3 stickers. 3 avertissements = expulsion.'); return; }

      if(await gererCommandes(msg,chat,auteur,body,texte)) return;
    }

    if(!isAdmin){
      if(msg.type==='sticker' && antispamActif){
        let liste=stickersEnvoyes.get(auteur)||[]; let now=Date.now();
        liste=liste.filter(t=>now-t<60000); liste.push(now); stickersEnvoyes.set(auteur,liste);
        if(liste.length>3){ await msg.delete(true); await chat.sendMessage(`🚫 @${contact.pushname} Plus de 3 stickers en 1 min !`,{mentions:[auteur]}); ajouterAvertissement(auteur,chat,'Spam stickers'); stickersEnvoyes.set(auteur,[]); }
        return;
      }
      if(antilinkActif && (texte.includes('http://')||texte.includes('https://')||texte.includes('tiktok.com')||texte.includes('vt.tiktok'))){ await msg.delete(true); ajouterAvertissement(auteur,chat,'Lien interdit'); return; }
      for(let m of MOTS_INTERDITS) if(texte.includes(m)){ await msg.delete(true); ajouterAvertissement(auteur,chat,`Mot interdit : "${m}"`); return; }
    }
  }catch(e){ console.log('Erreur message:', e.message); }
});

async function gererCommandes(msg,chat,auteur,body,texte){
  try{
    const cmd=body.split(' ')[0].toLowerCase(); const args=body.slice(cmd.length).trim();
    if(cmd==='.blagues'){ await msg.reply('🤣 '+BLAGUES[Math.floor(Math.random()*BLAGUES.length)]); return true; }
    if(cmd==='.dice'){ const n=Math.floor(Math.random()*6)+1; await msg.reply(`🎲 Tu as fait *${n}* ${n===6?'🎉 JACKPOT !':''}`); return true; }
    if(cmd==='.dare'){ await msg.reply('🎯 *DÉFI :*\n'+DEFIS[Math.floor(Math.random()*DEFIS.length)]); return true; }
    if(cmd==='.quiz'){ const q=QUIZ[Math.floor(Math.random()*QUIZ.length)]; let txt=`❓ *QUIZ*\n\n${q.q}\n\n`; q.opts.forEach((o,i)=> txt+=`${['A','B','C','D'][i]}. ${o}\n`); await msg.reply(txt); setTimeout(()=> msg.reply(`✅ Réponse : *${q.a}*`),10000); return true; }
    if(cmd==='.compatibilite'){ const m=msg.mentionedIds; if(m.length<2){await msg.reply('!compatibilite @a @b');return true;} const s=Math.floor(Math.random()*101); await msg.reply(`💘 *COMPATIBILITÉ*\n@${m[0].split('@')[0]} ❤️ @${m[1].split('@')[0]}\n\n*${s}%*`); return true; }
    if(cmd==='.stik'){ if(msg.hasMedia){const media=await msg.downloadMedia(); await chat.sendMessage(media,{sendMediaAsSticker:true});} else if(msg.hasQuotedMsg){const q=await msg.getQuotedMessage(); if(q.hasMedia){const media=await q.downloadMedia(); await chat.sendMessage(media,{sendMediaAsSticker:true});}} else await msg.reply('Envoie une photo avec !stik'); return true; }
    if(cmd==='.def'){ if(!args){await msg.reply('!def informatique');return true;} const d=await getJSON(`https://fr.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(args)}`); if(!d||!d.extract) await msg.reply('❌ Pas trouvé'); else await msg.reply(`📖 *${d.title}*\n\n${d.extract.slice(0,800)}`); return true; }
    if(cmd==='.tr'){ const p=args.split(' '); if(p.length<2){await msg.reply('!tr en Bonjour');return true;} const lang=p[0]; const txt=p.slice(1).join(' '); try{const d=await getJSON(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${lang}&dt=t&q=${encodeURIComponent(txt)}`); await msg.reply(`🌐 (${lang}) :\n${d[0][0][0]}`);}catch(e){await msg.reply('❌ Erreur');} return true; }
    if(cmd==='.meteo'){ if(!args){await msg.reply('!meteo Abidjan');return true;} try{const d=await getJSON(`https://wttr.in/${encodeURIComponent(args)}?format=j1`); const c=d.current_condition[0]; await msg.reply(`🌤️ *Météo ${args}*\n🌡️ ${c.temp_C}°C\n💧 Humidité ${c.humidity}%\n☁️ ${c.weatherDesc[0].value}`);}catch(e){await msg.reply('❌ Ville introuvable');} return true; }
    if(cmd==='.give'){ if(msg.hasQuotedMsg){const q=await msg.getQuotedMessage(); if(q.hasMedia){const media=await q.downloadMedia(); await chat.sendMessage(media);}} else await msg.reply('Réponds à un média avec !give'); return true; }
    return false;
  }catch(e){ console.log('Erreur commande:', e.message); return true; }
}
client.initialize();
