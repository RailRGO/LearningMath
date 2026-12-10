/*
 * ui.js — экраны, взаимодействие и состояния игры.
 *
 * Принципы (см. docs/PSYCHOLOGY.md):
 *  - одно действие на экране, крупные цели (≥64px), без таймеров;
 *  - мгновенный отклик на каждое касание;
 *  - ошибка = мягкая подсказка и вторая попытка, без списаний и «жизней»;
 *  - похвала за усилие и стратегию, звёзды за попытку с первой попытки;
 *  - Луми подсказывает, но не мешает.
 */
(function (global) {
  'use strict';

  var Schet = global.Schet;
  var content = Schet.content;
  var engine = Schet.engine;
  var bridge = Schet.bridge;
  var audio = Schet.audio;
  var speech = Schet.speech;
  var visuals = Schet.visuals;
  var el = visuals.el;

  var app = null;
  var progress = engine.defaultProgress();
  var profile = null;

  // true: подсказка уже показана и кнопка теперь раскрывает ответ
  var revealArmed = false;

  var view = {
    screen: 'home',
    grade: null,
    level: null,
    tasks: [],
    index: 0,
    attempts: 0,
    results: [],
    task: null,
    locked: false,
    chosen: null,
    typed: '',
    comparePick: null,
    pairs: { picked: null, done: [], wrong: [] },
    revealArmed: false,
    summary: null,
    t0: 0,
    pendingBadges: [],
    speaking: false
  };

  // ------------------------------------------------------------- утилиты ---
  function rngNow() {
    return engine.rng((Date.now() ^ (Math.random() * 0xffffffff)) >>> 0);
  }
  function pick(list) {
    return list[Math.floor(Math.random() * list.length)];
  }
  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }
  function on(node, type, handler) {
    if (node) node.addEventListener(type, handler);
  }
  function isTyping() {
    return view.screen === 'play' && view.task && view.task.kind === 'input' && !view.locked;
  }

  // ------------------------------------------------------------- каркас ----
  function mount(shell) {
    app = shell;
  }

  function screen(name) {
    view.screen = name;
    if (app) app.dataset.screen = name;
  }

  function topbar(active) {
    var bar = el('header', 'glass topbar');
    var logo = el('div', 'logo-wrap');
    logo.appendChild(el('span', 'logo', content.app.logo));
    logo.appendChild(el('span', 'logo-dot', '.'));
    logo.appendChild(el('span', 'logo-sub', progress.mode === 'adult' ? 'тренировка для головы' : 'математика'));
    logo.title = content.app.tagline;
    bar.appendChild(logo);

    var nav = el('nav', 'nav');
    var items = [
      { id: 'home', label: 'Играть', emoji: '🎮' },
      { id: 'progress', label: 'Прогресс', emoji: '📊' },
      { id: 'badges', label: 'Награды', emoji: '🏅' }
    ];
    items.forEach(function (item) {
      var btn = el('button', 'nav-btn' + (active === item.id ? ' active' : ''));
      btn.type = 'button';
      btn.dataset.nav = item.id;
      btn.appendChild(el('span', 'nav-label', item.label));
      btn.title = item.label;
      on(btn, 'click', function () {
        audio.play('tap');
        if (view.screen === 'play' && view.index > 0 && !view.summary) {
          askLeaveRound(item.id);
          return;
        }
        go(item.id);
      });
      nav.appendChild(btn);
    });
    bar.appendChild(nav);

    var right = el('div', 'topbar-right');
    if (profile) {
      var who = el('div', 'who');
      var avatar = el('span', 'avatar', profile.emoji || '🙂');
      avatar.style.setProperty('--size', '44px');
      avatar.classList.add('color-' + (profile.color || 'violet'));
      who.appendChild(avatar);
      who.appendChild(el('span', 'topbar-name', profile.name || 'Игрок'));
      right.appendChild(who);
    }
    var xp = el('span', 'badge accent xp-badge');
    xp.appendChild(el('span', 'ico'));
    xp.setAttribute('aria-label', 'Опыт');
    xp.appendChild(el('span', 'badge-text', progress.xp + ' XP'));
    right.appendChild(xp);
    // Детская «серия дней» во взрослом режиме не нужна: там свой счётчик
    // тренировок, а «1 день» в шапке выглядит как награда из садика.
    if (progress.streakDays > 0 && progress.mode !== 'adult') {
      var streak = el('span', 'badge streak-badge');
      streak.appendChild(el('span', 'ico'));
      streak.appendChild(el('span', 'badge-text', progress.streakDays + ' ' + content.plural(progress.streakDays, 'день', 'дня', 'дней')));
      streak.title = 'Дней подряд';
      right.appendChild(streak);
    }
    // Один переключатель на два смысла сразу: звуки эффектов и голос.
    // Долгое нажатие/Alt+клик отключает только голос — удобно в классе.
    var voicePref = progress.settings.voice !== false;
    var soundBtn = el('button', 'icon-btn sound-btn' + (progress.settings.sound !== false ? '' : ' off'));
    soundBtn.type = 'button';
    var sIcon = el('span', 'ico-sound');
    sIcon.appendChild(el('span'));
    sIcon.appendChild(el('span'));
    soundBtn.appendChild(sIcon);
    function describe() {
      var on = progress.settings.sound !== false;
      var voice = progress.settings.voice !== false;
      soundBtn.classList.toggle('off', !on);
      soundBtn.classList.toggle('voice-off', on && !voice);
      soundBtn.setAttribute('aria-label', !on ? 'Звук выключен' : voice ? 'Звук и голос включены' : 'Звуки есть, голос выключен');
      soundBtn.title = !on
        ? 'Звук выключен — нажми, чтобы включить'
        : voice
          ? 'Звук и голос включены. Alt+клик — выключить только голос'
          : 'Звуки есть, голос выключен. Alt+клик — включить голос';
    }
    describe();
    on(soundBtn, 'click', function (e) {
      // Alt+клик (или долгое нажатие на планшете) — только голос
      if (e && (e.altKey || e.shiftKey)) {
        progress.settings.voice = progress.settings.voice === false;
        voicePref = progress.settings.voice;
        applyPrefs();
        persist();
        describe();
        if (progress.settings.voice === false) {
          speech.stop();
          say('Голос выключен');
        } else {
          say('Голос включён');
          speakVerdict('Голос включён');
        }
        return;
      }
      var on = progress.settings.sound === false; // сейчас выключено → включаем
      progress.settings.sound = on;
      if (on) progress.settings.voice = true;
      voicePref = progress.settings.voice;
      applyPrefs();
      persist();
      describe();
      if (on) {
        audio.unlock();
        audio.play('correct');
        say('Звук включён');
        speakVerdict('Звук включён');
      } else {
        speech.stop();
        say('Звук выключен');
      }
    });
    right.appendChild(soundBtn);
    bar.appendChild(right);

    var demoNote = el('div', 'demo-note');
    demoNote.hidden = bridge.state.mode !== 'local';
    demoNote.textContent = 'Демо';
    demoNote.title = 'Демо-режим: прогресс только на этом устройстве. Открой из хаба — и он сохранится в семье.';
    if (!demoNote.hidden) bar.appendChild(demoNote);

    return bar;
  }

  function shell(active) {
    var root = el('div', 'app-shell');
    if (bridge.state.mode === 'local') root.classList.add('is-demo');
    root.appendChild(topbar(active));
    var main = el('main', 'screen-body');
    root.appendChild(main);
    return { root: root, main: main };
  }

  function go(name) {
    speech.stop();
    if (name === 'progress') return showScreen(renderProgress());
    if (name === 'badges') return showScreen(renderBadges());
    if (name === 'help') return showScreen(renderHelp());
    return showScreen(renderHome());
  }

  function persist() {
    bridge.save(progress);
  }

  function applyPrefs() {
    var on = progress.settings.sound !== false;
    audio.setEnabled(on);
    speech.setEnabled(on);
    if (speech.setRate) speech.setRate(progress.settings.speechRate || 0.95);
  }

  function mascot(text, mood) {
    var box = el('div', 'mascot');
    var body = el('div', 'mascot-body' + (mood ? ' ' + mood : ''));
    body.appendChild(el('span', 'mascot-eyes'));
    var bubble = el('div', 'mascot-bubble glass');
    bubble.appendChild(el('p', 'mascot-text', text));
    box.appendChild(body);
    box.appendChild(bubble);
    return box;
  }

  function say(text) {
    var live = document.getElementById('live');
    if (!live) return;
    live.textContent = '';
    setTimeout(function () { live.textContent = text; }, 30);
  }

  // ----------------------------------------------------------- стартовый ---
  function renderGate() {
    screen('gate');
    var s = shell(null);
    var main = s.main;
    var card = el('section', 'glass gate-card');
    var mascotBox = el('div', 'gate-mascot');
    mascotBox.appendChild(el('span', 'gate-smile'));
    card.appendChild(mascotBox);
    card.appendChild(el('h1', 'gate-title', 'Привет! Я Луми.'));
    card.appendChild(el('p', 'gate-text', 'Я живу внутри домашнего хаба. Открой меня оттуда — и твой прогресс сохранится в семье на всех устройствах.'));
    var actions = el('div', 'gate-actions');
    var open = el('button', 'btn primary big');
    open.type = 'button';
    open.textContent = '🔮 Открыть хаб';
    on(open, 'click', function () { bridge.returnToHub(); });
    actions.appendChild(open);
    var demo = el('button', 'btn ghost');
    demo.type = 'button';
    demo.textContent = 'Поиграть здесь (демо)';
    on(demo, 'click', function () {
      audio.unlock();
      audio.play('tap');
      var url = new URL(global.location.href);
      url.searchParams.set('demo', '1');
      global.location.href = url.toString();
    });
    actions.appendChild(demo);
    card.appendChild(actions);
    card.appendChild(el('p', 'gate-note', 'В демо-режиме прогресс останется только на этом устройстве.'));
    main.appendChild(card);
    return s.root;
  }

  /**
   * Кто зашёл: ребёнок из профиля хаба или сам взрослый.
   * Хаб отдаёт профиль ребёнка; если в нём нет детского признака
   * (нет имени ребёнка / указан взрослый), открываем взрослый режим.
   * Разметка профиля может отличаться между версиями хаба, поэтому
   * проверяем несколько полей и оставляем ручное переключение.
   */
  function adultByProfile() {
    if (!profile) return false;
    if (profile.adult === true || profile.isAdult === true) return true;
    if (profile.kind === 'adult' || profile.type === 'adult' || profile.role === 'adult') return true;
    // Ребёнок всегда заводится с именем; профиль без имени — взрослый.
    var kids = Array.isArray(profile.children) ? profile.children : null;
    if (kids && kids.length === 0 && !profile.name) return true;
    return false;
  }

  function renderHome() {
    if (progress.mode === 'adult' || adultByProfile()) return renderAdultHome();
    screen('home');
    var s = shell('home');
    var main = s.main;

    var hero = el('section', 'glass hero');
    var left = el('div', 'hero-left');
    var hello = pick(content.mascot.hello);
    left.appendChild(mascot(hello));
    left.appendChild(el('h1', 'hero-title', 'Считай, играя!'));
    left.appendChild(el('p', 'hero-sub', 'Короткие раунды по 5 заданий. Ошибки — это нормально: так и учатся.'));
    var actions = el('div', 'hero-actions');
    var play = el('button', 'btn primary big');
    play.type = 'button';
    play.appendChild(el('span', 'btn-emoji', '▶️'));
    play.appendChild(el('span', null, 'Играть'));
    on(play, 'click', function () {
      audio.unlock();
      audio.play('tap');
      startRound();
    });
    actions.appendChild(play);
    var again = el('button', 'btn ghost');
    again.type = 'button';
    again.appendChild(el('span', 'btn-emoji', '🎯'));
    again.appendChild(el('span', null, 'Потренировать слабое место'));
    on(again, 'click', function () {
      audio.unlock();
      startRound({ focus: engine.suggestedSkill(progress) });
    });
    actions.appendChild(again);
    var adult = el('button', 'btn ghost');
    adult.type = 'button';
    adult.dataset.adult = '1';
    adult.appendChild(el('span', 'btn-emoji', '🧠'));
    adult.appendChild(el('span', null, 'Взрослым'));
    adult.title = 'Тренировка для взрослых: счёт, логика, память';
    on(adult, 'click', function () {
      audio.unlock();
      audio.play('tap');
      progress.mode = 'adult';
      persist();
      showScreen(renderAdultHome());
    });
    actions.appendChild(adult);
    left.appendChild(actions);
    hero.appendChild(left);

    var right = el('div', 'hero-right');
    var title = engine.titleFor(progress.xp);
    var lvl = el('div', 'stat-card');
    lvl.appendChild(el('div', 'stat-emoji', '🦊'));
    lvl.appendChild(el('div', 'stat-value', 'Уровень ' + progress.level));
    lvl.appendChild(el('div', 'stat-label', title.name));
    right.appendChild(lvl);
    var starCard = el('div', 'stat-card');
    starCard.appendChild(el('div', 'stat-emoji', '⭐'));
    starCard.appendChild(el('div', 'stat-value', progress.stars || 0));
    starCard.appendChild(el('div', 'stat-label', (progress.stars || 0) === 1 ? 'звезда собрана' : 'звёзд собрано'));
    right.appendChild(starCard);
    var streakCard = el('div', 'stat-card');
    streakCard.appendChild(el('div', 'stat-emoji', '🔥'));
    streakCard.appendChild(el('div', 'stat-value', progress.streakDays || 0));
    streakCard.appendChild(el('div', 'stat-label', content.plural(progress.streakDays || 0, 'день подряд', 'дня подряд', 'дней подряд')));
    right.appendChild(streakCard);
    hero.appendChild(right);
    main.appendChild(hero);

    var gradeBox = el('section', 'glass grades');
    var gh = el('div', 'section-head');
    gh.appendChild(el('h2', 'section-title', 'Выбери класс'));
    gh.appendChild(el('span', 'section-note', 'Уровень 1–10 подбирается сам'));
    gradeBox.appendChild(gh);
    var grid = el('div', 'grade-grid');
    content.grades.forEach(function (g) {
      var card = el('button', 'grade-card glass-soft' + (progress.grade === g.id ? ' active' : ''));
      card.type = 'button';
      card.dataset.grade = String(g.id);
      card.appendChild(el('span', 'grade-num', g.id));
      card.appendChild(el('span', 'grade-name', g.label));
      card.appendChild(el('span', 'grade-note', g.note));
      card.appendChild(el('span', 'grade-short', g.short));
      on(card, 'click', function () {
        progress.grade = g.id;
        persist();
        audio.play('tap');
        startRound();
      });
      grid.appendChild(card);
    });
    gradeBox.appendChild(grid);

    var levelRow = el('div', 'level-row');
    levelRow.appendChild(el('span', 'level-label', 'Сложность:'));
    for (var i = 1; i <= 10; i++) {
      (function (lvl) {
        var dot = el('button', 'level-dot' + (lvl <= progress.level ? ' on' : ''));
        dot.type = 'button';
        dot.dataset.level = String(lvl);
        dot.title = 'Уровень ' + lvl;
        dot.setAttribute('aria-label', 'Уровень ' + lvl);
        if (lvl === progress.level) dot.classList.add('current');
        on(dot, 'click', function () {
          if (progress.level === lvl) return;
          progress.level = lvl;
          progress.recent = [];
          persist();
          audio.play('tap');
          // Обновляем только шкалу и подпись. Полная перерисовка главной
          // выглядела как перезагрузка страницы (мигание, сброс скролла).
          var row = dot.parentNode;
          Array.prototype.forEach.call(row.querySelectorAll('.level-dot'), function (d) {
            var n = Number(d.dataset.level);
            d.classList.toggle('on', n <= lvl);
            d.classList.toggle('current', n === lvl);
            d.setAttribute('aria-current', n === lvl ? 'true' : 'false');
          });
          var hint = row.querySelector('.level-hint');
          if (hint) {
            hint.textContent = '';
            var strong = el('strong', null, 'Уровень ' + lvl);
            hint.appendChild(strong);
            hint.appendChild(el('span', null, ' из 10 — можно выбрать самому, а задания подстроятся'));
          }
        });
        levelRow.appendChild(dot);
      })(i);
    }
    var lvlHint = el('span', 'level-hint');
    lvlHint.appendChild(el('strong', null, 'Уровень ' + progress.level));
    lvlHint.appendChild(el('span', null, ' из 10 — можно выбрать самому, а задания подстроятся'));
    levelRow.appendChild(lvlHint);
    gradeBox.appendChild(levelRow);
    main.appendChild(gradeBox);

    var footer = el('footer', 'app-footer');
    var help = el('button', 'link-btn', 'Как играть');
    help.type = 'button';
    on(help, 'click', function () { go('help'); });
    footer.appendChild(help);
    if (bridge.state.mode === 'local' && bridge.state.hubUrl) {
      var open = el('button', 'link-btn', 'Открыть хаб');
      open.type = 'button';
      on(open, 'click', function () { bridge.returnToHub(); });
      footer.appendChild(open);
    }
    footer.appendChild(el('span', 'footer-note', 'Прогресс хранится в семейном хабе. Демо-режим — только на этом устройстве.'));
    main.appendChild(footer);

    return s.root;
  }

  // --------------------------------------------------------------- раунд ---
  /* Два «физических» слоя вместо innerHTML: старый экран убираем,
     новый добавляем после — jsdom и части мобильных браузеров
     не любят, когда append роняет только что вставленный узел. */
  function showScreen(root) {
    if (!app) return;
    while (app.firstChild) app.removeChild(app.firstChild);
    app.appendChild(root);
  }

  function startRound(opts) {
    opts = opts || {};
    var r = rngNow();
    view.grade = progress.grade;
    view.level = progress.level;
    view.tasks = [];
    if (opts.focus && content.skills[opts.focus]) {
      for (var i = 0; i < content.scoring.tasksPerRound; i++) {
        view.tasks.push(engine.buildTask(opts.focus, r, progress.level));
      }
    } else {
      view.tasks = engine.makeRound(progress, r);
    }
    view.index = 0;
    view.attempts = 0;
    view.results = [];
    view.summary = null;
    view.pendingBadges = [];
    view.finished = false;
    view.t0 = Date.now();
    view.locked = false;
    showTask();
  }

  function showTask() {
    speech.stop();
    view.attempts = 0;
    revealArmed = false;
    view.locked = false;
    view.chosen = null;
    view.typed = '';
    view.comparePick = null;
    view.pairs = { picked: null, done: [], wrong: [] };
    view.task = view.tasks[view.index];
    if (!view.task) return finish();
    showScreen(renderPlay());
    var prompt = view.task.story ? view.task.story : view.task.prompt;
    say('Задание ' + (view.index + 1) + ' из ' + view.tasks.length + '. ' + prompt);
    autoSpeak(view.task);
  }

  function renderPlay() {
    screen('play');
    var s = shell(null);
    var main = s.main;
    var task = view.task;

    var roundBar = el('div', 'round-bar');
    var segs = el('div', 'round-dots');
    view.tasks.forEach(function (t, i) {
      var seg = el('span', 'round-dot' + (i < view.index ? ' done' : '') + (i === view.index ? ' current' : ''));
      if (view.results[i] && view.results[i].correct) seg.classList.add('ok');
      if (view.results[i] && !view.results[i].correct) seg.classList.add('retry');
      segs.appendChild(seg);
    });
    roundBar.appendChild(segs);
    roundBar.appendChild(el('span', 'round-count', (view.index + 1) + ' / ' + view.tasks.length));
    var skill = el('span', 'badge accent skill-badge');
    skill.appendChild(el('span', null, task.emoji + ' ' + task.skillName));
    roundBar.appendChild(skill);
    var quit = el('button', 'icon-btn quiet', '✕');
    quit.type = 'button';
    quit.title = 'Выйти';
    quit.setAttribute('aria-label', 'Выйти из раунда');
    on(quit, 'click', function () { askLeaveRound('home'); });
    roundBar.appendChild(quit);
    main.appendChild(roundBar);
    var playBody = el('div', 'play-body');
    main.appendChild(playBody);

    var card = el('section', 'glass task-card task-card--play');
    card.setAttribute('aria-live', 'off');
    if (task.story) {
      var storyRow = el('div', 'story-row');
      storyRow.appendChild(el('div', 'story-text', task.story));
      var listen = listenButton(task);
      if (listen) storyRow.appendChild(listen);
      card.appendChild(storyRow);
    }
    var visual = visuals.render(task.visual);
    if (visual) card.appendChild(visual);

    if (task.kind === 'compare') {
      var cmp = el('div', 'compare-row');
      cmp.appendChild(el('div', 'compare-box', task.leftText));
      var mid = el('div', 'compare-mid', '?');
      cmp.appendChild(mid);
      cmp.appendChild(el('div', 'compare-box', task.rightText));
      card.appendChild(cmp);
      var cmpTitle = el('p', 'task-title wrap', task.prompt);
      card.appendChild(cmpTitle);
    } else if (task.kind === 'pairs') {
      var cmpTitle = el('p', 'task-title wrap', task.prompt);
      card.appendChild(cmpTitle);
    } else {
      var promptEl = el('div', 'prompt-row');
      var isEquation = /[=+−×÷]/.test(task.prompt);
      promptEl.appendChild(el('div', 'task-title' + (isEquation ? '' : ' wrap'), task.prompt));
      if (!task.story) {
        var pb = listenButton(task);
        if (pb) promptEl.appendChild(pb);
      }
      card.appendChild(promptEl);
    }

    var area = el('div', 'answer-area');
    if (task.kind === 'choice') {
      area.appendChild(choiceBoard());
    } else if (task.kind === 'compare') {
      area.appendChild(signBoard());
    } else if (task.kind === 'input') {
      area.appendChild(inputBoard());
    } else if (task.kind === 'pairs') {
      area.appendChild(pairsBoard());
    }
    card.appendChild(area);

    var feedback = el('div', 'feedback');
    feedback.id = 'feedback';
    feedback.hidden = true;
    card.appendChild(feedback);

    var chip = taskHintChip();
    card.appendChild(chip);
    playBody.appendChild(card);

    var actions = el('div', 'play-actions');
    var next = el('button', 'btn primary big next-btn');
    next.type = 'button';
    next.id = 'next-btn';
    next.textContent = view.index === view.tasks.length - 1 ? 'Завершить' : 'Дальше';
    next.hidden = true;
    next.classList.add('is-hidden');
    on(next, 'click', function () {
      if (view.locked && view.index >= view.tasks.length - 1) { finish(); return; }
      if (view.locked) { view.index += 1; showTask(); return; }
      // не случилось «Дальше» без ответа — подскажем, что делать
      showFeedback('hint', 'Сначала ответь — можно выбрать вариант или открыть его.');
    });
    actions.appendChild(next);
    playBody.appendChild(actions);
    // «Дальше» на виду только после ответа, а не висит серой загадкой
    next.addEventListener('focus', function () { if (!view.locked) next.blur(); });

    return s.root;
  }

  function choiceBoard() {
    var board = el('div', 'choice-grid' + (view.task.choices.length > 4 ? ' compact' : ''));
    view.task.choices.forEach(function (choice) {
      var btn = el('button', 'choice-btn');
      btn.type = 'button';
      btn.dataset.choice = choice;
      btn.appendChild(el('span', 'choice-value', choice));
      on(btn, 'click', function () { chooseAnswer(choice, btn); });
      board.appendChild(btn);
    });
    return board;
  }

  function signBoard() {
    var board = el('div', 'sign-grid');
    ['<', '=', '>'].forEach(function (sign) {
      var btn = el('button', 'sign-btn');
      btn.type = 'button';
      btn.dataset.sign = sign;
      btn.appendChild(el('span', 'sign-value', sign));
      btn.title = sign === '<' ? 'меньше' : sign === '>' ? 'больше' : 'равно';
      on(btn, 'click', function () { chooseAnswer(sign, btn); });
      board.appendChild(btn);
    });
    return board;
  }

  function inputBoard() {
    var board = el('div', 'input-board');
    var display = el('div', 'input-display');
    display.id = 'input-display';
    display.setAttribute('aria-live', 'polite');
    display.textContent = view.typed || '—';
    board.appendChild(display);
    var pad = el('div', 'keypad');
    var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'стереть', '0', '✓'];
    keys.forEach(function (key) {
      var isOk = key === '✓';
      var btn = el('button', 'key-btn' + (isOk ? ' ok' : '') + (key === 'стереть' ? ' del' : ''));
      btn.type = 'button';
      btn.dataset.key = key;
      btn.textContent = key;
      // У «✓» текст не показываем: на кнопке рисуется галочка через CSS,
      // а символ из разметки давал вторую — те самые «две галочки».
      btn.setAttribute('aria-label', key === 'стереть' ? 'Стереть' : isOk ? 'Проверить ответ' : key);
      if (isOk) btn.disabled = !view.typed;
      on(btn, 'click', function () { pressKey(key); });
      pad.appendChild(btn);
    });
    board.appendChild(pad);
    return board;
  }

  function pairsBoard() {
    var board = el('div', 'pairs-grid');
    var cards = [];
    view.task.pairs.forEach(function (pair) {
      cards.push({ side: 'a', text: pair.a, value: pair.value, key: pair.value });
      cards.push({ side: 'b', text: pair.b, value: pair.value, key: pair.value });
    });
    cards = engine.shuffle(rngNow(), cards);
    cards.forEach(function (card) {
      var btn = el('button', 'pair-card side-' + card.side);
      btn.type = 'button';
      btn.dataset.key = String(card.key);
      btn.dataset.side = card.side;
      btn.appendChild(el('span', 'pair-text', card.text));
      if (view.pairs.done.indexOf(card.key) !== -1) btn.classList.add('matched');
      on(btn, 'click', function () { pickPair(card, btn); });
      board.appendChild(btn);
    });
    return board;
  }

  function pressKey(key) {
    if (!view.task || view.locked) return;
    if (key === 'стереть') key = '⌫';
    if (key === '⌫') {
      view.typed = view.typed.slice(0, -1);
      audio.play('tap');
    } else if (key === '✓') {
      checkInput();
      return;
    } else {
      // Лимит берём из задания; если его нет — по длине верного ответа,
      // иначе ответы вроде 1000 невозможно было ввести.
      var declared = view.task.input && view.task.input.length;
      var byAnswer = String(view.task.answer == null ? '' : view.task.answer).length;
      var max = Math.max(declared || 0, byAnswer, 1);
      if (view.typed.length >= max) return;
      view.typed += key;
      audio.play('tap');
    }
    var display = document.getElementById('input-display');
    if (display) display.textContent = view.typed || '—';
    var okBtn = app && app.querySelector('.key-btn.ok');
    if (okBtn) okBtn.disabled = !view.typed || view.locked;
    say(view.typed ? 'Введено ' + view.typed.split('').join(' ') : 'Пусто');
  }

  function markChoice(btn, state) {
    btn.classList.remove('chosen');
    if (state) btn.classList.add(state);
  }

  function chooseAnswer(value, btn) {
    if (view.locked) return;
    audio.unlock();
    audio.play('tap');
    view.chosen = value;
    var board = btn.parentElement;
    Array.prototype.forEach.call(board.children, function (b) {
      b.classList.remove('chosen', 'wrong', 'right');
    });
    btn.classList.add('chosen');
    setTimeout(function () { submitChoice(value, btn); }, 160);
  }

  function submitChoice(value, btn) {
    if (view.locked) return;
    if (engine.check(view.task, value)) {
      lockAndAdvance(value, btn);
    } else {
      retry(value, btn);
    }
  }

  function submitInput() {
    if (view.locked) return;
    var value = view.typed;
    if (!value) return;
    audio.play('tap');
    if (engine.check(view.task, value)) {
      lockAndAdvance(value, null);
    } else {
      retry(value, null);
    }
  }

  /* Ввод: «Проверить» показывает вердикт и вторую попытку, а после неё —
     полное объяснение. Кнопка не превращается в «обойти задание». */
  function checkInput() {
    if (view.locked) return;
    var value = view.typed;
    if (!value) return;
    audio.play('tap');
    if (engine.check(view.task, value)) {
      // зелёная подсветка дисплея ДО перехода: подтверждаем, что ответ принят
      var field = document.getElementById('input-display');
      if (field) {
        field.classList.remove('wrong-soft');
        field.classList.add('right');
      }
      var okKey = app && app.querySelector('.key-btn.ok');
      if (okKey) okKey.classList.add('accepted');
      audio.play('correct');
      setTimeout(function () { lockAndAdvance(value, null); }, 420);
      return;
    }
    var display = document.getElementById('input-display');
    if (view.attempts === 0) {
      view.attempts = 1;
      audio.play('retry');
      if (display) display.classList.add('wrong-soft');
      showFeedback('nudge', 'Не совсем. Попробуй ещё раз — можно стереть и ввести заново.');
      say('Не совсем. Попробуй ещё раз.');
      speakVerdict('Попробуй ещё раз.');
      var hintBtn = document.getElementById('hint-btn');
      if (hintBtn) hintBtn.querySelector('span').textContent = '👀 Показать ответ';
      if (display) display.textContent = '—';
      view.typed = '';
      var okBtn = app && app.querySelector('.key-btn.ok');
      if (okBtn) okBtn.disabled = true;
      return;
    }
    revealAnswer(value, null);
  }

  function retry(value, btn) {
    view.attempts += 1;
    if (btn) {
      btn.classList.remove('chosen');
      btn.classList.add('wrong');
      btn.disabled = true;
    }
    if (view.attempts < 3) {
      audio.play('retry');
      showFeedback('nudge', 'Почти! Попробуй ещё раз. 💡 ' + view.task.hint);
      say('Почти! Попробуй ещё раз.');
      speakVerdict('Попробуй ещё раз.');
      var hintBtn = document.getElementById('hint-btn');
      if (hintBtn) hintBtn.querySelector('span').textContent = '👀 Показать ответ';
      if (view.task.kind === 'input') {
        view.typed = '';
        var display = document.getElementById('input-display');
        if (display) { display.textContent = '—'; display.classList.remove('right'); }
        var okBtn = app && app.querySelector('.key-btn.ok');
        if (okBtn) okBtn.disabled = true;
      }
      return;
    }
    // третья неудача — показываем ответ, но не «выключаем» ребёнка из задания
    revealAnswer(value, btn);
  }

  function revealAnswer(value, btn) {
    view.locked = true;
    var hintBtn = document.getElementById('hint-btn');
    if (hintBtn && hintBtn.parentNode) hintBtn.parentNode.removeChild(hintBtn);
    audio.play('retry');
    if (view.task.kind === 'pairs') {
      // раскрываем пары прямо на карточках: ребёнок видит, что с чем соединяется
      Array.prototype.forEach.call(document.querySelectorAll('.pair-card'), function (b) {
        b.classList.add('revealed');
        b.disabled = true;
      });
      showFeedback('explain', '💡 ' + (view.task.displayAnswer || '') + '. ' + view.task.explain);
      say('Вот верные пары. ' + view.task.explain);
    } else {
      var shown = view.task.displayAnswer || view.task.answer;
      showFeedback('explain', 'Верный ответ: ' + shown + '. ' + view.task.explain);
      say('Верный ответ: ' + shown + '. ' + view.task.explain);
    }
    highlightAnswer();
    record({ correct: false, firstTry: false, revealed: true, seconds: secondsOnTask() });
    // клавиатура уже не нужна: без неё «Дальше» видно целиком на телефоне
    var pad = app && app.querySelector('.keypad');
    if (pad && pad.parentNode) pad.parentNode.removeChild(pad);
    var next = setNext(view.index === view.tasks.length - 1 ? 'Завершить' : 'Дальше');
    if (next) {
      next.focus();
      try { next.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* ignore */ }
    }
    fixAnswerArea();
  }

  /* После раскрытия ответа клавиатура/варианты больше не нужны:
     вместо них — понятное объяснение и кнопка «Дальше». */
  function fixAnswerArea() {
    var area = app && app.querySelector('.answer-area');
    if (!area) return;
    area.classList.add('answered');
    var buttons = area.querySelectorAll('button');
    Array.prototype.forEach.call(buttons, function (b) { b.disabled = true; });
  }

  function highlightAnswer() {
    var task = view.task;
    if (task.kind === 'choice') {
      Array.prototype.forEach.call(document.querySelectorAll('.choice-btn'), function (b) {
        if (String(b.dataset.choice) === String(task.answer)) {
          b.classList.remove('wrong');
          b.classList.add('right');
        }
      });
    }
    if (task.kind === 'compare') {
      Array.prototype.forEach.call(document.querySelectorAll('.sign-btn'), function (b) {
        if (b.dataset.sign === task.answer) b.classList.add('right');
      });
    }
    if (task.kind === 'input') {
      var display = document.getElementById('input-display');
      if (display) {
        display.textContent = task.answer;
        display.classList.add('right');
      }
    }
  }

  function lockAndAdvance(value, btn) {
    view.locked = true;
    audio.play('correct');
    if (btn) {
      btn.classList.remove('chosen');
      btn.classList.add('right');
    }
    var firstTry = view.attempts === 0;
    var isLast = view.index === view.tasks.length - 1;
    if (view.adultRound) {
      var abox = document.getElementById('feedback');
      if (abox) {
        abox.hidden = false;
        abox.className = 'feedback success adult-feedback';
        abox.textContent = firstTry ? '✔ Верно' : '✔ Верно, спасибо за терпение';
      }
      say('Верно');
      speakVerdict('Верно');
    } else {
      var feedback = document.getElementById('feedback');
      if (feedback) {
        feedback.className = 'feedback success';
        feedback.textContent = firstTry ? '🎉 ' + pick(content.praise.correct) : '💪 ' + pick(content.praise.helped);
      }
      say(firstTry ? pick(content.praise.correct) : 'Теперь верно!');
      speakVerdict(firstTry ? pick(content.praise.correctSpoken) : 'Теперь верно!');
    }
    record({ correct: true, firstTry: firstTry, revealed: false, seconds: secondsOnTask() });
    var next = setNext(isLast ? 'Завершить' : 'Дальше');
    if (next) next.focus();
  }

  function showFeedback(kind, text) {
    var host = app && app.querySelector('.task-card');
    if (!host) return;
    var old = document.getElementById('feedback');
    var box = document.createElement('div');
    box.className = 'feedback ' + kind;
    box.id = 'feedback';
    box.textContent = text;
    box.setAttribute('role', 'status');
    if (old && old.parentNode) old.parentNode.replaceChild(box, old);
    else host.appendChild(box);
  }


  /* Озвучка по ходу раунда.
     voice — отдельная настройка: некоторые дети занимаются в классе или
     рядом спит младший, им нужны звуки, но без голоса. */
  function voiceOn() {
    return progress.settings.sound !== false && progress.settings.voice !== false;
  }

  function autoSpeak(task) {
    if (!voiceOn() || !task) return;
    // Пробуем говорить всегда: если русского голоса нет, браузер подберёт
    // лучший из имеющихся. Тишина хуже лёгкого акцента — так делает и
    // испанское приложение (Ruta).
    speech.whenReady(function (ok) {
      if (!ok) return;
      speech.speak(task.speak || task.prompt);
    });
  }

  function speakVerdict(text) {
    if (!voiceOn()) return;
    speech.whenReady(function (ok) {
      if (!ok) return;
      speech.speak(text);
    });
  }

  /* Кнопка «послушать»: озвучка необязательна, но кнопка должна давать
     понятную обратную связь, даже если браузер не умеет говорить. */
  function listenButton(task) {
    var btn = el('button', 'icon-btn listen');
    btn.type = 'button';
    btn.title = 'Послушать задание';
    btn.setAttribute('aria-label', 'Послушать задание');
    var lIcon = el('span', 'ico-sound');
    lIcon.appendChild(el('span'));
    lIcon.appendChild(el('span'));
    btn.appendChild(lIcon);
    var speaking = false;
    var stopTimer = null;
    function idle() {
      speaking = false;
      btn.classList.remove('playing');
      if (stopTimer) { clearTimeout(stopTimer); stopTimer = null; }
    }
    on(btn, 'click', function () {
      audio.unlock();
      if (speaking) { speech.stop(); idle(); return; }
      if (!speech.supported()) {
        showFeedback('hint', 'В этом браузере озвучки нет — но задание можно прочитать.');
        return;
      }
      speech.whenReady(function () {
        speaking = true;
        btn.classList.add('playing');
        speech.speak(task.speak, function (err) {
          idle();
          if (err === 'not-allowed') {
            showFeedback('hint', 'Браузер запретил озвучку. Разреши звук для этой страницы и нажми ещё раз.');
          } else if (err === 'synthesis-failed' || err === 'synthesis-unavailable' || err === 'exception') {
            voiceHelp();
          }
          // 'interrupted'/'canceled' — обычная ситуация при смене задания
        });
        stopTimer = setTimeout(idle, 20000);
      });
    });
    return btn;
  }

  /* Объясняем по-человечески, почему молчит голос, и что с этим делать. */
  function voiceHelp() {
    var d = speech.diagnose ? speech.diagnose() : { voices: 0, ru: 0, langs: {} };
    var text;
    if (!d.voices) {
      text = 'Устройство не даёт ни одного голоса для чтения. Включи речевые голоса в настройках — и я заговорю.';
    } else {
      var have = Object.keys(d.langs || {}).join(', ');
      text = 'Нет русского голоса: система видит ' + d.voices + ' голос(ов) — ' + have +
        ', но русского нет. Проще всего открыть в Edge: там русский голос часто уже встроен. ' +
        'Или добавь его: Windows — Параметры → Время и язык → Речь; Android — Настройки → Синтез речи.';
    }
    showFeedback('hint', text);
    say(text);
    try { console.warn('[счёт.] озвучка недоступна. Диагностика:', d); } catch (e) { /* ignore */ }
  }



  /* Подсказка — прямой ответ на частое поведение ребёнка «ёкнуло — попробую»:
     маленькая кнопка-чип внизу карточки, после ошибок она раскрывает ответ. */
  function taskHintChip() {
    var row = el('div', 'task-tools');
    var btn = el('button', 'btn ghost small hint-chip');
    btn.type = 'button';
    btn.id = 'hint-btn';
    var label = el('span', null, '💡 Подсказка');
    btn.appendChild(label);
    on(btn, 'click', function () {
      audio.play('tap');
      // Минимум одна подсказка — прежде чем ответ откроется: так у ребёнка
      // остаётся шанс додуматься самому. Но больше ждать не нужно.
      if (revealArmed) {
        revealAnswer(view.typed, null);
        return;
      }
      revealArmed = true;
      label.textContent = '👀 Показать ответ';
      showFeedback('hint', '💡 ' + view.task.hint);
      say(view.task.hint);
    });
    row.appendChild(btn);
    return row;
  }

  /* Универсальная кнопка перехода: любое задание, в том числе с раскрытым
     ответом, не запирает ребёнка на экране. */
  function setNext(text) {
    var next = document.getElementById('next-btn');
    if (!next) return null;
    next.hidden = false;
    next.classList.remove('is-hidden');
    // Во взрослом раунде заданий «наперёд» нет: всегда «Дальше», а
    // закончить можно отдельной кнопкой в любой момент.
    if (view.adultRound) text = 'Дальше';
    if (text) next.textContent = text;
    return next;
  }

  function secondsOnTask() {
    var now = Date.now();
    var seconds = Math.round((now - view.t0) / 1000);
    view.t0 = now;
    return Math.max(1, Math.min(seconds, 180));
  }

  function record(result) {
    result.xp = engine.applyTask(progress, view.task, result);
    result.skillId = view.task.skillId;
    view.results.push(result);
    persist();
  }

  function pickPair(card, btn) {
    if (view.locked) return;
    var pairs = view.pairs;
    if (pairs.done.indexOf(card.key) !== -1) return;
    audio.play('tap');
    if (pairs.picked && pairs.picked.btn === btn) {
      btn.classList.remove('picked');
      pairs.picked = null;
      return;
    }
    if (!pairs.picked) {
      pairs.picked = { btn: btn, card: card };
      btn.classList.add('picked');
      return;
    }
    var first = pairs.picked;
    if (first.card.key === card.key && first.card.side !== card.side) {
      audio.play('correct');
      first.btn.classList.remove('picked');
      first.btn.classList.add('matched');
      btn.classList.add('matched');
      pairs.done.push(card.key);
      pairs.picked = null;
      if (pairs.done.length === view.task.pairs.length) {
        view.locked = true;
        var feedback = document.getElementById('feedback');
        if (feedback) {
          feedback.className = 'feedback success';
          feedback.textContent = '🎉 Все пары найдены!';
        }
        record({ correct: true, firstTry: !pairs.wrong.length, revealed: false, seconds: secondsOnTask() });
        var next = setNext(view.index === view.tasks.length - 1 ? 'Завершить' : 'Дальше');
        if (next) next.focus();
      }
    } else {
      audio.play('retry');
      pairs.wrong.push(card.key);
      first.btn.classList.remove('picked');
      first.btn.classList.add('wrong');
      btn.classList.add('wrong');
      var self = this;
      setTimeout(function () {
        if (first.btn) first.btn.classList.remove('wrong');
        btn.classList.remove('wrong');
      }, 500);
      pairs.picked = null;
      var box = document.getElementById('feedback');
      if (box) {
        box.className = 'feedback nudge';
        box.textContent = 'Ещё не пара. Посмотри на пример и его ответ.';
      }
    }
  }


  // ============================================================ ВЗРОСЛЫЙ ===
  /*
   * Взрослый режим — тренировка мозга для 60+.
   *
   * Отдельный набор экранов, а не «ещё один класс» в детской сетке: у этой
   * аудитории другие ожидания — крупный текст, никаких звёзд и «весёлых»
   * похвал, раунд без принудительных пяти заданий и кнопка «Закончить»,
   * которая всегда под рукой.
   */
  function adultMode() {
    return progress.mode === 'adult';
  }

  /** Крупный шрифт включается классом на корне — так проще, чем на каждом узле. */
  function adultClass(node) {
    if (adultMode()) node.classList.add('adult');
    return node;
  }

  function renderAdultHome() {
    screen('adult');
    var s = shell('home');
    var main = s.main;
    adultClass(s.root);

    var hero = el('section', 'glass hero hero--adult');
    var left = el('div', 'hero-left');
    left.appendChild(el('h1', 'hero-title adult-title', 'Тренировка для головы'));
    left.appendChild(el('p', 'hero-sub adult-sub',
      'Спокойные задания без таймера: устный счёт, логика и память, бытовые задачи. Раунд идёт, пока вам нравится, — в любой момент можно закончить.'));
    var actions = el('div', 'hero-actions');
    var play = el('button', 'btn primary big adult-btn');
    play.type = 'button';
    play.appendChild(el('span', 'btn-emoji', '🧠'));
    play.appendChild(el('span', null, 'Начать тренировку'));
    on(play, 'click', function () {
      audio.unlock();
      audio.play('tap');
      startAdultRound();
    });
    actions.appendChild(play);
    left.appendChild(actions);

    var note = el('p', 'adult-note', 'Ошибка — не провал. Программа подстроит сложность и повторит тему.');
    left.appendChild(note);
    hero.appendChild(left);

    var right = el('div', 'hero-right adult-stats');
    var st = progress.adult || { rounds: 0, correct: 0, tasks: 0, bestStreak: 0, minutes: 0 };
    [
      { emoji: '🎯', value: st.tasks ? Math.round((st.correct / st.tasks) * 100) + '%' : '—', label: 'верных ответов' },
      { emoji: '🔥', value: st.bestStreak || 0, label: 'лучшая серия подряд' },
      { emoji: '📅', value: st.rounds || 0, label: 'тренировок' }
    ].forEach(function (item) {
      var c = el('div', 'stat-card');
      c.appendChild(el('div', 'stat-emoji', item.emoji));
      c.appendChild(el('div', 'stat-value', String(item.value)));
      c.appendChild(el('div', 'stat-label', item.label));
      right.appendChild(c);
    });
    hero.appendChild(right);
    main.appendChild(hero);

    // Направления: можно начать сразу с конкретного
    var box = el('section', 'glass grades adult-groups');
    var gh = el('div', 'section-head');
    gh.appendChild(el('h2', 'section-title', 'Направления'));
    gh.appendChild(el('span', 'section-note', 'Сложность подстраивается сама'));
    box.appendChild(gh);
    var grid = el('div', 'grade-grid adult-grid');
    Schet.adult.groups().forEach(function (g) {
      var card = el('button', 'grade-card glass-soft adult-card');
      card.type = 'button';
      card.appendChild(el('span', 'grade-emoji', g.emoji));
      card.appendChild(el('span', 'grade-name', g.label));
      card.appendChild(el('span', 'grade-note', g.note));
      on(card, 'click', function () {
        audio.play('tap');
        startAdultRound({ focus: g.skills[0], group: g.id });
      });
      grid.appendChild(card);
    });
    box.appendChild(grid);
    main.appendChild(box);

    // Голосовая тренировка — отдельным блоком, потому что это другой
    // способ заниматься: не смотреть на экран вообще.
    var voiceBox = el('section', 'glass voice-entry');
    var vh = el('div', 'section-head');
    vh.appendChild(el('h2', 'section-title', 'Без экрана'));
    vh.appendChild(el('span', 'section-note', 'Слушайте и отвечайте голосом'));
    voiceBox.appendChild(vh);
    var vbody = el('div', 'voice-entry-body');
    vbody.appendChild(el('p', 'voice-entry-text',
      'Задание читается вслух. Вы отвечаете вслух — приложение проверит и скажет «верно» или «попробуйте ещё». Для тех, кому глаза напрягать не хочется.'));
    var vgo = el('button', 'btn primary adult-btn');
    vgo.type = 'button';
    vgo.appendChild(el('span', 'btn-emoji', '🎤'));
    vgo.appendChild(el('span', null, 'Тренировка голосом'));
    on(vgo, 'click', function () {
      audio.play('tap');
      showScreen(renderVoiceHome());
    });
    vbody.appendChild(vgo);
    voiceBox.appendChild(vbody);
    main.appendChild(voiceBox);

    var back = el('button', 'btn ghost adult-back', '← Детский режим');
    back.type = 'button';
    on(back, 'click', function () {
      progress.mode = 'kid';
      persist();
      go('home');
    });
    main.appendChild(back);
    return s.root;
  }

  /*
   * Раунд взрослого режима. Задания не готовятся пачкой: следующее
   * генерируется в момент перехода, поэтому раунд может длиться сколько
   * угодно. view.tasks заполняется лениво, view.done — сколько уже решено.
   */
  function startAdultRound(opts) {
    opts = opts || {};
    var r = rngNow();
    view.adultRound = true;
    view.adultFocus = opts.focus || null;
    view.adultGroup = opts.group || null;
    view.tasks = [];
    view.index = 0;
    view.attempts = 0;
    view.results = [];
    view.summary = null;
    view.pendingBadges = [];
    view.finished = false;
    view.t0 = Date.now();
    view.adultStart = Date.now();
    view.locked = false;
    view.lastSkill = null;
    showAdultTask();
  }

  function nextAdultTask() {
    var r = rngNow();
    var t = null;
    var guard = 0;
    while (!t && guard++ < 6) {
      t = Schet.adult.nextTask(progress, r, {
        focus: view.adultFocus,
        exclude: view.lastSkill
      });
      if (!t) view.adultFocus = null; // на случай неизвестного навыка
    }
    if (!t) return null;
    view.lastSkill = t.skillId;
    return t;
  }

  function showAdultTask() {
    speech.stop();
    view.attempts = 0;
    revealArmed = false;
    view.locked = false;
    view.chosen = null;
    view.typed = '';
    view.comparePick = null;
    view.pairs = { picked: null, done: [], wrong: [] };
    if (!view.tasks[view.index]) {
      var t = nextAdultTask();
      if (!t) return finishAdult();
      view.tasks[view.index] = t;
    }
    view.task = view.tasks[view.index];
    showScreen(renderAdultPlay());
    // Память: сначала показываем числа, потом задаём вопрос.
    if (view.task.memoryOnLoad) {
      startMemoryFlash(view.task);
      return;
    }
    say(view.task.speak || view.task.prompt);
    autoSpeak(view.task);
  }

  /** Плашка «запомни числа» с обратным отсчётом, затем обычная карточка. */
  function startMemoryFlash(task) {
    var ms = task.memoryOnLoad;
    var host = app && app.querySelector('.task-card');
    if (!host) return;
    // На время показа числа — только они: визуально чисто, без вариантов.
    while (host.firstChild) host.removeChild(host.firstChild);
    host.classList.add('memory-flash');
    var top = el('div', 'memory-title', 'Запомните числа');
    host.appendChild(top);
    var row = el('div', 'memory-numbers');
    ms.numbers.forEach(function (n) {
      row.appendChild(el('span', 'memory-num', String(n)));
    });
    host.appendChild(row);
    var timer = el('div', 'memory-timer', 'Исчезнут через ' + ms.seconds + ' с');
    host.appendChild(timer);
    var left = ms.seconds;
    var bar = el('div', 'memory-bar');
    var fill = el('div', 'memory-fill');
    fill.style.animationDuration = ms.seconds + 's';
    bar.appendChild(fill);
    host.appendChild(bar);
    say('Запомните числа: ' + ms.numbers.join(', '));
    autoSpeak({ speak: 'Запомните числа: ' + ms.numbers.join(', ') });
    var tick = global.setInterval(function () {
      left -= 1;
      if (timer) timer.textContent = left > 0 ? ('Исчезнут через ' + left + ' с') : 'Прячем…';
    }, 1000);
    var done = global.setTimeout(function () {
      global.clearInterval(tick);
      if (view.task !== task || view.locked) return;
      showScreen(renderAdultPlay());
      say(task.speak && task.speak.indexOf('Запомни') === 0 ? task.prompt : task.prompt);
      autoSpeak(task);
    }, ms.seconds * 1000);
    view.memoryTimer = done;
    view.memoryTick = tick;
  }

  function renderAdultPlay() {
    screen('adult-play');
    var s = shell(null);
    adultClass(s.root);
    var main = s.main;
    var task = view.task;

    var bar = el('div', 'round-bar adult-bar');
    var left = el('div', 'adult-progress');
    var solved = view.index + (view.locked ? 1 : 0);
    left.appendChild(el('span', 'adult-count', (solved === 0 ? 'Первое задание' : 'Задание ' + (solved + 1))));
    var rightNow = view.results.filter(function (r) { return r.correct; }).length;
    left.appendChild(el('span', 'adult-score', '✓ ' + rightNow));
    bar.appendChild(left);
    var skill = el('span', 'badge accent skill-badge');
    skill.appendChild(el('span', null, task.emoji + ' ' + task.skillName));
    bar.appendChild(skill);
    main.appendChild(bar);

    var card = el('section', 'glass task-card task-card--play adult-task');
    var promptRow = el('div', 'prompt-row');
    var isEquation = /[=+−×÷]/.test(task.prompt);
    promptRow.appendChild(el('div', 'task-title adult-task-title' + (isEquation ? '' : ' wrap'), task.prompt));
    var listen = listenButton(task);
    if (listen) promptRow.appendChild(listen);
    card.appendChild(promptRow);

    var area = el('div', 'answer-area');
    if (task.kind === 'choice') area.appendChild(choiceBoard());
    else if (task.kind === 'input') area.appendChild(inputBoard());
    else if (task.kind === 'compare') area.appendChild(signBoard());
    card.appendChild(area);

    var feedback = el('div', 'feedback');
    feedback.id = 'feedback';
    feedback.hidden = true;
    card.appendChild(feedback);

    var chip = taskHintChip();
    card.appendChild(chip);
    main.appendChild(card);

    var actions = el('div', 'play-actions');
    var next = el('button', 'btn primary big next-btn adult-btn');
    next.type = 'button';
    next.id = 'next-btn';
    next.textContent = 'Дальше';
    next.hidden = true;
    next.classList.add('is-hidden');
    on(next, 'click', function () {
      if (!view.locked) {
        showFeedback('hint', 'Сначала ответьте — можно выбрать вариант или открыть его.');
        return;
      }
      view.index += 1;
      showAdultTask();
    });
    actions.appendChild(next);

    // «Закончить» — отдельно от «Дальше», с заметным отступом и красноватой
    // подсветкой: в этой аудитории случайно прервать тренировку обиднее,
    // чем сделать лишний шаг.
    var stop = el('button', 'btn small adult-stop', 'Закончить');
    stop.type = 'button';
    stop.title = 'Завершить тренировку и посмотреть итог';
    on(stop, 'click', function () {
      if (view.results.length) finishAdult();
      else go('home');
    });
    actions.appendChild(stop);
    main.appendChild(actions);
    if (view.locked) setNext('Дальше');
    return s.root;
  }

  /** Подсказка «открыть ответ» во взрослом режиме — та же кнопка-чип. */
  function finishAdult() {
    if (view.finished) return;
    view.finished = true;
    speech.stop();
    if (view.memoryTimer) global.clearTimeout(view.memoryTimer);
    if (view.memoryTick) global.clearInterval(view.memoryTick);
    var seconds = Math.round((Date.now() - (view.adultStart || view.t0)) / 1000);
    var summary = engine.finishAdultRound(progress, view.results.slice(), { seconds: seconds });
    view.summary = summary;
    persist();
    audio.play('finish');
    showScreen(renderAdultResult(summary));
  }

  function renderAdultResult(summary) {
    screen('adult-result');
    var s = shell(null);
    adultClass(s.root);
    var main = s.main;
    var card = el('section', 'glass result-card adult-result');
    card.appendChild(el('h2', 'result-title adult-title', summary.accuracy >= 80 ? 'Хорошая работа' : 'Тренировка закончена'));

    var stats = el('div', 'adult-result-stats');
    [
      { v: summary.correct + ' / ' + summary.tasks, l: 'верных ответов' },
      { v: summary.accuracy + '%', l: 'точность' },
      { v: '+' + summary.xp, l: 'опыта' }
    ].forEach(function (item) {
      var b = el('div', 'adult-metric');
      b.appendChild(el('div', 'adult-metric-value', item.v));
      b.appendChild(el('div', 'adult-metric-label', item.l));
      stats.appendChild(b);
    });
    card.appendChild(stats);
    card.appendChild(el('p', 'adult-praise', summary.praise));

    var actions = el('div', 'hero-actions');
    var again = el('button', 'btn primary big adult-btn');
    again.type = 'button';
    again.textContent = 'Ещё одна тренировка';
    on(again, 'click', function () {
      audio.play('tap');
      startAdultRound({});
    });
    actions.appendChild(again);
    var home = el('button', 'btn ghost');
    home.type = 'button';
    home.textContent = 'На главную';
    on(home, 'click', function () { go('home'); });
    actions.appendChild(home);
    card.appendChild(actions);
    main.appendChild(card);
    return s.root;
  }


  // ============================================================== ГОЛОС ===
  /*
   * Режим «без экрана»: приложение говорит задание, человек отвечает
   * голосом. Экран минимальный — большая кнопка и подпись состояния,
   * чтобы при желании можно было не смотреть вовсе.
   */
  function voiceSupported() {
    return !!(global.SpeechRecognition || global.webkitSpeechRecognition);
  }

  function renderVoiceHome() {
    screen('voice');
    var s = shell('home');
    var main = s.main;
    adultClass(s.root);

    var hero = el('section', 'glass hero hero--adult');
    var left = el('div', 'hero-left');
    left.appendChild(el('h1', 'hero-title adult-title', 'Тренировка голосом'));
    left.appendChild(el('p', 'hero-sub adult-sub',
      'Смотрите в окно или закройте глаза. Задание прозвучит, вы отвечаете вслух — «сорок два» или просто «42». Приложение скажет «верно» и перейдёт к следующему.'));
    var actions = el('div', 'hero-actions');
    var start = el('button', 'btn primary big adult-btn');
    start.type = 'button';
    start.appendChild(el('span', 'btn-emoji', '🎤'));
    start.appendChild(el('span', null, 'Начать'));
    on(start, 'click', function () {
      audio.unlock();
      audio.play('tap');
      startVoiceRound();
    });
    actions.appendChild(start);
    left.appendChild(actions);

    if (!voiceSupported()) {
      left.appendChild(el('p', 'adult-note voice-warn',
        'Этот браузер не умеет слушать микрофон. Откройте приложение в Chrome или Edge — там распознавание речи встроено.'));
    } else {
      left.appendChild(el('p', 'adult-note', 'Микрофон спросит разрешение один раз. Ничего не записывается и никуда не отправляется.'));
    }

    var tips = el('div', 'voice-tips glass-soft');
    [
      'Говорите обычным голосом, не торопясь.',
      'Можно сказать «повтори» — задание прочитают ещё раз.',
      '«Подскажи» — короткая подсказка голосом.',
      '«Хватит» — закончить тренировку.'
    ].forEach(function (t) {
      tips.appendChild(el('p', 'voice-tip', '• ' + t));
    });
    left.appendChild(tips);
    hero.appendChild(left);
    main.appendChild(hero);

    var back = el('button', 'btn ghost adult-back', '← Назад');
    back.type = 'button';
    on(back, 'click', function () { go('home'); });
    main.appendChild(back);
    return s.root;
  }

  function startVoiceRound() {
    if (!voiceSupported()) {
      showToast('Браузер не умеет слушать микрофон. Попробуйте Chrome или Edge.');
      return;
    }
    view.voiceRound = true;
    view.adultRound = false;
    view.voiceTask = null;
    view.voiceResults = [];
    view.voiceIndex = 0;
    view.voiceAttempts = 0;
    view.voiceState = 'idle';
    view.finished = false;
    view.lastVoiceSkill = null;
    showScreen(renderVoicePlay());
    nextVoiceRoundTask();
  }

  function nextVoiceRoundTask() {
    var task = null;
    var guard = 0;
    while (!task && guard++ < 8) {
      task = Schet.voice.nextVoiceTask(progress, rngNow(), { exclude: view.lastVoiceSkill });
    }
    if (!task) {
      say('Не получилось подобрать задание. Давайте ещё раз.');
      return;
    }
    view.lastVoiceSkill = task.skillId;
    view.voiceTask = task;
    view.voiceAttempts = 0;
    view.voiceSeq = (view.voiceSeq || 0) + 1;
    speakVoiceTask(task);
  }

  /** Озвучили задание — сразу включаем слух. */
  function speakVoiceTask(task, prefix) {
    view.voiceState = 'speaking';
    updateVoiceUi();
    var text = (prefix ? prefix + ' ' : '') + task.speak;
    if (prefix) {
      // При повторе не произносим задание дважды подряд.
      text = prefix + ' ' + task.speak;
    }
    // Синтез и распознавание одновременно плохо работают: микрофон ловит
    // собственный голос. Поэтому слушаем только после окончания речи.
    Schet.speech.speak(text, function () {
      view.voiceState = 'listening';
      updateVoiceUi();
      listenOnce();
    });
  }

  var voiceRec = null;

  function listenOnce() {
    if (!view.voiceRound || view.voiceState !== 'listening') return;
    var SR = global.SpeechRecognition || global.webkitSpeechRecognition;
    if (!SR) return;
    stopVoiceRec();
    var seq = view.voiceSeq;
    try {
      var rec = new SR();
      voiceRec = rec;
      rec.lang = 'ru-RU';
      rec.interimResults = false;
      rec.continuous = false;
      rec.maxAlternatives = 3;
      var handled = false;
      var timer = global.setTimeout(function () {
        // Тишина 8 секунд — не ошибка, просто ждём дальше и подсказываем.
        if (handled || seq !== view.voiceSeq) return;
        handled = true;
        stopVoiceRec();
        view.voiceState = 'listening';
        updateVoiceUi('Не расслышал. Скажите ответ ещё раз или «повтори».');
        global.setTimeout(listenOnce, 600);
      }, 9000);
      rec.onresult = function (ev) {
        if (handled) return;
        handled = true;
        global.clearTimeout(timer);
        var best = '';
        try {
          best = ev.results[0][0].transcript || '';
        } catch (e) { best = ''; }
        stopVoiceRec();
        handleSpoken(best, seq);
      };
      rec.onerror = function (ev) {
        if (handled) return;
        handled = true;
        global.clearTimeout(timer);
        stopVoiceRec();
        var code = ev && ev.error;
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          view.voiceState = 'idle';
          updateVoiceUi('Микрофон запрещён. Разрешите его в настройках браузера — и продолжим.');
          return;
        }
        if (code === 'no-speech' || code === 'aborted') {
          view.voiceState = 'listening';
          updateVoiceUi('Не расслышал. Скажите ответ.');
          global.setTimeout(listenOnce, 500);
          return;
        }
        view.voiceState = 'listening';
        updateVoiceUi('Не получилось распознать. Скажите ещё раз.');
        global.setTimeout(listenOnce, 700);
      };
      rec.onend = function () {
        if (voiceRec === rec) voiceRec = null;
      };
      rec.start();
    } catch (e) {
      view.voiceState = 'listening';
      updateVoiceUi('Микрофон недоступен. Попробуйте ещё раз.');
    }
  }

  function stopVoiceRec() {
    if (!voiceRec) return;
    try { voiceRec.abort(); } catch (e) { /* уже остановлен */ }
    voiceRec = null;
  }

  function handleSpoken(heard, seq) {
    if (!view.voiceRound || !view.voiceTask) return;
    // Пока человек говорил, задание могло смениться (верный ответ пришёл
    // следом). Такой «старый» ответ не должен оцениваться второй раз.
    if (seq != null && seq !== view.voiceSeq) return;
    var command = Schet.voice.detectCommand(heard);
    if (command === 'repeat') {
      speakVoiceTask(view.voiceTask, 'Повторяю.');
      return;
    }
    if (command === 'hint') {
      var hint = view.voiceTask.hint || 'Считайте по шагам и не торопитесь.';
      view.voiceState = 'speaking';
      updateVoiceUi();
      Schet.speech.speak(hint, function () {
        view.voiceState = 'listening';
        updateVoiceUi();
        listenOnce();
      });
      return;
    }
    if (command === 'stop') {
      finishVoiceRound();
      return;
    }
    if (command === 'skip') {
      revealVoiceAnswer();
      return;
    }
    var res = Schet.voice.checkSpoken(view.voiceTask, heard);
    if (res.ok) {
      view.voiceResults.push({ correct: true, firstTry: view.voiceAttempts === 0, skillId: view.voiceTask.skillId });
      engine.applyTask(progress, view.voiceTask, { correct: true, firstTry: view.voiceAttempts === 0 });
      persist();
      view.voiceState = 'speaking';
      updateVoiceUi('Верно!');
      var praise = view.voiceAttempts === 0 ? 'Верно!' : 'Верно! Молодец, что не сдались.';
      Schet.speech.speak(praise, function () {
        view.voiceIndex += 1;
        nextVoiceRoundTask();
      });
      return;
    }
    // Неверно или не разобрали речь
    view.voiceAttempts += 1;
    if (res.reason === 'unclear') {
      view.voiceState = 'speaking';
      updateVoiceUi('Не расслышал. Скажите ещё раз.');
      Schet.speech.speak('Не расслышал. Скажите ещё раз, только число.', function () {
        view.voiceState = 'listening';
        updateVoiceUi();
        listenOnce();
      });
      return;
    }
    var said = 'Получилось ' + res.value + '. Это не совсем верно. Попробуйте ещё раз.';
    if (view.voiceAttempts >= 3) {
      said = 'Давайте разберём. ' + (view.voiceTask.explain || ('Верный ответ: ' + view.voiceTask.answer));
      view.voiceState = 'speaking';
      updateVoiceUi('Разбираем ответ');
      Schet.speech.speak(said, function () {
        view.voiceResults.push({ correct: false, firstTry: false, skillId: view.voiceTask.skillId });
        engine.applyTask(progress, view.voiceTask, { correct: false, firstTry: false });
        persist();
        view.voiceIndex += 1;
        nextVoiceRoundTask();
      });
      return;
    }
    view.voiceState = 'speaking';
    updateVoiceUi('Попробуйте ещё раз');
    Schet.speech.speak(said, function () {
      view.voiceState = 'listening';
      updateVoiceUi();
      listenOnce();
    });
  }

  function revealVoiceAnswer() {
    var t = view.voiceTask;
    view.voiceResults.push({ correct: false, firstTry: false, skillId: t.skillId });
    view.voiceState = 'speaking';
    updateVoiceUi('Подсказываю ответ');
    Schet.speech.speak('Верный ответ: ' + t.answer + '. ' + (t.explain || ''), function () {
      view.voiceIndex += 1;
      nextVoiceRoundTask();
    });
  }

  function finishVoiceRound() {
    if (view.finished) return;
    view.finished = true;
    stopVoiceRec();
    Schet.speech.stop();
    var res = view.voiceResults;
    var correct = res.filter(function (r) { return r.correct; }).length;
    var summary = engine.finishAdultRound(progress, res.map(function (r) {
      return { correct: r.correct, firstTry: r.firstTry, xp: r.correct ? 10 : 0, skillId: r.skillId };
    }), { seconds: 0 });
    view.voiceRound = false;
    persist();
    showScreen(renderVoiceResult(correct, res.length, summary));
    Schet.speech.speak(res.length
      ? 'Тренировка закончена. Верных ответов: ' + correct + ' из ' + res.length + '. Спасибо, что позанимались.'
      : 'Тренировка закончена. Спасибо, что заглянули.');
  }

  function renderVoiceResult(correct, total, summary) {
    screen('voice-result');
    var s = shell(null);
    adultClass(s.root);
    var main = s.main;
    var card = el('section', 'glass result-card adult-result');
    card.appendChild(el('h2', 'result-title adult-title', total && correct === total ? 'Всё верно' : 'Тренировка закончена'));
    var stats = el('div', 'adult-result-stats');
    [
      { v: correct + ' / ' + total, l: 'верных ответов' },
      { v: total ? Math.round((correct / total) * 100) + '%' : '—', l: 'точность' }
    ].forEach(function (item) {
      var b = el('div', 'adult-metric');
      b.appendChild(el('div', 'adult-metric-value', item.v));
      b.appendChild(el('div', 'adult-metric-label', item.l));
      stats.appendChild(b);
    });
    card.appendChild(stats);
    var actions = el('div', 'hero-actions');
    var again = el('button', 'btn primary big adult-btn', 'Ещё раз');
    again.type = 'button';
    on(again, 'click', function () { startVoiceRound(); });
    actions.appendChild(again);
    var home = el('button', 'btn ghost', 'Готово');
    home.type = 'button';
    on(home, 'click', function () { go('home'); });
    actions.appendChild(home);
    card.appendChild(actions);
    main.appendChild(card);
    return s.root;
  }

  function updateVoiceUi(message) {
    var box = document.getElementById('voice-state');
    if (!box) return;
    var text = message;
    if (!text) {
      text = view.voiceState === 'speaking' ? 'Говорю задание…'
        : view.voiceState === 'listening' ? 'Слушаю ответ…' : 'Готово';
    }
    box.textContent = text;
    box.className = 'voice-state ' + (view.voiceState || 'idle');
  }

  function renderVoicePlay() {
    screen('voice-play');
    var s = shell(null);
    adultClass(s.root);
    var main = s.main;

    var bar = el('div', 'round-bar adult-bar');
    var left = el('div', 'adult-progress');
    left.appendChild(el('span', 'adult-count', 'Голосом'));
    bar.appendChild(left);
    main.appendChild(bar);

    var card = el('section', 'glass task-card voice-card');
    card.appendChild(el('div', 'voice-orb'));
    var state = el('div', 'voice-state', 'Готовлю задание…');
    state.id = 'voice-state';
    card.appendChild(state);
    var task = view.voiceTask;
    if (task) {
      card.appendChild(el('p', 'voice-prompt', task.prompt));
    }
    card.appendChild(el('p', 'voice-hintline', 'Скажите: «повтори», «подскажи» или «хватит»'));
    main.appendChild(card);

    var actions = el('div', 'play-actions');
    var again = el('button', 'btn ghost', 'Повторить');
    again.type = 'button';
    on(again, 'click', function () {
      stopVoiceRec();
      speakVoiceTask(view.voiceTask, 'Повторяю.');
    });
    actions.appendChild(again);
    var stop = el('button', 'btn small adult-stop', 'Закончить');
    stop.type = 'button';
    on(stop, 'click', function () { finishVoiceRound(); });
    actions.appendChild(stop);
    main.appendChild(actions);
    return s.root;
  }

  // ------------------------------------------------------------ финиш -----
  function finish() {
    if (view.finished) return;
    view.finished = true;
    speech.stop();
    var r = rngNow();
    var results = view.results.slice();
    var summary = engine.finishRound(progress, results, { rng: r });
    view.summary = summary;
    persist();
    audio.play('finish');
    showScreen(renderResult(summary));
    if (summary.newly && summary.newly.length) {
      setTimeout(function () {
        summary.newly.forEach(function (id, i) {
          setTimeout(function () {
            toastBadge(id);
            audio.play('badge');
          }, i * 500);
        });
      }, 800);
    }
  }

  function renderResult(summary) {
    screen('result');
    var s = shell(null);
    var main = s.main;
    var card = el('section', 'glass result-card');
    var title = summary.stars === 3 ? 'Великолепно!'
      : summary.stars === 2 ? 'Хорошая работа!'
      : summary.correct === 0 ? 'Продолжаем тренироваться!'
      : 'Ты справился!';
    card.appendChild(el('h2', 'result-title', title));

    var stars = el('div', 'stars-row');
    for (var i = 0; i < 3; i++) {
      var star = el('span', 'star' + (i < summary.stars ? ' on' : ''), '⭐');
      star.style.animationDelay = i * 180 + 'ms';
      stars.appendChild(star);
    }
    stars.setAttribute('aria-label', 'Звёзды: ' + summary.stars + ' из 3');
    if (summary.stars === 0) stars.classList.add('none');
    card.appendChild(stars);

    card.appendChild(mascot(summary.praise, summary.stars >= 2 ? 'happy' : 'calm'));

    var stats = el('div', 'result-stats');
    var items = [
      { emoji: '✅', value: summary.correct + ' / ' + summary.tasks, label: 'верно' },
      { emoji: '⚡', value: '+' + summary.xpTotal, label: 'опыта' },
      { emoji: '🔥', value: summary.streakDays, label: content.plural(summary.streakDays, 'день подряд', 'дня подряд', 'дней подряд') }
    ];
    items.forEach(function (item) {
      var box = el('div', 'result-stat');
      box.appendChild(el('div', 'result-emoji', item.emoji));
      box.appendChild(el('div', 'result-value', item.value));
      box.appendChild(el('div', 'result-label', item.label));
      stats.appendChild(box);
    });
    card.appendChild(stats);

    if (summary.helped > 0) {
      card.appendChild(el('p', 'result-note', 'Ты исправил(а) ' + summary.helped + ' ' +
        content.plural(summary.helped, 'ответ', 'ответа', 'ответов') + ' после подсказки — это и есть упорство.'));
    }
    if (summary.levelUp) {
      card.appendChild(el('p', 'result-note up', '🎈 Сложность выросла: теперь уровень ' + summary.level + '.'));
    }
    if (summary.levelDown) {
      card.appendChild(el('p', 'result-note', 'Пока вернёмся на уровень ' + summary.level + ' — так спокойнее.'));
    }
    if (summary.correct === 0) {
      card.appendChild(el('p', 'result-note', 'Сегодня было трудно — это тоже часть учёбы. В следующий раз будет легче.'));
    }

    var actions = el('div', 'result-actions');
    var next = el('button', 'btn primary big');
    next.type = 'button';
    next.appendChild(el('span', null, '🎮 Играть ещё'));
    on(next, 'click', function () {
      audio.play('tap');
      startRound();
    });
    actions.appendChild(next);
    var home = el('button', 'btn ghost');
    home.type = 'button';
    home.textContent = 'На главную';
    on(home, 'click', function () { audio.play('tap'); showScreen(renderHome()); });
    actions.appendChild(home);
    var prog = el('button', 'btn ghost');
    prog.type = 'button';
    prog.textContent = '📊 Мой прогресс';
    on(prog, 'click', function () { audio.play('tap'); go('progress'); });
    actions.appendChild(prog);
    card.appendChild(actions);
    main.appendChild(card);
    say(summary.praise + ' Звёзд: ' + summary.stars + '. Опыт плюс ' + summary.xpTotal + '.');
    return s.root;
  }

  // -------------------------------------------------------- прогресс -----
  function renderProgress() {
    screen('progress');
    var s = shell('progress');
    var main = s.main;
    var title = engine.titleFor(progress.xp);
    var nextT = engine.nextTitle(progress.xp);

    var head = el('section', 'glass panel');
    head.appendChild(el('h1', 'panel-title', 'Мой прогресс'));
    var grid = el('div', 'progress-stats');
    var stars = progress.stars || 0;
    var streak = progress.streakDays || 0;
    [
      { v: progress.level, l: 'уровень сложности', e: '🎚️' },
      { v: progress.xp, l: 'опыта', e: '⚡' },
      { v: stars, l: content.plural(stars, 'звезда', 'звезды', 'звёзд'), e: '⭐' },
      { v: streak, l: content.plural(streak, 'день подряд', 'дня подряд', 'дней подряд'), e: '🔥' }
    ].forEach(function (x) {
      var b = el('div', 'pstat');
      b.appendChild(el('div', 'pstat-emoji', x.e));
      b.appendChild(el('div', 'pstat-value', x.v));
      b.appendChild(el('div', 'pstat-label', x.l));
      grid.appendChild(b);
    });
    head.appendChild(grid);
    head.appendChild(el('p', 'panel-hint', 'Звание: ' + title.name +
      (nextT ? ' · до «' + nextT.name + '» ещё ' + (nextT.at - progress.xp) + ' XP' : ' · максимум!')));

    var recent = progress.recent.slice(-12);
    if (recent.length) {
      var week = el('div', 'week-row');
      recent.forEach(function (v) {
        week.appendChild(el('span', 'week-dot ' + (v === 1 ? 'ok' : 'no')));
      });
      head.appendChild(week);
      head.appendChild(el('p', 'panel-small', 'Последние ответы: зелёный — решил(а) сам(а), жёлтый — с подсказкой.'));

    } else {
      head.appendChild(el('p', 'panel-small', 'Здесь появятся последние ответы — по одному квадратику на задание.'));
    }
    main.appendChild(head);

    var box = el('section', 'glass panel');
    box.appendChild(el('h2', 'panel-title', 'Навыки'));
    var list = el('div', 'skill-list');
    var pool = engine.skillPool(progress).map(function (p) { return p.id; });
    pool.forEach(function (id) {
      var skill = content.skills[id];
      var acc = engine.accuracy(progress, id);
      var row = el('div', 'skill-row');
      row.appendChild(el('span', 'skill-emoji', skill.emoji));
      var info = el('div', 'skill-info');
      info.appendChild(el('div', 'skill-name', skill.name));
      var bar = el('div', 'skill-bar');
      var fill = el('div', 'skill-fill');
      fill.style.width = (acc == null ? 0 : acc) + '%';
      if (acc == null) fill.classList.add('empty');
      bar.appendChild(fill);
      info.appendChild(bar);
      row.appendChild(info);
      row.appendChild(el('span', 'skill-acc', acc == null ? '—' : acc + '%'));
      list.appendChild(row);
    });
    box.appendChild(list);
    main.appendChild(box);

    var tip = el('section', 'glass panel soft');
    var suggested = engine.suggestedSkill(progress);
    tip.appendChild(el('p', 'panel-hint', 'Совет Луми: потренируй «' + (suggested ? content.skills[suggested].name : 'счёт') + '» — там будет самый быстрый рост.'));
    var train = el('button', 'btn primary');
    train.type = 'button';
    train.textContent = '🎯 Тренировать';
    on(train, 'click', function () { startRound({ focus: suggested }); });
    tip.appendChild(train);
    main.appendChild(tip);

    return s.root;
  }

  function renderBadges() {
    screen('badges');
    var s = shell('badges');
    var main = s.main;
    var head = el('section', 'glass panel');
    head.appendChild(el('h1', 'panel-title', 'Награды'));
    var unlocked = Object.keys(progress.achievements).length;
    head.appendChild(el('p', 'panel-hint', 'Открыто ' + unlocked + ' из ' + content.achievements.length + '. Награды дают за старание и постоянство, а не за скорость.'));
    main.appendChild(head);
    var grid = el('div', 'badge-grid');
    content.achievements.forEach(function (a) {
      var unlockedAt = progress.achievements[a.id];
      var card = el('div', 'badge-card glass-soft' + (unlockedAt ? ' unlocked' : ''));
      card.appendChild(el('div', 'badge-emoji', a.emoji));
      card.appendChild(el('div', 'badge-title', a.title));
      card.appendChild(el('div', 'badge-hint', a.hint));
      if (unlockedAt) {
        var date = new Date(unlockedAt);
        card.appendChild(el('div', 'badge-date', isNaN(date) ? 'получено' : 'получено ' + date.getDate() + '.' + (date.getMonth() + 1)));
      }
      grid.appendChild(card);
    });
    main.appendChild(grid);
    return s.root;
  }

  function renderHelp() {
    screen('help');
    var s = shell(null);
    var main = s.main;
    var card = el('section', 'glass panel');
    card.appendChild(el('h1', 'panel-title', 'Как играть'));
    var steps = [
      ['▶️', 'Выбери класс и нажми «Играть». В раунде пять заданий.'],
      ['💡', 'Не спеши. Можно взять подсказку или послушать задание.'],
      ['🔁', 'Ошибся — не страшно. Будет ещё попытка и объяснение.'],
      ['⭐', 'Звёзды дают за верные ответы с первой попытки.'],
      ['🔥', 'Занимайся понемногу каждый день — серия растёт.'],
      ['🧭', 'Сложность меняется сама: получается — растёт, трудно — отдыхает.']
    ];
    var list = el('ul', 'help-list');
    steps.forEach(function (step) {
      var li = el('li', 'help-item');
      li.appendChild(el('span', 'help-emoji', step[0]));
      li.appendChild(el('span', null, step[1]));
      list.appendChild(li);
    });
    card.appendChild(list);
    // Диагностика озвучки: если голос молчит, тут видно почему.
    var voiceCard = el('div', 'help-voice');
    voiceCard.appendChild(el('h4', 'help-voice-title', 'Озвучка заданий'));
    var voiceInfo = el('p', 'help-voice-text');
    voiceCard.appendChild(voiceInfo);
    var voiceBtn = el('button', 'btn ghost small');
    voiceBtn.type = 'button';
    voiceBtn.textContent = 'Проверить голос';
    on(voiceBtn, 'click', function () {
      var d = speech.diagnose ? speech.diagnose() : null;
      if (!d) { voiceInfo.textContent = 'Браузер не поддерживает озвучку.'; return; }
      if (d.canRussian) {
        voiceInfo.textContent = 'Голос найден: ' + d.picked + '. Сейчас скажу проверочную фразу.';
        speech.speak('Привет! Я Луми. Считаем вместе.');
      } else if (!d.voices) {
        voiceInfo.textContent = 'Система не дала ни одного голоса. Включи речевые голоса в настройках устройства.';
      } else {
        voiceInfo.textContent = 'Вижу ' + d.voices + ' голос(ов) (' + Object.keys(d.langs || {}).join(', ') +
          '), русского нет. Открой в Edge или добавь русский голос в настройках системы.';
      }
    });
    voiceCard.appendChild(voiceBtn);

    // Скорость речи — как в испанском приложении: детям нужен медленный темп
    var rateRow = el('div', 'voice-rate');
    rateRow.appendChild(el('span', 'voice-rate-label', 'Скорость:'));
    [[0.75, 'медленно'], [0.9, 'спокойно'], [1, 'обычно']].forEach(function (opt) {
      var rBtn = el('button', 'rate-chip' + ((progress.settings.speechRate || 0.95) === opt[0] ? ' active' : ''), opt[1]);
      rBtn.type = 'button';
      on(rBtn, 'click', function () {
        progress.settings.speechRate = opt[0];
        applyPrefs();
        persist();
        Array.prototype.forEach.call(rateRow.querySelectorAll('.rate-chip'), function (b) {
          b.classList.remove('active');
        });
        rBtn.classList.add('active');
        speech.speak('Такой голос подойдёт?');
      });
      rateRow.appendChild(rBtn);
    });
    voiceCard.appendChild(rateRow);
    var vd = speech.diagnose ? speech.diagnose() : null;
    voiceInfo.textContent = !vd ? 'Браузер не поддерживает озвучку.'
      : vd.canRussian ? 'Голос готов: ' + vd.picked
      : vd.voices ? 'Русского голоса нет, но есть другие (' + Object.keys(vd.langs || {}).join(', ') + ').'
      : 'Голосов для чтения в системе нет.';
    card.appendChild(voiceCard);

    var back = el('button', 'btn primary');
    back.type = 'button';
    back.textContent = 'Понятно!';
    on(back, 'click', function () {
      audio.play('tap');
      showScreen(renderHome());
    });
    card.appendChild(back);
    main.appendChild(card);
    return s.root;
  }

  // ------------------------------------------------------------ диалоги ---
  function askLeaveRound(target) {
    var layer = el('div', 'overlay');
    var dialog = el('div', 'glass dialog');
    dialog.appendChild(el('h3', 'dialog-title', 'Выйти из раунда?'));
    dialog.appendChild(el('p', 'dialog-text', 'Ответы уже сохраняются. Звёзды начисляются в конце раунда.'));
    var row = el('div', 'dialog-actions');
    var stay = el('button', 'btn primary');
    stay.type = 'button';
    stay.textContent = 'Продолжить';
    on(stay, 'click', function () { close(); });
    var leave = el('button', 'btn ghost');
    leave.type = 'button';
    leave.textContent = 'Выйти';
    on(leave, 'click', function () { close(); go(target); });
    row.appendChild(stay);
    row.appendChild(leave);
    dialog.appendChild(row);
    layer.appendChild(dialog);
    app.parentNode.appendChild(layer);
    function close() {
      if (layer.parentNode) layer.parentNode.removeChild(layer);
    }
    on(layer, 'click', function (e) { if (e.target === layer) close(); });
    stay.focus();
  }

  function toastBadge(id) {
    var a = content.achievements.filter(function (x) { return x.id === id; })[0];
    if (!a) return;
    var toast = el('div', 'toast-badge glass');
    toast.appendChild(el('span', 'toast-emoji', a.emoji));
    var text = el('div', 'toast-text');
    text.appendChild(el('strong', null, 'Новая награда: ' + a.title));
    text.appendChild(el('span', null, a.hint));
    toast.appendChild(text);
    document.body.appendChild(toast);
    setTimeout(function () { toast.classList.add('show'); }, 30);
    setTimeout(function () {
      toast.classList.remove('show');
      setTimeout(function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 400);
    }, 3600);
  }

  // ------------------------------------------------------------- старт ----
  function start(payload) {
    progress = engine.sanitize(payload || engine.defaultProgress());
    var params = new URLSearchParams(global.location.search);
    var demo = params.get('demo') === '1';
    if (demo) bridge.state.mode = 'local';
    applyPrefs();
    if (!demo && !bridge.state.authed) {
      app.appendChild(renderGate());
    } else {
      app.appendChild(renderHome());
    }
    if (bridge.state.syncNote) {
      var note = document.createElement('div');
      note.className = 'sync-note glass';
      note.textContent = bridge.state.syncNote;
      document.body.appendChild(note);
      setTimeout(function () { note.classList.add('show'); }, 300);
      setTimeout(function () { note.classList.remove('show'); }, 6000);
    }
  }

  function setProfile(me) {
    profile = me || null;
    if (profile && app && app.firstChild && view.screen === 'home') {
      var current = app.firstChild;
      app.removeChild(current);
      app.appendChild(renderHome());
    }
  }

  function restart() {
    while (app.firstChild) app.removeChild(app.firstChild);
    start(progress);
  }

  // Первый же жест в любом месте страницы разблокирует звук — иначе
  // «Проверить», подсказка и награды могут остаться беззвучными.
  ['pointerdown', 'touchstart', 'keydown'].forEach(function (evt) {
    global.addEventListener(evt, function () { audio.unlock(); }, { once: true, passive: true });
  });

  global.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && view.screen === 'play') {
      askLeaveRound('home');
      return;
    }
    if (view.screen !== 'play' || !view.task) return;
    if (view.locked && e.key === 'Enter') {
      var next = document.getElementById('next-btn');
      if (next && !next.hidden) { e.preventDefault(); next.click(); }
      return;
    }
    if (view.task.kind === 'input' && !view.locked) {
      if (/^[0-9]$/.test(e.key)) { pressKey(e.key); e.preventDefault(); }
      else if (e.key === 'Backspace') { pressKey('⌫'); e.preventDefault(); }
      else if (e.key === 'Enter') { checkInput(); e.preventDefault(); }
    }
  });

  Schet.ui = {
    mount: mount,
    start: start,
    setProfile: setProfile,
    getProgress: function () { return progress; },
    getVoiceTask: function () { return view.voiceTask; },
    getTask: function () { return view.task; },
    getScreen: function () { return view.screen; },
    go: go
  };
})(typeof window !== 'undefined' ? window : globalThis);
