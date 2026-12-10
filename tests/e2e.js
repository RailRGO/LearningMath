const {JSDOM, VirtualConsole} = require('jsdom');
const fs=require('fs');
const path=require('path');
const errors=[];
const vc=new VirtualConsole();
vc.on('jsdomError', e=>errors.push('jsdomError: '+e.message));
vc.on('error', (...a)=>errors.push('console.error: '+a.join(' ')));
const html=fs.readFileSync('public/index.html','utf8').replace(/<script[^>]*src="[^"]+"[^>]*><\/script>/g,'');
const dom=new JSDOM(html,{url:'http://localhost/?demo=1',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc});
const {window}=dom;
window.speechSynthesis=undefined;
window.AudioContext=undefined;
window.matchMedia=window.matchMedia||function(){return {matches:false,addListener(){},removeListener(){}};};
const scripts=['content.js','engine.js','adult.js','voice-mode.js','bridge.js','audio.js','speech.js','visuals.js','ui.js','main.js'];
for(const f of scripts){
  const code=fs.readFileSync('public/js/'+f,'utf8');
  const s=window.document.createElement('script');
  s.textContent=code;
  window.document.body.appendChild(s);
}
function q(sel){ return window.document.querySelector(sel); }
function qa(sel){ return Array.from(window.document.querySelectorAll(sel)); }
function click(node){ node.dispatchEvent(new window.MouseEvent('click',{bubbles:true})); }
function tick(ms){ return new Promise(r=>setTimeout(r,ms)); }
let fails=0;
function ok(c,m){ if(!c){ console.log('FAIL:',m); fails++; } }

