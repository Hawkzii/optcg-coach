// what a card says, as numbers. Same code ships in the coach.
const G=require('/home/claude/optcg-coach/src/games.js');const fs=require('fs');const C=JSON.parse(fs.readFileSync('/home/claude/optcg-coach/data/cards.json'));G.loadCards(C);
const has=(t,r)=>r.test(t)?1:0;
function F(c){const t=(c.text||'').replace(/−/g,'-'),g=c.trigger||'';return{
 cost:c.cost/10,cost2:Math.max(0,c.cost-6)/4,power:c.power/10,p7:c.power>=7?1:0,c1:c.counter===1?1:0,c2:c.counter>=2?1:0,ev:c.cat==='E'?1:0,stage:c.cat==='S'?1:0,vanilla:!t?1:0,
 blocker:has(t,/^\s*\[Blocker\]|\] ?\[Blocker\]|\) ?\[Blocker\]/),rush:c.rush||/\[Rush/.test(t)?1:0,da:c.da?1:0,ub:c.ub?1:0,
 onplay:has(t,/\[On Play\]/),atk:has(t,/\[When Attacking\]/),main:has(t,/\[Activate: Main\]/),onko:has(t,/\[On K\.O\.\]/),oppt:has(t,/\[Opponent's Turn\]|\[On Your Opponent's Attack\]/),ctr:has(t,/\[Counter\]/),trig:g||/\[Trigger\]/.test(t)?1:0,
 draw:has(t,/\bdraw \d|draw a card/i),search:has(t,/look at \d+ cards? from the top of your deck/i),ko:has(t,/K\.O\. (?:up to|all|\d)/),bounce:has(t,/(?:return|place) up to \d+ (?:of your opponent's )?Characters?[^.]*(?:owner's hand|bottom of the owner)/i),
 lifeup:has(t,/to the top (?:or bottom )?of your Life|add up to \d+ cards? from the top of your deck to the top of your Life/i),disc:has(t,/your opponent (?:trashes|places|chooses|returns)[^.]*hand/i),minus:has(t,/opponent's[^.]*-\d000 power|-\d000 power/),rest:has(t,/rest up to|will not become active/i),cheat:has(t,/play up to \d/i),donup:has(t,/DON!! cards? from your DON!! deck/),cost_:has(t,/you may (?:trash|rest|return|add|place|turn)/i),selfcost:has(t,/DON!! -\d/),gain:has(t,/gains? \+\d000/i),len:Math.min(1,t.length/400)}}
const out={};for(const id of new Set(C.map(r=>r[0]))){const c=G.card(id);out[id]={n:c.name,cat:c.cat,cost:c.cost,power:c.power,counter:c.counter,color:c.color,f:F(c)}}
fs.writeFileSync('cards.json',JSON.stringify(out));console.log(Object.keys(out).length,Object.keys(out['OP15-061'].f).length,Object.fromEntries(Object.keys(out['OP15-061'].f).map(k=>[k,Object.values(out).filter(x=>x.f[k]).length])));
