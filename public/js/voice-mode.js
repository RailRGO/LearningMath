/*
 * voice-mode.js — тренировка «без экрана»: задание читается вслух,
 * человек отвечает голосом, приложение говорит «верно» или просит
 * повторить. Для тех, кому тяжело напрягать глаза.
 *
 * Устройство:
 *  1. Задание озвучивается синтезом (Schet.speech).
 *  2. Как только речь закончилась — включаем микрофон и ждём ответ.
 *  3. Ответ распознаём браузерным SpeechRecognition (как в испанском
 *     приложении) и переводим слова в число: «пятьдесят два», «52»,
 *     «пятьдесят и два» — всё это одно число.
 *  4. Верно — хвалим и сразу переходим к следующему. Неверно — говорим
 *     «попробуй ещё раз» и снова слушаем. Можно сказать «подскажи»,
 *     «повтори» или «хватит».
 *
 * Всё, что нельзя решить голосом (выбор варианта, память), в этот режим
 * не попадает: в пул берутся только числовые задания, ответ которых —
 * одно число.
 */
(function (global) {
  'use strict';

  var Schet = (global.Schet = global.Schet || {});

  // ------------------------------------------------------- числа словами --
  var UNITS = {
    'ноль': 0, 'нуль': 0, 'один': 1, 'одна': 1, 'одно': 1, 'два': 2, 'две': 2, 'двое': 2,
    'три': 3, 'трое': 3, 'четыре': 4, 'пять': 5, 'шесть': 6, 'семь': 7, 'восемь': 8, 'девять': 9,
    'десять': 10, 'одиннадцать': 11, 'двенадцать': 12, 'тринадцать': 13, 'четырнадцать': 14,
    'пятнадцать': 15, 'шестнадцать': 16, 'семнадцать': 17, 'восемнадцать': 18, 'девятнадцать': 19
  };
  var TENS = {
    'двадцать': 20, 'тридцать': 30, 'сорок': 40, 'пятьдесят': 50,
    'шестьдесят': 60, 'семьдесят': 70, 'восемьдесят': 80, 'девяносто': 90
  };
  var HUNDREDS = {
    'сто': 100, 'двести': 200, 'триста': 300, 'четыреста': 400, 'пятьсот': 500,
    'шестьсот': 600, 'семьсот': 700, 'восемьсот': 800, 'девятьсот': 900
  };
  var THOUSAND = { 'тысяча': 1, 'тысячи': 1, 'тысяч': 1 };

  /**
   * «пятьсот сорок три» → 543. Понимает и цифры («543»), и смесь
   * («540 три»), и лишние слова вокруг («ответ пятьсот сорок три»).
   */
  function wordsToNumber(text) {
    if (!text) return null;
    var s = String(text).toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^\u0430-\u044f0-9\s-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!s) return null;
    // Сначала пробуем чистое число цифрами — это самый частый и надёжный случай.
    var digits = s.replace(/\s+/g, '');
    if (/^\d+$/.test(digits)) return Number(digits);
    var tokens = s.split(' ');
    var total = 0;
    var current = 0;
    var seenNumber = false;
    var seenThousand = false;
    for (var i = 0; i < tokens.length; i++) {
      var w = tokens[i];
      if (/^\d+$/.test(w)) {
        current += Number(w);
        seenNumber = true;
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(UNITS, w)) {
        // «двадцать один»: десяток уже набран, добавляем единицу
        current += UNITS[w];
        seenNumber = true;
      } else if (Object.prototype.hasOwnProperty.call(TENS, w)) {
        current += TENS[w];
        seenNumber = true;
      } else if (Object.prototype.hasOwnProperty.call(HUNDREDS, w)) {
        current += HUNDREDS[w];
        seenNumber = true;
      } else if (Object.prototype.hasOwnProperty.call(THOUSAND, w)) {
        // «одна тысяча двести»: всё, что до «тысячи», умножаем на 1000
        total += (current || 1) * 1000;
        current = 0;
        seenThousand = true;
      } else if (w === 'и' || w === 'а' || w === 'ровно' || w === 'будет' || w === 'получится') {
        continue;
      } else {
        // неизвестное слово: если числа уже начались — это конец числа,
        // если нет — просто шум («ответ», «это», «ну»)
        if (seenNumber) break;
      }
    }
    total += current;
    if (!seenNumber && !seenThousand) return null;
    return total;
  }

  /** Перевод служебных команд: «повтори», «подскажи», «дальше». */
  function detectCommand(text) {
    var s = String(text || '').toLowerCase().replace(/ё/g, 'е');
    // \b в JavaScript не считает кириллицу словом, поэтому проверяем
    // вхождение подстроки в нормализованный текст: ложных срабатываний
    // на числах тут не будет.
    if (/повтор|еще раз|ещё раз|не слыш|не слышно|громче/.test(s)) return 'repeat';
    if (/подска|помоги/.test(s)) return 'hint';
    if (/хватит|законч|закончи|стоп|достаточно|выйти/.test(s)) return 'stop';
    if (/дальше|пропусти|пропустить|не знаю/.test(s)) return 'skip';
    return null;
  }

  // ------------------------------------------------------------- движок ---
  /*
   * Какие навыки пригодны для голоса: ответ — одно число, задание
   * укладывается в устную формулировку. Задания с выбором варианта и
   * «запомни числа» сюда не попадают — их голосом не пройти честно.
   */
  var VOICE_SKILLS = ['mental', 'mental2', 'percent', 'money', 'seq', 'analog', 'measure', 'clock'];

  function voicePool(opts) {
    opts = opts || {};
    if (opts.focus && VOICE_SKILLS.indexOf(opts.focus) !== -1) return [opts.focus];
    return VOICE_SKILLS.slice();
  }

  function nextVoiceTask(progress, r, opts) {
    opts = opts || {};
    var ids = voicePool(opts);
    if (opts.exclude && ids.length > 1) {
      var filtered = ids.filter(function (id) { return id !== opts.exclude; });
      if (filtered.length) ids = filtered;
    }
    var id = ids[Math.floor(r() * ids.length)];
    var level = Math.max(1, Math.min(10, Number(progress && progress.level) || 3));
    var task = Schet.engine.buildAdultTask(id, r, level);
    if (!task) return null;
    // В голосовом режиме ответ всегда число: «4:05» голосом не набрать.
    if (!/^-?\d+$/.test(String(task.answer))) {
      // время и проценты с подписями переводим в число, если это возможно
      var m = String(task.answer).match(/-?\d+/);
      if (!m) return null;
      task.answer = m[0];
    }
    return task;
  }

  /** Чистая проверка ответа голосом: число из речи против числа задания. */
  function checkSpoken(task, heard) {
    var n = wordsToNumber(heard);
    if (n == null) return { ok: false, reason: 'unclear', heard: heard };
    var expected = Number(task.answer);
    if (!Number.isFinite(expected)) return { ok: false, reason: 'unclear', heard: heard };
    if (n === expected) return { ok: true, value: n };
    return { ok: false, reason: 'wrong', value: n, expected: expected };
  }

  Schet.voice = {
    wordsToNumber: wordsToNumber,
    detectCommand: detectCommand,
    checkSpoken: checkSpoken,
    nextVoiceTask: nextVoiceTask,
    VOICE_SKILLS: VOICE_SKILLS
  };
})(typeof window !== 'undefined' ? window : globalThis);
