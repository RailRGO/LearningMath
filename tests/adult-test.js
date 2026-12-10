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


// ---------------------------------------------------------------- рост ---
/*
 * Адаптация сложности бессмысленна, если задания не усложняются.
 * Раньше шесть навыков из одиннадцати упирались в потолок уже на
 * уровне 5 и выше вообще не менялись — это ловится только так.
 */
const growthProblems = [];
for (const id of ids) {
  // Для каждого навыка сравниваем «вес» задания на низком и высоком уровне.
  // Вес = размер ответа, а для часов — сколько минут показано.
  const measure = (lvl) => {
    let seed = 3;
    const r = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    let sum = 0;
    for (let i = 0; i < 300; i++) {
      const t = Schat2.engine.buildAdultTask(id, r, lvl);
      const minPart = /(\d+):(\d+)/.test(t.prompt) ? Number(t.prompt.match(/(\d+):(\d+)/)[2]) : 0;
      sum += Math.abs(Number(t.answer) || 0) + minPart;
    }
    return sum / 300;
  };
  const low = measure(1);
  const high = measure(9);
  // Часы измеряем отдельно: там «вес» почти не растёт, зато растёт
  // разнообразие минут.
  if (id === 'clock') {
    let seed = 9;
    const r = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    let nonRound = 0;
    for (let i = 0; i < 300; i++) {
      const t = Schat2.engine.buildAdultTask('clock', r, 9);
      const m = t.prompt.match(/Сейчас \d+:(\d+)/);
      if (m && Number(m[1]) % 5 !== 0) nonRound += 1;
    }
    if (nonRound < 100) growthProblems.push('clock: на уровне 9 мало «некруглых» минут (' + nonRound + '/300)');
    continue;
  }
  if (id === 'memory') {
    const t = Schat2.engine.buildAdultTask('memory', () => 0.5, 9);
    const lowT = Schat2.engine.buildAdultTask('memory', () => 0.5, 1);
    if (t.memoryOnLoad.numbers.length <= lowT.memoryOnLoad.numbers.length) {
      growthProblems.push('memory: на уровне 9 столько же чисел, сколько на 1');
    }
    continue;
  }
  if (high <= low * 1.2) {
    growthProblems.push(id + ': уровень 9 не сложнее уровня 1 (' + low.toFixed(0) + ' → ' + high.toFixed(0) + ')');
  }
}
if (growthProblems.length) {
  console.error('Рост сложности не работает:');
  growthProblems.forEach(x => console.error(' ✗', x));
  process.exit(1);
}


// ------------------------------------------------------- здравый смысл ---
/*
 * Числа должны быть осмысленными, а не только арифметически верными.
 * Раньше я поймал «покупка 1371 ₽, платишь 1000 ₽, сколько сдачи?» —
 * ответ сходился по формуле, но сдача была отрицательной.
 */
const senseProblems = [];
{
  let seed = 17;
  const r = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 600; i++) {
    const t = Schat2.engine.buildAdultTask('money', r, 1 + (i % 10));
    if (/платишь/.test(t.prompt)) {
      const change = Number(t.answer);
      const total = Number((t.prompt.match(/стоит (\d+)/) || [])[1]);
      const given = Number((t.prompt.match(/платишь (\d+)/) || [])[1]);
      if (change < 0) senseProblems.push('money: отрицательная сдача (' + total + ' из ' + given + ')');
      if (given < total) senseProblems.push('money: платят меньше, чем стоит покупка');
    }
    if (/Сдач|сдачи/i.test(t.prompt) && Number(t.answer) === 0) {
      senseProblems.push('money: нулевая сдача — бессмысленная задача');
    }
  }
  // проценты: скидка не может быть больше цены
  for (let i = 0; i < 600; i++) {
    const t = Schat2.engine.buildAdultTask('percent', r, 1 + (i % 10));
    if (Number(t.answer) < 0) senseProblems.push('percent: отрицательная скидка');
    const m = t.prompt.match(/Скидка (\d+)%/);
    if (m && Number(m[1]) > 90) senseProblems.push('percent: скидка больше 90%');
  }
  // время: часы не выходят за сутки
  for (let i = 0; i < 600; i++) {
    const t = Schat2.engine.buildAdultTask('clock', r, 1 + (i % 10));
    const m = String(t.answer).match(/^(\d+):(\d+)$/);
    if (m) {
      if (Number(m[1]) > 23) senseProblems.push('clock: часов больше 23 (' + t.answer + ')');
      if (Number(m[2]) > 59) senseProblems.push('clock: минут больше 59 (' + t.answer + ')');
    }
  }
}
if (senseProblems.length) {
  console.error('Бессмысленные числа в заданиях:');
  [...new Set(senseProblems)].forEach(x => console.error(' ✗', x));
  process.exit(1);
}



// --------------------------------------------------------- грамматика ---
/*
 * Тексты читает синтез речи, поэтому кривое склонение слышно особенно
 * явно: «6 часа», «21 дней», «сколько это миллилитра». Проверяем
 * формы после чисел во всех текстах заданий.
 */
const gramProblems = [];
{
  let seed = 23;
  const r = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const patterns = [
    [/(\b1) (дней|дня|часов|минут|рублей|конфет|таблеток)/, '1 + мн.ч.'],
    [/(\b[2-4]) (дней|часов|рублей|таблеток)/, '2-4 + род.мн.'],
    [/(\b[5-9]|\b\d*[05-9]|\b1[1-4]) (день|дня|часа|рубля|таблетки)\b/, '5+ + им.п.'],
    [/(\b\d+2|\b\d+3|\b\d+4) (дней|часов)\b/, 'x2-x4 + мн.ч.'],
    [/Сколько это (сантиметра|грамма|минута|миллилитра)\b/, 'вопрос не в род.п.'],
    [/\bundefined\b|\bNaN\b|\bnull\b/, 'мусор в тексте']
  ];
  for (const id of ids) {
    for (let i = 0; i < 200; i++) {
      const t = Schat2.engine.buildAdultTask(id, r, 1 + (i % 10));
      const all = t.prompt + '. ' + t.speak + '. ' + (t.explain || '') + '. ' + (t.hint || '');
      for (const [re, why] of patterns) {
        if (re.test(all)) gramProblems.push(id + ': ' + why + ' → ' + all.slice(0, 90));
      }
    }
  }
}
if (gramProblems.length) {
  console.error('Ошибки склонения в текстах:');
  [...new Set(gramProblems)].slice(0, 10).forEach(x => console.error(' ✗', x));
  process.exit(1);
}

console.log('рост сложности:', ids.length, 'навыков усложняются с уровнем');
console.log('здравый смысл: сдача, проценты, часы в норме');
console.log('грамматика: склонения после чисел в порядке');

console.log('adult ok:', ids.length, 'навыков,', Object.values(perSkill).reduce((a, b) => a + b, 0), 'заданий проверено');
