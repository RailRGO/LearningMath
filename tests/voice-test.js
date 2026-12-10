/*
 * Голосовой режим: главная хрупкость — превращение речи в число.
 * «пятьдесят два», «52», «ответ пятьдесят два» — всё это 52.
 * И команды («повтори», «подскажи», «хватит») не должны путаться с ответами.
 */
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

const ctx = { console };
ctx.window = ctx;
ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ['content.js', 'engine.js', 'adult.js', 'voice-mode.js']) {
  vm.runInContext(fs.readFileSync('public/js/' + f, 'utf8'), ctx, { filename: f });
}
const V = ctx.Schet.voice;

// --- числа словами ---
const numbers = [
  ['ноль', 0], ['девять', 9], ['десять', 10], ['пятнадцать', 15], ['двадцать', 20],
  ['сорок два', 42], ['пятьдесят и два', 52], ['девяносто девять', 99],
  ['сто', 100], ['сто двадцать три', 123], ['пятьсот сорок три', 543],
  ['одна тысяча двести', 1200], ['тысяча пятьсот', 1500],
  ['52', 52], ['540 три', 543],
  ['ответ пятьдесят два', 52], ['это сорок два', 42], ['ну сорок два', 42]
];
for (const [text, expected] of numbers) {
  assert.strictEqual(V.wordsToNumber(text), expected, '«' + text + '» разобрано неверно');
}

// --- что не число ---
for (const junk of ['', 'привет', 'не знаю', 'повтори']) {
  assert.strictEqual(V.wordsToNumber(junk), null, '«' + junk + '» не должно считаться числом');
}

// --- команды ---
const commands = [
  ['повтори', 'repeat'], ['ещё раз', 'repeat'], ['не слышно', 'repeat'],
  ['подскажи', 'hint'], ['помоги', 'hint'],
  ['хватит', 'stop'], ['закончить', 'stop'], ['достаточно', 'stop'],
  ['дальше', 'skip'], ['не знаю', 'skip']
];
for (const [text, cmd] of commands) {
  assert.strictEqual(V.detectCommand(text), cmd, 'команда «' + text + '»');
}
// ответы не должны приниматься за команды
for (const answer of ['сорок два', '52', 'сто двадцать три']) {
  assert.strictEqual(V.detectCommand(answer), null, 'ответ «' + answer + '» принят за команду');
}

// --- проверка ответа ---
// Объект создан внутри vm-контекста, поэтому сравниваем по полям,
// а не через deepStrictEqual: у него другой прототип.
const good = V.checkSpoken({ answer: '42' }, 'сорок два');
assert.strictEqual(good.ok, true);
assert.strictEqual(good.value, 42);
const wrong = V.checkSpoken({ answer: '42' }, 'сорок три');
assert.strictEqual(wrong.ok, false);
assert.strictEqual(wrong.reason, 'wrong');
assert.strictEqual(V.checkSpoken({ answer: '42' }, 'м-м-м').reason, 'unclear');

// --- задания для голоса всегда с числовым ответом ---
let seed = 11;
const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
for (let i = 0; i < 400; i++) {
  const t = V.nextVoiceTask({ level: 1 + (i % 10) }, rng, {});
  assert(t, 'не подобралось голосовое задание');
  assert(/^-?\d+$/.test(String(t.answer)), 'ответ не число: ' + t.answer);
  assert(t.speak && t.speak.length > 3, 'нет текста для озвучки');
}

console.log('voice ok:', numbers.length, 'чисел,', commands.length, 'команд, 400 заданий');
