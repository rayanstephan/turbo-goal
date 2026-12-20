import { Sim } from '../js/sim.js';
import { makeArena, makeTrack } from '../js/worlddef.js';
const mode = process.argv[2] || 'soccer';
const handling = process.argv[3] || 'different';
let world, cfg;
const veh = ['racer','bus','plane','monster','kart','ufo'];
if (mode === 'soccer3') {
  world = makeArena('park', 3);
  cfg = { mode:'soccer', teamCount:3, handling, matchType:'time', minutes:3, goalsToWin:5, items:true, players:[0,1,2,3,4,5].map(i=>({id:'b'+i,name:'Bot'+i,team:i%3,vehicle:veh[i],bot:true,skill:i%3})) };
} else if (mode === 'soccer') {
  world = makeArena('frost', 2);
  cfg = { mode:'soccer', teamCount:2, handling, matchType:'time', minutes:3, goalsToWin:5, items:true, players:[0,1,2,3,4,5].map(i=>({id:'b'+i,name:'Bot'+i,team:i%2,vehicle:veh[i],bot:true,skill:2})) };
} else {
  world = makeTrack(process.argv[4]||'coast');
  console.log('track length', world.length.toFixed(0), 'samples', world.N);
  cfg = { mode:'race', teamCount:6, handling, laps:3, items:true, players:[0,1,2,3,4,5].map(i=>({id:'b'+i,name:'Bot'+i,team:i,vehicle:veh[i],bot:true,skill:i%3})) };
}
const sim = new Sim(cfg, world);
const dt = 1/120;
let t0 = performance.now(), evc = {};
let lastEv = 0, maxBall = 0, airTicks = 0, wallTicks = 0, ticks=0;
for (let i = 0; i < 120*240 && sim.phase !== 'over'; i++) {
  sim.step(dt); ticks++;
  for (const e of sim.events) if (e.id > lastEv) { lastEv = e.id; evc[e.type] = (evc[e.type]||0)+1; if (e.type==='goal'||e.type==='finish'||e.type==='demo') console.log(sim.t.toFixed(1), e.type, JSON.stringify({team:e.team, against:e.against, scorer:e.scorer, car:e.car, place:e.place})); }
  for (const c of sim.cars) { if (!isFinite(c.p.x)) { console.log('NaN car', c.id, i); process.exit(1);} if(!c.grounded) airTicks++; else if (c.surfN.y<0.7) wallTicks++; }
  if (sim.ball) { if (!isFinite(sim.ball.p.x)) { console.log('NaN ball'); process.exit(1);} maxBall = Math.max(maxBall, sim.ball.v.length()); }
  if (i % (120*20) === 0) console.log('t', sim.t.toFixed(0), sim.phase, 'score', sim.score.join('-'), sim.ball ? 'ball '+sim.ball.p.toArray().map(x=>x.toFixed(1)).join(',') : sim.cars.map(c=>`${c.id}:${c.lap}/${c.prog.toFixed(0)}`).join(' '));
}
console.log('done t', sim.t.toFixed(1), 'phase', sim.phase, 'score', sim.score, 'ms', (performance.now()-t0).toFixed(0));
console.log('events', JSON.stringify(evc));
console.log('maxBall', maxBall.toFixed(1), 'air%', (airTicks/ticks/sim.cars.length*100).toFixed(1), 'wall%', (wallTicks/ticks/sim.cars.length*100).toFixed(1));
console.log('snapshot bytes', JSON.stringify(sim.snapshot()).length);
