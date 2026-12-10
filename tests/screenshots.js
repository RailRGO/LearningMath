#!/usr/bin/env node
/**
 * Скриншоты экранов приложения для ручной проверки вёрстки.
 *
 * Нужен headless Chromium. В песочнице Arena он берётся из npm-пакета
 * @sparticuz/chromium (распаковывается в /tmp/chromium + /tmp/al2023/lib).
 * Локально проще: `npx puppeteer browsers install chrome` и PUPPETEER_EXECUTABLE_PATH.
 *
 * Запуск: node tests/screenshots.js  (нужен работающий `npm run dev`)
 * или:    BASE_URL=https://… node tests/screenshots.js
 */
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8123/index.html';
// В песочнице нет системного emoji-шрифта: подставляем Noto Color Emoji
// только для скриншотов, чтобы картинки совпадали с реальным телефоном.
const EMOJI_FILE = process.env.EMOJI_FONT || '/tmp/emoji-pkg/package/files/noto-color-emoji-emoji-400-normal.woff2';
const EMOJI_CSS = `@font-face{font-family:'NCE';src:url('data:font/woff2;base64,`+
  (fs.existsSync(EMOJI_FILE) ? fs.readFileSync(EMOJI_FILE).toString('base64') : '')+
  `') format('woff2');}
  /* Только фолбэк для эмодзи: системного emoji-шрифта в песочнице нет.
     Nunito/Unbounded остаются первыми, поэтому пробелы и метрики не меняются. */
  body { font-family: 'Nunito', 'NCE', sans-serif !important; }
  .logo, .boot-logo, .result-title, .task-title, .hero-title { font-family: 'Unbounded', 'NCE', sans-serif !important; }`;
(async () => {
  const browser = await puppeteer.launch({
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || '/tmp/chromium',
    args: ['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage','--font-render-hinting=none'],
    env: Object.assign({}, process.env, { LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH || '/tmp/al2023/lib' }),
    headless: 'new', defaultViewport: { width: 1280, height: 900 }
  });
  const base = BASE;
  const page = await browser.newPage();
  page.on('pageerror', e => console.log('pageerror:', e.message));
  const phone = { width: 390, height: 844 };
  const shot = async (name, w=1280) => {
    if (w === 390) await page.setViewport({...phone});
    await page.evaluate(() => window.scrollTo(0, 0));
    await new Promise(r => setTimeout(r, 120));
    await page.screenshot({ path: 'tests/shots/'+name+'.png' });
  };
  const goto = async (url, vp={width:1280,height:900}) => { await page.setViewport(vp); await page.goto(url,{waitUntil:'load'}); await new Promise(r=>setTimeout(r,700)); await page.addStyleTag({content:EMOJI_CSS}); await new Promise(r=>setTimeout(r,250)); };

  // результат раунда: проходим «как ребёнок, которому трудно» —
  // ошибка → подсказка раскрывает ответ → «Дальше».
  const finishRound = async () => {
    for (let step=0; step<60; step++) {
      await new Promise(r=>setTimeout(r,260));
      if (!(await page.$('.task-card'))) return;
      const next = await page.$('#next-btn');
      if (next && !(await page.evaluate(n=>n.hidden, next))) { await next.click(); continue; }
      if (await page.$('.key-btn')) {
        await page.evaluate(() => {
          const b = document.querySelector('.key-btn[data-key="7"]'); if (b) b.click();
          const c = document.querySelector('.check-btn'); if (c && !c.disabled) c.click();
        });
        continue;
      }
      if (await page.$('.pair-card')) {
        await page.evaluate(() => {
          const cards = Array.from(document.querySelectorAll('.pair-card'));
          const groups = {};
          cards.forEach(c => { if (!c.classList.contains('matched')) (groups[c.dataset.key] = groups[c.dataset.key] || []).push(c); });
          Object.values(groups).forEach(g => { if (g.length >= 2) { g[0].click(); g[1].click(); } });
        });
        continue;
      }
      const btn = await page.$('.choice-btn:not(.right), .sign-btn:not(.right)');
      if (btn) { await btn.click(); continue; }
    }
  };

  await goto(base + '?demo=1', phone);
  await page.evaluate(() => {
    const p = window.Schet.ui.getProgress();
    p.xp = 240; p.streakDays = 3; p.totals.rounds = 6; p.stars = 9;
  });
  await page.click('.hero-actions .btn.primary');
  await finishRound();
  await new Promise(r=>setTimeout(r,1100));
  if (await page.$('.result-card')) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await new Promise(r => setTimeout(r, 150));
    await page.screenshot({ path: 'tests/shots/result-mobile.png' });
    console.log('saved result-mobile');
  } else {
    console.log('WARN: result screen not reached');
  }

  // прогресс и награды
  await goto(base + '?demo=1');
  await page.evaluate(() => {
    const p = window.Schet.ui.getProgress();
    p.xp = 520; p.streakDays = 5; p.totals = {rounds:12,tasks:60,correct:47,wrong:13,helped:9,perfect:3,seconds:1500};
    p.skills = { add10: {a:12,c:11,s:12}, sub10: {a:8,c:6,s:9}, tables25: {a:10,c:5,s:10} };
    p.level = 3; p.badges = ['first-round','perfect','streak-3'];
  });
  await page.click('.nav-btn[data-nav="progress"]');
  await new Promise(r=>setTimeout(r,600));
  await page.screenshot({ path: 'tests/shots/progress-desktop.png' });
  await page.setViewport(phone); await new Promise(r=>setTimeout(r,300));
  await page.screenshot({ path: 'tests/shots/progress-mobile.png' });
  await page.setViewport({width:1280,height:900});
  await page.click('.nav-btn[data-nav="badges"]');
  await new Promise(r=>setTimeout(r,500));
  await page.screenshot({ path: 'tests/shots/badges-desktop.png' });
  // «как играть»
  await goto(base + '?demo=1');
  await page.click('.app-footer .link-btn');
  await new Promise(r=>setTimeout(r,500));
  await page.screenshot({ path: 'tests/shots/howto.png' });
  await browser.close();
})().catch(e=>{console.error('ERR',e.message);process.exit(1);});
