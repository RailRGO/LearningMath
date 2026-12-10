/*
 * speech.js — озвучка заданий на русском через речевой синтез браузера.
 *
 * Помогает тем, кто ещё читает медленно, и тем, кому проще слушать.
 * Полностью необязательна: если голоса нет — кнопка просто не появляется.
 */
(function (global) {
  'use strict';

  var Schet = (global.Schet = global.Schet || {});
  var synth = global.speechSynthesis || null;
  var enabled = true;
  var cachedVoice = null;

  /**
   * Подбор голоса. Порядок важен:
   *  1) русский (+ любой ru-* регион),
   *  2) совместимый славянский (uk, bg) — читает русское почти без акцента,
   *  3) НИЧЕГО: лучше молчать, чем читать русский французским голосом.
   * Старое поведение «первый попавшийся» давало кашу или полную тишину.
   */
  function pickVoice() {
    if (!synth) return null;
    var voices = [];
    try { voices = synth.getVoices() || []; } catch (e) { voices = []; }
    if (!voices.length) return null;
    var ru = voices.filter(function (v) { return /^ru/i.test(v.lang || ''); });
    if (ru.length) {
      // локальный голос стабильнее сетевого: не зависит от соединения
      return ru.filter(function (v) { return v.localService; })[0] || ru[0];
    }
    var slav = voices.filter(function (v) { return /^(uk|bg|be)/i.test(v.lang || ''); });
    return slav[0] || null;
  }

  /** Есть ли чем читать по-русски. Иначе честно говорим «нет голоса». */
  function canSpeakRussian() {
    return !!pickVoice();
  }

  function supported() {
    return !!synth && typeof global.SpeechSynthesisUtterance === 'function';
  }

  /** Можно ли реально говорить: синтез есть и хотя бы один голос найден. */
  function ready() {
    if (!supported()) return false;
    var voices = [];
    try { voices = synth.getVoices() || []; } catch (e) { voices = []; }
    return voices.length > 0;
  }

  /**
   * Голоса в Chrome приходят через voiceschanged, а не сразу. Ждём их
   * до 1.5 с, иначе первый же клик ложно сообщает «голоса нет».
   */
  function whenReady(cb, timeoutMs) {
    if (!supported()) { cb(false); return; }
    if (ready()) { cb(true); return; }
    var done = false;
    var finish = function (ok) {
      if (done) return;
      done = true;
      cb(ok);
    };
    onVoices(function () { finish(ready()); });
    setTimeout(function () { finish(ready()); }, timeoutMs || 1500);
  }

  var warmed = false;
  function warm() {
    // Только подгружаем список голосов — синтезировать пустую фразу нельзя:
    // некоторые движки её не завершают и глушат следующие фразы.
    if (warmed || !supported()) return;
    warmed = true;
    try { synth.getVoices(); } catch (e) { /* ignore */ }
  }

  var lastError = null;
  var rate = 0.95;

  /** Текст для синтеза: знаки читаются словами, эмодзи выкидываем. */
  function prepare(text) {
    return String(text)
      .replace(/[×x✕]/g, ' умножить на ')
      .replace(/÷/g, ' делить на ')
      .replace(/([−+-])/g, ' $1 ')
      .replace(/=\s*\?/g, ' равно сколько ')
      // эмодзи синтез читает как «эмодзи улыбающееся лицо» — убираем
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** Скорость речи: как в испанском — 0.75 / 0.9 / 1. */
  function setRate(value) {
    var n = Number(value);
    if (Number.isFinite(n) && n >= 0.5 && n <= 1.5) rate = n;
  }
  function getRate() { return rate; }

  function speak(text, done) {
    lastError = null;
    if (!enabled || !supported() || !text) { if (done) done('unsupported'); return; }
    warm();
    // ВАЖНО: не зовём cancel() здесь. В Chrome cancel() непосредственно перед
    // speak() оставляет очередь пустой — это и была главная причина тишины.
    var clean = prepare(text);
    var chosen = pickVoice();
    try {
      var u = new global.SpeechSynthesisUtterance(clean);
      // Как в испанском приложении: если русского голоса нет — не задаём
      // voice вовсе и позволяем браузеру выбрать лучший сам. Молчание хуже
      // лёгкого акцента: ребёнок хотя бы слышит задание.
      u.lang = chosen ? (chosen.lang || 'ru-RU') : 'ru-RU';
      u.rate = rate;
      u.pitch = 1.02;
      if (chosen) u.voice = chosen;
      var fired = false;
      function finish(err) { if (fired) return; fired = true; if (err) lastError = err; if (done) done(err || null); }
      u.onend = function () { finish(null); };
      u.onerror = function (ev) {
        var code = (ev && ev.error) || 'error';
        // Штатные «прервали/отменили» — не ошибка для пользователя
        if (code === 'interrupted' || code === 'canceled') { finish(null); return; }
        finish(code);
      };
      synth.speak(u);
    } catch (e) {
      lastError = 'exception';
      if (done) done(lastError);
    }
  }
  function stop() {
    if (!synth) return;
    try { synth.cancel(); } catch (e) { /* ignore */ }
    // после cancel Chrome иногда «залипает» в paused — толкаем его
    try { if (synth.paused) synth.resume(); } catch (e) { /* ignore */ }
  }

  /** Диагностика для кнопки/тестов: что видит браузер. */
  function diagnose() {
    var voices = [];
    try { voices = (synth && synth.getVoices()) || []; } catch (e) { voices = []; }
    var langs = {};
    voices.forEach(function (v) {
      var k = String(v.lang || '?').slice(0, 2).toLowerCase();
      langs[k] = (langs[k] || 0) + 1;
    });
    var p = pickVoice();
    return {
      supported: supported(),
      enabled: enabled,
      voices: voices.length,
      ru: voices.filter(function (v) { return /^ru/i.test(v.lang || ''); }).length,
      langs: langs,
      picked: p ? (p.name + ' / ' + p.lang) : null,
      canRussian: canSpeakRussian(),
      paused: synth ? !!synth.paused : null,
      pending: synth && synth.pending ? (typeof synth.pending === 'boolean' ? synth.pending : null) : null,
      error: lastError
    };
  }

  function setEnabled(value) {
    enabled = value !== false;
    if (!enabled) stop();
    if (enabled) warm();
  }

  function onVoices(cb) {
    if (!synth) return;
    try { synth.addEventListener('voiceschanged', cb); } catch (e) { /* Safari old */ }
  }

  /** Колбэк окончания фразы (для кнопки «послушать»). */
  var endCb = null;
  function onEnd(cb) { endCb = cb; }
  if (synth) {
    try {
      synth.addEventListener('end', function () { if (endCb) { var f = endCb; endCb = null; f(); } });
      synth.addEventListener('error', function () { if (endCb) { var f = endCb; endCb = null; f(); } });
    } catch (e) { /* ignore */ }
  }

  Schet.speech = {
    supported: supported,
    ready: ready,
    speak: speak,
    stop: stop,
    setEnabled: setEnabled,
    whenReady: whenReady,
    getError: function () { return lastError; },
    diagnose: diagnose,
    canRussian: canSpeakRussian,
    setRate: setRate,
    getRate: getRate,
    onVoices: onVoices,
    onEnd: onEnd
  };
})(typeof window !== 'undefined' ? window : globalThis);
