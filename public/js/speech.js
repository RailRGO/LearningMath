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

  function pickVoice() {
    if (!synth) return null;
    if (cachedVoice) return cachedVoice;
    var voices = [];
    try { voices = synth.getVoices() || []; } catch (e) { voices = []; }
    if (!voices.length) return null;
    var ru = voices.filter(function (v) { return /^ru/i.test(v.lang || ''); });
    cachedVoice = ru[0] || voices[0];
    return cachedVoice;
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

  var warmed = false;
  function warm() {
    if (warmed || !supported()) return;
    warmed = true;
    try { synth.getVoices(); } catch (e) { /* ignore */ }
    // пустая фраза «прогревает» очередь синтеза, чтобы первая реальная не потерялась
    try {
      var u = new global.SpeechSynthesisUtterance(' ');
      u.volume = 0;
      u.lang = 'ru-RU';
      synth.speak(u);
    } catch (e) { /* ignore */ }
  }

  function speak(text) {
    if (!enabled || !supported() || !text) return;
    warm();
    stop();
    try {
      var u = new global.SpeechSynthesisUtterance(String(text));
      u.lang = 'ru-RU';
      u.rate = 0.92;
      u.pitch = 1.06;
      var v = pickVoice();
      if (v && /^ru/i.test(v.lang || '')) u.voice = v;
      synth.speak(u);
    } catch (e) { /* ignore */ }
  }

  function stop() {
    if (!synth) return;
    try { synth.cancel(); } catch (e) { /* ignore */ }
  }

  function setEnabled(value) {
    enabled = value !== false;
    if (!enabled) stop();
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
    onVoices: onVoices,
    onEnd: onEnd
  };
})(typeof window !== 'undefined' ? window : globalThis);
