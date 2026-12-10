/*
 * main.js — вход в приложение: загрузка прогресса из хаба, запуск UI.
 */
(function (global) {
  'use strict';

  var Schet = global.Schet;
  var boot = global.document.getElementById('boot');

  function hideBoot() {
    if (boot && boot.parentNode) boot.parentNode.removeChild(boot);
  }

  function fallback(message) {
    hideBoot();
    var box = global.document.createElement('div');
    box.className = 'boot-fail';
    var h = global.document.createElement('h1');
    h.textContent = 'Не получилось загрузить игру';
    var p = global.document.createElement('p');
    p.textContent = message || 'Обнови страницу — и попробуем снова.';
    var btn = global.document.createElement('button');
    btn.className = 'btn primary';
    btn.type = 'button';
    btn.textContent = 'Обновить';
    btn.onclick = function () { global.location.reload(); };
    box.appendChild(h);
    box.appendChild(p);
    box.appendChild(btn);
    global.document.body.appendChild(box);
  }

  function launch(data, me) {
    try {
      var app = global.document.getElementById('app');
      Schet.ui.mount(app);
      Schet.ui.start(data);
      if (me) Schet.ui.setProfile(me);
      hideBoot();
      Schet.bridge.autosave(function () { return Schet.ui.getProgress(); }, 2500);
      Schet.bridge.saveOnExit(function () { return Schet.ui.getProgress(); });
    } catch (e) {
      fallback('Ошибка запуска: ' + (e && e.message ? e.message : e));
    }
  }

  function boot_() {
    if (!Schet || !Schet.content || !Schet.engine || !Schet.ui) {
      fallback('Не загрузились файлы игры.');
      return;
    }
    var params = new URLSearchParams(global.location.search);
    var forceDemo = params.get('demo') === '1';
    var demoButton = global.document.getElementById('boot-demo');

    if (forceDemo) {
      if (demoButton) demoButton.remove();
      Schet.bridge.init({ demo: true }).then(function (data) {
        launch(data, null);
      });
      return;
    }

    Schet.bridge.init().then(function (data) {
      launch(data, null);
      if (Schet.bridge.state.authed) {
        Schet.bridge.profile().then(function (me) {
          if (me) Schet.ui.setProfile(me);
        });
      }
    });

    if (demoButton) {
      demoButton.addEventListener('click', function () {
        var url = new URL(global.location.href);
        url.searchParams.set('demo', '1');
        global.location.href = url.toString();
      });
    }
  }

  if (global.document.readyState === 'loading') {
    global.document.addEventListener('DOMContentLoaded', boot_);
  } else {
    boot_();
  }
})(typeof window !== 'undefined' ? window : globalThis);
