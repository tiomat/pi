# Как настраивать и тюнить pi, агентов и промпты

Практический справочник по форку `~/dev/pi`: где что лежит, что реально влияет на
промпт и контекст, и чем проверять изменения. Учитывает доработки форка из
`## [Unreleased]` в `packages/coding-agent/CHANGELOG.md`.

## 1. Куда что кладётся

`<agentDir>` по умолчанию `~/.pi/agent` (переопределяется `PI_CODING_AGENT_DIR`).
Проектные ресурсы читаются из `.pi/` в корне проекта; часть из них требует trust.

| Что | Глобально | В проекте |
|---|---|---|
| Настройки | `<agentDir>/settings.json` | `.pi/settings.json` |
| Инструкции для агента | `<agentDir>/AGENTS.md` | `AGENTS.md` в корне и подкаталогах |
| Замена системного промпта | `<agentDir>/SYSTEM.md` | `.pi/SYSTEM.md` (trust) |
| Дополнение системного промпта | `<agentDir>/APPEND_SYSTEM.md` | `.pi/APPEND_SYSTEM.md` (trust) |
| Скиллы | `<agentDir>/skills/` | `.pi/skills/` (trust), `.agents/skills/` |
| Шаблоны промптов (`/name`) | `<agentDir>/prompts/` | `.pi/prompts/` |
| Расширения | `<agentDir>/extensions/` | `.pi/extensions/` |
| MCP-серверы | `<agentDir>/mcp.json` | `.pi/mcp.json` |
| Модели и провайдеры | `<agentDir>/models.json` | — |
| Ключи и OAuth | `<agentDir>/auth.json` | — |
| Сессии (JSONL) | `<agentDir>/sessions/` | — |

На этой машине `~/.pi/agent/AGENTS.md` может быть симлинком на общий набор правил:
правка такого файла меняет поведение всех harness'ов, которые на него смотрят.

## 2. Как собирается системный промпт

Промпт не хранится файлом-шаблоном: его собирает код
(`packages/coding-agent/src/core/system-prompt.ts`) из секций в фиксированном порядке:

`preamble` (без тега) → `tools` → `rules` → `docs` → `addendum` → `project_context` → `skills` → `cwd`

Плюс именованные секции расширений. В транскрипт пишется первое system-сообщение со всеми
секциями, дальше — только патчи изменившихся секций. Отсюда практические следствия:

- хочешь добавить правило — используй `addendum` (`APPEND_SYSTEM.md`), а не правь preamble;
- хочешь заменить стиль и список инструментов — используй `SYSTEM.md`, но помни, что он
  убирает секции `tools`, `rules` и `docs`;
- `project_context` и `skills` добавляются всегда, даже при `SYSTEM.md`.

Посмотреть текущий промпт: `/prompt`, `/prompt <section>` в TUI или
`pi --print-system-prompt` из CLI.

## 3. Инструкции: AGENTS.md

Иерархия: `<agentDir>/AGENTS.md` → от корня файловой системы до cwd. В каждом каталоге
берётся первый существующий из `AGENTS.override.md` → `AGENTS.md` → `AGENTS.MD` →
`CLAUDE.md` → `CLAUDE.MD`; файлы конкатенируются, ближайший идёт последним. Trust не
требуется, лимита размера нет.

Рабочая дисциплина:

- глобальный файл — 20–40 строк: язык, стиль, секреты, базовые проверки;
- корневой файл проекта — 60–120 строк: что за репозиторий, команды, guardrails,
  definition of done;
- вложенные файлы пакетов — только команды и ловушки конкретного пакета;
- одно правило живёт в одном месте: конфликтующие копии не подкрепляют, а путают;
- `@import` не поддерживается, ссылка не встраивает содержимое;
- `/context` показывает, сколько токенов съедает `project_context`, и предупреждает,
  если файл больше 200 строк или 16 KB (мягкий лимит, обрезки нет).

`AGENTS.override.md` заменяет файлы только в своей директории. Отключить все контекстные
файлы на запуск: `--no-context-files` (`-nc`).

## 4. Замена и дополнение промпта

| Файл | Что делает |
|---|---|
| `APPEND_SYSTEM.md` | Добавляет текст в секцию `addendum`. Безопасный способ добавить правила. |
| `SYSTEM.md` | Заменяет preamble и убирает `tools`, `rules`, `docs`. Оставляет `addendum`, `project_context`, `skills`, `cwd`. |
| `--system-prompt <text>` | То же, что `SYSTEM.md`, на один запуск. |
| `--append-system-prompt <text>` | То же, что `APPEND_SYSTEM.md`, можно повторять. |

Проектный `SYSTEM.md`/`APPEND_SYSTEM.md` требует trust и имеет приоритет над глобальным;
одноимённые файлы не объединяются. Если нужна одна инструкция ко всему промпту — это
`APPEND_SYSTEM.md`; `SYSTEM.md` без секций инструментов легко сломать агента.

## 5. Скиллы

Скилл — директория с `SKILL.md` (frontmatter `name`, `description`, опционально
`disable-model-invocation`) или одиночный `.md`. В промпт всегда попадают только имя,
описание и путь; тело читается моделью по требованию или командой `/skill:<name>`.

