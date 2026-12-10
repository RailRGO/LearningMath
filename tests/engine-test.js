const fs=require('fs'), vm=require('vm');
const ctx={console,Date,Math,JSON,Number,String,Array,Object,isFinite,URLSearchParams};
ctx.window=ctx; vm.createContext(ctx);
for (const f of ['content.js','engine.js']) vm.runInContext(fs.readFileSync('public/js/'+f,'utf8'),ctx,{filename:f});
const E=ctx.Schet.engine, C=ctx.Schet.content;
let fails=0;
function ok(cond,msg){ if(!cond){ console.log('FAIL:',msg); fails++; } }

// 1. sanitize: мусор, переполнение, неизвестные навыки
let p=E.sanitize({version:99,xp:'abc',stars:-5,level:999,grade:0,skills:{nope:{e:5},add10:{e:500,c:-2}},achievements:{first:'x',hacker:1},recent:[1,0,'x',2,1,1,1,0,1,1,1,1,0,1],settings:{sound:false}});
ok(p.xp===0,'xp fallback');
ok(p.stars===0,'negative stars');
ok(p.level===10,'level clamp');
ok(p.grade===1,'grade clamp');
ok(!p.skills.nope,'unknown skill dropped');
ok(p.skills.add10.e===100 && p.skills.add10.c===0,'skill clamp');
ok(!p.achievements.hacker,'unknown achievement dropped');
ok(p.recent.length<=12 && p.recent.every(v=>v===0||v===1),'recent filtered');
ok(p.settings.sound===false,'sound pref');

// 2. streak: 3 дня подряд, потом пропуск
p=E.defaultProgress();
function play(tasks, allCorrect){
  const results=[];
  for (const t of tasks){
    const r2={correct:allCorrect,firstTry:allCorrect,revealed:!allCorrect,seconds:20};
    r2.xp=E.applyTask(p,t,r2);
    results.push(Object.assign({skillId:t.skillId},r2));
  }
  return results;
}
function round(day, allCorrect=true){
  const tasks=E.makeRound(p,E.rng(day));
  const results=play(tasks,allCorrect);
  return E.finishRound(p,results,{rng:E.rng(7),now:new Date(day)});
}
round(new Date(2026,11,1));
round(new Date(2026,11,2));
let sum=round(new Date(2026,11,3));
ok(p.streakDays===3,'streak 3 -> '+p.streakDays);
ok(sum.stars===3,'3 stars for perfect -> '+sum.stars);
round(new Date(2026,11,5));
ok(p.streakDays===1,'streak reset after gap -> '+p.streakDays);
ok(p.best.streak===3,'best streak kept');

// 3. XP и звёзды
p=E.defaultProgress();
let before=p.xp;
let t=E.makeRound(p,E.rng(1))[0];
E.applyTask(p,t,{correct:true,firstTry:true});
ok(p.xp===before+10,'first try xp');
E.applyTask(p,t,{correct:true,firstTry:false});
ok(p.xp===before+16,'helped xp');
E.applyTask(p,t,{correct:false,revealed:true});
ok(p.totals.wrong===1 && p.xp===before+22,'reveal xp');

// 4. прогрессия уровня
p=E.defaultProgress();
for(let i=0;i<6;i++){ const tasks=E.makeRound(p,E.rng(100+i)); const results=play(tasks,true); E.finishRound(p,results,{rng:E.rng(i),now:new Date(2026,11,10)}); }
ok(p.level>1,'level rose after success -> '+p.level);
const up=p.level;
// тяжело пошло: несколько раундов с ошибками и раскрытым ответом
for(let i=0;i<6;i++){ const tasks=E.makeRound(p,E.rng(200+i)); const results=play(tasks,false); E.finishRound(p,results,{rng:E.rng(i),now:new Date(2026,11,10)}); }
ok(p.level<up,'level dropped after struggle -> '+p.level);
ok(p.level>=1,'level floor');

// 5. достижения
p=E.defaultProgress();
const tasks=E.makeRound(p,E.rng(9));
const s=E.finishRound(p,play(tasks,true),{rng:E.rng(3),now:new Date(2026,11,10)});
ok(p.achievements.first,'first round badge');
ok(p.achievements.perfect,'perfect badge');
ok(s.newly.includes('first'),'newly reports badge');

// 6. подбор: повторение прошлого класса и навыки по классу
for (let g=1; g<=4; g++){
  p=E.defaultProgress(); p.grade=g;
  const pool=E.skillPool(p).map(x=>x.id);
  const skills=C.grades.find(x=>x.id===g).skills;
  ok(skills.every(id=>pool.includes(id)),'grade '+g+' skills in pool');
}
// 7. roundStars
ok(E.roundStars([{firstTry:true,correct:true},{firstTry:true,correct:true},{firstTry:true,correct:true},{firstTry:true,correct:true},{firstTry:true,correct:true}])===3,'3 stars');
ok(E.roundStars([{firstTry:true,correct:true},{firstTry:false,correct:true},{firstTry:false,correct:false},{firstTry:false,correct:false},{firstTry:false,correct:false}])===1,'1 star');
ok(E.roundStars([{correct:false},{correct:false},{correct:false},{correct:false},{correct:false}])===0,'0 stars without any correct answer');
// 8. точность и подсказка
p=E.defaultProgress();
ok(E.accuracy(p,'add10')===null,'no accuracy yet');
E.applyTask(p,{skillId:'add10'},{correct:true,firstTry:true});
E.applyTask(p,{skillId:'add10'},{correct:false,revealed:true});
ok(E.accuracy(p,'add10')===50,'accuracy 50');
ok(E.suggestedSkill(p),'suggestion exists');
// 9. серия и названия
ok(E.titleFor(0).name==='Искорка','title start');
ok(E.titleFor(99999).name==='Профессор счёта','title max');
ok(E.nextTitle(0).at===120,'next title');
console.log('engine tests done, fails =', fails);
process.exit(fails?1:0);
