# Интеграция с семейным хабом «хаб.»

Приложение `счёт.` (appId `math`) — часть семейного хаба
[HubForApps](https://github.com/RailRGO/HubForApps). Здесь — что именно сделано
по чек-листу хаба и как это проверить.

## Чек-лист приёмки хаба

| Пункт хаба | Где реализовано |
| --- | --- |
| `hub-client.js` подключён, `HUB_URL` задан, `appId` = `math` | `public/index.html`, `public/js/bridge.js` |
| Профиль в шапке: `me.emoji`, `me.name`, цвет `me.color` | `public/js/ui.js` → `topbar()` |
| `getProgress()` при старте | `bridge.boot()` → `Bus.load()` |
| `saveProgress()` / `autosave()` / `saveOnExit()` | `bridge.save()`, `bridge.autosave()`, `bridge.saveOnExit()` |
| Ключи блоба: `version`, `xp`, `streakDays`, `lastStudiedAt`, `totalMinutes`, `level` | `engine.defaultProgress()` / `engine.sanitize()` |
| Плашка «Открой через хаб» + `returnToHub()` | `ui.renderGate()` |
| `hub-tokens.css`, Nunito/Unbounded | `public/index.html`, `public/styles.css` |
| Работает в iframe, панель хаба не перекрывает | `_headers` (нет X-Frame-Options), `.app-shell` с отступом сверху |
| Свой вход/пароль не нужен | логина нет вообще, личность приходит из хаба |

## Как хаб открывает приложение

```
хаб → https://<math>.pages.dev/?hub_user=rail&hub_token=<secret>
     (в iframe — тот же src, см. embedHtml() в хабе)
```

SDK `hub-client.js` сам:

- читает `hub_user`/`hub_token`, сохраняет токен в localStorage на 90 дней;
- чистит адресную строку (`history.replaceState`), чтобы токен не оставался в URL;
- при отсутствии параметров пробует `window.HUB_URL`, затем referrer, затем
  сохранённый адрес (LS `hub_url`), затем same-origin.

Поэтому в `index.html` адрес задаётся один раз:

```html
<script>
  window.SCHET_CONFIG = { hubUrl: 'https://hubforapps.rail-77-2014.workers.dev', appId: 'math' };
</script>
```

а `?hub=https://…` позволяет временно указать другой воркер (удобно в превью
Cloudflare Pages), `?demo=1` — открыть без хаба.

## Прогресс

Один блоб ≤ 100 КБ, общие ключи — ровно как в таблице хаба:

```json
{
  "version": 1,
  "xp": 240,
  "streakDays": 3,
  "lastStudiedAt": "2026-12-10T09:00:00.000Z",
  "totalMinutes": 34,
  "level": 3,
  "totals": { "rounds": 12, "tasks": 60, "correct": 47, "wrong": 13, "helped": 9, "perfect": 3, "seconds": 1500 },
  "skills": { "add10": { "a": 12, "c": 11, "s": 12 } },
  "achievements": { "first-round": "2026-12-01T…" },
  "lastRound": { "skillId": "add10", "correct": 4, "tasks": 5, "at": "…" }
}
```

Без личных данных: ни имени, ни ответов на задания, ни записей с микрофона.
`updatedAt` проставляет SDK.

Поведение при конфликте (важно для семьи с несколькими устройствами):

1. при загрузке сравниваются локальное зеркало SDK, блоб из хаба и
   `schet_backup_progress`;
2. выбирается более «полный» прогресс (`richness()`), при равенстве — более
   свежий по `updatedAt`;
3. перед полной заменой локальные данные копируются в `schet_backup_progress`;
4. сохранение: `saveProgress` при переходах, `autosave(…, 1500)` на изменениях,
   `saveOnExit` на `pagehide`/`visibilitychange`.

## Неавторизованный режим

Без токена хаба (`hub.isAuthed === false` и нет `?demo=1`) приложение показывает
стеклянную плашку:

- «Открыть хаб» → `hub.returnToHub()`;
- «Поиграть здесь» → `?demo=1`, прогресс пишется в `schet_demo_progress`
  и никуда не синхронизируется.

Приложение при этом не падает: все модули работают в локальном режиме.

## Деплой на Cloudflare Pages

Цель деплоя — **Pages** (не Workers): статика из `public/`, без backend.

Через Cloudflare Dashboard:

1. Workers & Pages → Create → Pages → Connect to Git → `RailRGO/LearningMath`;
2. Framework preset — None; Build command — пусто; Build output directory — `public`;
3. Save and Deploy → адрес вида `https://learningmath.pages.dev`.

Через CLI:

```bash
npm run deploy        # npx wrangler pages deploy public
```

Через GitHub Actions — `.github/workflows/deploy.yml` (см. файл): нужны секреты
`CLOUDFLARE_API_TOKEN` и `CLOUDFLARE_ACCOUNT_ID`.

`functions/[[path]].js` — необязательная Pages Function, которая отдаёт статику
через binding `ASSETS` (включается раскомментированием блока в `wrangler.toml`).
Для игры она не нужна: хаб — отдельный Worker, прогресс хранится там.

После деплоя адрес приложения надо вписать в Google-таблицу хаба, лист `apps`,
строка `math`, колонка `url`; режим — `embed` (или `link`).

## Заголовки и iframe

`public/_headers` не запрещает встраивание:

```
X-Frame-Options: ALLOWALL
Content-Security-Policy: frame-ancestors https://*.workers.dev https://*.pages.dev https://*.rail-77-2014.workers.dev 'self'
```

Хаб встраивает приложение в `<iframe class="app-frame">` с панелью сверху
(~70 px). Поэтому `.app-shell` начинается с отступа, а верхняя панель
приложения не «липнет» на телефонах и не перекрывает задания.

## Проверка интеграции вручную

1. `npm run dev` → http://127.0.0.1:8123/index.html — должна появиться плашка
   «Открой через хаб».
2. `?demo=1` — игра без хаба, в шапке бейдж «Демо».
3. Из хаба (или с `?hub_user=rail&hub_token=…`) — в шапке аватар и имя,
   в localStorage появится зеркало прогресса.
4. Нажать «Играть», решить раунд — прогресс уходит в хаб (проверить в
   `GET /api/progress/math`).
5. Открыть приложение в iframe шириной 390 px — верхняя панель игры не
   перекрыта, задания и клавиатура помещаются без горизонтальной прокрутки.
