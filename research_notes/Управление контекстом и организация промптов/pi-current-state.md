# Pi (earendil-works/pi): системные промпты, скиллы, субагенты, инструкции и управление контекстом

> Срез рабочего дерева `/Users/vproskurin/dev/pi`, ветка `main`, HEAD `5f4516855`, 2026-12-09. Читалось только, без изменений. Все ссылки ниже — пути от корня репозитория с номерами строк (`path:line`), это первичный источник: код и доки самого репозитория.
>
> Важно для контекста: поверх последнего `upstream/main` (merge `265f5b54b`) в дереве лежат 8 локальных коммитов, которые добавляют как раз механизмы инспекции и экономии контекста: `482457e5e` (`/prompt`, `/context`, `--print-system-prompt`, `pi sessions`, `PI_LOG_REQUESTS`), `7009c1f01` (`toolOutput.*`), `05680d34a` (`contextClearing.*`), `9551fd9fa` (`/drop`), `ea5244848` (уведомления о смене промпта, `showMessageUsage`), `58d24e66e`/`8b413bf7b`/`5f4516855` (inspection-eval и документация к нему). В `CHANGELOG.md` они все ещё в `## [Unreleased]` (`packages/coding-agent/CHANGELOG.md:3-18`), то есть это не выпущенное состояние, а текущее содержимое дерева.

## Сборка и рендеринг системного промпта

### Takeaway
Системный промпт не хранится файлом-шаблоном: он собирается кодом в `packages/coding-agent/src/core/system-prompt.ts` из preamble, списка инструментов, правил, docs-секции, addendum, project context (AGENTS.md), skills и cwd. Каждая секция — самостоятельный кусок текста; `preamble` не оборачивается в тег, остальные оборачиваются в `<имя>…</имя>`. В транскрипт пишется первое system-сообщение со всеми секциями (при первом запросе), а дальнейшие изменения — это патчи секций по имени; объявления инструментов (`toolsAdded`/`toolsRemoved`) живут в тех же system-сообщениях. Полная замена промпта возможна через `forceSystemPrompt`, но она проецируется только на запрос и стоит потери prompt-кеша.

### Cited Findings

**Где и как собирается**
- Публичные входы: `buildSystemPromptSections()` (упорядоченные секции), `buildSystemPromptState()` (либо `forceSystemPrompt` как `content`, либо секции), `buildSystemPrompt()` (рендер в текст) — `packages/coding-agent/src/core/system-prompt.ts:128-192`, `:198-209`.
- Опции сборки: `customPrompt` (заменяет «префикс»), `forceSystemPrompt` (точная полная замена), `selectedTools`, `hiddenTools`, `toolSnippets`, `toolGuidelines`, `promptGuidelines`, `appendSystemPrompt`, `sections` (кастомные XML-секции), `cwd`, `contextFiles`, `skills` — `packages/coding-agent/src/core/system-prompt.ts:9-37`. Нормализация копирует коллекции и дефолтит `selectedTools` в `["read","bash","edit","write"]` — `:60-77`.
- Preamble по умолчанию: строка «You are a coding assistant running inside pi, a coding agent harness. Help users inspect files, run commands, and modify code.» — `packages/coding-agent/src/core/system-prompt.ts:155-156`.
- Секция `tools` — только однострочные `promptSnippet` выбранных и не скрытых инструментов, формат `- name: snippet`; если таких нет — `(none)`, в конце всегда «Additional tools may be available.» — `packages/coding-agent/src/core/system-prompt.ts:157-160`.
- Секция `rules` строится из: (1) shell-правила, если выбран bash/powershell и не выбраны grep/find/ls; (2) `toolGuidelines` для выбранных (не hidden) инструментов; (3) `promptGuidelines`; (4) всегда «Be concise in your responses» и «Show file paths clearly when working with files»; дубликаты строк убираются — `packages/coding-agent/src/core/system-prompt.ts:88-125`.
- Секция `docs` (только при дефолтном preamble) перечисляет абсолютные пути к README, docs и examples пакета (`getReadmePath()/getDocsPath()/getExamplesPath()` — `packages/coding-agent/src/config.ts:469-481`), требует резолвить `docs/...` и `examples/...` от этих баз, а не от cwd, и перечисляет темы (extensions, themes, skills, prompt templates, TUI, keybindings, SDK, providers, models, packages, env, MCP, codemode) — `packages/coding-agent/src/core/system-prompt.ts:162-168`.
- Порядок секций в объекте: `preamble` → `tools` → `rules` → `docs` (только в дефолтном режиме) → `addendum` (если есть) → `project_context` (если есть context files) → `skills` (если есть) → `cwd` → кастомные секции в порядке вставки — `packages/coding-agent/src/core/system-prompt.ts:150-185`.
- Обёртка тегами: `preamble` остаётся как есть, всё остальное превращается в `<name>\ncontent\n</name>`; имена секций валидируются regex `^[a-z][a-z0-9_-]*$`, имя `preamble` зарезервировано — `packages/coding-agent/src/core/system-prompt.ts:58`, `:144-148`, `:187-191`.

**`customPrompt` (SYSTEM.md / --system-prompt) — это не полная замена**
- При `customPrompt` ставятся только `preamble = customPrompt`; секции `tools`, `rules`, `docs` не создаются вовсе, но `addendum`, `project_context`, `skills`, `cwd` и кастомные секции добавляются как обычно — `packages/coding-agent/src/core/system-prompt.ts:152-169`, `:171-185`. Тест фиксирует, что кастомный промпт начинается `You are Exact.\n\n<cwd>` — `packages/coding-agent/test/system-prompt.test.ts:43-56`.
- Документация формулирует это как «Replaces Pi's default system prompt» — `packages/coding-agent/docs/configuration.md:19,32`; по коду корректнее «заменяет дефолтный префикс (preamble+tools+rules+docs), оставляя служебные секции». Это расхождение важно при планировании изменений.

**Addendum и AGENTS.md**
- `appendSystemPrompt` кладётся в секцию `addendum` — `packages/coding-agent/src/core/system-prompt.ts:171`. В рантайме берётся либо `--append-system-prompt` (может быть несколько, join через `\n\n`), либо найденный `APPEND_SYSTEM.md`; CLI-источник подавляет файл, проектный файл (при trust) подавляет глобальный, файлы не склеиваются — `packages/coding-agent/src/core/resource-loader.ts:703-716`, `:1267-1279`; join — `packages/coding-agent/src/core/agent-session.ts:1899-1901`.
- Context files рендерятся одной секцией `project_context`: вступление «Project-specific instructions and guidelines:» и на каждый файл `<project_instructions path="…">\n…\n</project_instructions>` — `packages/coding-agent/src/core/system-prompt.ts:79-86`. Это system-промпт, а не отдельные user-сообщения (в отличие от Codex CLI, см. соседние заметки).
- `cwd` — всегда отдельная секция `<cwd>` с нормализованными слешами — `packages/coding-agent/src/core/system-prompt.ts:182`.

**Skills в промпте**
- Секция `skills` добавляется только если выбран `read` или `bash` (или скрыт, но достижим через другой инструмент — тогда «indirect»), и если есть видимые скиллы; текст — `formatSkillsForPrompt()` — `packages/coding-agent/src/core/system-prompt.ts:173-181`.
- В промпт попадают только `name`, `description`, `location` (путь к SKILL.md) в `<available_skills>`; скиллы с `disable-model-invocation: true` исключены — `packages/coding-agent/src/core/skills.ts:364-394`, `:365`.