(async()=>{
  await tick(50);
  ok(!q('.boot-fail'),'no boot failure');
  ok(q('.hero'),'home rendered');
  ok(qa('.grade-card').length===4,'4 grades');
  ok(qa('.nav-btn').length===3,'3 nav buttons');
  const p0=window.Schet.ui.getProgress();
  ok(p0.version===1 && p0.grade===2,'default progress');

  // начать раунд
  click(q('.hero-actions .btn.primary'));
  await tick(20);
  ok(q('.task-card'),'task card');
  ok(qa('.round-dot').length===5,'5 round dots');

  function progress(){ return JSON.parse(window.localStorage.getItem('schet_demo_progress')||'null'); }

  /* Ответ задачи находим через движок по текущему навыку и промпту —
     так тест не зависит от случайных вариантов. */
  function currentTask(){
    const E=window.Schet.engine, view=null;
    // собираем все возможные задания навыка и сверяем prompt/choices
    const prompt=(q('.task-title')||{}).textContent||'';
    const card=q('.task-card');
    if(!card) return null;
    // у пары и сравнения свой формат
    const left=q('.compare-box');
    if(left){
      const boxes=qa('.compare-box').map(b=>b.textContent);
      const val=t=>new Function('return ('+t.replace(/−/g,'-')+')')();
      const btn=qa('.sign-btn').find(b=>b.dataset.sign===(val(boxes[0])>val(boxes[1])?'>':val(boxes[0])<val(boxes[1])?'<':'='));
      return {kind:'compare', answer: btn&&btn.dataset.sign, choices:qa('.sign-btn')};
    }
    if(q('.pair-card')){
      const cards=qa('.pair-card');
      const byKey={};
      cards.forEach(c=>{ (byKey[c.dataset.key]=byKey[c.dataset.key]||[]).push(c); });
      return {kind:'pairs', byKey};
    }
    if(q('.choice-btn')){
      const choices=qa('.choice-btn');
      // ответ вычисляем из промпта, если это простой пример
      const m=prompt.match(/^(\d+)\s*([+−×÷-])\s*(\d+)\s*=/);
      let ans=null;
      if(m){ const a=+m[1], b=+m[3]; ans = m[2]==='+'?a+b:m[2]==='×'?a*b:m[2]==='÷'?a/b:a-b; ans=String(ans); }
      return {kind:'choice', answer: ans, choices};
    }
    if(q('.sign-btn')){ return {kind:'compare', answer:null, choices:qa('.sign-btn')}; }
    if(q('.key-btn')){
      const m=prompt.match(/^(\d+)\s*([+−×÷-])\s*(\d+)\s*=\s*\?/);
      if(m){ const a=+m[1], b=+m[3]; return {kind:'input', answer: m[2]==='+'?a+b:m[2]==='×'?a*b:m[2]==='÷'?a/b:a-b}; }
      const mm=prompt.match(/^(\d+)\s*\+\s*\?\s*=\s*(\d+)/);
      if(mm) return {kind:'input', answer: +mm[2]-+mm[1]};
      return {kind:'input', answer:null};
    }
    return null;
  }

  /* Проходим задание, не зная ответа: блоки ошибок и подсказок сама
     раскрывает ответ и показывает «Дальше». Так тест проверяет главный
     сценарий «ребёнку трудно» — застрять невозможно. */
  async function solveOne(){
    for(let step=0; step<7; step++){
      if(!q('.task-card')) return;
      const next=q('#next-btn');
      if(next && !next.hidden){
        const cls = next.className;
        if(cls.indexOf('is-hidden')>=0){
          ok(false,'next button visible but has is-hidden class');
        }
        click(next); await tick(260); return;
      }
      if(q('.pair-card')){
        for(let k=0;k<10;k++){
          const list=qa('.pair-card').filter(c=>!c.classList.contains('matched'));
          if(!list.length) break;
          const key=list[0].dataset.key;
          const same=qa('.pair-card').filter(c=>c.dataset.key===key && !c.classList.contains('matched'));
          if(same.length>=2){ click(same[0]); await tick(20); click(same[1]); await tick(60); }
        }
        await tick(150);
        const n=q('#next-btn');
        if(n && !n.hidden){ click(n); await tick(260); }
        return;
      }
      if(q('.key-btn')){
        const seven=qa('.key-btn').find(b=>b.dataset.key==='7');
        if(seven) click(seven);
        const ok=qa('.key-btn').find(b=>b.dataset.key==='✓');
        if(ok && !ok.disabled) click(ok);
        await tick(340);
        continue;
      }
      if(q('.choice-btn')){
        const btn=qa('.choice-btn').find(b=>!b.disabled && !b.classList.contains('right'));
        if(btn) click(btn);
        await tick(340);
        continue;
      }
      if(q('.sign-btn')){
        const btn=qa('.sign-btn').find(b=>!b.disabled && !b.classList.contains('right'));
        if(btn) click(btn);
        await tick(340);
        continue;
      }
      await tick(120);
    }
  }
  for(let i=0;i<9;i++){ if(!q('.task-card')) break; await solveOne(); }
  await tick(300);
  ok(q('.result-card'),'result card after 5 tasks');
  // ребёнку, который всё раскрывал подсказкой, звёзды не начисляются —
  // но экран результата обязан быть, а опыт — начислен
  ok(qa('.star').length===3,'three star slots');
  ok(q('.result-title'),'result title');
  const p1=progress();
  ok(p1 && p1.totals.rounds>=1,'rounds counted -> '+(p1&&p1.totals.rounds));
  ok(p1 && p1.xp>0,'xp gained');
  ok(p1 && ((p1.totalMinutes||0)>0 || (p1.totals.seconds||0)>0),'time recorded');

  // озвучка: speak() не должен глушить очередь cancel() перед высказыванием
  const voice = (function(){
    const log=[];
    const fake={
      getVoices(){ return [{name:'Ru',lang:'ru-RU',localService:true}]; },
      speak(u){ log.push({type:'speak', text:u.text}); },
      cancel(){ log.push({type:'cancel'}); },
      pause(){}, resume(){}, paused:false,
      addEventListener(t,cb){ if(t==='voiceschanged') setTimeout(cb,5); }, removeEventListener(){}
    };
    const hadSynth=window.speechSynthesis, hadUtt=window.SpeechSynthesisUtterance;
    Object.defineProperty(window,'speechSynthesis',{value:fake,configurable:true,writable:true});
    Object.defineProperty(window,'SpeechSynthesisUtterance',{value:function T(t){ this.text=t; },configurable:true,writable:true});
    // перезагружаем модуль речи на подделке не будем: вызываем через новый инстанс
    const before={speech:window.Schet.speech};
    window.Schet.speech.speak('тест озвучки');
    Object.defineProperty(window,'speechSynthesis',{value:hadSynth,configurable:true,writable:true});
    Object.defineProperty(window,'SpeechSynthesisUtterance',{value:hadUtt,configurable:true,writable:true});
    return log;
  })();
  ok(!(voice.length>=2 && voice[voice.length-2].type==='cancel' && voice[voice.length-1].type==='speak'),
    'озвучка не глушится cancel() прямо перед speak(): '+JSON.stringify(voice));

  // рисунок не должен врать условию: «12 яблок +3» при 15 яблоках
  const lie=(function(){
    const V=window.Schet.visuals;
    const big=V.render({type:'emoji',items:[{emoji:'🍎',count:24}]});
    const small=V.render({type:'emoji',items:[{emoji:'🍎',count:6}]});
    const grid=V.render({type:'grid',rows:5,cols:5,emoji:'🍎'});
    const box=window.document.createElement('div');
    if(big) box.appendChild(big);
    if(small) box.appendChild(small);
    if(grid) box.appendChild(grid);
    window.document.body.appendChild(box);
    const res={
      big:!!big, small:!!small, grid:!!grid,
      smallItems: small? small.querySelectorAll('.group-item').length : 0,
      plus: box.textContent.indexOf('+')>=0
    };
    box.remove();
    return res;
  })();
  ok(!lie.big,'рисунок на 24 предмета не рисуется — не врёт условию');
  ok(!lie.grid,'рисунок 5×5 больше лимита не рисуется');
  ok(lie.small && lie.smallItems===6,'рисунок на 6 предметов показывает ровно 6');
  ok(!lie.plus,'в рисунке нет «+N»');

  // навигация
  const homeBtn=qa('.result-card .result-actions .btn.ghost').find(b=>/На главную/.test(b.textContent));
  click(homeBtn); await tick(120);
  ok(q('.hero'),'back home after result');
  click(qa('.nav-btn')[1]); await tick(100);
  ok(q('.skill-list'),'progress screen');
  ok(qa('.skill-row').length>0,'skills listed');
  click(qa('.nav-btn')[2]); await tick(100);
  ok(q('.badge-grid') && qa('.badge-card').length>10,'badges screen');
  click(qa('.nav-btn')[0]); await tick(100);
  ok(q('.hero'),'back home');

  // демо-сохранение в localStorage
  const saved=JSON.parse(window.localStorage.getItem('schet_demo_progress'));
  ok(saved && saved.version===1,'demo progress saved');
  ok(saved.xp>0,'saved xp');

  // проверка плашки «Открой через хаб» на чистом URL без авторизации
  console.log('errors in console:', errors.filter(x=>!x.includes('AudioContext')&&!x.includes('speech')).slice(0,5));
  ok(errors.filter(x=>!x.includes('AudioContext')&&!x.includes('speech')).length===0,'no js errors');
  console.log('E2E fails =', fails);
  process.exit(fails?1:0);
})().catch(e=>{ console.error(e); process.exit(1); });
