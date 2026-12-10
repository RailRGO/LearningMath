/*
 * audio.js — мягкие звуки на WebAudio: без файлов, настраиваются.
 *
 * Дети любят отклик, но резкие сигналы и «неправильные» звуки в обучающих
 * играх раздражают. Поэтому: короткие тёплые ноты на успех, тихий нейтральный
 * щелчок на «попробуй ещё», никакой тревожной сирены на ошибку.
 */
(function (global) {
  'use strict';

  var Schet = (global.Schet = global.Schet || {});
  var ctx = null;
  var enabled = true;

  function ensure() {
    if (ctx) return ctx;
    var Ctor = global.AudioContext || global.webkitAudioContext;
    if (!Ctor) return null;
    try { ctx = new Ctor(); } catch (e) { ctx = null; }
    return ctx;
  }

  function now() {
    return ctx ? ctx.currentTime : 0;
  }

  function tone(freq, start, duration, peak, type) {
    if (!ctx) return;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak || 0.12, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  function play(name) {
    if (!enabled) return;
    var c = ensure();
    if (!c) return;
    if (c.state === 'suspended') {
      try { c.resume(); } catch (e) { /* ignore */ }
    }
    var t = now() + 0.01;
    switch (name) {
      case 'tap':
        tone(660, t, 0.09, 0.05, 'sine');
        break;
      case 'correct':
        tone(660, t, 0.12, 0.10, 'sine');
        tone(880, t + 0.09, 0.16, 0.09, 'sine');
        tone(1320, t + 0.18, 0.2, 0.05, 'triangle');
        break;
      case 'retry':
        tone(330, t, 0.16, 0.07, 'sine');
        tone(294, t + 0.12, 0.18, 0.05, 'sine');
        break;
      case 'star':
        tone(784, t, 0.1, 0.07, 'triangle');
        tone(988, t + 0.09, 0.1, 0.07, 'triangle');
        tone(1319, t + 0.18, 0.22, 0.07, 'triangle');
        break;
      case 'finish':
        [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) {
          tone(f, t + i * 0.09, 0.26, 0.08, 'sine');
        });
        break;
      case 'badge':
        [880, 1174.66, 1567.98].forEach(function (f, i) {
          tone(f, t + i * 0.06, 0.22, 0.06, 'triangle');
        });
        break;
      default:
        tone(520, t, 0.08, 0.04, 'sine');
    }
  }

  function setEnabled(value) {
    enabled = value !== false;
    if (enabled) ensure();
  }

  /** Вызывается на первом жесте: браузеры не дают звук без действия. */
  function unlock() {
    var c = ensure();
    if (c && c.state === 'suspended') {
      try { c.resume(); } catch (e) { /* ignore */ }
    }
  }

  Schet.audio = { play: play, setEnabled: setEnabled, unlock: unlock };
})(typeof window !== 'undefined' ? window : globalThis);
