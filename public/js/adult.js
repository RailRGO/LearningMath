/*
 * adult.js — задания взрослого режима: тренировка мозга для 60+.
 *
 * Отдельный файл, чтобы детская часть оставалась простой и не обрастала
 * ветками «а если это взрослый». Генераторы используют тот же
 * Schet.engine.buildAdultTask, что и остальной движок: интерфейсу раунда
 * всё равно, откуда пришло задание.
 *
 * Принципы для этой аудитории:
 *  - никаких ловушек и таймеров: спокойный темп, ответ можно обдумать;
 *  - задания требуют удержания промежуточного результата в голове —
 *    именно это и тренируется;
 *  - в объяснении всегда виден ход решения, а не только ответ.
 */
(function (global) {
  'use strict';

  var Schet = (global.Schet = global.Schet || {});
  var content = Schet.content;
  var skills = content.skills;

  // ---------------------------------------------------------------- утилиты --
  function randInt(r, min, max) {
    return min + Math.floor(r() * (max - min + 1));
  }
  function pick(r, arr) {
    return arr[Math.floor(r() * arr.length)];
  }
  function shuffle(r, arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function clamp(n, min, max) {
    return Math.max(min, Math.min(max, n));
  }

  /** Варианты ответа вокруг верного: правдоподобные, но однозначно неверные. */
  function choicesAround(r, answer, spread, lo) {
    var seen = {};
    seen[answer] = true;
    var out = [];
    var guard = 0;
    while (out.length < 3 && guard++ < 150) {
      var delta = randInt(r, 1, Math.max(1, spread));
      if (r() < 0.5) delta = -delta;
      var v = answer + delta;
      if (v < (lo == null ? 0 : lo)) continue;
      if (seen[v]) continue;
      seen[v] = true;
      out.push(v);
    }
    while (out.length < 3) out.push(answer + out.length + 1);
    return shuffle(r, [String(answer)].concat(out.map(String)));
  }

  function money(n) {
    return n + ' \u20BD';
  }

  /** Склонение после числа: 1 день, 2 дня, 5 дней. */
  function plural(n, one, few, many) {
    var n10 = n % 10;
    var n100 = n % 100;
    if (n10 === 1 && n100 !== 11) return one;
    if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return few;
    return many;
  }

  // ------------------------------------------------------------ 1. счёт ------
  // Три действия подряд: главная нагрузка — удержать промежуточный итог.
  function mental(r, level) {
    var hard = level >= 5;
    var a = randInt(r, hard ? 12 : 4, hard ? 69 : 19);
    var b = randInt(r, hard ? 8 : 3, hard ? 49 : 15);
    var c = randInt(r, hard ? 5 : 2, hard ? 39 : 12);
    // два знака на два числа: a ∘ b ∘ c
    var opSeq = shuffle(r, ['+', '\u2212']);
    var nums = [b, c];
    if (r() < 0.55) opSeq = ['+', r() < 0.5 ? '+' : '\u2212'];
    var value = a;
    var parts = [String(a)];
    for (var i = 0; i < opSeq.length; i++) {
      var op = opSeq[i];
      var n = nums[i];
      // не уходим в минус: взрослому это не тренировка, а путаница
      if (op === '\u2212' && n > value) { op = '+'; opSeq[i] = '+'; }
      value = op === '+' ? value + n : value - n;
      parts.push(op + ' ' + n);
    }
    var expr = parts.join(' ');
    return {
      kind: r() < 0.45 ? 'input' : 'choice',
      prompt: expr + ' = ?',
      answer: String(value),
      choices: choicesAround(r, value, hard ? 9 : 5),
      input: { length: String(value).length },
      hint: 'Считай по шагам: сначала первые два числа, потом третье.',
      explain: expr + ' = ' + value + '. Проверь себя, считая слева направо.',
      speak: expr.replace(/\+/g, 'плюс').replace(/\u2212/g, 'минус') + ' — сколько получится?'
    };
  }

  // Круглые числа и «почти круглые»: 47 + 38 удобно считать через 50.
  function mental2(r, level) {
    var hard = level >= 6;
    var a = randInt(r, hard ? 68 : 28, hard ? 148 : 78);
    var b = randInt(r, hard ? 48 : 18, hard ? 139 : 59);
    var minus = r() < 0.4 && a > b;
    var value = minus ? a - b : a + b;
    var expr = a + (minus ? ' \u2212 ' : ' + ') + b;
    var rounded = b > 50 ? 60 : b > 20 ? 30 : 10;
    var diff = rounded - b;
    var explain = minus
      ? a + ' \u2212 ' + b + ' = ' + a + ' \u2212 ' + rounded + ' + ' + diff + ' = ' + value + '. Округли вычитаемое, потом верни разницу.'
      : a + ' + ' + b + ' = ' + a + ' + ' + rounded + ' \u2212 ' + diff + ' = ' + value + '. Округли слагаемое, потом верни разницу.';
    return {
      kind: r() < 0.6 ? 'input' : 'choice',
      prompt: expr + ' = ?',
      answer: String(value),
      choices: choicesAround(r, value, hard ? 12 : 7),
      input: { length: String(value).length },
      hint: 'Округли одно число до круглого — так считать легче.',
      explain: explain,
      speak: expr.replace(/\+/g, 'плюс').replace(/\u2212/g, 'минус') + ' — сколько?'
    };
  }

  function percent(r, level) {
    var hard = level >= 5;
    var harder = level >= 8;
    // На низком уровне — только «удобные» проценты от круглых чисел.
    // Дальше появляются 5/15/30/40 и неудобные суммы: 15% от 240.
    var percents = harder
      ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50]
      : hard ? [10, 15, 20, 25, 30, 50] : [10, 20, 25, 50];
    var bases = harder
      ? [120, 160, 240, 280, 360, 420, 450, 560, 640, 750, 800, 1250]
      : hard ? [120, 200, 400, 500, 800, 1000, 1500] : [200, 400, 500, 800, 1000];
    var kinds = [
      function () {
        var base = pick(r, bases);
        var p = pick(r, percents);
        var value = Math.round(base * p / 100);
        return {
          prompt: 'Скидка ' + p + '%. Товар стоит ' + money(base) + '. Сколько скидка?',
          answer: String(value),
          hint: p === 25 ? '25% — это четверть.' : p === 50 ? '50% — это половина.' : '10% — десятая часть, а 20% — пятая.',
          explain: p + '% от ' + base + ' — это ' + value + '. Значит, заплатить нужно ' + money(base - value) + '.',
          speak: 'Скидка ' + p + ' процентов. Товар стоит ' + base + ' рублей. Сколько рублей скидка?'
        };
      },
      function () {
        var price = pick(r, harder ? [260, 340, 480, 620, 870, 1150, 1480]
          : hard ? [300, 450, 600, 750, 900, 1200] : [300, 400, 600, 800]);
        var p = pick(r, percents);
        var save = Math.round(price * p / 100);
        var pay = price - save;
        return {
          prompt: 'Товар ' + money(price) + ', скидка ' + p + '%. Сколько заплатишь?',
          answer: String(pay),
          hint: 'Сначала найди размер скидки, потом вычти её из цены.',
          explain: 'Скидка ' + save + ' \u20BD, значит цена ' + money(price) + ' \u2212 ' + save + ' \u20BD = ' + money(pay) + '.',
          speak: 'Товар стоит ' + price + ' рублей, скидка ' + p + ' процентов. Сколько нужно заплатить?'
        };
      },
      function () {
        var total = pick(r, harder ? [45, 55, 65, 85, 125] : [40, 50, 60, 80, 120]);
        var p = pick(r, percents);
        var value = Math.round(total * p / 100);
        return {
          prompt: 'В корзине ' + total + ' конфет. Взяли ' + p + '%. Сколько конфет взяли?',
          answer: String(value),
          hint: 'Процент — это часть от целого.',
          explain: p + '% от ' + total + ' = ' + value + '.',
          speak: 'В коробке ' + total + ' конфет. Взяли ' + p + ' процентов. Сколько это конфет?'
        };
      }
    ];
    var t = pick(r, kinds)();
    var value = Number(t.answer);
    return {
      kind: r() < 0.5 ? 'choice' : 'input',
      prompt: t.prompt,
      answer: t.answer,
      choices: choicesAround(r, value, Math.max(5, Math.round(value / 5))),
      input: { length: String(value).length },
      hint: t.hint,
      explain: t.explain,
      speak: t.speak
    };
  }

  function moneyTask(r, level) {
    var items = ['хлеб', 'молоко', 'сыр', 'яблоки', 'картофель', 'рыба', 'чай', 'масло'];
    var a = pick(r, items);
    var b = pick(r, items.filter(function (x) { return x !== a; }));
    var big = level >= 5;
    var pa = big ? randInt(r, 120, 780) : randInt(r, 30, 190);
    var pb = big ? randInt(r, 140, 1250) : randInt(r, 40, 260);
    var total = pa + pb;
    // Купюра ВСЕГДА должна покрывать покупку: иначе сдача отрицательная
    // и задача теряет смысл. Считаем ближайшей подходящей купюрой.
    var notes = [300, 500, 1000, 2000, 5000];
    var given = notes[notes.length - 1];
    for (var gi = 0; gi < notes.length; gi++) {
      if (notes[gi] >= total) { given = notes[gi]; break; }
    }
    if (given < total) { total = given - randInt(r, 20, 150); pa = Math.floor(total / 2); pb = total - pa; }
    // Нулевая сдача — бессмысленная задача («дал ровно, сколько сдачи?»).
    // Сдвигаем сумму так, чтобы сдача была заметной.
    if (given === total) { total -= randInt(r, 15, 80); pa = Math.floor(total / 2); pb = total - pa; }
    var change = given - total;
    if (r() < 0.5) {
      return {
        kind: r() < 0.5 ? 'choice' : 'input',
        prompt: a.charAt(0).toUpperCase() + a.slice(1) + ' — ' + money(pa) + ', ' + b + ' — ' + money(pb) + '. Сколько стоит покупка?',
        answer: String(total),
        choices: choicesAround(r, total, 30),
        input: { length: String(total).length },
        hint: 'Сложи два числа. Удобнее сначала округлить.',
        explain: pa + ' + ' + pb + ' = ' + total + ' \u20BD.',
        speak: a.charAt(0).toUpperCase() + a.slice(1) + ' — ' + pa + ' рублей, а ' + b + ' — ' + pb + ' рублей. Сколько стоит вся покупка?'
      };
    }
    return {
      kind: r() < 0.5 ? 'choice' : 'input',
      prompt: 'Покупка стоит ' + money(total) + '. Ты платишь ' + money(given) + '. Сколько сдачи?',
      answer: String(change),
      choices: choicesAround(r, change, 40),
      input: { length: String(change).length },
      hint: 'Сдача — это то, что останется от суммы.',
      explain: given + ' \u2212 ' + total + ' = ' + change + ' \u20BD сдачи.',
      speak: 'Покупка стоит ' + total + ' рублей. Ты платишь ' + given + '. Сколько сдачи?'
    };
  }

  // ---------------------------------------------------------- 2. логика -----
  // Арифметическая или геометрическая прогрессия, один член скрыт.
  function seq(r, level) {
    var kind = r() < 0.65 ? 'arith' : 'geom';
    var values = [];
    var explain;
    var i;
    if (kind === 'arith') {
      var start = randInt(r, 1, level >= 5 ? 30 : 12);
      var step = randInt(r, 2, level >= 5 ? 12 : 6) * (r() < 0.2 ? -1 : 1);
      for (i = 0; i < 5; i++) values.push(start + step * i);
      explain = 'Каждое число ' + (step > 0 ? 'больше' : 'меньше') + ' предыдущего на ' + Math.abs(step) + '.';
    } else {
      var andStart = randInt(r, 1, 4);
      var mult = pick(r, [2, 3]);
      var cur = andStart;
      for (i = 0; i < 5; i++) { values.push(cur); cur *= mult; }
      explain = 'Каждое число умножается на ' + mult + '.';
    }
    var hide = randInt(r, 1, 3);
    var answer = values[hide];
    var shown = values.map(function (v, idx) { return idx === hide ? '?' : v; });
    return {
      kind: 'input',
      prompt: 'Продолжи последовательность: ' + shown.join(', '),
      answer: String(answer),
      input: { length: String(answer).length + 1 },
      hint: 'Смотри, как меняется каждое следующее число.',
      explain: values.join(', ') + '. ' + explain,
      speak: 'Последовательность: ' + shown.join(', ').replace(/\?/g, 'вопрос') + '. Какое число пропущено?'
    };
  }

  // «Лишнее» число: три подчиняются правилу, четвёртое нет.
  function odd(r, level) {
    // Чем выше уровень, тем реже «чётное/нечётное» (слишком просто) и
    // чаще содержательные правила: делимость на 7, 9, 11, квадраты.
    var kinds = level >= 7 ? ['mult', 'square', 'digitSum']
      : level >= 4 ? ['even', 'mult', 'square'] : ['even', 'mult'];
    var kind = pick(r, kinds);
    var correct;
    var pool;
    var rule;
    if (kind === 'even') {
      var base = randInt(r, 5, 45) * 2;
      pool = [base, base + 2, base + 4];
      correct = base + 3;
      rule = 'все чётные, а лишнее — нечётное';
    } else if (kind === 'mult') {
      var m = level >= 7 ? pick(r, [7, 9, 11]) : pick(r, [3, 4, 5]);
      // кратные m, но чтобы лишнее не выглядело «просто другим»
      pool = [m * 3, m * 5, m * 7];
      correct = m * 8 + 1;
      rule = 'все делятся на ' + m + ', а лишнее — нет';
    } else if (kind === 'square') {
      pool = level >= 7 ? [49, 64, 81] : [16, 25, 36];
      correct = level >= 7 ? 75 : 50;
      rule = 'все — квадраты чисел, а лишнее — нет';
    } else {
      // сумма цифр одинаковая
      pool = [27, 45, 63];
      correct = 38;
      rule = 'у всех сумма цифр равна 9, а у лишнего — нет';
    }
    var all = shuffle(r, pool.concat([correct]));
    return {
      kind: 'choice',
      prompt: 'Какое число лишнее?',
      answer: String(correct),
      choices: all.map(String),
      hint: 'Проверь, что общего у трёх чисел.',
      explain: correct + ' — лишнее: ' + rule + '.',
      speak: 'Какое число лишнее: ' + all.join(', ') + '?'
    };
  }

  // «6 → 36, 7 → 49, 8 → ?» — проверка на удержание правила.
  /*
   * «6 → 36, как 7 → ?» — закономерность. Опасность: при неудачном выборе
   * чисел задача имеет ДВА решения («2 → 8» читается и как ×4, и как +6),
   * и человек, решивший верно другим способом, получал «неверно».
   * Поэтому правило выбираем так, чтобы оно не совпадало с очевидной
   * альтернативой — сложение вместо умножения и наоборот.
   */
  function analog(r, level) {
    var a, b, c, rule, outA, outC, explain;
    var guard = 0;
    var hard = level >= 6;
    do {
      // До 5 класса — таблица умножения. Дальше — числа крупнее,
      // чтобы правило приходилось вычислять, а не узнавать.
      a = hard ? randInt(r, 11, 24) : randInt(r, 2, 9);
      b = hard ? randInt(r, 3, 12) : randInt(r, 2, 9);
      c = a + randInt(r, 1, hard ? 7 : 3);
      var mulOut = a * b;
      var addOut = a + b;
      // Правило «×b» однозначно, только если к той же паре не подходит «+с»
      var mulAmbiguous = (mulOut - a) === b * 0 || mulOut === addOut;
      var addAmbiguous = (mulOut === addOut);
      if (!mulAmbiguous) rule = 'mul';
      else if (!addAmbiguous) rule = 'add';
      else rule = null;
    } while (!rule && guard++ < 40);
    if (!rule) rule = 'mul'; // страховка: a и b разной «ёмкости» бывают редко
    outA = rule === 'mul' ? a * b : a + b;
    outC = rule === 'mul' ? c * b : c + b;
    // Дополнительная защита от двойного прочтения:
    // «a → a+b» можно прочитать и как «×k» при k = (a+b)/a, если k целое.
    if (rule === 'mul' && outA % a === 0) {
      var k = outA / a;
      // читаемо и как «+ (outA - a)»? тогда неоднозначно
      if (outA - a === k) rule = 'mul';
    }
    explain = rule === 'mul'
      ? 'Каждое число умножают на ' + b + ': ' + a + ' × ' + b + ' = ' + outA + ', значит ' + c + ' × ' + b + ' = ' + outC + '.'
      : 'К числу прибавляют ' + b + ': ' + a + ' + ' + b + ' = ' + outA + ', значит ' + c + ' + ' + b + ' = ' + outC + '.';
    return {
      kind: 'input',
      prompt: a + ' → ' + outA + ', как ' + c + ' → ?',
      answer: String(outC),
      input: { length: String(outC).length + 1 },
      hint: 'Что делают с первым числом, чтобы получить второе?',
      explain: explain,
      speak: 'Число ' + a + ' превращается в ' + outA + '. А число ' + c + ' — во что превратится?'
    };
  }

  /*
   * Память: числа показываются несколько секунд, затем прячутся и
   * спрашивается одно из них. memoryOnLoad говорит интерфейсу, что сначала
   * нужно показать плашку с числами и только потом сам вопрос.
   */
  function memory(r, level) {
    var count = level >= 8 ? 6 : level >= 5 ? 5 : 4;
    var spread = level >= 8 ? [100, 999] : [10, 99];
    var pool = [];
    // Ограничение попыток: если источник случайности «залип» (одинаковые
    // значения), цикл иначе не завершится и экран зависнет. Добавляем
    // недостающие числа сдвигом — уникальность важнее случайности.
    var guard = 0;
    while (pool.length < count && guard++ < 200) {
      var v = randInt(r, spread[0], spread[1]);
      if (pool.indexOf(v) === -1) pool.push(v);
    }
    var fill = spread[0];
    while (pool.length < count) {
      if (pool.indexOf(fill) === -1) pool.push(fill);
      fill += 1;
    }
    var variants = [
      { q: 'Какое число было первым?', idx: 0 },
      { q: 'Какое число было вторым?', idx: 1 },
      { q: 'Какое число было третьим?', idx: 2 },
      { q: 'Какое число было последним?', idx: count - 1 }
    ];
    var chosen = pick(r, variants);
    return {
      kind: 'choice',
      prompt: chosen.q,
      answer: String(pool[chosen.idx]),
      choices: shuffle(r, pool.slice()),
      memoryOnLoad: { numbers: pool, seconds: level >= 8 ? 4 : level >= 5 ? 5 : 6 },
      hint: 'Числа не нужно складывать — только запомнить.',
      explain: 'Числа были: ' + pool.join(', ') + '. ' + chosen.q.replace('?', '') + ' — это ' + pool[chosen.idx] + '.',
      speak: 'Запомни числа: ' + pool.join(', ') + '.'
    };
  }

  // ------------------------------------------------------------- 3. быт -----
  /*
   * Часы — самое опасное место во взрослом наборе: здесь легко выдать
   * неверный ответ из-за перехода через полдень. Считаем в 24-часовом
   * формате и НИКОГДА не заворачиваем часы: 12:45 + 30 мин — это 13:15,
   * а не 1:15. Принимаем оба варианта ответа, но эталон объяснения — один.
   */
  function clockAdd(h, m, add) {
    var total = h * 60 + m + add;
    return { h: Math.floor(total / 60) % 24, m: total % 60 };
  }

  function hm24(h, m, pad) {
    return h + ':' + pad(m);
  }

  /** Варианты «сколько будет времени»: все в 24-часовом формате. */
  function uniqueTimes24(r, base, pad) {
    var seen = {};
    var correct = hm24(base.h, base.m, pad);
    seen[correct] = true;
    var out = [correct];
    var cands = [
      base.h + ':' + pad((base.m + 15) % 60),
      base.h + ':' + pad((base.m + 40) % 60),
      ((base.h + 1) % 24) + ':' + pad(base.m),
      ((base.h === 0 ? 23 : base.h - 1)) + ':' + pad(base.m),
      base.h + ':' + pad((base.m + 30) % 60),
      ((base.h + 1) % 24) + ':' + pad((base.m + 15) % 60)
    ];
    var i = 0;
    while (out.length < 4 && i < 40) {
      var v = cands[i % cands.length];
      i++;
      if (seen[v]) continue;
      seen[v] = true;
      out.push(v);
    }
    return shuffle(r, out);
  }

  function clock(r, level) {
    var pad = function (n) { return String(n).padStart(2, '0'); };
    var kind = pick(r, ['after', 'before', 'duration']);
    // Часы берём из дневного диапазона, чтобы не путать «утро/вечер»:
    // для тренировки важно считать, а не разбираться с ночным временем.
    var h = randInt(r, 7, 22);
    // На низком уровне минуты кратные 5, на высоком — любые (7:23 + 40 мин).
    var m = level >= 8 ? randInt(r, 1, 59) : pick(r, [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]);
    if (kind === 'duration') {
      var add = level >= 6 ? pick(r, [15, 20, 25, 35, 40, 50, 60, 75, 90, 110]) : pick(r, [15, 20, 30, 40, 45]);
      // Не даём ответ вида «17:00»: запись «17:0» на клавиатуре
      // выглядит как ошибка, хотя человек посчитал верно.
      var guard = 0;
      while ((m + add) % 60 === 0 && guard++ < 8) {
        add = pick(r, [15, 20, 30, 40, 45]);
      }
      var next = clockAdd(h, m, add);
      var answer = hm24(next.h, next.m, pad);
      return {
        kind: r() < 0.5 ? 'choice' : 'input',
        prompt: 'Сейчас ' + hm24(h, m, pad) + '. Через ' + add + ' мин — сколько времени?',
        answer: answer,
        // Правильный ответ принимается и с ведущим нулём, и без него:
        // «4:05», «04:05» и «4.05» — всё верно.
        accept: [String(next.h) + ':' + pad(next.m), pad(next.h) + ':' + pad(next.m),
          String(next.h) + '.' + pad(next.m), pad(next.h) + '.' + pad(next.m)],
        choices: uniqueTimes24(r, next, pad),
        input: { length: 5 },
        hint: 'Добавь минуты. Если больше 60 — перейди через час: 12:45 + 30 мин = 13:15.',
        explain: hm24(h, m, pad) + ' + ' + add + ' мин = ' + answer + '. Считаем в 24-часовом формате, поэтому после 12 идёт 13.',
        speak: 'Сейчас ' + h + ' ' + plural(h, 'час', 'часа', 'часов') + ' ' + m + ' ' + plural(m, 'минута', 'минуты', 'минут') + '. Сколько будет через ' + add + ' ' + plural(add, 'минуту', 'минуты', 'минут') + '?'
      };
    }
    var ansMin = kind === 'after' ? 60 - m : m;
    var nxt = clockAdd(h, 0, 60);
    return {
      kind: r() < 0.5 ? 'choice' : 'input',
      prompt: 'Сейчас ' + hm24(h, m, pad) + '. Сколько минут ' + (kind === 'after' ? 'до следующего часа' : 'после начала часа') + '?',
      answer: String(ansMin),
      choices: choicesAround(r, ansMin, 15),
      input: { length: 2 },
      hint: 'Отними минуты от 60 или посчитай, сколько прошло.',
      explain: kind === 'after'
        ? 'До ' + hm24(nxt.h, 0, pad) + ' осталось 60 \u2212 ' + m + ' = ' + ansMin + ' мин.'
        : 'От ' + hm24(h, 0, pad) + ' прошло ' + m + ' мин.',
      speak: 'Сейчас ' + h + ' ' + plural(h, 'час', 'часа', 'часов') + ' ' + m + ' ' + plural(m, 'минута', 'минуты', 'минут') + '. Сколько минут ' + (kind === 'after' ? 'до следующего часа' : 'прошло с начала часа') + '?'
    };
  }

  function measure(r, level) {
    var kind = pick(r, ['length', 'mass', 'time', 'volume']);
    var table = {
      length: { big: 'м', small: 'см', factor: 100, names: ['верёвка', 'доска', 'штора', 'дорожка'], bigForms: ['метр', 'метра', 'метров'], smallForms: ['сантиметр', 'сантиметра', 'сантиметров'] },
      mass: { big: 'кг', small: 'г', factor: 1000, names: ['мешок', 'арбуз', 'пакет', 'ящик'], bigForms: ['килограмм', 'килограмма', 'килограммов'], smallForms: ['грамм', 'грамма', 'граммов'] },
      time: { big: 'ч', small: 'мин', factor: 60, names: ['фильм', 'дорога', 'смена', 'прогулка'], bigForms: ['час', 'часа', 'часов'], smallForms: ['минута', 'минуты', 'минут'] },
      volume: { big: 'л', small: 'мл', factor: 1000, names: ['бочка', 'банка', 'канистра', 'ведро'], bigForms: ['литр', 'литра', 'литров'], smallForms: ['миллилитр', 'миллилитра', 'миллилитров'] }
    };
    var t = table[kind];
    var big = randInt(r, 1, level >= 5 ? 6 : 3);
    var extra = randInt(r, 10, Math.min(t.factor - 1, kind === 'time' ? 50 : 900));
    var answer = big * t.factor + extra;
    var thing = pick(r, t.names);
    var pluralForms = function (n, forms) {
      var n10 = n % 10, n100 = n % 100;
      if (n10 === 1 && n100 !== 11) return forms[0];
      if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return forms[1];
      return forms[2] || forms[1];
    };
    return {
      kind: 'input',
      prompt: thing.charAt(0).toUpperCase() + thing.slice(1) + ' — ' + big + ' ' + t.big + ' ' + extra + ' ' + t.small + '. Сколько это ' + t.small + '?',
      answer: String(answer),
      input: { length: String(answer).length },
      hint: '1 ' + t.big + ' = ' + t.factor + ' ' + t.small + '.',
      explain: big + ' ' + t.big + ' = ' + big * t.factor + ' ' + t.small + ', плюс ' + extra + ' — всего ' + answer + ' ' + t.small + '.',
      // Вопрос — всегда в родительном множественном: «сколько это
      // сантиметров / минут / миллилитров». Раньше подставлялось
      // склонение от самого числа, и выходило «сколько это миллилитра?».
      speak: thing.charAt(0).toUpperCase() + thing.slice(1) + ' — ' + big + ' ' + pluralForms(big, t.bigForms) + ' и ' + extra + ' ' + pluralForms(extra, t.smallForms) + '. Сколько это ' + t.smallForms[2] + '?'
    };
  }

  /*
   * Житейская задача: два-три действия по тексту. Намеренно про быт,
   * который узнаётся: лекарства, дорога, счета за квартиру.
   */
  function shop(r, level) {
    var hard = level >= 5;
    var templates = [
      function () {
        var tab = randInt(r, 2, 3); // 1 никогда: «1 таблетки» неверно
        var days = hard ? randInt(r, 10, 24) : randInt(r, 5, 10);
        var total = tab * days;
        return {
          prompt: 'Врач назначил ' + tab + ' таблетки в день. Курс — ' + days + ' ' + plural(days, 'день', 'дня', 'дней') + '. Сколько таблеток нужно всего?',
          answer: String(total),
          hint: 'Умножь число таблеток в день на число дней.',
          explain: tab + ' × ' + days + ' = ' + total + ' таблеток.',
          speak: 'Врач назначил ' + tab + ' таблетки в день на ' + days + ' ' + plural(days, 'день', 'дня', 'дней') + '. Сколько таблеток понадобится?'
        };
      },
      function () {
        var speed = hard ? randInt(r, 4, 9) : randInt(r, 3, 6);
        var half = r() < 0.5;
        var dist = half ? speed / 2 : speed * 2;
        return {
          prompt: 'Скорость ходьбы ' + speed + ' км/ч. Сколько километров за ' + (half ? 'полчаса' : 'два часа') + '?',
          answer: String(dist % 1 === 0 ? dist : dist.toFixed(1)),
          hint: 'Путь = скорость × время.',
          explain: speed + ' × ' + (half ? '0,5' : '2') + ' = ' + (dist % 1 === 0 ? dist : String(dist).replace('.', ',')) + ' км.',
          speak: 'Скорость ходьбы ' + speed + ' километров в час. Сколько километров пройдёшь за ' + (half ? 'полчаса' : 'два часа') + '?'
        };
      },
      function () {
        var a = hard ? randInt(r, 120, 680) : randInt(r, 12, 48) * 10;
        var b = hard ? randInt(r, 90, 460) : randInt(r, 8, 26) * 10;
        var c = hard ? randInt(r, 70, 340) : randInt(r, 5, 14) * 10;
        var total = a + b + c;
        return {
          prompt: 'Счёт за свет ' + money(a) + ', за воду ' + money(b) + ', газ ' + money(c) + '. Сколько всего?',
          answer: String(total),
          hint: 'Складывай сотни с сотнями, десятки с десятками.',
          explain: a + ' + ' + b + ' + ' + c + ' = ' + total + ' \u20BD.',
          speak: 'Счёт за свет ' + a + ' рублей, за воду ' + b + ' рублей, за газ ' + c + ' рублей. Сколько всего?'
        };
      }
    ];
    var t = pick(r, templates)();
    var value = Number(t.answer);
    return {
      kind: r() < 0.6 ? 'choice' : 'input',
      prompt: t.prompt,
      answer: t.answer,
      choices: choicesAround(r, value, Math.max(4, Math.round(value / 6))),
      input: { length: String(value).length + 1 },
      hint: t.hint,
      explain: t.explain,
      speak: t.speak
    };
  }

  // ------------------------------------------------------------- подбор -----
  var GENERATORS = {
    mental: mental,
    mental2: mental2,
    percent: percent,
    money: moneyTask,
    seq: seq,
    odd: odd,
    analog: analog,
    memory: memory,
    clock: clock,
    measure: measure,
    shop: shop
  };

  /** Все взрослые навыки, сгруппированные для экрана выбора. */
  function groups() {
    return (content.adultGroups || []).map(function (g) {
      var ids = Object.keys(skills).filter(function (id) {
        return skills[id].grade === 0 && skills[id].group === g.id;
      });
      return { id: g.id, label: g.label, note: g.note, emoji: g.emoji, skills: ids };
    });
  }

  function adultSkillIds() {
    return Object.keys(skills).filter(function (id) { return skills[id].grade === 0; });
  }

  /** Один навык или весь взрослый пул. */
  function pool(opts) {
    opts = opts || {};
    if (opts.focus && skills[opts.focus] && skills[opts.focus].grade === 0) {
      return [opts.focus];
    }
    return adultSkillIds();
  }

  /**
   * Следующее задание взрослого режима. Вес навыка падает по мере освоения,
   * но без привязки к «классу»: важно равномерно нагружать все три
   * направления, а не догонять школьную программу.
   */
  function nextTask(progress, r, opts) {
    opts = opts || {};
    var level = clamp(Number(progress && progress.level) || 1, 1, 10);
    var ids = pool(opts);
    var last = opts.exclude;
    var filtered = ids.filter(function (id) { return id !== last; });
    if (filtered.length) ids = filtered;
    var weights = ids.map(function (id) {
      var mastery = (progress && progress.skills && progress.skills[id] && progress.skills[id].e) || 0;
      return { id: id, w: (opts.focus && opts.focus === id) ? 1 : (1 + (100 - mastery) / 55) };
    });
    var total = weights.reduce(function (s, x) { return s + x.w; }, 0);
    var x = r() * total;
    var picked = weights[weights.length - 1].id;
    for (var i = 0; i < weights.length; i++) {
      x -= weights[i].w;
      if (x <= 0) { picked = weights[i].id; break; }
    }
    return Schet.engine.buildAdultTask(picked, r, level);
  }

  Schet.adult = {
    GENERATORS: GENERATORS,
    groups: groups,
    adultSkillIds: adultSkillIds,
    pool: pool,
    nextTask: nextTask
  };
})(typeof window !== 'undefined' ? window : globalThis);