**Объявления инструментов (tool declarations)**
- Список `<tools>` — это человекочитаемые сниппеты; настоящие схемы инструментов (`Tool[]`) едут отдельно в `SystemMessage.toolsAdded`. Ведущее system-сообщение создаётся `createInitialSystemMessage(systemPrompt, tools)` и хранит `content` + `toolsAdded` — `packages/ai/src/utils/transcript.ts:10-24`.
- В AgentSession стартовое состояние агента — пустой system prompt и пустые tools (`packages/coding-agent/src/core/sdk.ts:418-425`); на первом запросе `_prepareRun` вызывает `_preparePromptAndToolLoadout()` и добавляет system-патч секций, а agent-loop перед запросом вычисляет дельту инструментов и добавляет/заменяет `toolsAdded`/`toolsRemoved` — `packages/coding-agent/src/core/agent-session.ts:2103-2153`, `:1928-1940`; `packages/agent/src/agent-loop.ts:336-372`.
- Активные инструменты — это `agent.state.tools` (исполняемый набор); agent-loop объявляет их модели через `toolsAdded` в системных сообщениях, а провайдер получает список инструментов из объявлений транскрипта (`resolveTranscriptTools`, `packages/ai/src/utils/transcript.ts:252-263`); инструменты с `exposure: "hidden"` не активируются, `codemode`/`deferred` не декларируются, но callable из других инструментов — `packages/coding-agent/src/core/agent-session.ts:1662-1664`, `:1739-1751`, `:1763-1810`.
- `prepareLoadout` может менять описания и скрывать объявления из запросов; промпт исключает скрытые из `<tools>` и правил — `packages/coding-agent/src/core/agent-session.ts:1784-1807`, `:1932-1934`; `packages/coding-agent/src/core/extensions/types.ts:592-665`. Тест на hidden tools — `packages/coding-agent/test/system-prompt.test.ts:218-241`.
- Сниппеты и guidelines — часть определения инструмента (`promptSnippet`, `promptGuidelines`), например read: snippet «Read file contents», guideline «Use read to examine files instead of cat or sed.» — `packages/coding-agent/src/core/tools/read.ts:22-25`, `:257-265`. Тест сверяет определение с contribution — `packages/coding-agent/test/tool-system-prompt-contributions.test.ts:25-35`.

**Рендеринг у провайдера**
- Текст ведущего system-сообщения — `getSystemMessageText()`: `content` + значения всех секций через `\n\n`, `null`-секции пропускаются — `packages/ai/src/utils/text.ts:14-21`.
- Провайдерам, принимающим system-сообщения посреди диалога, патчи рендерятся `renderSystemMessageUpdate()` как «Updated system prompt section "name": …» / «Removed system prompt section "name".» — `packages/ai/src/utils/text.ts:23-40`; иначе транскрипт сворачивается в одно ведущее сообщение (`collapseSystemMessages`/`resolveTranscript`) — `packages/ai/src/utils/transcript.ts:105-119`. Конвертация Anthropic — `packages/ai/src/api/anthropic-messages.ts:1528-1545`; OpenAI-compatible — `packages/ai/src/api/openai-completions.ts:1189`.
- Патч секций вычисляется диффом «что у модели сейчас (replay из транскрипта)» vs «что должно быть»; возвращается только изменённое, удалённые — `null` — `packages/coding-agent/src/core/system-prompt.ts:216-228`, `packages/coding-agent/src/core/agent-session.ts:1935-1939`.
- Полная замена (`forceSystemPrompt`, из `before_agent_start` return `systemPrompt`) не пишется в транскрипт как текст: в транскрипте остаются структурные секции, а на запрос проецируется одно ведущее сообщение с forced-текстом — `packages/coding-agent/src/core/system-prompt.ts:194-204`, `packages/coding-agent/src/core/agent-session.ts:1942-1991`, `packages/coding-agent/src/core/extensions/runner.ts:1456-1478`; документация — `packages/coding-agent/docs/extensions.md:657`.
- Эффективный промпт доступен как `session.systemPrompt` (read-only, включает ещё не отправленные изменения) — `packages/coding-agent/src/core/agent-session.ts:1648-1651`, `packages/coding-agent/docs/sdk.md:32`. Инспекция: `/prompt [section]` в интерактиве (`packages/coding-agent/src/modes/interactive/interactive-mode.ts:7194-7233`), `--print-system-prompt` (`packages/coding-agent/src/main.ts:996-1001`), `ctx.getSystemPrompt()`/`ctx.getSystemPromptOptions()` для расширений (`packages/coding-agent/docs/extensions.md:1310-1340`).
- При смене промпта в середине сессии интерактив печатает тусклое уведомление «System prompt updated: rules, skills; tools +bash -write» (имена секций и инструментов, без текста) — `packages/coding-agent/src/core/prompt-change-notice.ts:13-34`, `packages/coding-agent/src/modes/interactive/interactive-mode.ts:4314-4327`, `packages/coding-agent/docs/usage.md:9`.

### Inferences
- Секции — главный стабильный контракт расширения: расширения и плагины должны менять `sections`/`promptGuidelines`/`selectedTools`, а не переписывать промпт целиком; так сохраняется prompt-кеш и патчи адресны. Это же подтверждает документация (`docs/extensions.md:657`).
- Поскольку `customPrompt` выключает секции `tools`/`rules`/`docs`, установка `SYSTEM.md` в проекте незаметно убирает из промпта список инструментов и правила. Для плана «сделать промпт настраиваемым» это ключевая развилка: либо оставить текущую семантику, либо ввести отдельный флаг «сохранять служебные секции».
- Текст промпта зашит в код и покрыт точечными тестами; это не «файл, который правит пользователь». Любая правка формулировок = правка `system-prompt.ts` + `system-prompt.test.ts` +, возможно, evals-маркеров (см. последний раздел).

### Gaps
- Нет механизма версионирования/шаблонизации секций промпта (кроме `SYSTEM.md`/`APPEND_SYSTEM.md` и `sections` расширений); не найдено ни конфиг-ключей, ни CLI для «добавить секцию X» без расширения.
- Не проверялось, как именно провайдеры без `supportsMidConvoSystemMessages` реконструируют ведущее сообщение при наличии нескольких патчей (это делает `collapseSystemMessages`; отдельного теста на все API не искал).

## Скиллы: обнаружение и конфигурация

### Takeaway
Скилл — директория с `SKILL.md` (frontmatter `name`, `description`, опционально `disable-model-invocation`) или одиночный `.md`; в промпт попадают только имя/описание/путь, тело читается моделью по требованию или подставляется командой `/skill:name`. Источники: `~/.pi/agent/skills`, `.pi/skills` (после trust), `~/.agents/skills` и `.agents/skills` в предках до git-корня, `settings.skills`, `--skill`, пакеты и `resources_discover` расширений. Коллизии имён решаются «первый победил» с диагностикой.

