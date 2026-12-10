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

  function speak(text, done) {
    lastError = null;
    if (!enabled || !supported() || !text) { if (done) done('unsupported'); return; }
    warm();
    // ВАЖНО: не зовём cancel() здесь. В Chrome cancel() непосредственно перед
    // speak() оставляет очередь пустой — самая частая причина «звука нет».
    // Если что-то уже говорит, просто ставим новую фразу в очередь.
    var clean = String(text)
      .replace(/[×x✕]/g, ' умножить на ')
      .replace(/÷/g, ' делить на ')
      .replace(/([−+-])/g, ' $1 ')
      .replace(/=\s*\?/g, ' равно сколько ')
      .replace(/\s+/g, ' ')
      .trim();
    var chosen = pickVoice();
    if (!chosen) {
      // Нет русского голоса. Не произносим русский текст чужим голосом:
      // это звучит как абракадабра. Сообщаем наверх, UI покажет подсказку.
      lastError = 'no-russian-voice';
      if (done) done(lastError);
      return;
    }
    try {
      var u = new global.SpeechSynthesisUtterance(clean);
      u.lang = chosen.lang || 'ru-RU';
      u.rate = 0.95;
      u.pitch = 1.02;
      u.voice = chosen;
      var fired = false;
      u.onend = function () { if (!fired) { fired = true; if (done) done(null); } };
      u.onerror = function (ev) {
        if (fired) return;
        fired = true;
        lastError = (ev && ev.error) || 'error';
        if (done) done(lastError);
      };
      synth.speak(u);
    } catch (e) {
      lastError = 'exception';
      if (done) done(lastError);
    }
  }

  /** Последняя ошибка синтеза: 'not-allowed', 'interrupted', null… */
  function error() { return lastError; }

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
    error: error,
    diagnose: diagnose,
    canRussian: canSpeakRussian,
    onVoices: onVoices,
    onEnd: onEnd
  };
})(typeof window !== 'undefined' ? window : globalThis);