Порядок discovery: `~/.pi/agent/skills`, `.pi/skills` после trust, `~/.agents/skills`,
`.agents/skills` в предках до git-корня, затем `settings.skills`, `--skill`, пакеты и
скиллы расширений. Коллизия имён решается «первый победил» с диагностикой.

Как писать:

- `description` — это API: «что + когда», словами пользователя («review a PR»),
  до 1024 символов; по нему модель решает, вызвать скилл или нет;
- имя: `[a-z0-9-]`, до 64 символов;
- тело: императивные шаги, входы/выходы, одна работа на скилл, до ~5k токенов;
  справочники в `references/`, скрипты в `scripts/`;
- опасное или явно вызываемое — `disable-model-invocation: true`, тогда работает
  только `/skill:<name>`;
- держи каталог маленьким: каждый скилл стоит токенов в каждом запросе.

## 6. Агенты и субагенты

В ядре `pi` субагентов нет. На этой машине они приходят из npm-пакета `pi-subagents`
(подключён в `settings.json`):

```json
"packages": ["npm:pi-subagents@0.79.1", "npm:pi-goal-x@0.32.3"],
"subagents": {
  "defaultModel": "opencode-go/deepseek-v4.1-flash",
  "defaultThinking": "medium",
  "agentOverrides": { "super": { "model": "inherit" } }
}
```

- определения агентов установленного пакета лежат в
  `<agentDir>/npm/node_modules/pi-subagents/agents/` (`delegate`, `researcher`,
  `oracle`, `reviewer`, `scout`, `worker`, …);
- `subagents.defaultModel` и `agentOverrides` задают модель по умолчанию и
  исключения; `"inherit"` берёт модель родителя;
- правишь агента — правь markdown-файл агента, а не промпт сессии;
- контракт возврата субагента держи коротким: «≤20 строк: что найдено, file:line,
  что не проверено» — иначе изоляция контекста теряется на большом ответе;
- в репозитории есть учебное example-расширение
  `packages/coding-agent/examples/extensions/subagent/`: оно запускает дочерний
  процесс с `--system-prompt`, `--no-context-files`, `--no-skills` и учитывает
  usage ребёнка через `pi.appendUsage`.

Пакет может меняться вместе с версией; его собственный README в
`<agentDir>/npm/node_modules/pi-subagents/` — источник истины по текущим опциям.

## 7. Настройки контекста и кеша

Всё это — ключи `settings.json` (подробности в `docs/settings.md`):

| Ключ | Дефолт | Зачем менять |
|---|---|---|
| `toolOutput.maxLines` / `maxBytes` | 2000 / 51200 | Ограничить шумные выводы; per-tool через `toolOutput.tools.<name>` |
| `contextClearing.enabled` | `false` | Включать для длинных сессий с большими tool outputs |
| `contextClearing.keepRecentToolResults` | `6` | Сколько свежих результатов не трогать |
| `contextClearing.batchTokens` | `20000` | Порог пакетной очистки; `0` — очищать сразу |
| `contextClearing.minResults` | `1` | Минимум результатов в пакете |
| `compaction.reserveTokens` | `16384` | Запас под промпт и ответ; поднять для 200k/1M, если видна деградация |
| `compaction.keepRecentTokens` | `20000` | Сколько сырых токенов сохранять после компакции |
| `compaction.idle.enabled` / `minTokens` | `false` / `100000` | Компакция на простое в конце окна прогретого кеша |
| `compaction.modelOverrides` | — | Точечные пороги для конкретной модели |
| `cacheWarming` | `"idle"` | `off` для экономии, `idle`/`streaming` для длинных сессий (глобальная настройка) |
| `notices.cacheMisses` | `false` | Показать, когда промах кеша дорого пересчитывает промпт |
| `notices.cacheWarming` | `false` | Показать стоимость прогрева |
| `notices.compactionCosts` | `false` | Показать стоимость компакций и branch summary |
| `showMessageUsage` | `false` | Строка input/output/cache/cost под каждым ответом |

Что инвалидирует prompt-кеш (порядок кеша `tools` → `system` → `messages`): смена
модели, thinking level, fast mode, подключение/отключение MCP-сервера или плагина,
изменение набора или описаний инструментов, правка начала промпта. Меняй это на
границе задачи, а не посреди длинного прогона. `PI_CACHE_RETENTION=long` включает
длинный TTL там, где провайдер поддерживает.

Безопасный профиль (дефолты + наблюдаемость):

```json
{
  "toolOutput": { "maxLines": 2000, "maxBytes": 51200 },
  "contextClearing": { "enabled": false, "keepRecentToolResults": 6, "batchTokens": 20000, "minResults": 1 },
  "compaction": { "enabled": true, "reserveTokens": 16384, "keepRecentTokens": 20000, "idle": { "enabled": false, "minTokens": 100000 } },
  "cacheWarming": "idle",
  "notices": { "cacheMisses": true, "compactionCosts": true },
  "showMessageUsage": true
}
```

Экспериментальный профиль для долгих автономных сессий (только после того, как
посмотрел hit rate):