### Cited Findings
- Модель скилла: `Skill { name, description, filePath, baseDir, sourceInfo, disableModelInvocation }` — `packages/coding-agent/src/core/skills.ts:74-81`; frontmatter — `:67-72`.
- Discovery-правила: директория с `SKILL.md` считается корнем скилла и дальше не рекурсируется; иначе грузятся прямые `.md` дети корня и рекурсивно ищутся `SKILL.md`; `.gitignore`/`.ignore`/`.fdignore` учитываются, `node_modules` и dot-dirs пропускаются — `packages/coding-agent/src/core/skills.ts:160-171`, `:191-275`.
- Валидация: имя ≤64 символов, `[a-z0-9-]`, без ведущих/хвостовых/двойных дефисов; description обязателен и ≤1024; невалидные поля дают warning, но скилл может загрузиться; без description — не грузится — `packages/coding-agent/src/core/skills.ts:92-127`, `:304-332`; доки — `packages/coding-agent/docs/skills.md:81-85`.
- Дефолтные директории в `loadSkills()`: `<agentDir>/skills` (user) и `<cwd>/.pi/skills` (project), затем явные `skillPaths`; одинаковые реальные пути (симлинки) дедуплицируются; при коллизии имён побеждает первый, второй уходит в collision-диагностику — `packages/coding-agent/src/core/skills.ts:405-511`, `:432-460`.
- `DefaultResourceLoader` вызывает `loadSkills({ includeDefaults: false })` и передаёт собранные пути из package-manager — `packages/coding-agent/src/core/resource-loader.ts:888-909`; `includeDefaults` в самом loader не используется (дефолты собирает package-manager).
- Авто-обнаружение package-manager: project `.pi/skills` только при trust; project `.agents/skills` — в текущей и родительских директориях до git-корня (не выше), user `~/.agents/skills`; user `<agentDir>/skills` — всегда; precedence: project settings > project auto > user settings > user auto > package — `packages/coding-agent/src/core/package-manager.ts:252-267`, `:534-558`, `:2695-2810`.
- Конфигурация: `skills: string[]` в settings (глобальные/проектные), `--skill <path>`, `--no-skills` (явные `--skill` всё равно грузятся), `enableSkillCommands` (регистрировать ли `/skill:name`) — `packages/coding-agent/docs/settings.md:180-185`, `packages/coding-agent/docs/cli.md:221-227`; пути из настроек резолвятся от agent dir / `.pi` и поддерживают `!`, `+`, `-` паттерны — `docs/settings.md:174-187`.
- Пакеты: `pi`-манифест может перечислять `skills`/`prompts`/`extensions`/`themes`; без манифеста — автодискавери по директориям — `packages/coding-agent/docs/packages.md:53-70`.
- Расширения могут добавлять пути скиллов через событие `resources_discover`; `extendResources()` обновляет загруженные скиллы и пересобирает промпт — `packages/coding-agent/src/core/extensions/runner.ts:1493-1535`, `packages/coding-agent/src/core/resource-loader.ts:501-539`, `packages/coding-agent/src/core/agent-session.ts:3595-3620`.
- Использование: `/skill:name args` читает файл, срезает frontmatter, оборачивает в `<skill name="…" location="…">References are relative to <baseDir>. …</skill>` и добавляет args как текст запроса; неизвестный скилл проходит как есть — `packages/coding-agent/src/core/agent-session.ts:2428-2462`. Слэш-команды скиллов появляются в списке команд — `:3684-3691`.
- Проектные скиллы требуют project trust (`.pi/skills`, `.agents/skills`), иначе не грузятся; контекстные файлы при этом грузятся всегда — `packages/coding-agent/docs/security.md:36-57`.

### Inferences
- Скиллы — самый дешёвый способ добавить предметные инструкции без роста базового промпта: в контексте всегда только ~одна строка на скилл (name+description+path), тело — по требованию. Это же причина, по которой «скилл-каталог» может масштабироваться до десятков скиллов.
- Так как скиллы попадают в system-промпт, их список участвует в prompt-кеше; добавление/удаление скилла в середине сессии даёт патч секции `skills` и уведомление, но не полную инвалидацию префикса у провайдеров с mid-convo system messages.
- Для собственной системы «навыков» в pi уже есть почти всё: discovery, валидация, дедуп, source-info, пакеты, расширения. Не хватает только формального API для «загрузить скилл в контекст по имени» кроме чтения файла/`/skill:`.

### Gaps
- Нет отдельного механизма «скилл всегда включён» (кроме `disable-model-invocation: false` и чтения модели); принудительная загрузка — только `/skill:name` или ручное чтение.
- Не нашёл тестов на `.agents/skills`-иерархию в `skills.test.ts` (там только `loadSkillsFromDir`/`loadSkills`); поведение покрывается косвенно package-manager-тестами, которых я не читал построчно.

## Субагенты: что есть в ядре и как их делают расширением

### Takeaway
В ядре pi нет первоклассной сущности «субагент»: нет resource-type `agents`, нет страницы документации и нет встроенного инструмента делегирования. Де-факто контракт задаёт example-расширение `examples/extensions/subagent/`: markdown-файлы агентов с frontmatter (`name`, `description`, `tools`, `model`) в `~/.pi/agent/agents` и ближайшем `.pi/agents`, которые расширение запускает как отдельный процесс `pi --mode json -p --no-session` с изолированным контекстом. Альтернатива — SDK/`createAgentSession` в процессе.

### Cited Findings
- Resource types ядра: только `extensions`, `skills`, `prompts`, `themes` — `packages/coding-agent/src/core/package-manager.ts:283-285`; `ResourceLoader` не имеет `getAgents` — `packages/coding-agent/src/core/resource-loader.ts:183-195`; в навигации docs нет страницы subagents — `packages/coding-agent/docs/docs.json` (`grep -ci subagent` → 0), а `rg -i "sub-?agent" packages/coding-agent/docs/*.md` даёт только упоминания в `extensions.md:1703,3375` и `environment-variables.md:87`, без отдельной страницы.
- Example-расширение: `packages/coding-agent/examples/extensions/subagent/README.md:1-30` (структура: `index.ts`, `agents.ts`, `agents/*.md`, `prompts/*.md`); установка — симлинки в `~/.pi/agent/extensions/subagent`, `~/.pi/agent/agents`, `~/.pi/agent/prompts` — `:32-53`.
- Формат агента: YAML frontmatter `name`, `description`, `tools` (строка через запятую или массив), `model`; тело — system prompt агента — `packages/coding-agent/examples/extensions/subagent/agents.ts:34-60`, `:88-102`; пример — `agents/scout.md:1-6`.
- Discovery: `~/.pi/agent/agents/*.md` (user) и ближайший вверх `.pi/agents` (project); `agentScope: "user" | "project" | "both"`, дефолт `"user"`; при `"both"` проектный агент перекрывает пользовательского по имени — `agents.ts:116-147`, `index.ts:629-636`; README — `:142-146`.
- Безопасность: проектные агенты — это repo-controlled промпты; по умолчанию не грузятся; при `agentScope: project|both` интерактивно спрашивают подтверждение, если сессия не trusted или агент из чужого cwd; `confirmProjectAgents: false` отключает — `README.md:55-65`, `index.ts:665-680`.
- Запуск: аргументы `["--mode","json","-p","--no-session"]` + `--model` (если задан) + `--thinking` (если модель наследуется) + `--tools`; тело агента пишется во временный файл и передаётся `--append-system-prompt` (то есть дефолтный промпт pi сохраняется, промпт агента — addendum); задача — последний аргумент; вывод читается как JSONL `message_end` — `packages/coding-agent/examples/extensions/subagent/index.ts:389-430`, `:470-520`.
- Режимы: single `{agent, task}`, parallel `{tasks}` (max 8, concurrency 4), chain `{chain}` с `{previous}`; вывод каждого — свой бюджет 50 KB/2000 строк; usage ребёнка показывается в details, но не входит в totals родителя (для этого есть `pi.appendUsage`) — `README.md:91-117`, `:173-180`; `pi.appendUsage` — `packages/coding-agent/docs/extensions.md:1703-1710`.
- SDK-путь: `createAgentSession()` позволяет создать сессию в процессе с собственными `cwd`, `agentDir`, `resourceLoader`, tools и моделью — `packages/coding-agent/src/core/sdk.ts:99-210`, `docs/sdk.md:30-56`; in-process субагенты упоминаются в контексте лимита codemode-воркеров — `docs/environment-variables.md:87`.
- В таблице примеров расширений subagent числится как «Spawn sub-agents» с `registerTool`/`exec` — `packages/coding-agent/docs/extensions.md:3375`.

### Inferences
- «Субагент» в pi — это паттерн, а не примитив: отдельный процесс даёт настоящую изоляцию контекста и падение/аборт не рушит родителя; SDK-сессия даёт скорость и общий runtime, но требует ручного контроля за ресурсами.
- Поскольку дочерний процесс получает `--append-system-prompt`, а не `--system-prompt`, он видит и полный дефолтный промпт pi (включая docs/skills своего cwd), и промпт агента. Для «чистого» субагента следовало бы использовать `--system-prompt` или `--no-context-files`/`--no-skills`.
- Отсутствие core-сущности означает, что для плана «сделать субагентов первоклассными» придётся добавить: resource type, discovery, trust-политику, поле в промпте/командах, тесты — и только потом UI. Сейчас всё это живёт в example и не покрыто core-тестами, кроме `test/subagent-extension.test.ts`.

