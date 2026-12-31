g=open('gen4.js').read();n=open('net2.js').read()
def cut(s,a,b): i=s.index(a);return s[i:s.index(b,i)]
made=cut(g,"const all=[","const by={};")
i=g.index("let z=structuredClone(s);for(const p of['p1','p2']){");j=g.index("const burn=p=>")
perturb=g[i:j]
deckcut=cut(g,"for(const p of['p1','p2'])if(rnd()<.6)","\nconst T=[[")
def r(a,b):
    global n
    assert n.count(a)==1,(n.count(a),a[:50]); n=n.replace(a,b)
r("const by={};",made+"const by={};")
r("box.S=+seed;box.PAR","box.CROC=JSON.parse(fs.readFileSync('croc.json'));box.S=+seed;box.PAR")
i=n.index("const net=new Z.CompactScorerAgent(batch)");j=n.index("await Promise.all(")
n=n[:i]+r'''const net=new Z.CompactScorerAgent(batch),t0=Date.now();let k=0,W=0,N=0,M=0;const cnt=a=>a.reduce((o,c)=>(o[c]=(o[c]||0)+1,o),{});
const zone=P=>({l:P.life.map(c=>c.cardNumber),h:P.hand.map(c=>c.cardNumber),b:P.board.map(c=>c.cardNumber+(c.rested?'-':'')),s:P.stage?P.stage.cardNumber:0,a:P.activeDon.length,r:P.restedDon.length,d:P.deck.length,t:P.trash.length}),f4=x=>Math.round(x*1e4)/1e4;
const judge=async(s,deck)=>{const o=O.observe(s,s.activePlayer);if(!o.legalActions.length)return null;return(await batch.score(Z.compactDecision(o,o.legalActions,model.rows,{ownDeck:cnt(deck)}))).value};
const change=s=>{'''+perturb+deckcut+r'''return z};
const game=async()=>{while(Date.now()-t0<MS){const kk=++k,u=rnd()<.4,pick=()=>u?made():pk(by[pk(L)]),a=pick(),b=rnd()<.12?{id:-2,leader:'ST38-001',cards:CROC}:pick(),dk={p1:a,p2:b},ag={p1:net.withDeck(cnt(a.cards)),p2:net.withDeck(cnt(b.cards))};try{let s=O.createGame({gameId:'g'+S+'_'+kk,seed:'g'+S+'_'+kk,p1:{leader:a.leader,cards:a.cards},p2:{leader:b.leader,cards:b.cards},startingPlayer:rnd()<.5?'p1':'p2'}),i=0,ln=0;const T=[],P=[],DK={p1:[],p2:[]},burn=p=>{const d=DK[p].slice(-5);return d.length>1?f4((d[0]-d[d.length-1])/(d.length-1)):null};
while(s.phase!=='finished'&&i++<4000){const me=s.activePlayer;if(s.phase==='main'&&s.turn!==ln&&me===s.turnPlayerId){ln=s.turn;DK[me].push(s.players[me].deck.length);const w=me==='p1'?1:2,v=await judge(s,dk[me].cards);T.push([s.turn,w,zone(s.players.p1),zone(s.players.p2),f4(v),burn('p1'),burn('p2')]);if(s.turn>=3)for(let q=0;q<4;q++)try{const z=change(s),x=await judge(z,dk[me].cards);if(x!=null){P.push([s.turn,w,zone(z.players.p1),zone(z.players.p2),f4(x),burn('p1'),burn('p2')]);M++}}catch(e){}}
s=Full.act(s,await ag[me].chooseAction(O.observe(s,me)))}
if(s.winner){N++;put(JSON.stringify({w:s.winner==='p1'?1:2,A:[a.id,a.leader],B:[b.id,b.leader],T,P}))}}catch(e){console.log(e.message.slice(0,200))}}};
'''+n[j:]
i=n.index("const p=W/N;console.log(");j=n.index("done()",i);n=n[:i]+"console.log('games',N,'changed',M,'decisions',n);"+n[j:]
open('netgen.js','w').write(n)
