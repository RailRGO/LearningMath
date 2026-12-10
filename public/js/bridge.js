/*
 * bridge.js — связь с семейным хабом «хаб.» через официальный hub-client.js.
 *
 * Правила (из INTEGRATION.md хаба):
 *  - хаб передаёт личность в URL (?hub_user=…&hub_token=…), SDK сам чистит URL;
 *  - прогресс лежит одним блобом ≤ 100 КБ: version + общие ключи + свои;
 *  - свой логин не делаем: если hub.isAuthed === false — плашка «Открой через хаб»;
 *  - сервер — источник истины, localStorage — мгновенное зеркало и офлайн.
 *
 * Дополнительно (безопасность данных ребёнка):
 *  - новый блоб не перезаписывает более полный старый;
 *  - перед полной заменой локального прогресса делаем резервную копию;
 *  - в демо-режиме (без хаба) пишем в отдельное локальное хранилище.
 */
(function (global) {
  'use strict';

  var Schet = (global.Schet = global.Schet || {});
  var engine = Schet.engine;

  var APP_ID = 'math';
  var DEMO_KEY = 'schet_demo_progress';
  var BACKUP_KEY = 'schet_backup_progress';

  function lsGet(key) {
    try { return global.localStorage.getItem(key); } catch (e) { return null; }
  }
  function lsSet(key, value) {
    try {
      if (value == null) global.localStorage.removeItem(key);
      else global.localStorage.setItem(key, value);
      return true;
    } catch (e) {
      return false;
    }
  }
  function lsJson(key, fallback) {
    try {
      var raw = lsGet(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  /** Взвешенная «полнота» прогресса: активность важнее времени обновления. */
  function richness(p) {
    if (!p) return -1;
    var totals = p.totals || {};
    return (p.xp || 0) +
      (p.stars || 0) * 2 +
      (totals.tasks || 0) * 2 +
      (totals.rounds || 0) * 5 +
      Object.keys(p.achievements || {}).length * 10 +
      Object.keys(p.skills || {}).length * 3;
  }

  function when(p) {
    var t = p && p.updatedAt ? Date.parse(p.updatedAt) : 0;
    return Number.isFinite(t) ? t : 0;
  }

  var Bus = {
    local: {
      get: function () {
        var demo = lsJson(DEMO_KEY, null);
        if (demo) return engine.sanitize(demo);
        return engine.defaultProgress();
      },
      save: function (data) {
        lsSet(DEMO_KEY, JSON.stringify(data));
        return Promise.resolve(data);
      }
    },
    remote: {
      get: function () {
        return Promise.resolve(engine.defaultProgress());
      },
      save: function (data) {
        return Promise.resolve(data);
      }
    }
  };

  var state = {
    mode: 'local',
    hub: null,
    hubUrl: (typeof global.HUB_URL === 'string' && global.HUB_URL) || '',
    me: null,
    authed: false,
    syncNote: ''
  };

  /**
   * Инициализация. Не бросает исключений: любая проблема с хабом —
   * это не повод не дать ребёнку считать.
   */
  function init(opts) {
    opts = opts || {};
    var HC = global.HubClient;
    var hub = null;
    try {
      if (!opts.demo && HC && typeof HC.init === 'function') hub = HC.init(APP_ID);
    } catch (e) {
      hub = null;
    }
    state.hub = hub;
    state.authed = !!(hub && hub.isAuthed);
    // Адрес хаба SDK берёт из window.HUB_URL (?demo=1 и ?hub=… учтены в main.js).
    state.hubUrl = (hub && hub.hubUrl) || state.hubUrl || '';

    if (hub) {
      state.mode = hub.isAuthed ? 'hub' : 'local';
      Bus.remote.get = function () {
        return hub.getProgress().then(function (data) {
          return data ? engine.sanitize(data) : null;
        });
      };
      Bus.remote.save = function (data) {
        return hub.saveProgress(data).then(function () { return data; });
      };
    }

    var pending = state.authed
      ? Bus.remote.get().catch(function (e) {
          state.syncNote = e && e.status === 401
            ? 'Хаб просит войти заново — открой приложение из хаба.'
            : 'Нет связи с хабом — играем на этом устройстве.';
          return null;
        })
      : Promise.resolve(null);

    state.ready = pending.then(function (remoteRaw) {
      var remote = remoteRaw ? engine.sanitize(remoteRaw) : null;
      var local = Bus.local.get();
      var chosen;
      var note = '';

      if (remote && local && richness(local) > 0) {
        if (richness(local) > richness(remote) && when(local) > when(remote)) {
          chosen = local;
          note = 'Локальный прогресс оказался полнее — сохраняем его в хаб.';
          backup(local, 'before-overwrite-remote');
        } else {
          chosen = remote;
          if (richness(local) > richness(remote)) {
            backup(local, 'replaced-by-remote');
          }
        }
      } else if (remote) {
        chosen = remote;
      } else {
        chosen = local;
      }

      if (state.syncNote) note = state.syncNote;
      state.syncNote = note;
      var migrated = engine.sanitize(Object.assign({}, chosen, { version: 1 }));
      return migrated;
    }).catch(function () {
      return Bus.local.get();
    });
    return state.ready;
  }

  function backup(data, reason) {
    try {
      lsSet(BACKUP_KEY, JSON.stringify({ reason: reason, at: new Date().toISOString(), data: data }));
    } catch (e) { /* не критично */ }
  }

  function save(data) {
    var payload = engine.sanitize(Object.assign({}, data, { version: 1 }));
    if (state.authed && state.hub) {
      lsSet(DEMO_KEY, JSON.stringify(payload));
      return state.hub.saveProgress(payload).then(function () {
        return { ok: true, cloud: true };
      }).catch(function (e) {
        state.syncNote = 'Сохранили на устройстве, в хаб уйдёт позже.';
        return { ok: true, cloud: false, error: e };
      });
    }
    lsSet(DEMO_KEY, JSON.stringify(payload));
    return Promise.resolve({ ok: true, cloud: false });
  }

  function autosave(getData, delay) {
    if (state.authed && state.hub) {
      state.hub.autosave(function () {
        return engine.sanitize(Object.assign({}, getData(), { version: 1 }));
      }, delay || 2000);
    }
  }

  function saveOnExit(getData) {
    if (state.authed && state.hub) {
      state.hub.saveOnExit(function () {
        var data = engine.sanitize(Object.assign({}, getData(), { version: 1 }));
        lsSet(DEMO_KEY, JSON.stringify(data));
        return data;
      });
    } else {
      global.addEventListener('pagehide', function () {
        try { lsSet(DEMO_KEY, JSON.stringify(getData())); } catch (e) { /* ignore */ }
      });
    }
  }

  function profile() {
    if (!state.hub || !state.hub.isAuthed) return Promise.resolve(null);
    return state.hub.profile().catch(function () { return null; });
  }

  function returnToHub() {
    if (state.hub) state.hub.returnToHub();
    else global.location.href = 'about:blank';
  }


  Schet.bridge = {
    init: init,
    save: save,
    autosave: autosave,
    saveOnExit: saveOnExit,
    profile: profile,
    returnToHub: returnToHub,
    local: Bus.local,
    state: state,
    richness: richness,
    backup: backup
  };
})(typeof window !== 'undefined' ? window : globalThis);
