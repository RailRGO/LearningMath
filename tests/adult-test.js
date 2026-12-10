/*
 * Взрослый режим: проверяем то, что легко сломать незаметно.
 * Не «правильно ли решает человек», а «можно ли это решить вообще»:
 * ответ есть, он один из вариантов, клавиатура вмещает ответ,
 * в тексте нет undefined/NaN, озвучка не пустая.
 */
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

const ctx = { console };
ctx.window = ctx;
ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ['content.js', 'engine.js', 'adult.js']) {
  vm.runInContext(fs.readFileSync('public/js/' + f, 'utf8'), ctx, { filename: f });
}
const Schat2 = ctx.Schet; // опечатка-страховка не нужна: имя одно на весь файл

let seed = 7;
function rng() {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
}

const ids = Schat2.adult.adultSkillIds();
assert(ids.length >= 10, 'взрослых навыков должно быть не меньше десяти, есть ' + ids.length);

const problems = [];
const perSkill = {};
for (const id of ids) {
  const skill = Schat2.content.skills[id];
  assert(skill, 'нет навыка ' + id);
  assert.strictEqual(skill.grade, 0, id + ' не помечен как взрослый');
  assert(Schat2.adult.GENERATORS[id], 'нет генератора для ' + id);
  for (let i = 0; i < 250; i++) {
    const level = 1 + (i % 10);
    const t = Schat2.engine.buildAdultTask(id, rng, level);
    perSkill[id] = (perSkill[id] || 0) + 1;
    if (!t) { problems.push(id + ': задание не собралось'); continue; }
    if (t.answer == null || t.answer === '') problems.push(id + ': пустой ответ');
    if (!t.speak) problems.push(id + ': нет текста для озвучки');
    if (/undefined|NaN|null/.test(t.prompt + t.explain + t.speak + JSON.stringify(t.choices))) {
      problems.push(id + ': мусор в тексте — ' + t.prompt);
    }
    if (t.kind === 'choice') {
      if (!Array.isArray(t.choices) || t.choices.length < 2) problems.push(id + ': мало вариантов');
      if (!t.choices.map(String).includes(String(t.answer))) problems.push(id + ': ответа нет среди вариантов');
      if (new Set(t.choices.map(String)).size !== t.choices.length) problems.push(id + ': повторяющиеся варианты');
    }
    if (t.kind === 'input') {
      // Клавиатура не должна быть короче ответа, иначе задание нерешаемо.
      if (!t.input || t.input.length < String(t.answer).length) problems.push(id + ': клавиатура короче ответа');
    }
    if (t.memoryOnLoad) {
      const m = t.memoryOnLoad;
      if (!m.numbers || m.numbers.length < 3) problems.push(id + ': мало чисел для запоминания');
      if (!m.numbers.map(String).includes(String(t.answer))) problems.push(id + ': ответа нет среди показанных чисел');
      if (new Set(m.numbers.map(String)).size !== m.numbers.length) problems.push(id + ': повторяющиеся числа в памяти');
    }
  }
}

// Раунд: задания идут вразнобой, предыдущий навык не повторяется подряд
const progress = { level: 5, skills: {} };
let last = null;
let repeats = 0;
for (let i = 0; i < 200; i++) {
  const t = Schat2.adult.nextTask(progress, rng, { exclude: last });
  assert(t, 'nextTask вернул пусто');
  if (t.skillId === last) repeats += 1;
  last = t.skillId;
}
if (repeats > 0) problems.push('nextTask повторяет навык подряд ' + repeats + ' раз');

// Фокус на направление: только навыки этого направления
const focused = Schat2.adult.nextTask(progress, rng, { focus: 'clock' });
assert.strictEqual(focused.skillId, 'clock', 'фокус не удержал навык');

// Взрослое завершение раунда не трогает детские звёзды
const p = Schat2.engine.sanitize({});
p.mode = 'adult';
const before = { stars: p.stars, level: p.level };
const results = [{ correct: true, firstTry: true, xp: 10, skillId: 'mental' }];
const sum = Schat2.engine.finishAdultRound(p, results, { seconds: 120 });
assert(sum.adult === true, 'итог не помечен как взрослый');
assert.strictEqual(p.stars, before.stars, 'взрослый режим начислил звёзды');
assert.strictEqual(sum.correct, 1);
assert.strictEqual(sum.accuracy, 100);
assert(p.adult.rounds === 1, 'тренировка не засчитана');

// Взрослый прогресс переживает сохранение и очистку
const saved = Schat2.engine.sanitize(JSON.parse(JSON.stringify(p)));
assert.strictEqual(saved.mode, 'adult', 'режим потерялся при сохранении');
assert.strictEqual(saved.adult.rounds, 1, 'счётчик тренировок потерялся');

if (problems.length) {
  console.error('ПРОБЛЕМЫ:');
  [...new Set(problems)].forEach(x => console.error(' ✗', x));
  process.exit(1);
}
console.log('adult ok:', ids.length, 'навыков,', Object.values(perSkill).reduce((a, b) => a + b, 0), 'заданий проверено');