### Gaps
- Нет официальной документации на субагентов (только README примера); нет описания, как их конфигурировать через `settings.json`.
- Не проверял, публикуется ли example-расширение в npm-пакете (в `files` пакета входят `examples`, так что технически да — `packages/coding-agent/package.json:23-30`), но версионирования/поддержки у него нет.
- Нет данных о лимитах одновременных процессов, кроме констант примера (8 задач/4 конкурентных) — `README.md:96`, `:180`.

## Управление контекстом: компакция, очистка, лимиты, /drop, персистентность, логи, кеш

### Takeaway
Контекст в pi — это проекция активной ветки сессии; старые данные не удаляются, а заменяются записями `context_edit` и `compaction`. Компакция автоматическая по порогу `contextTokens > contextWindow - reserveTokens` (16k reserve, 20k keep) или ручная `/compact`; она пишет структурированную сводку и чекпоинт системного промпта. Дополнительно: opt-in очистка старых tool results, `/drop` одного сообщения, лимиты вывода инструментов (2000 строк/50 KB), JSONL-персистентность, `PI_LOG_REQUESTS` и провайдерский prompt-кеш с «прогревом».

### Cited Findings

**Компакция**
- Порог: `contextTokens > contextWindow - reserveTokens`, отключается `compaction.enabled` — `packages/coding-agent/src/core/compaction/compaction.ts:267-270`; дефолты `enabled: true`, `reserveTokens: 16384`, `keepRecentTokens: 20000` — `packages/coding-agent/src/core/settings-defaults.ts:9-17`, `docs/settings.md:85-94`.
- Триггеры: перед новым промптом (`_prepareRun` → `_checkCompaction`), между ассистентскими ответами (`prepareNextTurn` → `_compactBeforeNextAssistantResponse`), после завершения run (overflow/length recovery) и вручную `/compact`; idle-компакция — по окончании часового окна прогрева кеша — `packages/coding-agent/src/core/agent-session.ts:2103-2109`, `:875-885`, `:3239-3370`, `docs/compaction.md:37-51`, `docs/settings.md:92-102`.
- Алгоритм: найти cut point, накопив `keepRecentTokens` с конца; собрать сообщения от предыдущей границы; сгенерировать сводку (при наличии предыдущей — обновить её); записать `CompactionEntry` с `firstKeptEntryId`; пересобрать контекст как summary + сообщения с `firstKeptEntryId` — `packages/coding-agent/src/core/compaction/compaction.ts:861-925`, `docs/compaction.md:53-93`.
- Формат сводки: Goal / Constraints & Preferences / Progress (Done/In Progress/Blocked) / Key Decisions / Next Steps / Critical Context; при повторной компакции — update-инструкции с сохранением предыдущей информации — `packages/coding-agent/src/core/compaction/compaction.ts:509-583`; system-промпт суммаризатора — `packages/coding-agent/src/core/compaction/utils.ts:162-164`.
- Сериализация: `[User]`, `[Assistant]`, `[Assistant tool calls]`, `[Tool result]`; tool results обрезаются до 2000 символов; thinking-блоки опускаются — `packages/coding-agent/src/core/compaction/utils.ts:121-156`, `docs/compaction.md:286-301`.
- Сводки не пишут prompt-кеш: `completeSummarization` ставит `cacheRetention: "none"` и новый routing id — `packages/coding-agent/src/core/compaction/compaction.ts:626-633`; документация — `docs/compaction.md:23`.
- Cut points: user/assistant/bashExecution/custom, никогда tool result; split user-message span при превышении `keepRecentTokens` — `docs/compaction.md:110-148`, `packages/coding-agent/src/core/compaction/compaction.ts:861-925`.
- `CompactionEntry` хранит `summary`, `firstKeptEntryId`, `tokensBefore`, `usage`, `details`, `fromHook` и `systemMessage` — чекпоинт текущего промпта/инструментов, который становится ведущим system-сообщением компактированного контекста — `packages/coding-agent/src/core/session-manager.ts:1300-1324`, `docs/session-format.md:125-137`.
- Branch summarization: при `/tree` можно суммировать покидаемую ветку; `BranchSummaryEntry` с `fromId`, usage, details — `packages/coding-agent/src/core/compaction/branch-summarization.ts:115-360` (collect/prepare/generate), `docs/compaction.md:179-242`; настройки `branchSummary.reserveTokens`/`skipPrompt` — `settings-defaults.ts:22-25`.
- Расширения: `session_before_compact` (отменить/дать свою сводку), `session_compact_failed`, `session_before_tree`; preparation отдаёт `settings`, `fileOps`, `tokensBefore`, `firstKeptEntryId` — `packages/coding-agent/docs/compaction.md:307-425`.
- Per-model overrides: `compaction.modelOverrides` по `provider/modelId`, независимый fallback `reserveTokens`/`keepRecentTokens`, `enabled` только глобально — `packages/coding-agent/docs/compaction.md:449-471`, `packages/coding-agent/src/core/settings-manager.ts:920-935`.

**Очистка старых tool results (opt-in)**
- `contextClearing.enabled` (default false) и `keepRecentToolResults` (default 6) — `packages/coding-agent/src/core/settings-defaults.ts:18-21`, `docs/settings.md:82-83`.
- Запускается перед каждым запросом: в `prepareRequest` и перед следующим ассистентским ответом; отбирает результаты старше newest N, пропускает уже отредактированные и те, чьё удаление оставило бы tool call без ответа; пишет `context_edit` с `replacement: null` — `packages/coding-agent/src/core/agent-session.ts:875-893`, `:1052-1068`; алгоритм — `packages/coding-agent/src/core/context-clearing.ts:15-63`.
- Очищаются только tool results; user/assistant/system/custom остаются; проекция и сессия сохраняют исходные записи; `pi sessions stats` считает это `contextEdits` — `docs/settings.md:106`, `docs/compaction.md:25-31`.

**`/drop`**
- `/drop` перечисляет последние 20 model-visible сообщений (system исключены) с оценкой токенов и превью; `/drop <index>` пишет `context_edit` для одного сообщения; индекс 1-based, окно 20 — `packages/coding-agent/src/core/context-drop.ts:10-82`, `docs/sessions.md:60`, `docs/slash-commands.md:29`.
- `AgentSession.omitMessageFromContext()` проверяет, что сообщение — user/assistant/toolResult/custom_message, имеет source entry на активной ветке, и что последний edit ещё не `null`; пишет edit и обновляет проекцию — `packages/coding-agent/src/core/agent-session.ts:1570-1600`.
- Тот же механизм используется для recovery-пропуска неудачной попытки (`_omitRecoveryAttempt`) — `packages/coding-agent/src/core/agent-session.ts:1370-1395`.

**Лимиты вывода инструментов**
- Дефолты: 2000 строк / 50 KB — `packages/coding-agent/src/core/tools/truncate.ts:11-12`; `toolOutput.maxLines`, `toolOutput.maxBytes`, `toolOutput.tools.<name>` (read, bash, powershell, edit, write, grep, find, ls) — `docs/settings.md:48-52`, схема — `packages/coding-agent/src/core/settings-schema.ts:268-300`, резолвинг — `packages/coding-agent/src/core/settings-manager.ts:1423-1453`.
- Применение: `read` обрезает голову (`truncateHead`) и подсказывает offset/limit (`packages/coding-agent/src/core/tools/read.ts:140-148`, `:254-265`); `bash` обрезает хвост, сохраняет полный вывод в temp-файл и сообщает об этом в описании инструмента (`packages/coding-agent/src/core/tools/bash.ts:294-312`); `grep`/`find`/`ls` получают только `maxBytes` (`packages/coding-agent/src/core/agent-session.ts:3936-3943`).
- Лимиты запекаются в определения инструментов при сборке runtime (`_buildRuntime`), то есть меняются после `/reload`/рестарта — `packages/coding-agent/src/core/agent-session.ts:3922-3943`.

