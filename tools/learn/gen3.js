// whole games between real tournament lists; every card in every zone at the start of every turn
const fs=require('fs'),vm=require('vm'),R='/home/claude/optcg-coach/',[,,out,seed,secs]=process.argv;
const box=vm.createContext({console,structuredClone,setTimeout,clearTimeout,TextEncoder,TextDecoder,URL,performance});vm.runInContext('var self=globalThis;',box);
for(const f of ['src/engine.js','src/games.js','rules/rules.js','src/full.js'])vm.runInContext(fs.readFileSync(R+f,'utf8'),box);
box.cards=JSON.parse(fs.readFileSync(R+'data/cards.json'));vm.runInContext('Games.loadCards(cards)',box);
box.lists=Object.values(JSON.parse(fs.readFileSync(R+'data/lists.json')));let buf=[];box.put=l=>{buf.push(l);if(buf.length>20){fs.appendFileSync(out,buf.join('\n')+'\n');buf=[]}};box.S=+seed;box.MS=+secs*1000;
vm.runInContext(`globalThis.shown=0;const BLANK={};(async()=>{const O=OPE,D=lists.flatMap(l=>l.T).map((t,id)=>({id,leader:t[1],cards:t[4].split(' ').flatMap(x=>{const[i,n]=x.split(':');return Array(+n).fill(i)})})).filter(d=>d.cards.length===50&&O.cards.get(d.leader)&&d.cards.every(c=>O.cards.get(c)));
const all=[...new Set(Object.keys(Object.fromEntries(cards.map(c=>[c[0],1]))))].filter(c=>O.cards.get(c)).map(c=>({c,...Games.card(c)})),LD=all.filter(c=>c.cat==='L'),PO=all.filter(c=>c.cat!=='L');
const col=c=>[].concat(c.colors||c.color||[]).join('/').split(/[\/ ,]+/).filter(Boolean),tr=c=>[].concat(c.types||c.traits||[]).join('/').split('/').map(x=>x.trim()).filter(Boolean);
if(S===0)console.log(LD.length,'leaders',PO.length,'cards');
const made=()=>{const l=pk(LD),C=col(l),TT=new Set(tr(l)),ok=PO.filter(c=>col(c).some(x=>C.includes(x))),kin=ok.filter(c=>tr(c).some(t=>TT.has(t))),n={},nn=new Set(),W=rnd()<.75&&kin.length>12?.7:.25;let L=[],g=0;while(L.length<50&&g++<900){const c=pk(rnd()<W&&kin.length?kin:ok);if(n[c.c])continue;const lo=L.filter(x=>Games.card(x).cost>=7).length;if(c.cost>=7&&lo>=8)continue;const q=Math.min(50-L.length,rnd()<.75?4:2);n[c.c]=q;for(let i=0;i<q;i++)L.push(c.c)}return L.length===50?{id:-1,leader:l.c,cards:L}:made()};
const by={};D.forEach(d=>(by[d.leader]??=[]).push(d));const L=Object.keys(by);if(S===0){console.log(D.length,'decks',L.length,'leaders',new Set(D.flatMap(d=>d.cards)).size,'cards')}
let r=S*7919+13;const rnd=()=>{r=(r*1103515245+12345)&0x7fffffff;return r/0x7fffffff},pk=a=>a[Math.floor(rnd()*a.length)],t0=Date.now();let k=0,bad=0;
const don=P=>P.activeDon!=null?P.activeDon.length??P.activeDon:0;
const zone=P=>({l:P.life.map(c=>c.cardNumber+(c.faceUp?'+':'')),h:P.hand.map(c=>c.cardNumber),b:P.board.map(c=>c.cardNumber+(c.rested?'-':'')),s:P.stage?P.stage.cardNumber:0,a:P.activeDon?.length??-1,r:P.restedDon?.length??-1,d:P.deck.length,t:P.trash.length});
if(S===0){const a=D[0],b=D[9];const s=O.createGame({gameId:'x',seed:'x',p1:{leader:a.leader,cards:a.cards},p2:{leader:b.leader,cards:b.cards},startingPlayer:'p1'});console.log(Object.keys(s.players.p1),Object.keys(s.players.p1.hand[0]||{}))}
while(Date.now()-t0<MS){k++;const u=rnd()<.6,a=u?made():pk(by[pk(L)]),b=u||rnd()<.15?made():pk(by[pk(L)]);try{const ag={p1:new O.local.RegistryRulesAgent(a.leader),p2:new O.local.RegistryRulesAgent(b.leader)};let s=O.createGame({gameId:'q'+S+'_'+k,seed:'q'+S+'_'+k,p1:{leader:a.leader,cards:a.cards},p2:{leader:b.leader,cards:b.cards},startingPlayer:k%2?'p1':'p2'}),i=0,ln=0;const stop=3+Math.floor(rnd()*10);
while(s.phase!=='finished'&&i++<4000){if(s.phase==='main'&&s.turn!==ln&&s.activePlayer===s.turnPlayerId){ln=s.turn;if(s.turn>=stop)break}const x=await ag[s.activePlayer].chooseAction(O.observe(s,s.activePlayer));s=Full.settle(O.applyAction(s,{...x,revision:s.revision}).state)}
if(s.phase!=='main'||s.turn<stop)continue;
if(S===0&&!globalThis.shown){const c=s.players.p1.board[0]||s.players.p2.board[0];if(c){shown=1;console.log(JSON.stringify(c))}}
for(let v=0;v<5;v++){let z=structuredClone(s);for(const p of['p1','p2']){const P=z.players[p],R=n=>Math.floor(rnd()*n),take=f=>{const t=[];for(let q=0;q<P.deck.length;q++)if(!f||f(P.deck[q].cardNumber))t.push(q);return t.length&&P.deck.length>8?P.deck.splice(t[R(t.length)],1)[0]:null},back=c=>P.deck.splice(R(P.deck.length+1),0,{instanceId:c.instanceId,cardNumber:c.cardNumber});
let d=R(7)-3;while(d<0&&P.hand.length){back(P.hand.splice(R(P.hand.length),1)[0]);d++}while(d>0){const c=take();if(!c)break;P.hand.push(c);d--}
d=[-2,-1,-1,0,0,1,1,2][R(8)];while(d<0&&P.life.length>0){back(P.life.shift());d++}while(d>0&&P.life.length<5){const c=take();if(!c)break;P.life.push(c);d--}
for(let q=P.board.length-1;q>=0;q--)if(rnd()<.25){const c=P.board.splice(q,1)[0];P.restedDon.push(...(c.attachedDon||[]));back(c)}
const cap=P.activeDon.length+P.restedDon.length;d=[0,0,0,1,1,2][R(6)];while(d-->0&&P.board.length<5){const c=take(id=>{const x=Games.card(id);return x.cat==='C'&&x.cost<=cap});if(!c)break;P.board.push({instanceId:c.instanceId,cardNumber:c.cardNumber,rested:false,playedTurn:Math.max(1,z.turn-2),attachedDon:[],powerModifiers:[],costModifiers:[]})}}
const T=[[z.turn,z.turnPlayerId==='p1'?1:2,zone(z.players.p1),zone(z.players.p2)]];let l2=z.turn,q=0;
while(z.phase!=='finished'&&q++<4000){if(z.phase==='main'&&z.turn!==l2&&z.activePlayer===z.turnPlayerId){l2=z.turn;T.push([z.turn,z.turnPlayerId==='p1'?1:2,zone(z.players.p1),zone(z.players.p2)])}const x=await ag[z.activePlayer].chooseAction(O.observe(z,z.activePlayer));z=Full.settle(O.applyAction(z,{...x,revision:z.revision}).state)}
if(z.phase==='finished'&&z.winner)put(JSON.stringify({w:z.winner==='p1'?1:2,q:S+'_'+k,A:[a.id,a.leader],B:[b.id,b.leader],T}));else bad++}}catch(e){bad++;if(bad<4)console.log(e.message)}}console.log('games',k,'bad',bad)})()`,box);
process.on('exit',()=>buf.length&&fs.appendFileSync(out,buf.join('\n')+'\n'));
