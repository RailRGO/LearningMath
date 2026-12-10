// Быстрый smoke-тест движка через vm: без DOM.
const fs = require('fs');
const vm = require('vm');
const ctx = { console, Date, Math, JSON, Number, String, Array, Object, isFinite };
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ['content.js','engine.js','bridge.js','content.js']) {
  const code = fs.readFileSync('public/js/'+f,'utf8');
  vm.runInContext(code, ctx, {filename:f});
}
const E = ctx.Schet.engine;
let r = E.rng(42);
let p = E.defaultProgress();
p.grade = 1;
let bad = 0, total = 0;
for (let round = 0; round < 200; round++) {
  const tasks = E.makeRound(p, r);
  if (tasks.length !== 5) { console.log('bad length'); bad++; }
  for (const t of tasks) {
    total++;
    const ans = String(t.answer);
    if (t.kind === 'pairs') {
      if (!E.check(t, true)) { console.log('pairs check failed'); bad++; }
      if (new Set(t.pairs.map(x=>x.value)).size !== t.pairs.length) { console.log('dup pairs'); bad++; }
      continue;
    }
    if (!E.check(t, ans)) { console.log('check failed', t.skillId, t.kind, t.prompt, t.answer); bad++; }
    if (t.choices && t.choices.length) {
      const has = t.choices.map(String).includes(ans);
      if (!has) { console.log('choices missing answer', t.skillId, t.kind, t.prompt, t.answer, t.choices); bad++; }
      if (new Set(t.choices.map(String)).size !== t.choices.length) { console.log('dup choices', t.skillId, t.choices); bad++; }
    }
    if (t.kind === 'pairs') {
      if (new Set(t.pairs.map(x=>x.value)).size !== t.pairs.length) { console.log('dup pairs'); bad++; }
    }
    if (t.kind === 'input' && !t.input) { console.log('input without input'); bad++; }
  }
  const results = tasks.map(t => ({correct: true, firstTry: true, xp: 10, skillId: t.skillId, seconds: 5}));
  E.finishRound(p, results, {rng: r, now: new Date(2026, 11, 10)});
}
console.log({total, bad, xp: p.xp, stars: p.stars, level: p.level, rounds: p.totals.rounds, achievements: Object.keys(p.achievements).length});

// Все классы и уровни
for (let g = 1; g <= 4; g++) {
  for (let lvl = 1; lvl <= 10; lvl++) {
    const pp = E.defaultProgress(); pp.grade = g; pp.level = lvl;
    for (let i = 0; i < 30; i++) {
      const tasks = E.makeRound(pp, r);
      for (const t of tasks) {
        if (t.kind === 'pairs') {
          if (new Set(t.pairs.map(x=>x.value)).size !== t.pairs.length) { console.log('FAIL pairs dup', g, lvl); bad++; }
          continue;
        }
        if (!E.check(t, String(t.answer))) { console.log('FAIL', g, lvl, t.skillId, t.kind, t.prompt, t.answer); bad++; }
        if (t.choices && t.choices.length && !t.choices.map(String).includes(String(t.answer))) {
          console.log('FAIL choices', g, lvl, t.skillId, t.prompt, t.answer, t.choices); bad++;
        }
        if (t.kind === 'compare' && !['<','=','>'].includes(t.answer)) { console.log('FAIL compare', t); bad++; }
      }
    }
  }
}
console.log('final bad =', bad);
process.exit(bad ? 1 : 0);