**Персистентность и проекция**
- Сессии — JSONL-дерево; каждый entry имеет `id`/`parentId`; активная ветка даёт историю — `packages/coding-agent/docs/session-format.md:3-21`, `docs/how-pi-works.md:25-31`.
- `buildContextEntries()` собирает путь от листа к корню, учитывая последнюю компакцию; `buildSessionProjection()` применяет последний `context_edit` на цель; `buildSessionContext()` конвертирует в сообщения (compaction → system checkpoint + compactionSummary, branch_summary → branchSummary, context_edit → ничего) — `packages/coding-agent/src/core/session-manager.ts:476-577`, `docs/session-format.md:231-248`.
- Файл сессии по умолчанию `~/.pi/agent/sessions/--<path>--/<timestamp>_<id>.jsonl`; `--no-session` — эфемерная; `sessionDir`/`PI_CODING_AGENT_SESSION_DIR`/`--session-dir` меняют место — `docs/session-format.md:9-14`, `docs/sessions.md:66-72`.
- `CompactionEntry.systemMessage` фиксирует промпт/инструменты на границе; при пересборке system-сообщения из сохранённого диапазона отбрасываются в пользу чекпоинта — `docs/session-format.md:134`, `packages/coding-agent/src/core/session-manager.ts:1306-1319`.

**Логирование запросов**
- `PI_LOG_REQUESTS=1|true` → `<agentDir>/requests/<session-id>.jsonl`; иное значение — директория; `0`/`false`/пусто — выключено; файл — по одному JSON на запрос, session id делается path-safe — `packages/coding-agent/src/core/request-log.ts:19-44`, `docs/environment-variables.md:89`.
- Логирование встроено в `transformProviderPayload` (onPayload): сначала пишется точный payload, затем вызывается `before_provider_request` расширений; ошибка записи не ломает запрос — `packages/coding-agent/src/core/sdk.ts:377-392`, `packages/coding-agent/src/core/request-log.ts:38-43`.

**Prompt caching**
- Кеш — провайдерский, через `cache_control` на стабильных точках: Anthropic ставит его на последнее user/system-сообщение (`packages/ai/src/api/anthropic-messages.ts:1682-1709`); OpenAI-compatible — только при `compat.cacheControlFormat: "anthropic"`, тогда на system/developer, последний инструмент и последнее сообщение беседы (`packages/ai/src/api/openai-completions.ts:1004-1050`).
- `PI_CACHE_RETENTION=long` включает длинный TTL там, где провайдер поддерживает (`packages/ai/src/api/anthropic-messages.ts:81-106`, `openai-completions.ts:205-215`); `promptCache.short/long` в моделях задаёт время жизни для прогрева (`packages/coding-agent/docs/models.md:106`, `docs/models-configuration.md:52`).
- Прогрев кеша: режимы `off`/`streaming`/`idle` (default `idle`), global-only; `CacheWarmer` стартует на каждый реальный запрос и решает по экономике: минимум $0.05 ожидаемой выгоды, idle-вероятность продолжения 0.15, refresh на 90% TTL — `packages/coding-agent/src/core/settings-defaults.ts:74`, `packages/coding-agent/src/core/settings-manager.ts:1011-1018`, `packages/coding-agent/src/core/sdk.ts:337-345`, `:425-436`, `packages/ai/src/cache-warming.ts:40-111`, `docs/settings.md:24-26`.
- Idle-компакция привязана к окну прогрева: сессия с ≥ `compaction.idle.minTokens` (100k) держит кеш до часа и может компактить в конце окна — `docs/settings.md:92-102`, `docs/compaction.md:45`.
- Патчи system-промпта посреди диалога сохраняют кешированный префикс у моделей, принимающих mid-convo system messages; у остальных промпт сворачивается в ведущее сообщение и это cache miss — `packages/coding-agent/docs/extensions.md:657`, `packages/ai/src/utils/transcript.ts:112-119`.
- `forceSystemPrompt` и полная замена текста — гарантированный cache miss при изменении — `packages/coding-agent/docs/extensions.md:657`.

**Инспекция**
- `/context` показывает разбивку: system prompt по секциям, tool declarations, сообщения по ролям, tool results по инструментам, крупнейшие сообщения; `/prompt [section]` — текст промпта или секции; `--print-system-prompt` печатает промпт и выходит; `pi sessions list|stats` читает JSONL и считает токены/стоимость/tool calls/компакции/context edits — `packages/coding-agent/src/core/context-breakdown.ts:1-103`, `packages/coding-agent/src/modes/interactive/interactive-mode.ts:7194-7330`, `packages/coding-agent/src/main.ts:996-1001`, `packages/coding-agent/src/cli/sessions-command.ts:63-150`, `docs/cli.md:252-253`.

