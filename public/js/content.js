/*
 * content.js — весь «контент» игры: навыки, классы, достижения, фразы Луми.
 *
 * Файл не трогает DOM: его можно загрузить и в браузере, и в тестах Node.
 * Никаких внешних запросов и случайных данных здесь нет.
 */
(function (global) {
  'use strict';

  var Schet = (global.Schet = global.Schet || {});

  /** Русские формы после числа: 1 яблоко, 2 яблока, 5 яблок. */
  function plural(n, one, few, many) {
    n = Math.abs(n) % 100;
    var n1 = n % 10;
    if (n > 10 && n < 20) return many;
    if (n1 > 1 && n1 < 5) return few;
    if (n1 === 1) return one;
    return many;
  }

  /** Склонение названий предметов для историй. */
  function thingWord(thing, n) {
    return plural(n, thing.one, thing.few, thing.many);
  }

  var things = [
    { emoji: '🍎', one: 'яблоко', few: 'яблока', many: 'яблок' },
    { emoji: '🍪', one: 'плюшка', few: 'плюшки', many: 'плюшек' },
    { emoji: '✏️', one: 'карандаш', few: 'карандаша', many: 'карандашей' },
    { emoji: '🎈', one: 'шарик', few: 'шарика', many: 'шариков' },
    { emoji: '⭐', one: 'звёздочка', few: 'звёздочки', many: 'звёздочек' },
    { emoji: '🐚', one: 'ракушка', few: 'ракушки', many: 'ракушек' },
    { emoji: '🍬', one: 'конфета', few: 'конфеты', many: 'конфет' },
    { emoji: '📚', one: 'книга', few: 'книги', many: 'книг' },
    { emoji: '🌼', one: 'цветок', few: 'цветка', many: 'цветов' },
    { emoji: '🐟', one: 'рыбка', few: 'рыбки', many: 'рыбок' },
    { emoji: '🧸', one: 'мишка', few: 'мишки', many: 'мишек' },
    { emoji: '🚗', one: 'машинка', few: 'машинки', many: 'машинок' }
  ];

  /* Имена для задач: name — именительный, gen — родительный («у Ани»).
     Без второго падежа получалось «У Аня было», что сразу выдаёт машину. */
  var names = [
    { name: 'Аня', gen: 'Ани' },
    { name: 'Тимур', gen: 'Тимура' },
    { name: 'Мила', gen: 'Милы' },
    { name: 'Лев', gen: 'Льва' },
    { name: 'Соня', gen: 'Сони' },
    { name: 'Марк', gen: 'Марка' },
    { name: 'Ева', gen: 'Евы' },
    { name: 'Артём', gen: 'Артёма' },
    { name: 'Полина', gen: 'Полины' },
    { name: 'Дима', gen: 'Димы' },
    { name: 'Юля', gen: 'Юли' },
    { name: 'Ваня', gen: 'Вани' }
  ];

  /*
   * Классы. Набор навыков — ориентир по школьной программе, а не жёсткая
   * привязка: игра подмешивает повторение прошлого класса и «шаг вперёд»,
   * когда ребёнок уверенно проходит текущий уровень.
   */
  var grades = [
    {
      id: 1,
      label: '1 класс',
      short: 'до 20',
      note: 'Счёт, сложение и вычитание до 20',
      skills: ['count', 'add10', 'sub10', 'add20', 'sub20', 'compare']
    },
    {
      id: 2,
      label: '2 класс',
      short: 'до 100',
      note: 'Сотня, таблица умножения на 2–5, простые задачи',
      skills: ['add100', 'sub100', 'tables25', 'missing', 'word', 'compare']
    },
    {
      id: 3,
      label: '3 класс',
      short: 'умножение',
      note: 'Умножение и деление, порядок действий, доли',
      skills: ['tables69', 'div', 'mul100', 'multi', 'order', 'fractions', 'word']
    },
    {
      id: 4,
      label: '4 класс',
      short: 'задачи',
      note: 'Многозначные числа, деление с остатком, задачи в два действия',
      skills: ['multi2', 'divrem', 'rounding', 'units', 'multi', 'order', 'word2']
    }
  ];

  /*
   * Навыки. mode:
   *   choice — выбрать вариант из четырёх;
   *   input — набрать ответ на большой клавиатуре;
   *   compare — сравнить два выражения (<, =, >);
   *   pairs — мини-игра «найди пары» (пример ↔ ответ).
   * hints — короткие подсказки для экрана прогресса.
   */
  var skills = {
    count: {
      name: 'Счёт', emoji: '🔢', grade: 1, modes: ['choice', 'input'],
      hint: 'Считаем предметы по одному, не спеша.'
    },
    compare: {
      name: 'Сравнение', emoji: '⚖️', grade: 1, modes: ['compare'],
      hint: 'Сначала посчитай каждую сторону, потом сравни.'
    },
    add10: {
      name: 'Сложение до 10', emoji: '➕', grade: 1, modes: ['choice', 'input', 'pairs'],
      hint: 'Можно считать на пальцах или по числовой прямой.'
    },
    sub10: {
      name: 'Вычитание до 10', emoji: '➖', grade: 1, modes: ['choice', 'input'],
      hint: 'Представь, что отнимаешь предметы по одному.'
    },
    add20: {
      name: 'Сложение до 20', emoji: '🪜', grade: 1, modes: ['choice', 'input'],
      hint: 'Сначала добери до 10, потом прибавь остаток.'
    },
    sub20: {
      name: 'Вычитание до 20', emoji: '🧗', grade: 1, modes: ['choice', 'input'],
      hint: 'Вычти до 10, потом убери остальное.'
    },
    add100: {
      name: 'Сложение до 100', emoji: '🧱', grade: 2, modes: ['choice', 'input'],
      hint: 'Складывай десятки с десятками, единицы с единицами.'
    },
    sub100: {
      name: 'Вычитание до 100', emoji: '🧩', grade: 2, modes: ['choice', 'input'],
      hint: 'Сначала десятки, потом единицы.'
    },
    tables25: {
      name: 'Умножение на 2–5', emoji: '✖️', grade: 2, modes: ['choice', 'input', 'pairs'],
      hint: 'Умножение — это сложение одинаковых чисел.'
    },
    missing: {
      name: 'Неизвестное число', emoji: '❓', grade: 2, modes: ['choice', 'input'],
      hint: 'Чтобы найти неизвестное, подумай: что прибавить или умножить?'
    },
    word: {
      name: 'Простые задачи', emoji: '📖', grade: 2, modes: ['choice'],
      hint: 'Прочитай ещё раз и выдели, что известно.'
    },
    tables69: {
      name: 'Умножение на 6–9', emoji: '🎯', grade: 3, modes: ['choice', 'input', 'pairs'],
      hint: 'Помни: 6 × 7 = 42. Порядок множителей не важен.'
    },
    div: {
      name: 'Деление', emoji: '🍰', grade: 3, modes: ['choice', 'input', 'pairs'],
      hint: 'Спроси себя: на что умножить делитель, чтобы получить делимое?'
    },
    mul100: {
      name: 'Умножение до 100', emoji: '🏹', grade: 3, modes: ['choice', 'input', 'pairs'],
      hint: 'Разбей число на десятки и единицы.'
    },
    multi: {
      name: 'Многозначные числа', emoji: '🏗️', grade: 3, modes: ['choice', 'input'],
      hint: 'Складывай по разрядам, начиная с единиц.'
    },
    order: {
      name: 'Порядок действий', emoji: '🪄', grade: 3, modes: ['choice', 'input'],
      hint: 'Сначала умножение, потом сложение и вычитание.'
    },
    fractions: {
      name: 'Доли и дроби', emoji: '🍕', grade: 3, modes: ['choice'],
      hint: 'Знаменатель говорит, на сколько частей разделили.'
    },
    multi2: {
      name: 'Умножение на двузначное', emoji: '🚀', grade: 4, modes: ['input', 'choice'],
      hint: 'Умножь на десятки и на единицы, потом сложи.'
    },
    divrem: {
      name: 'Деление с остатком', emoji: '🧮', grade: 4, modes: ['choice', 'input'],
      hint: 'Найди самое большое число, которое делится без остатка.'
    },
    rounding: {
      name: 'Округление', emoji: '🎚️', grade: 4, modes: ['choice', 'input'],
      hint: 'Смотри на следующую цифру: 5 и больше — округляем вверх.'
    },
    units: {
      name: 'Единицы измерения', emoji: '📏', grade: 4, modes: ['choice', 'input'],
      hint: '1 м = 100 см, 1 кг = 1000 г, 1 ч = 60 мин.'
    },
    word2: {
      name: 'Задачи в два действия', emoji: '🕵️', grade: 4, modes: ['choice'],
      hint: 'Разбей задачу на два маленьких вопроса.'
    }
  };


  /*
   * Взрослый набор: тренировка мозга для 60+.
   * Три направления — устный счёт, логика, бытовые задачи.
   * grade: 0 — значит «не детский класс», такие навыки попадают только
   * в пул взрослого режима.
   */
  var adultSkills = {
    mental: {
      name: 'Счёт в уме', emoji: '🧮', grade: 0, modes: ['choice', 'input'],
      hint: 'Считай слева направо, держи в голове промежуточный результат.',
      group: 'Счёт'
    },
    mental2: {
      name: 'Сложный счёт', emoji: '⚡', grade: 0, modes: ['input', 'choice'],
      hint: 'Разбей на круглые числа: 47 + 38 = 47 + 40 − 2.',
      group: 'Счёт'
    },
    percent: {
      name: 'Проценты', emoji: '💯', grade: 0, modes: ['choice', 'input'],
      hint: '10% — это десятая часть. Скидка 20% — вычитаем пятую часть.',
      group: 'Счёт'
    },
    money: {
      name: 'Деньги', emoji: '🛒', grade: 0, modes: ['choice', 'input'],
      hint: 'Сначала посчитай общую сумму, потом сдачу.',
      group: 'Счёт'
    },
    seq: {
      name: 'Числовые ряды', emoji: '🔗', grade: 0, modes: ['choice', 'input'],
      hint: 'Посмотри, на сколько каждое число больше предыдущего.',
      group: 'Логика'
    },
    odd: {
      name: 'Найди лишнее', emoji: '🔍', grade: 0, modes: ['choice'],
      hint: 'Найди, что общего у трёх чисел и чего нет у четвёртого.',
      group: 'Логика'
    },
    analog: {
      name: 'Закономерности', emoji: '🌀', grade: 0, modes: ['choice', 'input'],
      hint: 'Проверь, что делают с первым числом, и повтори с третьим.',
      group: 'Логика'
    },
    memory: {
      name: 'Память', emoji: '🧩', grade: 0, modes: ['choice'],
      hint: 'Смотри на числа не торопясь, потом проверь себя.',
      group: 'Логика'
    },
    clock: {
      name: 'Время', emoji: '🕰️', grade: 0, modes: ['choice', 'input'],
      hint: 'Считаем от целого часа: 14:50 — это 15:00 без десяти минут.',
      group: 'Быт'
    },
    measure: {
      name: 'Величины', emoji: '📐', grade: 0, modes: ['choice', 'input'],
      hint: 'Приведи всё к одной единице, потом считай.',
      group: 'Быт'
    },
    shop: {
      name: 'Покупки', emoji: '🏪', grade: 0, modes: ['choice'],
      hint: 'Сколько стоит вся покупка? Хватит ли денег?',
      group: 'Быт'
    }
  };
  Object.keys(adultSkills).forEach(function (id) { skills[id] = adultSkills[id]; });

  /* Порядок плиток на экране взрослого режима. */
  var adultGroups = [
    { id: 'Счёт', label: 'Устный счёт', note: 'Считать в уме без бумаги', emoji: '🧮' },
    { id: 'Логика', label: 'Логика и память', note: 'Ряды, закономерности, внимание', emoji: '🧩' },
    { id: 'Быт', label: 'Бытовые задачи', note: 'Деньги, время, величины', emoji: '🏪' }
  ];

  /* Названия уровней опыта (XP). Последний повторяется дальше. */
  var titles = [
    { at: 0, name: 'Искорка' },
    { at: 120, name: 'Счётчик' },
    { at: 300, name: 'Знаток десятков' },
    { at: 600, name: 'Мастер таблицы' },
    { at: 1000, name: 'Решатель задач' },
    { at: 1500, name: 'Звёздный математик' },
    { at: 2200, name: 'Хранитель чисел' },
    { at: 3000, name: 'Профессор счёта' }
  ];

  /* Титулы взрослого режима: без «детских» ноток, но с уважением. */
  var adultTitles = [
    { at: 0, name: 'Начинающий' },
    { at: 120, name: 'Размялся' },
    { at: 300, name: 'В форме' },
    { at: 600, name: 'Ясная голова' },
    { at: 1000, name: 'Острый ум' },
    { at: 1500, name: 'Твёрдая память' },
    { at: 2200, name: 'Мастер счёта' },
    { at: 3000, name: 'Хранитель порядка' }
  ];

  /* Опыт за раунд: 5 заданий, звезда и бонус за завершение. */
  var scoring = {
    firstTry: 10,
    helped: 6,
    finish: 10,
    star: 5,
    tasksPerRound: 5,
    // Взрослый режим не ограничен пятью: раунд идёт, пока не нажмут «Закончить».
    adultTasksPerRound: 10
  };

  var adultAchievements = [
    { id: 'adultFirst', emoji: '🌤️', title: 'Первая разминка', hint: 'Заверши тренировку в взрослом режиме', test: function (s) { return (s.adult && s.adult.rounds || 0) >= 1; } },
    { id: 'adultTen', emoji: '💎', title: 'Десять без ошибок', hint: 'Десять верных ответов подряд с первого раза', test: function (s) { return (s.adult && s.adult.bestStreak || 0) >= 10; } },
    { id: 'adultMentor', emoji: '🧭', title: 'Своя рутина', hint: 'Пять тренировок взрослого режима', test: function (s) { return (s.adult && s.adult.rounds || 0) >= 5; } }
  ];

  var achievements = [
    {
      id: 'first', emoji: '🔥', title: 'Первый огонёк',
      hint: 'Заверши первый раунд',
      test: function (s) { return s.totals.rounds >= 1; }
    },
    {
      id: 'perfect', emoji: '🌟', title: 'Пять из пяти',
      hint: 'Реши раунд без единой ошибки',
      test: function (s) { return (s.best.perfect || 0) >= 1; }
    },
    {
      id: 'persist', emoji: '💪', title: 'Не сдаюсь',
      hint: 'Исправь 10 ответов после подсказки',
      test: function (s) { return s.totals.helped >= 10; }
    },
    {
      id: 'streak3', emoji: '🔆', title: 'Три дня подряд',
      hint: 'Занимайся три дня подряд',
      test: function (s) { return s.streakDays >= 3; }
    },
    {
      id: 'streak7', emoji: '🏆', title: 'Целая неделя',
      hint: 'Семь дней подряд',
      test: function (s) { return s.streakDays >= 7; }
    },
    {
      id: 'xp100', emoji: '⚡', title: 'Сотня опыта',
      hint: 'Набери 100 XP',
      test: function (s) { return s.xp >= 100; }
    },
    {
      id: 'xp500', emoji: '🚀', title: 'Ракета',
      hint: 'Набери 500 XP',
      test: function (s) { return s.xp >= 500; }
    },
    {
      id: 'stars30', emoji: '✨', title: 'Звёздный запас',
      hint: 'Собери 30 звёзд',
      test: function (s) { return (s.stars || 0) >= 30; }
    },
    {
      id: 'tables', emoji: '🔢', title: 'Знаток таблицы',
      hint: '20 верных примеров на умножение',
      test: function (s) {
        return ['tables25', 'tables69', 'mul100', 'multi2'].reduce(function (sum, id) {
          return sum + ((s.skills[id] && s.skills[id].c) || 0);
        }, 0) >= 20;
      }
    },
    {
      id: 'words', emoji: '🕵️', title: 'Решатель историй',
      hint: '10 верных задач',
      test: function (s) {
        return ['word', 'word2'].reduce(function (sum, id) {
          return sum + ((s.skills[id] && s.skills[id].c) || 0);
        }, 0) >= 10;
      }
    },
    {
      id: 'level5', emoji: '🧭', title: 'Смелый шаг',
      hint: 'Дойди до сложности 5',
      test: function (s) { return s.level >= 5; }
    },
    {
      id: 'level8', emoji: '🦉', title: 'Мудрая сова',
      hint: 'Дойди до сложности 8',
      test: function (s) { return s.level >= 8; }
    }
  ];

  /* Похвала за усилие и стратегию — не «ты умный», а «ты старался». */
  var praise = {
    correct: ['Точно!', 'Верно!', 'Есть!', 'Класс!', 'Отличный счёт!', 'Так и есть!'],
    correctSpoken: ['Точно!', 'Верно!', 'Есть!', 'Класс!', 'Отличный счёт!', 'Так и есть!'],
    helped: ['Вот теперь верно!', 'Ты нашёл ответ!', 'Упорство — суперсила!', 'Ещё попытка — и получилось!'],
    miss: ['Ничего страшного. Теперь ты знаешь!', 'Ошибки помогают учиться.', 'Разберём — и станет проще.'],
    endGreat: ['Ты сегодня здорово потрудился!', 'Луми светится от радости!', 'Считаешь всё увереннее!'],
    endGood: ['Хороший шаг вперёд!', 'Ещё немного тренировки — и будет легко.', 'Ты не сдавался — это главное!'],
    endStart: ['Каждый пример делает тебя сильнее.', 'Начало положено — продолжай!', 'Тренировка важнее идеального результата.']
  };

  var mascot = {
    name: 'Луми',
    hello: ['Привет! Я Луми. Посчитаем?', 'Сегодня отличный день для чисел!', 'Пять заданий — и звезда твоя!'],
    idea: ['Выбери класс — и вперёд.', 'Можно потренировать то, что трудно.', 'Не спеши: думать — это нормально.']
  };

  /**
   * Согласование глагола с количеством: «1 взял», «2 взяли».
   * Один/одна — зависит от рода слова, но в задачах это всегда предметы,
   * поэтому берём средний вариант «взяли» для 2+ и «взял» для 1.
   */
  function verbFor(count, one, many) {
    return Number(count) === 1 ? one : many;
  }

  /** Родительный падеж имени: «у Димы», а не «у Дима». */
  function nameGen(name) {
    var hit = names.filter(function (n) { return n.name === name; })[0];
    return hit ? hit.gen : name;
  }

  Schet.content = {
    plural: plural,
    thingWord: thingWord,
    things: things,
    names: names.map(function (n) { return n.name; }),
    nameGen: nameGen,
    verbFor: verbFor,
    grades: grades,
    skills: skills,
    titles: titles,
    adultTitles: adultTitles,
    adultGroups: adultGroups,
    scoring: scoring,
    achievements: achievements,
    adultAchievements: adultAchievements,
    praise: praise,
    mascot: mascot,
    app: {
      id: 'math',
      logo: 'счёт',
      name: 'Математика · счёт.',
      tagline: 'Весёлый счёт со светлячком Луми'
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
