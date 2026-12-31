// Does a chooser beat the plain player? One seat thinks (A), the other is the plain player. Sides and decks swap every pair.
const fs=require('fs'),vm=require('vm'),R='/home/claude/optcg-coach/',[,,out,seed,secs,mode,wf,budget]=process.argv;
const box=vm.createContext({console,structuredClone,setTimeout,clearTimeout,TextEncoder,TextDecoder,URL,performance});vm.runInContext('var self=globalThis;',box);
for(const f of ['src/engine.js','src/games.js','rules/rules.js','src/value.js','src/full.js'])vm.runInContext(fs.readFileSync(R+f,'utf8'),box);
box.cards=JSON.parse(fs.readFileSync(R+'data/cards.json'));vm.runInContext('Games.loadCards(cards)',box);box.w=JSON.parse(fs.readFileSync(wf));box.MODE=mode;box.BUD=+budget||700;
box.lists=Object.values(JSON.parse(fs.readFileSync(R+'data/lists.json')));box.put=l=>fs.appendFileSync(out,l+'\n');box.S=+seed;box.MS=+secs*1000;
vm.runInContext(`(async()=>{Value.load(w);const O=OPE,X=Full.x,D=lists.flatMap(l=>l.T).map(t=>({leader:t[1],cards:t[4].split(' ').flatMap(x=>{const[i,n]=x.split(':');return Array(+n).fill(i)})})).filter(d=>d.cards.length===50&&O.cards.get(d.leader)&&d.cards.every(c=>O.cards.get(c)));
const by={};D.forEach(d=>(by[d.leader]??=[]).push(d));const L=Object.keys(by);let r=S*7919+13;const rnd=()=>{r=(r*1103515245+12345)&0x7fffffff;return r/0x7fffffff},pk=a=>a[Math.floor(rnd()*a.length)],t0=Date.now();let k=0;
/* the chooser sees only what a player may see: hidden cards are reshuffled before any look ahead */

const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
/* pick a plan: keep the plain player's own turn unless another is better by more than the noise */
const pickBy=async(fn,s,seat,ag,P)=>{const t1=Date.now(),R=X.rng(Math.floor(rnd()*1e9));P.forEach(c=>c.r=[]);let live=P.slice(),n=0;while(Date.now()-t1<BUD){const sd=Math.floor(R()*1e9);for(const c of live)c.r.push(await fn(X.reshuffle(s,seat,X.rng(sd)),seat,c.p,ag));n++;if(n===6||n===18){const b=live.slice().sort((a,b)=>mean(b.r)-mean(a.r)).slice(0,Math.max(2,Math.ceil(live.length/2)));if(!b.includes(P[0]))b.push(P[0]);live=b}}
let best=P[0];for(const c of live){if(c===P[0])continue;const d=c.r.map((x,i)=>x-P[0].r[i]),m=mean(d),se=Math.sqrt(mean(d.map(x=>(x-m)**2))/d.length)||.5;if(d.length>3&&m>Math.max(.01,1.6*se)&&(best===P[0]||mean(c.r)>mean(best.r)))best=c}return[best,n]};
let a,b;while(Date.now()-t0<MS){k++;a=pk(by[pk(L)]);b=pk(by[pk(L)]);try{const ag={p1:new O.local.RegistryRulesAgent(a.leader),p2:new O.local.RegistryRulesAgent(b.leader)};let s=O.createGame({gameId:'e'+S+'_'+k,seed:'e'+S+'_'+k,p1:{leader:a.leader,cards:a.cards},p2:{leader:b.leader,cards:b.cards},startingPlayer:k%2?'p1':'p2'}),i=0,ln=0;const stop=4+Math.floor(rnd()*7);
while(s.phase!=='finished'&&i++<4000){if(s.phase==='main'&&s.turn!==ln&&s.activePlayer===s.turnPlayerId){ln=s.turn;if(s.turn>=stop)break}s=Full.act(s,await ag[s.activePlayer].chooseAction(O.observe(s,s.activePlayer)))}
if(s.phase!=='main'||s.turn<stop)continue;const seat=s.turnPlayerId,R=X.rng(k*77+S),M=new Map();for(let q=0;q<16;q++){const p=await X.draft(X.reshuffle(s,seat,R),seat,ag,R,q?.1+.3*R():0),y=p.join('|');if(!M.has(y))M.set(y,{p})}const P=[...M.values()];if(P.length<3)continue;
const[v,nv]=await pickBy(X.look,s,seat,ag,P),[o,no]=await pickBy(X.playout,s,seat,ag,P);const T=[...new Set([P[0],v,o])],W=new Map(T.map(c=>[c,[]]));if(T.length>1)for(let q=0;q<50;q++){const sd=9e8+k*1000+q;for(const c of T)W.get(c).push(await X.playout(X.reshuffle(s,seat,X.rng(sd)),seat,c.p,ag))}
const g=c=>T.length>1?mean(W.get(c))-mean(W.get(P[0])):0;put(JSON.stringify({v:g(v),o:g(o),cv:v!==P[0],co:o!==P[0],nv,no,t:s.turn}));}catch(e){console.log(e.message)}}console.log(MODE,'games',k,'looks per turn',0)})()`,box);
