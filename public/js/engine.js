/*
 * engine.js — «мозг» игры без DOM.
 *
 * Генерирует задания по навыкам и классу, подбирает их адаптивно, считает
 * опыт/звёзды/серию дней, обновляет достижения и безопасно мигрирует
 * блоб прогресса. Всё детерминировано при переданном rng — это позволяет
 * прогонять тысячи раундов в тестах.
 */
(function (global) {
  'use strict';

  var Schet = (global.Schet = global.Schet || {});
  var content = Schet.content;
  var skills = content.skills;
  var grades = content.grades;
  var scoring = content.scoring;
  var TASKS = scoring.tasksPerRound;

  // ------------------------------------------------------------------ rng --
  function rng(seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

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
  function toInt(n, fallback) {
    n = Number(n);
    return Number.isFinite(n) ? Math.round(n) : fallback;
  }
  function firstTryWeight(level) {
    return clamp(level, 1, 10);
  }

  function uniqueDistractors(r, correct, count, gen, min, max) {
    var out = [];
    var seen = {};
    seen[correct] = true;
    var guard = 0;
    while (out.length < count && guard++ < 80) {
      var v = gen();
      if (typeof v === 'string' && v === correct) continue;
      if (typeof v === 'number') {
        if (v < (min == null ? 0 : min) || v > (max == null ? 9999 : max)) continue;
        if (seen[v]) continue;
        seen[v] = true;
      } else if (out.indexOf(v) !== -1) {
        continue;
      }
      out.push(v);
    }
    while (out.length < count) out.push(typeof correct === 'number' ? correct + out.length + 1 : '—');
    return out;
  }

  function numberChoices(r, answer, lo, hi) {
    var spread = answer > 50 ? 10 : answer > 12 ? 4 : 2;
    var pool = uniqueDistractors(r, answer, 3, function () {
      return answer + randInt(r, -spread, spread) + (r() < 0.25 ? pick(r, [-10, 10]) : 0);
    }, lo, hi);
    return shuffle(r, [String(answer)].concat(pool.map(String)));
  }

  function inputTask(limit, extra) {
    return Object.assign({ kind: 'input', input: { length: clamp(String(limit).length + 1, 1, 5) } }, extra);
  }

  function thing(r) {
    return pick(r, content.things);
  }
  function kidName(r) {
    return pick(r, content.names);
  }

  // ----------------------------------------------------------- generators --
  // Каждый генератор возвращает «задание»; общие поля проставляет buildTask.
  var gens = {};

  gens.count = function (r, level) {
    var max = level <= 2 ? 5 : 10;
    var n = randInt(r, 1, max);
    var t = thing(r);
    return {
      kind: r() < 0.7 ? 'choice' : 'input',
      prompt: 'Сколько предметов?',
      visual: { type: 'count', emoji: t.emoji, count: n },
      answer: n,
      choices: numberChoices(r, n, 1, 12),
      input: { length: 2 },
      hint: 'Считай по одному: один, два, три…',
      explain: 'Здесь ' + n + ' ' + content.thingWord(t, n) + '.'
    };
  };

  function buildComparePair(r, level) {
    if (level <= 3) {
      var n = randInt(r, 1, 20);
      return { text: String(n), value: n };
    }
    var a = randInt(r, 2, 12);
    var b = randInt(r, 2, 12);
    return { text: a + ' + ' + b, value: a + b };
  }

  gens.compare = function (r, level) {
    var left = buildComparePair(r, level);
    var right = buildComparePair(r, level);
    if (left.value === right.value && r() < 0.4) {
      return {
        kind: 'compare',
        prompt: 'Сравни две стороны',
        leftText: left.text,
        rightText: right.text,
        answer: '=',
        choices: ['<', '=', '>'],
        hint: 'Посчитай каждую сторону и сравни числа.',
        explain: 'Слева и справа получилось одинаково — ' + left.value + '.'
      };
    }
    var answer = left.value > right.value ? '>' : '<';
    return {
      kind: 'compare',
      prompt: 'Сравни две стороны',
      leftText: left.text,
      rightText: right.text,
      answer: answer,
      choices: ['<', '=', '>'],
      hint: 'Посчитай каждую сторону и сравни числа.',
      explain: 'Слева ' + left.value + ', справа ' + right.value + '. ' +
        (answer === '>' ? 'Левая сторона больше.' : 'Правая сторона больше.')
    };
  };

  gens.add10 = function (r, level) {
    var b = randInt(r, 1, level <= 2 ? 5 : 9);
    var a = randInt(r, 1, 10 - b);
    return {
      kind: r() < 0.75 ? 'choice' : 'input',
      a: a, b: b, op: '+',
      prompt: a + ' + ' + b + ' = ?',
      answer: a + b,
      choices: numberChoices(r, a + b, 0, 14),
      input: { length: 2 },
      hint: 'Можно досчитать от ' + a + ': ' + b + ' шага вперёд.',
      explain: a + ' + ' + b + ' = ' + (a + b) + '.'
    };
  };

  gens.sub10 = function (r) {
    var a = randInt(r, 2, 10);
    var b = randInt(r, 1, a - 1);
    return {
      kind: r() < 0.75 ? 'choice' : 'input',
      a: a, b: b, op: '-',
      prompt: a + ' − ' + b + ' = ?',
      answer: a - b,
      choices: numberChoices(r, a - b, 0, 10),
      input: { length: 2 },
      hint: 'Убери от ' + a + ' ' + b + ' — сколько останется?',
      explain: a + ' − ' + b + ' = ' + (a - b) + '.'
    };
  };

  gens.add20 = function (r, level) {
    var crossing = level >= 4;
    var a, b;
    if (crossing) {
      a = randInt(r, 5, 9);
      b = randInt(r, 11 - a, 19 - a);
    } else {
      a = randInt(r, 2, 9);
      b = randInt(r, 2, 10 - a);
    }
    return {
      kind: r() < 0.7 ? 'choice' : 'input',
      a: a, b: b, op: '+',
      prompt: a + ' + ' + b + ' = ?',
      answer: a + b,
      choices: numberChoices(r, a + b, 0, 22),
      input: { length: 2 },
      hint: 'Добери ' + a + ' до 10, а потом прибавь остальное.',
      explain: a + ' + ' + b + ': до 10 не хватает ' + (10 - a) + ', останется ' + (b - (10 - a)) + ' → ' + (a + b) + '.'
    };
  };

  gens.sub20 = function (r, level) {
    var a = randInt(r, level >= 4 ? 11 : 6, 20);
    var b = randInt(r, 2, level >= 4 && a > 10 ? 9 : a - 1);
    return {
      kind: r() < 0.7 ? 'choice' : 'input',
      a: a, b: b, op: '-',
      prompt: a + ' − ' + b + ' = ?',
      answer: a - b,
      choices: numberChoices(r, a - b, 0, 20),
      input: { length: 2 },
      hint: 'Сначала вычти до 10, потом остальное.',
      explain: a + ' − ' + b + ' = ' + (a - b) + '.'
    };
  };

  gens.add100 = function (r, level) {
    var tens = level <= 4;
    var a, b;
    if (tens) {
      a = randInt(r, 1, 7) * 10;
      b = randInt(r, 1, 9 - a / 10) * 10;
    } else {
      a = randInt(r, 10, 80);
      b = randInt(r, 5, 99 - a);
    }
    return {
      kind: r() < 0.6 ? 'choice' : 'input',
      a: a, b: b, op: '+',
      prompt: a + ' + ' + b + ' = ?',
      answer: a + b,
      choices: numberChoices(r, a + b, 0, 120),
      input: { length: 3 },
      hint: 'Десятки складывай с десятками, единицы с единицами.',
      explain: a + ' + ' + b + ' = ' + (a + b) + '.'
    };
  };

  gens.sub100 = function (r, level) {
    // a > b всегда: вычитание в 1–4 классе без отрицательных ответов
    var a = randInt(r, level <= 4 ? 50 : 55, 99);
    var b = level <= 4 ? randInt(r, 1, 9) * 5 : randInt(r, 4, a - 10);
    if (b >= a) b = a - randInt(r, 4, 10);
    return {
      kind: r() < 0.6 ? 'choice' : 'input',
      a: a, b: b, op: '-',
      prompt: a + ' − ' + b + ' = ?',
      answer: a - b,
      choices: numberChoices(r, a - b, 0, 100),
      input: { length: 3 },
      hint: 'Сначала десятки, потом единицы.',
      explain: a + ' − ' + b + ' = ' + (a - b) + '.'
    };
  };

  function tableTask(r, level, minFactor, maxFactor) {
    var a = randInt(r, minFactor, maxFactor);
    var b = randInt(r, 2, level >= 6 ? 9 : 5);
    return {
      kind: r() < 0.7 ? 'choice' : 'input',
      a: a, b: b, op: '×',
      prompt: a + ' × ' + b + ' = ?',
      answer: a * b,
      choices: numberChoices(r, a * b, 0, maxFactor * 9),
      input: { length: 3 },
      hint: 'Умножение — это ' + b + ' раз по ' + a + '.',
      explain: a + ' × ' + b + ' = ' + (a * b) + '.'
    };
  }

  gens.tables25 = function (r, level) {
    return tableTask(r, level, 2, 5);
  };
  gens.tables69 = function (r, level) {
    return tableTask(r, level, 6, 9);
  };

  gens.missing = function (r, level) {
    if (r() < 0.5 || level < 5) {
      var b = randInt(r, 2, 9);
      var sum = randInt(r, b + 3, b + 15);
      var a = sum - b;
      return {
        kind: r() < 0.7 ? 'choice' : 'input',
        prompt: a + ' + ? = ' + sum,
        answer: b,
        choices: numberChoices(r, b, 0, 20),
        input: { length: 2 },
        hint: 'Из ' + sum + ' вычти ' + a + '.',
        explain: sum + ' − ' + a + ' = ' + b + '.'
      };
    }
    var f = randInt(r, 2, 5);
    var q = randInt(r, 2, 9);
    return {
      kind: 'choice',
      prompt: '? × ' + f + ' = ' + f * q,
      answer: q,
      choices: numberChoices(r, q, 0, 12),
      hint: 'Сколько раз по ' + f + ' поместится в ' + f * q + '?',
      explain: f * q + ' ÷ ' + f + ' = ' + q + '.'
    };
  };

  function wordChoices(r, answer) {
    return numberChoices(r, answer, 0, Math.max(answer * 2, answer + 12));
  }

  gens.word = function (r, level) {
    var variant = randInt(r, 0, 2);
    var t = thing(r);
    var name = kidName(r);
    if (variant === 0) {
      var a = randInt(r, 3, level >= 5 ? 20 : 9);
      var b = randInt(r, 2, level >= 5 ? 15 : 8);
      return {
        kind: 'choice',
        story: 'У ' + content.nameGen(name) + ' было ' + a + ' ' + content.thingWord(t, a) + '. Мама дала ещё ' + b + '. Сколько стало?',
        prompt: 'Сколько стало?',
        visual: { type: 'emoji', items: [{ emoji: t.emoji, count: a }, { emoji: t.emoji, count: b }] },
        answer: a + b,
        choices: wordChoices(r, a + b),
        hint: 'Это про «стало больше» — складываем.',
        explain: a + ' + ' + b + ' = ' + (a + b) + '.'
      };
    }
    if (variant === 1) {
      var total = randInt(r, 6, level >= 5 ? 25 : 12);
      var given = randInt(r, 1, total - 2);
      return {
        kind: 'choice',
        story: 'На полке было ' + total + ' ' + content.thingWord(t, total) + '. ' + given + ' ' +
          content.verbFor(given, 'взял', 'взяли') + '. Сколько осталось?',
        prompt: 'Сколько осталось?',
        visual: { type: 'emoji', items: [{ emoji: t.emoji, count: total }] },
        answer: total - given,
        choices: wordChoices(r, total - given),
        hint: 'Это про «осталось» — вычитаем.',
        explain: total + ' − ' + given + ' = ' + (total - given) + '.'
      };
    }
    var rows = randInt(r, 2, 4);
    var per = randInt(r, 2, level >= 5 ? 6 : 5);
    return {
      kind: 'choice',
      story: 'В коробке ' + rows + ' ряда по ' + per + ' ' + content.thingWord(t, per) + '. Сколько всего?',
      prompt: 'Сколько всего?',
      visual: { type: 'grid', rows: rows, cols: per, emoji: t.emoji },
      answer: rows * per,
      choices: wordChoices(r, rows * per),
      hint: 'Одинаковые группы — это умножение.',
      explain: rows + ' × ' + per + ' = ' + (rows * per) + '.'
    };
  };

  gens.div = function (r, level) {
    var b = randInt(r, 2, 9);
    var q = randInt(r, 2, level >= 5 ? 9 : 5);
    var a = b * q;
    return {
      kind: r() < 0.6 ? 'choice' : 'input',
      a: a, b: b, op: '÷',
      prompt: a + ' ÷ ' + b + ' = ?',
      answer: q,
      choices: numberChoices(r, q, 0, 12),
      input: { length: 2 },
      hint: 'На что умножить ' + b + ', чтобы получить ' + a + '?',
      explain: b + ' × ' + q + ' = ' + a + ', значит ' + a + ' ÷ ' + b + ' = ' + q + '.'
    };
  };

  gens.mul100 = function (r, level) {
    var a = randInt(r, level >= 5 ? 3 : 2, 9);
    var b = randInt(r, level >= 6 ? 11 : 3, level >= 6 ? 19 : 9);
    if (r() < 0.3) b = b * 10;
    return {
      kind: r() < 0.55 ? 'input' : 'choice',
      a: a, b: b, op: '×',
      prompt: a + ' × ' + b + ' = ?',
      answer: a * b,
      choices: numberChoices(r, a * b, 0, 400),
      input: { length: 4 },
      hint: 'Разбей ' + b + ' на десятки и единицы.',
      explain: a + ' × ' + b + ' = ' + (a * b) + '.'
    };
  };

  gens.multi = function (r, level) {
    var add = r() < 0.55;
    var a = randInt(r, 100, level >= 7 ? 900 : 500);
    var b = randInt(r, 10, level >= 7 ? 400 : 200);
    if (!add && b > a) { var t = a; a = b; b = t; }
    return {
      kind: 'input',
      a: a, b: b, op: add ? '+' : '−',
      prompt: a + (add ? ' + ' : ' − ') + b + ' = ?',
      answer: add ? a + b : a - b,
      input: { length: 4 },
      hint: 'Складывай по разрядам: единицы, десятки, сотни.',
      explain: a + (add ? ' + ' : ' − ') + b + ' = ' + (add ? a + b : a - b) + '.'
    };
  };

  gens.order = function (r, level) {
    var a = randInt(r, 2, 9);
    var b = randInt(r, 2, 6);
    var c = randInt(r, 2, 9);
    var variant = randInt(r, 0, 2);
    var prompt, answer, explain, hint;
    if (variant === 0) {
      prompt = a + ' + ' + b + ' × ' + c + ' = ?';
      answer = a + b * c;
      explain = 'Сначала умножение: ' + b + ' × ' + c + ' = ' + (b * c) + ', потом прибавляем ' + a + '.';
      hint = 'Сначала выполни умножение.';
    } else if (variant === 1) {
      prompt = '(' + a + ' + ' + b + ') × ' + c + ' = ?';
      answer = (a + b) * c;
      explain = 'Скобки вперёд: ' + a + ' + ' + b + ' = ' + (a + b) + ', затем умножаем на ' + c + '.';
      hint = 'Сначала то, что в скобках.';
    } else {
      c = randInt(r, 2, Math.max(2, a * b - 1));
      prompt = a + ' × ' + b + ' − ' + c + ' = ?';
      answer = a * b - c;
      explain = 'Сначала ' + a + ' × ' + b + ' = ' + (a * b) + ', потом вычитаем ' + c + '.';
      hint = 'Умножение выполняется первым.';
    }
    var choices = [];
    if (variant === 0) choices = [a + b * c, (a + b) * c, a + b + c, a * b + c];
    else if (variant === 1) choices = [(a + b) * c, a + b * c, a * c + b, (a * b) + c];
    else choices = [a * b - c, (a - c) * b, a * b + c, a * (b - c)];
    choices = choices.filter(function (v, i, arr) { return v >= 0 && arr.indexOf(v) === i; });
    if (choices.indexOf(answer) === -1) choices.unshift(answer);
    return {
      kind: r() < 0.5 ? 'input' : 'choice',
      prompt: prompt,
      answer: answer,
      choices: shuffle(r, choices.slice(0, 4)).map(String),
      input: { length: 4 },
      hint: hint,
      explain: explain
    };
  };

  gens.fractions = function (r, level) {
    var parts = pick(r, level >= 5 ? [2, 3, 4, 6, 8] : [2, 3, 4]);
    var filled = randInt(r, 1, parts - 1);
    var total = parts;
    var g = gcd(filled, total);
    var label = (filled / g) + '/' + (total / g);
    var options = [label];
    var pool = [];
    [parts, parts * 2, Math.max(2, Math.round(parts / 2) + 1), filled + 1, Math.max(2, filled - 1)].forEach(function (den) {
      if (filled <= den) pool.push(filled + '/' + den);
      if (den > 1) pool.push((den - 1) + '/' + den);
      pushReduced(pool, filled, den);
    });
    function pushReduced(out, num, den) {
      den = den > 12 ? 12 : den;
      if (den >= 2 && num >= 1 && num < den) {
        var g2 = gcd(num, den);
        out.push((num / g2) + '/' + (den / g2));
      }
    }
    pool = pool.filter(function (v) { return v !== label; });
    var distractors = shuffle(r, pool.filter(function (v, i, arr) { return arr.indexOf(v) === i; })).slice(0, 3);
    while (distractors.length < 3) {
      distractors.push((filled + distractors.length + 1) + '/' + (parts + 1));
    }
    return {
      kind: 'choice',
      prompt: 'Какая часть закрашена?',
      visual: { type: 'fraction', parts: parts, filled: filled },
      answer: label,
      choices: shuffle(r, options.concat(distractors)),
      hint: 'Снизу — на сколько частей разделили, сверху — сколько взяли.',
      explain: 'Закрашено ' + filled + ' из ' + parts + ' частей — это ' + label + '.'
    };
  };

  function gcd(a, b) {
    while (b) { var t = a % b; a = b; b = t; }
    return a;
  }

  gens.multi2 = function (r, level) {
    var a = randInt(r, level >= 8 ? 12 : 11, level >= 8 ? 39 : 25);
    var b = randInt(r, level >= 8 ? 11 : 11, level >= 8 ? 29 : 19);
    return {
      kind: 'input',
      a: a, b: b, op: '×',
      prompt: a + ' × ' + b + ' = ?',
      answer: a * b,
      input: { length: 4 },
      hint: 'Умножь на десятки и на единицы, потом сложи.',
      explain: a + ' × ' + b + ' = ' + (a * b) + '.'
    };
  };

  gens.divrem = function (r, level) {
    var b = randInt(r, 3, 9);
    var q = randInt(r, 3, level >= 6 ? 12 : 8);
    var rem = randInt(r, 1, b - 1);
    var a = b * q + rem;
    var askRemainder = r() < 0.6;
    return {
      kind: askRemainder ? 'input' : 'choice',
      prompt: askRemainder
        ? a + ' ÷ ' + b + ' — какой остаток?'
        : a + ' ÷ ' + b + ' = ? (ост. ' + rem + ')',
      answer: askRemainder ? rem : q,
      choices: askRemainder ? numberChoices(r, rem, 0, 9) : numberChoices(r, q, 0, 14),
      input: { length: 2 },
      hint: 'Найди число, близкое к ' + a + ', которое делится на ' + b + '.',
      explain: b + ' × ' + q + ' = ' + (b * q) + ', остаток ' + rem + '.'
    };
  };

  gens.rounding = function (r, level) {
    var roundTo = r() < 0.5 ? 10 : 100;
    var n = roundTo === 10 ? randInt(r, 13, 98) : randInt(r, 120, 980);
    var answer = Math.round(n / roundTo) * roundTo;
    var label = 'до ' + (roundTo === 10 ? 'десятков' : 'сотен');
    var wrongRound = answer + (n > answer ? -roundTo : roundTo);
    return {
      kind: r() < 0.6 ? 'input' : 'choice',
      prompt: 'Округли ' + n + ' ' + label,
      answer: answer,
      choices: shuffle(r, [answer].concat(shuffle(r, [wrongRound, answer + roundTo / 2, answer - roundTo / 2, answer + roundTo, n].filter(function (v, i, arr) {
        return v >= 0 && v !== answer && arr.indexOf(v) === i;
      })).slice(0, 3))).map(String),
      input: { length: 4 },
      hint: 'Смотри на следующую цифру: 1–4 вниз, 5–9 вверх.',
      explain: n + ' ≈ ' + answer + '.'
    };
  };

  gens.units = function (r, level) {
    var variants = [
      { q: 'Сколько сантиметров в ? м?', unit: 'м', factor: 100, n: randInt(r, 2, 9) },
      { q: 'Сколько метров в ? дм?', unit: 'дм', factor: 10, n: randInt(r, 10, level >= 6 ? 90 : 40) },
      { q: 'Сколько минут в ? ч?', unit: 'ч', factor: 60, n: randInt(r, 1, 4) },
      { q: 'Сколько граммов в ? кг?', unit: 'кг', factor: 1000, n: randInt(r, 1, 4) }
    ];
    var v = pick(r, variants);
    var answer = v.n * v.factor;
    return {
      kind: r() < 0.6 ? 'input' : 'choice',
      prompt: v.q.replace('?', v.n),
      answer: answer,
      choices: numberChoices(r, answer, 0, 5000),
      input: { length: 4 },
      hint: '1 ' + v.unit + ' = ' + v.factor + ' единиц.',
      explain: v.n + ' ' + v.unit + ' = ' + answer + '.'
    };
  };

  gens.word2 = function (r, level) {
    var t = thing(r);
    var name = kidName(r);
    var rows = randInt(r, 2, 4);
    var per = randInt(r, 2, level >= 7 ? 9 : 6);
    var taken = randInt(r, 1, rows * per - 2);
    return {
      kind: 'choice',
      story: 'У ' + content.nameGen(name) + ' ' + rows + ' коробки по ' + per + ' ' + content.thingWord(t, per) +
        '. ' + taken + ' ' + content.thingWord(t, taken) + ' ' +
        content.verbFor(taken, 'отдал', 'отдали') + ' друзьям. Сколько осталось?',
      prompt: 'Сколько осталось?',
      visual: { type: 'grid', rows: rows, cols: per, emoji: t.emoji },
      answer: rows * per - taken,
      choices: wordChoices(r, rows * per - taken),
      hint: 'Сначала узнай, сколько всего. Потом вычти отданные.',
      explain: rows + ' × ' + per + ' = ' + (rows * per) + ', затем ' + (rows * per) + ' − ' + taken + ' = ' + (rows * per - taken) + '.'
    };
  };

  function pairsTask(r, level, kind) {
    var n = 4;
    var left = [];
    var used = {};
    var guard = 0;
    while (left.length < n && guard++ < 200) {
      var a, b, label, value;
      if (kind === 'mul') {
        a = randInt(r, 2, level >= 5 ? 9 : 5);
        b = randInt(r, 2, level >= 5 ? 9 : 5);
        label = a + ' × ' + b;
        value = a * b;
      } else if (kind === 'div') {
        b = randInt(r, 2, 9);
        var q = randInt(r, 2, 9);
        label = (b * q) + ' ÷ ' + b;
        value = q;
      } else {
        a = randInt(r, 2, level >= 4 ? 15 : 9);
        b = randInt(r, 2, level >= 4 ? 15 : 9);
        label = a + ' + ' + b;
        value = a + b;
      }
      if (used[value]) continue;
      used[value] = true;
      left.push({ a: label, b: String(value), value: value });
    }
    return {
      kind: 'pairs',
      prompt: 'Найди пары: пример и его ответ',
      pairs: left,
      // answer — служебный маркер: у пар нет одного ответа.
      // В чате/подсказке показываем человеческое решение, а не «pairs».
      answer: 'pairs',
      displayAnswer: left.map(function (p) { return p.a + ' → ' + p.b; }).join(', '),
      choices: [],
      hint: 'Сначала реши пример, потом найди его ответ.',
      explain: 'Каждый пример соединяется со своим результатом.'
    };
  }

  gens.pairs = function (r, level) {
    var kind = r() < 0.5 ? 'mul' : r() < 0.5 ? 'div' : 'add';
    return pairsTask(r, level, kind);
  };

  // ------------------------------------------------------------ сборка ---
  function buildTask(skillId, r, level) {
    var skill = skills[skillId];
    var mode = pick(r, skill.modes);
    var genName = skillId;
    var generated;
    if (mode === 'pairs') {
      generated = gens.pairs(r, level);
    } else {
      generated = gens[genName](r, level);
      if (mode === 'input' && generated.kind !== 'input') {
        generated.kind = 'input';
        generated.choices = [];
      } else if (mode === 'choice' && generated.kind === 'input') {
        generated.kind = 'choice';
        generated.choices = numberChoices(r, generated.answer, 0, Math.max(200, generated.answer + 30));
      }
    }
    generated.skillId = skillId;
    generated.skillName = skill.name;
    generated.emoji = skill.emoji;
    generated.level = level;
    generated.visual = generated.visual || null;
    generated.story = generated.story || null;
    generated.choices = generated.choices || [];
    generated.id = skillId + '-' + Math.floor(r() * 1e9).toString(36);
    // Не дублируем промпт, если он уже прозвучал в условии:
    // «…Сколько стало? Сколько стало?» — типичный пример неудачной озвучки.
    var said = generated.story || '';
    var promptTail = (generated.prompt || '').trim();
    generated.speak = (said && promptTail && said.indexOf(promptTail) !== -1)
      ? said
      : (said ? said + ' ' : '') + promptTail;
    // Страховка: клавиатура не должна быть короче ответа, иначе задание
    // становится нерешаемым (например ответ 1000 при лимите 3 цифры).
    if (generated.kind === 'input') {
      var need = String(generated.answer == null ? '' : generated.answer).length;
      var limit = generated.input && generated.input.length || 0;
      generated.input = generated.input || {};
      generated.input.length = Math.max(limit, need, 1);
    }
    return generated;
  }

  /**
   * Взрослое задание: те же поля, что у детского, но генератор берётся
   * из Schet.adult. Отдельная функция, а не ветка внутри buildTask, чтобы
   * детская сборка осталась простой и проверенной тестами.
   */
  function buildAdultTask(skillId, r, level) {
    var skill = skills[skillId];
    var adult = global.Schet && global.Schet.adult;
    var gen = adult && adult.GENERATORS && adult.GENERATORS[skillId];
    if (!skill || !gen) return null;
    var generated = gen(r, level);
    generated.skillId = skillId;
    generated.skillName = skill.name;
    generated.emoji = skill.emoji;
    generated.level = level;
    generated.adult = true;
    generated.visual = generated.visual || null;
    generated.story = generated.story || null;
    generated.choices = generated.choices || [];
    generated.id = 'a-' + skillId + '-' + Math.floor(r() * 1e9).toString(36);
    if (!generated.speak) generated.speak = generated.prompt;
    if (!generated.explain) generated.explain = '';
    // Клавиатура не должна быть короче ответа: «1000» при лимите 3 знака
    // делает задание нерешаемым. Та же страховка, что и в детском режиме.
    if (generated.kind === 'input') {
      var need = String(generated.answer == null ? '' : generated.answer).length;
      var limit = (generated.input && generated.input.length) || 0;
      generated.input = generated.input || {};
      generated.input.length = Math.max(limit, need, 1);
    }
    return generated;
  }

  // ------------------------------------------------------- подбор заданий --
  function gradeSkills(gradeId) {
    var g = grades.filter(function (x) { return x.id === gradeId; })[0];
    return g ? g.skills.slice() : grades[0].skills.slice();
  }

  function masteryOf(progress, skillId) {
    return (progress.skills[skillId] && progress.skills[skillId].e) || 0;
  }

  /** Пул навыков: текущий класс + повторение прошлого + шаг вперёд при успехе. */
  function skillPool(progress) {
    var grade = clamp(toInt(progress.grade, 2), 1, 4);
    var pool = gradeSkills(grade).map(function (id) { return { id: id, weight: 1 }; });
    if (grade > 1) {
      gradeSkills(grade - 1).forEach(function (id) {
        if (!pool.some(function (p) { return p.id === id; })) {
          pool.push({ id: id, weight: 0.35 });
        }
      });
    }
    var avg = pool.reduce(function (s, p) { return s + masteryOf(progress, p.id); }, 0) / pool.length;
    if (grade < 4 && avg >= 80 && progress.level >= 6) {
      gradeSkills(grade + 1).forEach(function (id) {
        if (!pool.some(function (p) { return p.id === id; })) {
          pool.push({ id: id, weight: 0.3 });
        }
      });
    }
    return pool;
  }

  function weightedPick(r, pool, exclude) {
    var items = pool.filter(function (p) { return p.id !== exclude; });
    if (!items.length) items = pool;
    var total = items.reduce(function (s, p) { return s + p.weight; }, 0);
    var x = r() * total;
    for (var i = 0; i < items.length; i++) {
      x -= items[i].weight;
      if (x <= 0) return items[i].id;
    }
    return items[items.length - 1].id;
  }

  /**
   * Раунд из 5 заданий. Чем ниже освоенность навыка — тем чаще он выпадает,
   * но подряд один и тот же навык не повторяется.
   */
  function makeRound(progress, r) {
    var level = clamp(toInt(progress.level, 1), 1, 10);
    var pool = skillPool(progress);
    pool.forEach(function (p) {
      var mastery = masteryOf(progress, p.id);
      p.weight = p.weight * (1 + (100 - mastery) / 45) + (progress.skills[p.id] && progress.skills[p.id].w ? 0.4 : 0);
    });
    var tasks = [];
    var last = null;
    for (var i = 0; i < TASKS; i++) {
      var id = weightedPick(r, pool, last);
      tasks.push(buildTask(id, r, level));
      last = id;
    }
    return tasks;
  }

  // ---------------------------------------------------------- проверка ----
  function normalizeAnswer(v) {
    if (v == null) return '';
    return String(v).trim().replace(/\s+/g, '').replace(',', '.').replace('−', '-');
  }

  /** correct: true | false; revealed — если показывали ответ. */
  function check(task, given) {
    if (!task) return false;
    if (task.kind === 'choice' || task.kind === 'compare') {
      return normalizeAnswer(given) === normalizeAnswer(task.answer);
    }
    if (task.kind === 'input') {
      var got = normalizeAnswer(given);
      if (!got) return false;
      var expected = normalizeAnswer(task.answer);
      if (got === expected) return true;
      // Задание может разрешить несколько записей одного ответа:
      // «4:05», «04:05» и «4.05» — это одно и то же время.
      if (Array.isArray(task.accept)) {
        for (var i = 0; i < task.accept.length; i++) {
          if (got === normalizeAnswer(task.accept[i])) return true;
        }
      }
      if (/^-?\d+$/.test(got) && /^-?\d+$/.test(expected)) {
        return Number(got) === Number(expected);
      }
      return false;
    }
    if (task.kind === 'pairs') {
      return given === true || given === 'done';
    }
    return false;
  }

  function choiceFeedback(task, given) {
    if (check(task, given)) return { state: 'ok' };
    return { state: 'retry' };
  }

  // ---------------------------------------------------------- прогресс ----
  function todayKey(date) {
    var d = date || new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  function dayDiff(a, b) {
    var pa = a.split('-').map(Number);
    var pb = b.split('-').map(Number);
    var da = Date.UTC(pa[0], pa[1] - 1, pa[2]);
    var db = Date.UTC(pb[0], pb[1] - 1, pb[2]);
    return Math.round((db - da) / 86400000);
  }

  function defaultProgress() {
    return {
      version: 1,
      xp: 0,
      stars: 0,
      streakDays: 0,
      lastStudiedAt: null,
      totalMinutes: 0,
      level: 1,
      grade: 2,
      createdAt: null,
      updatedAt: null,
      totals: { rounds: 0, tasks: 0, correct: 0, wrong: 0, helped: 0, perfect: 0, seconds: 0 },
      skills: {},
      best: { perfect: 0, streak: 0 },
      achievements: {},
      settings: { sound: true, voice: true, speechRate: 0.95 },
      recent: [],
      lastRound: null,
      lastDay: null,
      mode: 'kid',
      adult: { rounds: 0, tasks: 0, correct: 0, streak: 0, bestStreak: 0, minutes: 0 }
    };
  }

  function num(v, fallback, min, max) {
    var n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    n = Math.round(n);
    return clamp(n, min == null ? 0 : min, max == null ? 1e9 : max);
  }

  /** Миграция и защита от порчи блоба (<=100 КБ, только известные поля). */
  function sanitize(raw) {
    var p = defaultProgress();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return p;
    p.version = 1;
    p.xp = num(raw.xp, 0);
    p.stars = num(raw.stars, 0);
    p.streakDays = num(raw.streakDays, 0, 0, 10000);
    p.totalMinutes = num(raw.totalMinutes, 0);
    p.level = clamp(num(raw.level, 1, 1, 10), 1, 10);
    p.grade = clamp(num(raw.grade, 2, 1, 4), 1, 4);
    p.lastStudiedAt = typeof raw.lastStudiedAt === 'string' ? raw.lastStudiedAt : null;
    p.createdAt = typeof raw.createdAt === 'string' ? raw.createdAt : null;
    p.updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : null;
    p.lastDay = typeof raw.lastDay === 'string' ? raw.lastDay : null;
    p.totals = Object.assign(p.totals, {}, {});
    Object.keys(p.totals).forEach(function (k) {
      p.totals[k] = num(raw.totals && raw.totals[k], 0);
      if (k === 'seconds') p.totals[k] = num(raw.totals && raw.totals[k], 0, 0, 1e9);
      if (k === 'rounds') p.totals[k] = num(raw.totals && raw.totals[k], 0, 0, 1e7);
    });
    p.best.perfect = num(raw.best && raw.best.perfect, 0, 0, 100000);
    p.best.streak = num(raw.best && raw.best.streak, 0, 0, 10000);
    if (raw.skills && typeof raw.skills === 'object' && !Array.isArray(raw.skills)) {
      Object.keys(raw.skills).forEach(function (id) {
        if (!skills[id]) return;
        var s = raw.skills[id] || {};
        p.skills[id] = {
          e: clamp(num(s.e, 0, 0, 100), 0, 100),
          c: num(s.c, 0),
          w: num(s.w, 0)
        };
      });
    }
    if (raw.achievements && typeof raw.achievements === 'object' && !Array.isArray(raw.achievements)) {
      Object.keys(raw.achievements).forEach(function (id) {
        if (content.achievements.some(function (a) { return a.id === id; })) {
          p.achievements[id] = typeof raw.achievements[id] === 'string' ? raw.achievements[id] : true;
        }
      });
    }
    if (raw.settings && typeof raw.settings === 'object') {
      p.settings.sound = raw.settings.sound !== false;
      // ВАЖНО: без этих строк sanitize выкидывал настройки голоса
      // при каждом сохранении — «выключил голос» не запоминалось.
      p.settings.voice = raw.settings.voice !== false;
      var rate = Number(raw.settings.speechRate);
      p.settings.speechRate = (Number.isFinite(rate) && rate >= 0.5 && rate <= 1.5) ? rate : 0.95;
    }
    // Взрослый режим: свой прогресс, чтобы тренировка 60+ не смешивалась
    // с детскими уровнями и достижениями.
    if (raw.mode === 'adult') p.mode = 'adult';
    if (raw.adult && typeof raw.adult === 'object') {
      var ad = raw.adult;
      p.adult.rounds = num(ad.rounds, 0, 0, 1e7);
      p.adult.tasks = num(ad.tasks, 0, 0, 1e7);
      p.adult.correct = num(ad.correct, 0, 0, 1e7);
      p.adult.streak = num(ad.streak, 0, 0, 1e7);
      p.adult.bestStreak = num(ad.bestStreak, 0, 0, 1e7);
      p.adult.minutes = num(ad.minutes, 0, 0, 1e7);
    }
    if (Array.isArray(raw.recent)) {
      p.recent = raw.recent.filter(function (v) { return v === 0 || v === 1; }).slice(-12);
    }
    if (raw.lastRound && typeof raw.lastRound === 'object') {
      p.lastRound = {
        skillId: skills[raw.lastRound.skillId] ? raw.lastRound.skillId : null,
        correct: num(raw.lastRound.correct, 0, 0, 99),
        tasks: num(raw.lastRound.tasks, 0, 0, 99),
        at: typeof raw.lastRound.at === 'string' ? raw.lastRound.at : null
      };
    }
    p.streakDays = p.streakDays || num(raw.best && raw.best.streak, 0);
    return p;
  }

  function lighten(progress) {
    if (progress.level <= 1) return false;
    progress.level -= 1;
    return true;
  }

  function applyTask(progress, task, result) {
    var s = task.skillId;
    if (task.adult) {
      // Взрослый режим: отдельная статистика и своя серия верных ответов.
      if (!progress.adult) progress.adult = { rounds: 0, tasks: 0, correct: 0, streak: 0, bestStreak: 0, minutes: 0 };
      progress.adult.tasks += 1;
      if (result.correct) {
        progress.adult.correct += 1;
        if (result.firstTry) {
          progress.adult.streak += 1;
          progress.adult.bestStreak = Math.max(progress.adult.bestStreak || 0, progress.adult.streak);
        }
      } else {
        progress.adult.streak = 0;
      }
    }
    if (!progress.skills[s]) progress.skills[s] = { e: 0, c: 0, w: 0 };
    var rec = progress.skills[s];
    var gained = 0;
    progress.totals.tasks += 1;
    if (result.correct) {
      progress.totals.correct += 1;
      rec.c += 1;
      if (result.firstTry) {
        rec.e = clamp(rec.e + 8, 0, 100);
        gained = scoring.firstTry;
        progress.recent.push(1);
      } else {
        rec.e = clamp(rec.e + 4, 0, 100);
        gained = scoring.helped;
        progress.totals.helped += 1;
        progress.recent.push(1);
      }
    } else {
      progress.totals.wrong += 1;
      rec.w += 1;
      rec.e = clamp(rec.e - 4, 0, 100);
      progress.recent.push(0);
      if (result.helped) progress.totals.helped += 1;
      if (result.revealed) gained = scoring.helped;
      // Если после подсказки и объяснения ребёнок всё равно не справился —
      // на короткое время снижаем сложность (без накопления повторов).
      if (result.revealed && result.correct === false && result.auto !== false) {
        var last = progress.recent.slice(-8, -1);
        if (last.length >= 4 && last.every(function (v) { return v === 0; })) {
          result.levelDown = lighten(progress);
        }
      }
    }
    progress.recent = progress.recent.slice(-12);
    if (result.seconds) progress.totals.seconds += clamp(num(result.seconds, 0), 0, 300);
    progress.xp += gained;
    progress.totalMinutes = Math.floor(progress.totals.seconds / 60);
    // Настройка сложности реагирует сразу, а не только в конце раунда:
    // 5 верных из последних 5 — шаг вперёд, 4 неудачи — короткий отдых.
    var tail = progress.recent.slice(-5);
    if (tail.length === 5 && tail.every(function (v) { return v === 1; }) && progress.level < 10) {
      progress.level += 1;
      progress.recent = [];
    } else if (tail.length === 5 && tail.every(function (v) { return v === 0; })) {
      lighten(progress);
      progress.recent = [];
    }
    return gained;
  }

  function roundStars(results) {
    var firstTries = results.filter(function (x) { return x.firstTry && x.correct; }).length;
    // Без единого верного ответа звезды нет: иначе «1 звезда» обесценивает
    // и старание, и сами звёзды. Опыт за попытки всё равно начисляется.
    if (!results.some(function (x) { return x.correct; })) return 0;
    if (firstTries >= TASKS) return 3;
    if (firstTries >= 3) return 2;
    return 1;
  }

  function levelAfterRound(progress) {
    var last = progress.recent.slice(-5);
    if (last.length >= 5) {
      var ok = last.reduce(function (s, v) { return s + v; }, 0);
      if (ok >= 4 && progress.level < 10) return progress.level + 1;
      if (ok <= 2 && progress.level > 1) return progress.level - 1;
    }
    return progress.level;
  }

  function praiseFor(ratio, taskCount) {
    if (ratio >= 0.9) return content.praise.endGreat;
    if (ratio >= 0.6) return content.praise.endGood;
    return content.praise.endStart;
  }

  /* Все поля экрана результата — всегда строка/число, даже если
     блоб прогресса пришёл частично заполненным. */
  function summaryFrom(progress, results, stars, bonus, xpFromTasks, newly) {
    var correct = results.filter(function (x) { return !!x.correct; }).length;
    var ratio = results.length ? correct / results.length : 0;
    var list = praiseFor(ratio, results.length);
    return {
      stars: stars,
      xpTasks: xpFromTasks,
      xpBonus: bonus,
      xpTotal: xpFromTasks + bonus,
      correct: correct,
      tasks: results.length,
      helped: results.filter(function (x) { return !x.firstTry && x.correct; }).length,
      revealed: results.filter(function (x) { return x.revealed; }).length,
      firstTries: results.filter(function (x) { return x.firstTry && x.correct; }).length,
      praise: list[Math.floor((xpFromTasks + bonus) % list.length)],
      levelUp: !!progress.levelUp,
      levelDown: !!progress.levelDown,
      level: progress.level,
      streakDays: progress.streakDays || 0,
      totalXp: progress.xp || 0,
      newly: newly || []
    };
  }

  /**
   * Завершение раунда: звёзды, бонус XP, серия дней, достижения, уровень.
   * Возвращает сводку для экрана результата.
   */
  function finishRound(progress, results, opts) {
    opts = opts || {};
    var r = opts.rng || rng(Date.now());
    var stars = roundStars(results);
    var xpFromTasks = results.reduce(function (s, x) { return s + (x.xp || 0); }, 0);
    var bonus = scoring.finish + stars * scoring.star;
    progress.xp += bonus;
    progress.stars += stars;
    progress.totals.rounds += 1;
    if (stars === 3) {
      progress.totals.perfect += 1;
      progress.best.perfect = Math.max(progress.best.perfect, progress.totals.perfect);
    }
    var now = opts.now || new Date();
    var day = todayKey(now);
    var previous = progress.lastDay;
    if (previous !== day) {
      if (previous && dayDiff(previous, day) === 1) progress.streakDays += 1;
      else progress.streakDays = 1;
      progress.lastDay = day;
      progress.best.streak = Math.max(progress.best.streak, progress.streakDays);
    } else if (!progress.streakDays) {
      progress.streakDays = 1;
    }
    progress.lastStudiedAt = now.toISOString();
    if (!progress.createdAt) progress.createdAt = progress.lastStudiedAt;
    var before = progress.level;
    progress.level = levelAfterRound(progress);
    progress.levelUp = progress.level > before;
    progress.levelDown = progress.level < before;
    var newly = evaluateAchievements(progress);
    progress.lastRound = {
      skillId: results[0] ? results[0].skillId : null,
      correct: results.filter(function (x) { return x.correct; }).length,
      tasks: results.length,
      at: progress.lastStudiedAt
    };
    return summaryFrom(progress, results, stars, bonus, xpFromTasks, newly);
  }

  /**
   * Завершение взрослой тренировки. Раунд не ограничен пятью заданиями:
   * считаем по факту, сколько успели, пока не нажали «Закончить».
   * Звёзд нет — взрослому они не нужны, есть точность и серия.
   */
  function finishAdultRound(progress, results, opts) {
    opts = opts || {};
    var correct = results.filter(function (x) { return x.correct; }).length;
    var firstTries = results.filter(function (x) { return x.firstTry && x.correct; }).length;
    var ratio = results.length ? correct / results.length : 0;
    var bonus = Math.round(results.reduce(function (sum, x) { return sum + (x.xp || 0); }, 0));
    progress.xp += results.length ? scoring.finish : 0;
    progress.totals.rounds += 1;
    if (progress.adult) {
      progress.adult.rounds += 1;
      if (opts.seconds) progress.adult.minutes += Math.round(opts.seconds / 60);
      if (!progress.adult.bestStreak || progress.adult.streak > progress.adult.bestStreak) {
        progress.adult.bestStreak = progress.adult.streak || 0;
      }
    }
    var now = opts.now || new Date();
    var day = todayKey(now);
    if (progress.lastDay !== day) {
      progress.streakDays = progress.lastDay && dayDiff(progress.lastDay, day) === 1 ? progress.streakDays + 1 : 1;
      progress.lastDay = day;
      progress.best.streak = Math.max(progress.best.streak, progress.streakDays);
    }
    progress.lastStudiedAt = now.toISOString();
    if (!progress.createdAt) progress.createdAt = progress.lastStudiedAt;
    var newly = evaluateAchievements(progress);
    return {
      adult: true,
      tasks: results.length,
      correct: correct,
      firstTries: firstTries,
      accuracy: Math.round(ratio * 100),
      xp: bonus,
      streak: progress.adult ? progress.adult.streak : 0,
      bestStreak: progress.adult ? progress.adult.bestStreak : 0,
      rounds: progress.adult ? progress.adult.rounds : 0,
      minutes: progress.adult ? progress.adult.minutes : 0,
      level: progress.level,
      praise: ratio >= 0.8 ? 'Отличная работа. Голова ясная.'
        : ratio >= 0.5 ? 'Хорошо. Продолжай в том же темпе.'
          : 'Главное — не спешить. Разберём спокойно.',
      newly: newly
    };
  }

  function evaluateAchievements(progress) {
    var newly = [];
    var now = new Date().toISOString();
    content.achievements.forEach(function (a) {
      if (progress.achievements[a.id]) return;
      var passed = false;
      try { passed = !!a.test(progress); } catch (e) { passed = false; }
      if (passed) {
        progress.achievements[a.id] = now;
        newly.push(a.id);
      }
    });
    return newly;
  }

  function titleFor(xp) {
    var current = content.titles[0];
    content.titles.forEach(function (t) {
      if (xp >= t.at) current = t;
    });
    return current;
  }

  function nextTitle(xp) {
    for (var i = 0; i < content.titles.length; i++) {
      if (content.titles[i].at > xp) return content.titles[i];
    }
    return null;
  }

  /** Точность по навыку в процентах (для карточки «Мой прогресс»). */
  function accuracy(progress, skillId) {
    var s = progress.skills[skillId];
    if (!s) return null;
    var total = s.c + s.w;
    if (!total) return null;
    return Math.round((s.c / total) * 100);
  }

  function suggestedSkill(progress) {
    var pool = skillPool(progress);
    var worst = null;
    pool.forEach(function (p) {
      var acc = accuracy(progress, p.id);
      var score = acc == null ? 50 : acc;
      if (!worst || score < worst.score) worst = { id: p.id, score: score };
    });
    return worst ? worst.id : null;
  }

  Schet.engine = {
    rng: rng,
    randInt: randInt,
    pick: pick,
    shuffle: shuffle,
    defaultProgress: defaultProgress,
    sanitize: sanitize,
    makeRound: makeRound,
    buildTask: buildTask,
    buildAdultTask: buildAdultTask,
    check: check,
    applyTask: applyTask,
    finishRound: finishRound,
    finishAdultRound: finishAdultRound,
    evaluateAchievements: evaluateAchievements,
    titleFor: titleFor,
    nextTitle: nextTitle,
    accuracy: accuracy,
    suggestedSkill: suggestedSkill,
    skillPool: skillPool,
    todayKey: todayKey,
    dayDiff: dayDiff,
    roundStars: roundStars,
    normalizeAnswer: normalizeAnswer
  };
})(typeof window !== 'undefined' ? window : globalThis);
