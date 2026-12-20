import { Sim } from '../js/sim.js';
import { makeArena } from '../js/worlddef.js';
const skill = +(process.argv[2]||2);
const world = makeArena('park', 2);
const cfg = { mode:'soccer', teamCount:2, handling:'fair', matchType:'goals', goalsToWin:99, items:false, players:[{id:'a',name:'A',team:0,vehicle:'racer',bot:true,skill}] };
const sim = new Sim(cfg, world);
let last=0, goals=[], tPrev=0, touches=0, lastEv=0;
for (let i=0;i<120*300;i++){ sim.step(1/120);
  for (const e of sim.events) if (e.id>lastEv){lastEv=e.id; if(e.type==='goal'){goals.push((sim.t-tPrev).toFixed(1)); tPrev=sim.t;} if(e.type==='kick') touches++;}
  if (i%(120*10)===0){const c=sim.cars[0]; console.log(sim.t.toFixed(0), 'car', c.p.toArray().map(x=>x.toFixed(0)).join(','), 'spd', c.v.length().toFixed(0), 'g',c.grounded, 'n', c.surfN.y.toFixed(2), 'ball', sim.ball.p.toArray().map(x=>x.toFixed(0)).join(','), 'att', c.botMem.attacking);}
}
console.log('goals', goals.length, goals.join(' '), 'kicks', touches, 'score', sim.score);
