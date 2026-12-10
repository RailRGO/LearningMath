# счёт.

Математика для начальной школы (1–4 класс) в виде короткой игры. Часть семейного
хаба «хаб.»: имя и аватар ребёнка приходят из хаба, прогресс синхронизируется
между устройствами, своего логина нет.

**Живая версия:** пока не задеплоена — см. «Деплой» ниже.

## Что внутри

- Пять заданий в раунде: сложение, вычитание, умножение, деление, доли,
  порядок действий, сравнение и задачи — набор зависит от класса.
- Адаптивная сложность 1–10: пять верных ответов подряд поднимают уровень,
  пять неверных — опускают. Никогда не бывает «слишком легко навсегда»
  и «слишком трудно без выхода».
- Подсказки и объяснения на русском, голосом (Web Speech API) и крупным
  текстом; после второй ошибки подсказка раскрывает ответ — застрять нельзя.
- Прогресс: опыт, звёзды, серия дней, звание, 12 наград, статистика по навыкам.
- Работает в iframe хаба и отдельной ссылкой; на телефоне — крупные кнопки
  и цифровая клавиатура вместо мелкого ввода.

## Стек

Чистый HTML/CSS/JS без сборки и фреймворков. Деплой — Cloudflare Pages,
статика из `public/`. Backend не нужен: прогресс хранит хаб.

```
public/
  index.html            точка входа, конфиг хаба
  styles.css            дизайн «liquid glass» в токенах хаба
  vendor/hub-client.js  официальный SDK хаба
  vendor/hub-tokens.css дизайн-система хаба
  js/content.js         тексты, навыки, награды
  js/engine.js          генераторы заданий, прогресс, XP, адаптивность
  js/bridge.js          связь с хабом (прогресс, демо-режим)
  js/ui.js              экраны и взаимодействие
  js/main.js            загрузка и запуск
  js/audio.js           звуки (WebAudio, без файлов)
  js/speech.js          озвучка заданий
  js/visuals.js         картинки-предметы и конфетти
  assets/fonts/         Nunito + Unbounded (variable, OFL)
  _headers, _redirects  заголовки Cloudflare Pages
functions/[[path]].js   необязательная Pages Function для статики
wrangler.toml           конфиг Pages (output: public)
```

## Локальный запуск

```bash
npm install
npm run dev          # http://127.0.0.1:8123
```

- без параметров — плашка «Открой через хаб»;
- `?demo=1` — игра без хаба, прогресс в localStorage;
- `?hub=https://…&demo=1` — проверить другой адрес хаба.

## Тесты

```bash
npm test
```

- `tests/engine-test.js` — юнит-тесты движка: XP, серии, уровни, награды,
  звёзды, санитайзер прогресса;
- `tests/generators-smoke.js` — 1000 раундов: корректность каждого задания
  (ответ есть среди вариантов, без отрицательных чисел и дублей);
- `tests/e2e.js` — полный сценарий в jsdom: раунд, подсказки, экран
  результата, навигация, сохранение прогресса.

Для скриншотов вёрстки: `node tests/screenshots.js` (нужен Chromium,
см. комментарий в файле).

## Деплой на Cloudflare Pages

Dashboard → Workers & Pages → Create → Pages → Connect to Git:

- Build command: пусто;
- Build output directory: `public`.

Или из терминала:

```bash
npm run deploy       # npx wrangler pages deploy public
```

Адрес приложения потом вписывается в Google-таблицу хаба (лист `apps`, строка
`math`, колонка `url`); режим — `embed` или `link`.

Подробности интеграции — [docs/INTEGRATION.md](docs/INTEGRATION.md),
принципы детской психологии и мотивации — [docs/PSYCHOLOGY.md](docs/PSYCHOLOGY.md).

## Лицензии

Шрифты Nunito и Unbounded — SIL Open Font License 1.1
(`public/assets/licenses/`). Иконка и иллюстрации — SVG/CSS в репозитории.

## Шрифты

В `public/assets/fonts/` лежат только нужные подмножества:

- `nunito-*`, `unbounded-*` — текст и заголовки (OFL-1.1);
- `emoji-subset.woff2` — подмножество Noto Color Emoji (OFL-1.1), 68 символов,
  которые реально используются в заданиях и наградах. Нужно потому, что в
  Linux/Android и части Windows-сборок без явного эмодзи-шрифта 🦊⭐🔥
  отрисовываются пустыми квадратами.

Пересобрать подмножество, если добавились новые эмодзи:

```bash
pip install fonttools brotli lxml
python3 - <<'PY'
from fontTools import subset
from fontTools.ttLib import TTFont
# 1. собрать все эмодзи-символы из public/js/*.js и public/index.html
# 2. subset.populate(unicodes=[...]) и сохранить в public/assets/fonts/emoji-subset.woff2
PY
```