### Inferences
- Механизмы образуют слоистое «давление на контекст»: сначала дешёвое (лимиты вывода, очистка старых результатов, `/drop`), затем дорогое (компакция с LLM-сводкой). По коду порядок такой: `_clearOldToolResults()` → порог компакции → запрос (`agent-session.ts:875-885`), поэтому очистка может отсрочить компакцию.
- `context_edit` — удачная точка расширения: он не разрушает историю, обратим при переходе на ветку до правки, учитывается в статистике и прозрачен для экспорта. Любая новая «политика контекста» (например, удаление рассуждений или старых bash-выводов) может быть выражена как ещё один источник `context_edit`.
- Prompt-кеш в pi — это не «своя реализация», а использование провайдерских breakpoints + экономический прогрев. Поэтому основная стратегия экономии — не менять префикс: секционные патчи, стабильный порядок инструментов (тест #11495 `system-prompt-updates.test.ts:47-63`), `cacheRetention: "none"` для сводок.
- Изменение `toolOutput` меняет текст описаний инструментов (лимиты впечатаны в description), а значит меняет `toolsAdded` и инвалидирует кеш; это стоит учитывать как «редкое, но дорогое» изменение.

### Gaps
- Нет встроенного «сброса контекста» одной командой (аналога `/clear`): `/new` создаёт новую сессию, `/compact` суммирует, `/drop` убирает одно сообщение. Не нашёл команды «очистить всё, кроме системного промпта».
- Не проверял, как `context_edit` взаимодействует с `branch_summary` при переходе на ветку, где правка была сделана (документация говорит «branch-relative» — `docs/session-format.md:145`), но отдельного теста не искал.
- Экономика прогрева кеша ($0.05, 0.15) — эвристика из кода; внешнего обоснования/бенчмарка в репозитории не нашёл.

## Иерархия AGENTS.md и порядок загрузки инструкций

### Takeaway
Контекстные файлы ищутся в агентом каталоге и затем от cwd вверх до корня файловой системы; в каждом каталоге порядок кандидатов `AGENTS.override.md` → `AGENTS.md` → `AGENTS.MD` → `CLAUDE.md` → `CLAUDE.MD`, берётся первый существующий файл. Итоговый порядок в промпте: сначала глобальный `<agentDir>/AGENTS.md`, затем файлы от самого верхнего предка к cwd. Проектный `.pi/SYSTEM.md`/`APPEND_SYSTEM.md` требует trust и перекрывает глобальные одноимённые файлы; context files грузятся независимо от trust. Отдельная логика подавляет дубль контекста в linked worktree.

### Cited Findings
- Кандидаты и порядок: `["AGENTS.override.md", "AGENTS.md", "AGENTS.MD", "CLAUDE.md", "CLAUDE.MD"]`, читается первый файл (не директория), BOM срезается — `packages/coding-agent/src/core/resource-loader.ts:214-233`.
- `loadProjectContextFiles()`: сначала `<agentDir>/AGENTS.*`, затем обход от `cwd` вверх; каждый найденный файл кладётся в начало массива (`unshift`), поэтому итог — `[global, root-most ancestor, …, parent, cwd]`; дубликаты путей отбрасываются — `packages/coding-agent/src/core/resource-loader.ts:262-304`.
- `AGENTS.override.md` заменяет `AGENTS.md`/`CLAUDE.md` только в своей директории и не подавляет файлы других директорий — `docs/configuration.md:43-45`.
- Context files не требуют project trust — `docs/configuration.md:47`, `docs/security.md:57`.
- Worktree-тень: если cwd — вложенный linked worktree основного репозитория и у него есть свой context file, файл основного репозитория с тем же именем не загружается (иначе контекст применился бы дважды); канонизация через realpath — `packages/coding-agent/src/core/resource-loader.ts:235-260`, `:280-294`.
- Отключение: `--no-context-files`/`noContextFiles` → пустой список — `packages/coding-agent/src/core/resource-loader.ts:686-693`, `docs/cli.md:233-234`.
- Инъекция: одна секция `project_context` (см. выше) — `packages/coding-agent/src/core/system-prompt.ts:79-86`, `:172`.
- Проектные `SYSTEM.md`/`APPEND_SYSTEM.md` находятся только при `isProjectTrusted()`, иначе берётся глобальный; файлы с одним именем не объединяются — `packages/coding-agent/src/core/resource-loader.ts:1253-1279`, `docs/configuration.md:39`.
- Порядок загрузки при старте: trust → reload settings (merge global+project) → resolve packages → load extensions → skills → prompts → themes → context files → system/append prompt — `packages/coding-agent/src/core/resource-loader.ts:549-718`; trust-резолв — `docs/security.md:59-75`.
- Стартовый экран перечисляет источники: `SYSTEM.md`, `APPEND_SYSTEM.md`, все context files (секция «Context»), скиллы, промпты, темы, расширения — `packages/coding-agent/src/modes/interactive/interactive-mode.ts:2067-2090`.
- `/reload` перечитывает настройки, расширения, скиллы, промпты, темы и контекстные файлы — `docs/slash-commands.md:53`; реализация: `AgentSession.reload()` вызывает `settingsManager.reload()`, `resourceLoader.reload()`, пересобирает runtime и эмитит `resources_discover` с reason `reload` — `packages/coding-agent/src/core/agent-session.ts:3980-4020`.
- В отличие от Codex CLI, у pi нет байтового лимита на AGENTS.md: файл читается целиком (`readFileSync`, `packages/coding-agent/src/core/resource-loader.ts:223-226`); ограничение — только контекстное окно модели.

### Inferences
- Порядок «глобальный → корень → … → cwd» означает, что более близкие к cwd инструкции идут позже и де-факто переопределяют ранние при конфликте (модель видит их последними). Это совпадает с распространённой моделью «ближайший файл главнее», но реализовано конкатенацией, а не явным приоритетом.
- Так как context files не требуют trust, они — единственный канал инструкций из недоверенного репозитория; это осознанный риск, задокументированный в `security.md:57`.
- Worktree-логика важна для агентных пайплайнов с `git worktree`: без неё один и тот же AGENTS.md применялся бы дважды и раздувал бы промпт/кеш.

### Gaps
- Не проверял поведение при наличии `AGENTS.md` в корне файловой системы (`/AGENTS.md`) и правах на чтение — код просто идёт до `dirname === currentDir`.
- Нет настройки «максимальный размер/глубина» для context files; неясно, планируется ли.
- Не нашёл теста на порядок «глобальный → корень → cwd» именно для трёх уровней; `resource-loader.test.ts:514-542` покрывает discovery и override в одной директории, но не полный порядок.

## Поверхность конфигурации

### Takeaway
Промпт и контекст настраиваются четырьмя слоями: файлы (`AGENTS.md`, `SYSTEM.md`, `APPEND_SYSTEM.md`, `SKILL.md`, `settings.json`), CLI-флаги, `settings.json`-ключи (компакция, очистка, лимиты, кеш, инструменты) и runtime-API расширений (`before_agent_start`, `sections`, `resources_discover`, `session_before_compact`). В `settings.json` нет ключей для системного промпта — только файлы/CLI/SDK; проект перекрывает пользователя, ресурсные списки объединяются.

### Cited Findings

**Файлы**
- Agent dir (`~/.pi/agent`, переопределяется `PI_CODING_AGENT_DIR`/`--agent-dir`): `settings.json`, `keybindings.json`, `mcp.json`, `models.json`, `auth.json`, `AGENTS.*`, `SYSTEM.md`, `APPEND_SYSTEM.md`, `extensions/`, `skills/`, `prompts/`, `themes/` — `docs/configuration.md:9-24`, `packages/coding-agent/src/config.ts:637-652`.
- Project `.pi`: `settings.json`, `mcp.json`, `SYSTEM.md`, `APPEND_SYSTEM.md`, `extensions/`, `skills/`, `prompts/`, `themes/` — `docs/configuration.md:26-37`.
- Project settings/resources требуют trust, кроме `sessionDir` и context files — `docs/configuration.md:3`, `docs/security.md:28-57`.

**settings.json (механизмы промпта/контекста)**
| Ключ | Дефолт | Что делает | Источник |
|---|---|---|---|
| `defaultTools` | `read,bash,edit,write` | стартовый набор инструментов; `+name`/`-name` | `docs/settings.md:45`, `packages/coding-agent/src/core/settings-manager.ts:94` |
| `toolOutput.maxLines` | 2000 | лимит строк на вызов | `docs/settings.md:48`, `settings-defaults.ts` (через `truncate.ts:11`) |
| `toolOutput.maxBytes` | 51200 | лимит байт на вызов | `docs/settings.md:49`, `truncate.ts:12` |
| `toolOutput.tools.<name>` | — | per-tool override | `docs/settings.md:50`, `settings-manager.ts:1423-1447` |
| `contextClearing.enabled` | false | очистка старых tool results | `docs/settings.md:82`, `settings-defaults.ts:18-21` |
| `contextClearing.keepRecentToolResults` | 6 | сколько последних результатов оставить | там же |
| `compaction.enabled` | true | авто-компакция | `docs/settings.md:89`, `settings-defaults.ts:9-17` |
| `compaction.reserveTokens` | 16384 | запас до лимита | там же |
| `compaction.keepRecentTokens` | 20000 | сколько токенов не суммировать | там же |
| `compaction.idle.enabled` | false | компакция в конце окна прогрева | `docs/settings.md:92` |
| `compaction.idle.minTokens` | 100000 | порог для idle-прогрева/компакции | `docs/settings.md:93` |
| `compaction.modelOverrides` | — | per-model токены | `docs/settings.md:94`, `docs/compaction.md:449-471` |
| `branchSummary.reserveTokens` | 16384 | резерв при суммаризации ветки | `docs/settings.md:112` |
| `branchSummary.skipPrompt` | false | не спрашивать про сводку | `docs/settings.md:113` |
| `cacheWarming` | `"idle"` | режим прогрева кеша (global-only) | `docs/settings.md:24` |
| `notices.cacheMisses` | false | уведомление о cache miss | `docs/settings.md:20` |
| `notices.compactionCosts` | false | стоимость компакций | `docs/settings.md:22` |
| `showMessageUsage` | false | строка usage под ответом | `docs/settings.md:128` |
| `enableSkillCommands` | true | `/skill:name` команды | `docs/settings.md:185` |
| `skills`/`prompts`/`extensions`/`themes` | `[]` | ресурсные пути | `docs/settings.md:180-185` |
| `packages` | `[]` | npm/git/local пакеты | `docs/settings.md:180` |
| `sessionDir` | — | место сессий | `docs/settings.md:80` |

- Схема настроек — `SettingsSchema` в `packages/coding-agent/src/core/settings-schema.ts` (компакция `:29-47`, очистка `:49-62`, toolOutput `:268-300`, cacheWarming `:510-515`); дефолты — `settings-defaults.ts:4-80`; резолвинг/валидация — `settings-manager.ts:920-962`, `:1423-1453`. Пользовательские и проектные настройки мержатся глубоко, проект перекрывает — `settings-manager.ts:152-157`, `:315`; `defaultTools` при этом резолвится отдельно (`:143-149`).
- `contextClearing`/`toolOutput`/`compaction`/`cacheWarming` продублированы в JSON-схеме `packages/coding-agent/schemas/settings.schema.json`, которая генерируется и проверяется тестом `test/config-schemas.test.ts:33-48`.

**CLI**
- `--system-prompt <text|path>` — заменить дефолтный префикс; `--append-system-prompt <text|path>` — добавить (repeatable); `--print-system-prompt` — напечатать и выйти — `docs/cli.md:243-253`, `packages/coding-agent/src/cli/args.ts:17-19`, `:167-172`.
- `-nc/--no-context-files`, `-ns/--no-skills`, `-ne/--no-extensions`, `--no-prompt-templates`, `--no-themes`, `--skill`, `--prompt-template`, `--extension` — `docs/cli.md:215-239`.
- `--tools`, `--exclude-tools`, `--no-tools`, `--no-builtin-tools` перекрывают `defaultTools` — `docs/settings.md:60-74`.

**Переменные окружения**
- `PI_CODING_AGENT_DIR`, `PI_CODING_AGENT_SESSION_DIR`, `PI_CACHE_RETENTION`, `PI_LOG_REQUESTS`, `PI_CODEMODE_MAX_WORKERS`, `PI_OFFLINE`, `PI_SKIP_VERSION_CHECK` — `docs/environment-variables.md:81-89`.

**Runtime-API расширений (ключевые точки)**
- `before_agent_start`: `event.systemPromptOptions` (customPrompt, forceSystemPrompt, selectedTools, hiddenTools, toolSnippets, toolGuidelines, promptGuidelines, sections, appendSystemPrompt, cwd, contextFiles, skills), возврат `systemPrompt` → forced, возврат `message` → инъекция custom-сообщения — `docs/extensions.md:617-659`.
- `context` (без system-сообщений; возврат изменённого списка заставляет pi переиграть промпт/инструменты в одно ведущее сообщение) и `context_with_system` (полный транскрипт, хук владеет промптом и объявлениями) — `docs/extensions.md:813-844`.
- `resources_discover` — добавить пути скиллов/промптов/тем — `docs/extensions.md:448-463` (контракт), `packages/coding-agent/src/core/extensions/runner.ts:1493-1535` (сбор), `resource-loader.ts:501-539` (применение).
- `session_before_compact`, `session_before_tree` — кастомизация сводок — `docs/compaction.md:307-425`.
- `pi.registerTool({ promptSnippet, promptGuidelines, prepareLoadout, exposure })` — вклад инструмента в промпт — `packages/coding-agent/src/core/extensions/types.ts:592-665`, `docs/extensions.md:3341`.
- Встроенные расширения сами используют секции: codemode пишет секцию `codemode` и удаляет её, когда не активен — `packages/coding-agent/src/extensions/codemode/index.ts:53-67`; MCP пишет `mcp_servers` — `packages/coding-agent/src/extensions/mcp/index.ts:1214-1233`.

### Inferences
- Настройки не являются «единым» источником промпта: часть (SYSTEM.md/APPEND_SYSTEM.md) живёт файлами, часть (секции) — только в расширениях/SDK. Если план требует «конфигурируемый промпт в settings.json», это новое место, а не расширение существующего ключа.
- `settings.json` проекта мержится поверх пользователя, но `SYSTEM.md`/`APPEND_SYSTEM.md` не мержатся, а выбираются по принципу «project wins». Это разные модели композиции, и их легко перепутать при документировании.
- Ресурсные списки (`skills`, `prompts`, `extensions`, `themes`) объединяются (не перекрываются), а одноимённые ресурсы дедуплицируются по precedence package-manager — `package-manager.ts:252-267`.

### Gaps
- Нет ключа `systemPrompt`/`appendSystemPrompt` в `settings.json`; если он появится, нужно решить вопрос trust (пользовательский/проектный) и порядка с файлами.
- Не проверял, как `pi config` UI отображает новые ключи (`contextClearing`, `toolOutput`); в `settings-selector.ts`/`settings-submenu.ts` их, возможно, ещё нет — это отдельная поверхность.

## Тесты и evals, которые придётся обновлять при изменениях промпта/контекста

### Takeaway
Промпт и контекст покрыты тремя слоями: юнит-тесты сборки/диффа промпта и парсеров, suite-тесты `AgentSession` на faux-провайдере (персистентность, очистка, drop), и evals (детерминированная inspection-сюита + docs-lift, которая жёстко ищет секции `<rules>`/`<docs>`). Плюс генерация JSON-схем и проверка документации. Любая правка состава секций, дефолтов или формата сессии затронет эти файлы.

### Cited Findings

**Юнит-тесты промпта и контекста**
- `packages/coding-agent/test/system-prompt.test.ts` — структура и текст промпта: `(none)` для пустых tools, shell-правила, docs-пути, дефолтные инструменты, кастомные сниппеты/guidelines, секция skills (включая «только bash»/кастомный prompt), hidden tools — `:15-246`.
- `packages/coding-agent/test/system-prompt-updates.test.ts` — персистентность и диффы: одно system-сообщение на сессию с ключами `["preamble","tools","rules","docs","cwd"]` и `toolsAdded` по умолчанию; отсутствие патча при переупорядочивании инструментов (#11495); объявление промпта на первом запросе для старой сессии; дифф секций и `null` для удаления; `forceSystemPrompt` без секций — `:27-120`, `:47-63`.
- `packages/coding-agent/test/tool-system-prompt-contributions.test.ts` — соответствие `promptSnippet`/`promptGuidelines` фактическому определению инструмента для read/bash/powershell/edit/write/grep/find/ls — `:25-44`.
- `packages/coding-agent/test/context-breakdown.test.ts` — разбор `/context`: replay system-сообщений, секции, инструменты, сообщения, tool results, крупнейшие — `:1-106`.
- `packages/coding-agent/test/prompt-change-notice.test.ts` — уведомление не появляется для первого сообщения, называет изменённые/добавленные/удалённые секции и инструменты — `:1-34`.
- `packages/coding-agent/test/interactive-mode-prompt-context.test.ts` — `/prompt` (весь промпт, одна секция, неизвестная секция) и `/context` (usage, секции, инструменты, беседа) — `:51-88`.
- `packages/coding-agent/test/request-log.test.ts` — `PI_LOG_REQUESTS` парсинг (off/1/true/path), path-safe имя файла, append JSONL, ошибка записи → false — `:7-57`.
- `packages/coding-agent/test/sessions-command.test.ts` — `summarizeSessionEntries`: сообщения, tool calls, usage по моделям, `contextEdits` — `:107-144`.
- `packages/coding-agent/test/tool-output-settings.test.ts` — дефолты и per-tool/global резолвинг `toolOutput` — `:1-60`.
- `packages/coding-agent/test/context-clearing.test.ts` — отбор результатов, парность tool call/result, настройки (включая невалидные) — `:50-155`.
- `packages/coding-agent/test/context-drop.test.ts` — окно 20, 1-based индексы, превью/токены, выбор кандидата — `:10-71`.
- `packages/coding-agent/test/resource-loader.test.ts` — AGENTS.md discovery, `AGENTS.override.md` в каждой директории, директории-кандидаты игнорируются, `noContextFiles`, `SYSTEM.md`/`APPEND_SYSTEM.md`, trust, `skillsOverride`/`systemPromptOverride`, `extendResources` — `:514-723`, `:929-1010`.
- `packages/coding-agent/test/skills.test.ts` — discovery, валидация, `disable-model-invocation`, XML-формат, коллизии — `:29-400`.
- `packages/coding-agent/test/compaction.test.ts` — токены, cut points, `buildSessionContext`, `prepareCompaction`, повторная компакция, большая фикстура — `:193-600`; `test/agent-session-compaction.test.ts` — ручная компакция, состояние сессии, persist, `--no-session`, события — `:84-185`.

**Suite-тесты на faux-провайдере**
- `packages/coding-agent/test/suite/agent-session-prompt.test.ts` — характеристики `AgentSession`: один текстовый ответ, tool call + follow-up, несколько tool calls, изображения, скилл-команды, prompt templates, очередь, `before_agent_start`, кастомные сообщения — `:33-786`.
- `packages/coding-agent/test/suite/agent-session-context-clearing.test.ts` — одна omission на старый результат, новые остаются — `:17-40`.
- `packages/coding-agent/test/suite/agent-session-context-drop.test.ts` — `omitMessageFromContext`: дубликат не пишется, несохранённое сообщение отклоняется — `:7-30`.
- `packages/coding-agent/test/suite/harness.ts` — правило: только faux provider, без сети/ключей — `test/suite/README.md:1-10`, `harness.ts:1-30`.

**Evals**
- `packages/evals/evals/inspection.eval.ts` — детерминированная сюита: `--print-system-prompt` содержит `INSPECTION_FIXTURE_MARKER` и `<project_instructions path="…AGENTS.md">`; addendum и секции `<tools>`/`<rules>`; `pi sessions list --json`; `pi sessions stats --json` с `contextEdits: 1` — `:17-97`.
- `packages/evals/README.md:38-50` — запуск inspection-сюиты без провайдера; `/prompt` и `/context` интерактивны и в non-interactive eval недоступны, поэтому покрыт только `--print-system-prompt` и `pi sessions`.
- Docs-lift evals жёстко завязаны на секции промпта: `verifySystemPrompt()` требует `\n<rules>\n` и проверяет наличие `\n<docs>\nPi documentation (read only`; `excludePiDocumentation()` вырезает блок от `\n<docs>\n` до `\n</docs>`, требует `<cwd>` — `packages/evals/src/harness.ts:259-270`, `:497-506`; варианты `without_docs`/`with_docs` — `packages/evals/src/harness.ts:527-540`, `README.md:105-111`.
- `packages/evals/evals/documentation-audit.eval.ts` — аудит страниц документации против реализации; запускается вручную — `README.md:52-57`.

**Схемы и документация**
- `packages/coding-agent/test/config-schemas.test.ts:33-48` — пять committed-схем должны совпадать с `renderConfigSchemas()`; при добавлении ключей надо регенерировать `packages/coding-agent/schemas/settings.schema.json`.
- `packages/coding-agent/test/documentation.test.ts:131-160` — валидная навигация `docs/docs.json`, отсутствие осиротевших страниц, корректные ссылки; новая страница (например, про субагентов) должна быть добавлена в `docs.json`, иначе тест упадёт.
- `packages/coding-agent/test/references.test.ts:1-20` — сгенерированные reference-страницы (models-configuration) не должны устаревать; промпт/контекст напрямую не затрагивает, но `generate:references` — часть проверки.

**Changelog и доки, которые обычно обновляют вместе с кодом**
- `packages/coding-agent/CHANGELOG.md:3-18` — все новые механизмы в `## [Unreleased]`; правила ведения — в корневом `AGENTS.md` (раздел Changelog).
- Доки, которые придётся править при изменении поведения: `docs/settings.md` (таблица ключей), `docs/configuration.md` (файлы/trust), `docs/skills.md`, `docs/compaction.md`, `docs/sessions.md`, `docs/session-format.md`, `docs/extensions.md`, `docs/cli.md`, `docs/environment-variables.md`, `docs/usage.md`.

### Inferences
- Самый чувствительный тест — `test/system-prompt-updates.test.ts:33-45`: он фиксирует точный список секций по умолчанию (`preamble, tools, rules, docs, cwd`) и имена инструментов. Любая новая секция (например, `subagents` или `context_policy`) потребует его обновления, иначе тест упадёт.
- Evals-харнесс — второй по чувствительности: маркеры `<rules>`/`<docs>` в `packages/evals/src/harness.ts` — это фактически контракт между промптом и измерительной инфраструктурой. Переименование секции сломает docs-lift не ошибкой модели, а ошибкой харнесса.
- Inspection-eval — хорошее место для регрессий «промпт содержит X»: он дешёвый, детерминированный и не требует ключей; новые проверки промпта логично добавлять туда, а не в дорогие docs-lift.

### Gaps
- Не нашёл eval, который измеряет качество самого системного промпта (только docs-lift и inspection). Для «prompt changes» нет A/B-метрики, кроме документационных вариантов.
- Не проверял, покрывает ли `test/print-mode.test.ts`/`test/rpc.test.ts` поведение `--print-system-prompt` в print/rpc-режимах; отдельного теста на это не искал.
- Нет теста на `PI_LOG_REQUESTS` в связке с `before_provider_request` (что лог содержит payload до/после хука); `request-log.test.ts` проверяет только утилиты.

## Сводная карта механизмов и точек расширения

### Takeaway
Почти каждый слой уже имеет штатную точку расширения, но они разного «ранга»: файлы и настройки — для пользователя, секции и события — для расширений, а субагенты и «полный сброс контекста» — только паттерны/примеры, не примитивы ядра.

### Cited Findings
| Механизм | Точка расширения | Ограничение |
|---|---|---|
| Полный промпт | `SYSTEM.md`, `--system-prompt`, `forceSystemPrompt` | заменяет только префикс; forced не пишется в транскрипт; cache miss |
| Доп. инструкции | `APPEND_SYSTEM.md`, `--append-system-prompt`, `sections` расширения | addendum один, склеивается; кастомные секции требуют расширения/SDK |
| Инструкции проекта | `AGENTS.md`/`CLAUDE.md`/`AGENTS.override.md` | без trust-гейта; без лимита размера; без приоритета кроме порядка |
| Навыки | `SKILL.md`, `settings.skills`, `--skill`, packages, `resources_discover` | нет «always-on»; нет core-API загрузки, кроме чтения файла/`/skill:` |
| Инструменты | `defaultTools`, `registerTool`, `promptSnippet`, `promptGuidelines`, `prepareLoadout` | схемы декларируются отдельно; скрытые инструменты исчезают из промпта |
| Контекст | `compaction.*`, `contextClearing.*`, `/drop`, `toolOutput.*`, `context`/`context_with_system` | нет полного сброса; `/drop` — по одному сообщению; очистка только tool results |
| Субагенты | example-расширение, SDK `createAgentSession`, дочерний `pi` | нет core-сущности, доков, trust-политики, тестов ядра |
| Наблюдаемость | `/prompt`, `/context`, `--print-system-prompt`, `pi sessions`, `PI_LOG_REQUESTS` | `/prompt`/`/context` только интерактивно; логи — opt-in и с чувствительными данными |

Все строки таблицы опираются на источники из предыдущих разделов: промпт — `system-prompt.ts:128-209`, инструкции — `resource-loader.ts:214-304`, навыки — `skills.ts:405-511` и `package-manager.ts:2695-2810`, инструменты — `agent-session.ts:1763-1810`, контекст — `agent-session.ts:875-893`, `compaction.ts:267-270`, `/drop` — `context-drop.ts:10-82`, субагенты — `examples/extensions/subagent/index.ts:389-430`.

### Inferences
- Для плана «конфигурируемый промпт и контекст» дешевле всего расширять уже существующие слои: новый ключ `settings.json` + секция в `buildSystemPromptSections` + событие расширения; новый примитив (субагент) потребует существенно большего объёма кода, тестов и trust-политики.
- Разрыв между «есть в примере» и «есть в ядре» — главный риск: пример-субагент не покрыт core-тестами и не имеет доков, поэтому его поведение может измениться без предупреждения.

### Gaps
- Таблица не заменяет детальные разделы: приоритеты и точные сигнатуры смотрите в соответствующих разделах выше; здесь только карта.

