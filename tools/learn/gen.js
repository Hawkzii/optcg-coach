// whole games between real tournament lists; every card in every zone at the start of every turn
const fs=require('fs'),vm=require('vm'),R='/home/claude/optcg-coach/',[,,out,seed,secs]=process.argv;
const box=vm.createContext({console,structuredClone,setTimeout,clearTimeout,TextEncoder,TextDecoder,URL,performance});vm.runInContext('var self=globalThis;',box);
for(const f of ['src/engine.js','src/games.js','rules/rules.js','src/full.js'])vm.runInContext(fs.readFileSync(R+f,'utf8'),box);
box.cards=JSON.parse(fs.readFileSync(R+'data/cards.json'));vm.runInContext('Games.loadCards(cards)',box);
box.lists=Object.values(JSON.parse(fs.readFileSync(R+'data/lists.json')));let buf=[];box.put=l=>{buf.push(l);if(buf.length>20){fs.appendFileSync(out,buf.join('\n')+'\n');buf=[]}};box.S=+seed;box.MS=+secs*1000;
vm.runInContext(`(async()=>{const O=OPE,D=lists.flatMap(l=>l.T).map((t,id)=>({id,leader:t[1],cards:t[4].split(' ').flatMap(x=>{const[i,n]=x.split(':');return Array(+n).fill(i)})})).filter(d=>d.cards.length===50&&O.cards.get(d.leader)&&d.cards.every(c=>O.cards.get(c)));
const all=[...new Set(Object.keys(Object.fromEntries(cards.map(c=>[c[0],1]))))].filter(c=>O.cards.get(c)).map(c=>({c,...Games.card(c)})),LD=all.filter(c=>c.cat==='L'),PO=all.filter(c=>c.cat!=='L');
const col=c=>[].concat(c.colors||c.color||[]).join('/').split(/[\/ ,]+/).filter(Boolean),tr=c=>[].concat(c.types||c.traits||[]).join('/').split('/').map(x=>x.trim()).filter(Boolean);
if(S===0)console.log(LD.length,'leaders',PO.length,'cards');
const made=()=>{const l=pk(LD),C=col(l),TT=new Set(tr(l)),ok=PO.filter(c=>col(c).some(x=>C.includes(x))),kin=ok.filter(c=>tr(c).some(t=>TT.has(t))),n={},nn=new Set(),W=rnd()<.75&&kin.length>12?.7:.25;let L=[],g=0;while(L.length<50&&g++<900){const c=pk(rnd()<W&&kin.length?kin:ok);if(n[c.c])continue;const lo=L.filter(x=>Games.card(x).cost>=7).length;if(c.cost>=7&&lo>=8)continue;const q=Math.min(50-L.length,rnd()<.75?4:2);n[c.c]=q;for(let i=0;i<q;i++)L.push(c.c)}return L.length===50?{id:-1,leader:l.c,cards:L}:made()};
const by={};D.forEach(d=>(by[d.leader]??=[]).push(d));const L=Object.keys(by);if(S===0){console.log(D.length,'decks',L.length,'leaders',new Set(D.flatMap(d=>d.cards)).size,'cards')}
let r=S*7919+13;const rnd=()=>{r=(r*1103515245+12345)&0x7fffffff;return r/0x7fffffff},pk=a=>a[Math.floor(rnd()*a.length)],t0=Date.now();let k=0,bad=0;
const don=P=>P.activeDon!=null?P.activeDon.length??P.activeDon:0;
const zone=P=>({l:P.life.map(c=>c.cardNumber+(c.faceUp?'+':'')),h:P.hand.map(c=>c.cardNumber),b:P.board.map(c=>c.cardNumber+(c.rested?'-':'')),s:P.stage?P.stage.cardNumber:0,a:P.activeDon?.length??-1,r:P.restedDon?.length??-1,d:P.deck.length,t:P.trash.length});
if(S===0){const a=D[0],b=D[9];const s=O.createGame({gameId:'x',seed:'x',p1:{leader:a.leader,cards:a.cards},p2:{leader:b.leader,cards:b.cards},startingPlayer:'p1'});console.log(Object.keys(s.players.p1),Object.keys(s.players.p1.hand[0]||{}))}
while(Date.now()-t0<MS){k++;const u=rnd()<.6,a=u?made():pk(by[pk(L)]),b=u||rnd()<.15?made():pk(by[pk(L)]);try{const ag={p1:new O.local.RegistryRulesAgent(a.leader),p2:new O.local.RegistryRulesAgent(b.leader)};let s=O.createGame({gameId:'v'+S+'_'+k,seed:'v'+S+'_'+k,p1:{leader:a.leader,cards:a.cards},p2:{leader:b.leader,cards:b.cards},startingPlayer:k%2?'p1':'p2'}),i=0,T=[],ln=0;
while(s.phase!=='finished'&&i++<4000){if(s.phase==='main'&&s.turn!==ln&&s.activePlayer===s.turnPlayerId){ln=s.turn;T.push([s.turn,s.turnPlayerId==='p1'?1:2,zone(s.players.p1),zone(s.players.p2)])}const x=await ag[s.activePlayer].chooseAction(O.observe(s,s.activePlayer));s=Full.settle(O.applyAction(s,{...x,revision:s.revision}).state)}
if(s.phase==='finished'&&s.winner)put(JSON.stringify({w:s.winner==='p1'?1:2,f:k%2?1:2,A:[a.id,a.leader],B:[b.id,b.leader],T}));else bad++}catch(e){bad++;if(bad<4)console.log(e.message)}}console.log('games',k,'bad',bad)})()`,box);
process.on('exit',()=>buf.length&&fs.appendFileSync(out,buf.join('\n')+'\n'));
