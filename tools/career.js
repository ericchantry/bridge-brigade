// Usage: node tools/career.js ok|weak|good 1|0(shops or not) levels runs
const S=require('../www/sim.js'),D=require('../www/director.js'),H=require('../www/heroes.js');
const skill=process.argv[2],buy=process.argv[3]==='1',LV=+process.argv[4]||25,R=+process.argv[5]||3;
const A={tries:[],strain:[],heat:[],kept:[],coins:[],ups:[]};for(const k in A)A[k]=Array(LV+1).fill(0);let bad=0;
for(let r=0;r<R;r++){let L0=1,heat=D.HEAT_START,beaten=0,coins=0;const kit={},perks={},lv={};let picks=0;const who=L=>{const n=H.count(L);return H.LIST[(r+L)%n].id};S.UPGRADES.forEach(u=>kit[u.id]=0);
 const shop=()=>{if(!buy)return;for(;;){let b=null;for(const u of S.UPGRADES){const p=S.price(u,kit[u.id]);if(!b||p<b.p)b={p,id:u.id}}if(buy){const id=who(L0),n=H.levelOf(lv,id);if(n<H.MAX&&H.price(n)<b.p&&H.price(n)<=coins){coins-=H.price(n);lv[id]=n+1;continue}}if(b.p>coins)break;coins-=b.p;kit[b.id]++}};
 for(let L=1;L<=LV;L++){L0=L;let a=0;for(;;){shop();const c=D.choose(L,heat,a+r*50),g=D.play(c.spec,skill,r*1000+L*31+a,1/60,kit,perks,{id:who(L),lv:H.levelOf(lv,who(L))});if(!a)A.strain[L]+=c.got/R;a++;coins+=g.score;
  if(g.over&&g.over.won){if(heat<=beaten)bad++;A.tries[L]+=a/R;A.heat[L]+=heat/R;A.coins[L]+=g.score/R;A.ups[L]+=Object.values(kit).reduce((x,y)=>x+y)/R;const m=g.over.left/g.over.peak;A.kept[L]+=m/R;beaten=heat;heat=D.afterWin(heat,m);break}
  heat=D.afterLoss(heat,beaten);if(a>25){A.tries[L]+=99;break}}
  if(L%5===0){const o=S.offer(perks,r*97+L);if(o.length)perks[o[0].id]=(perks[o[0].id]||0)+1}if(L%5===0)coins+=5000*(1+.1*kit.bounty)}}
console.log(skill,buy?'shops':'never buys','| not-harder steps',bad);for(const k in A)console.log(k.padEnd(7),A[k].slice(1).map(x=>k==='coins'||k==='ups'?Math.round(x):x.toFixed(2)).join(' '));

console.log('par ups',Array.from({length:LV},(_,i)=>Object.values(S.parKit(i+1)).reduce((a,b)=>a+b)).join(' '));