```json
{
  "toolOutput": { "maxLines": 2000, "maxBytes": 51200, "tools": { "bash": { "maxLines": 1000 } } },
  "contextClearing": { "enabled": true, "keepRecentToolResults": 6, "batchTokens": 20000, "minResults": 1 },
  "compaction": { "enabled": true, "reserveTokens": 32768, "keepRecentTokens": 20000, "idle": { "enabled": true, "minTokens": 100000 } },
  "cacheWarming": "idle",
  "notices": { "cacheMisses": true, "compactionCosts": true },
  "showMessageUsage": true
}
```

## 8. Команды для наблюдения и очистки

| Команда | Что делает |
|---|---|
| `/prompt [section]` | Точный системный промпт или одна секция + активные инструменты |
| `/context` | Расход окна, разбивка по источникам, size warnings |
| `/session` | Информация о текущей сессии: сообщения, токены, стоимость |
| `/drop [index]` | Убрать одно сообщение из будущего контекста (сырая история остаётся) |
| `/clear` | Убрать **всю** историю из контекста без summary; настройки и инструменты остаются |
| `/compact [instructions]` | Сжать контекст с суммаризацией |
| `/new` | Начать новую сессию |
| `/tree` | Перейти к более ранней точке; `context_reset` виден как граница |

Из shell:

```sh
pi sessions list [--all] [--json] [--limit N]
pi sessions stats [session] [--json]   # токены, стоимость, cache hit rate по моделям
pi --print-system-prompt              # resolved-промпт без запуска модели
PI_LOG_REQUESTS=1 pi ...              # точный payload каждого запроса в JSONL
```

`/clear` дешевле `/compact` (нет запроса к модели) и не теряет историю: после него
контекст пуст, а `/tree` может вернуть прежнюю ветку. `/drop` точечный, `/clear` —
полный сброс; `/compact` оставляет summary.

## 9. Модели и окна

- выбор модели: `--model`, `/model`, `defaultProvider`/`defaultModel`;
- thinking: `/thinking`, `defaultThinkingLevel`, `modelThinkingLevels`, `thinkingBudgets`;
- окно контекста берётся из каталога модели (`models.json`/`models-store.json`);
  держи в голове оба профиля — 200k и 1M: пороги компакции настраивай per-model через
  `compaction.modelOverrides`, а не одной константой;
- `enabledModels` ограничивает список для выбора и цикла.

## 10. MCP и инструменты

MCP-серверы: глобально `<agentDir>/mcp.json`, проектно `.pi/mcp.json`; в UI — `/mcp`.
Инструменты MCP умеют progressive disclosure: `tool_search`, exposure `deferred`,
`codemode`. Каждый подключённый сервер добавляет объявления инструментов в промпт и
может инвалидировать кеш при подключении/отключении.

Набор инструментов: `defaultTools` в `settings.json` (`read`, `bash`, `edit`, `write`)
и `+name`/`-name` для изменения унаследованного набора, плюс `--tools` на запуск.
Инструмент с exposure `codemode` или `deferred` вызывается через codemode или
`tool_search`, даже если не объявлен напрямую.

## 11. Чем проверять изменения

- `npm run check` в `~/dev/pi` — типы, линт, схемы; без тестов.
- Тесты конкретного пакета: `cd packages/coding-agent && node ../node_modules/vitest/dist/cli.js --run test/<file>.test.ts`.
- Inspection-набор (детерминированный, без модели):
  `cd packages/evals && npx vitest run --config vitest.evals.config.ts --project host evals/inspection.eval.ts`
  — проверяет `--print-system-prompt`, бюджет always-on промпта и `pi sessions`.
- Полный host-набор: `PI_PROVIDER=opencode-go PI_MODEL=deepseek-v4.1-flash npm run eval:host -w packages/evals`.
- A/B промпта: `npm run ablate -w packages/evals -- --task "..." --expect TEXT --variant base --variant terse=path.md --runs 3 --model opencode-go/deepseek-v4.1-flash`
  — сравнивает pass rate, prompt tokens и cache hit rate.
- В pi-web: `/context` и `/clear` портированы в форк `~/dev/pi-web`; после изменений
  `~/dev/machine/bin/pi-web-install` и `vpa restart pi-web`.

## 12. Подводные камни

- `SYSTEM.md` ≠ полная замена: preamble/tools/rules/docs заменяются, addendum,
  project context, skills и cwd остаются.
- Дублирование правила в двух AGENTS.md не усиливает его, а даёт модели два конфликтующих варианта.
- Ссылка на файл не встраивает его содержимое: `@import` нет.
- `contextClearing` меняет префикс каждый раз, когда срабатывает; поэтому по умолчанию
  пакетная очистка, а не построчная.
- Любая новая функция, меняющая начало промпта, платит промахом кеша на следующем запросе.
- Проектные `.pi/`-ресурсы требуют trust; контекстные `AGENTS.md` — нет.
- Смена `toolOutput`/набора инструментов применяется после `/reload` или рестарта.
- Файлы из `PI_LOG_REQUESTS` содержат чувствительные данные: чисти их после разбора.
