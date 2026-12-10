# OpenAI: управление контекстом и организация промптов для кодинг-агентов

> Все URL проверены 2026-12-09. Документация OpenAI «живая»: страницы без даты публикации цитируются как «по состоянию на 2026-12-09». Имена моделей в примерах (gpt-5.3-codex, gpt-6.2-astra, gpt-6.2-sol) — это то, что стоит в доках сегодня; гайды версионированы под конкретные модели и меняются быстрее, чем принципы.
>
> Важно про источники: продуктовые доки Codex частично переехали на `learn.chatgpt.com` (страница AGENTS.md отдаётся с ссылками на learn.chatgpt.com), но канонические URL `developers.openai.com/codex/*` продолжают работать и редиректят/зеркалят тот же текст. Ниже цитируется тот URL, который реально открывался.

## AGENTS.md: стандарт, структура, вложенность, использование в Codex

### Takeaway
AGENTS.md — намеренно минимальный открытый формат: обычный Markdown без обязательных полей, «README для агентов», который дополняет README.md, а не заменяет его. Вложенность — главный механизм масштабирования: ближайший к редактируемому файлу AGENTS.md побеждает, явный промпт пользователя переопределяет всё. Codex CLI собирает из файлов «цепочку инструкций» один раз за запуск (глобальный → корень репо → CWD), склеивает её с лимитом 32 KiB и инжектит каждый файл отдельным user-сообщением с заголовком `# AGENTS.md instructions for <directory>`.

### Cited Findings
- Позиционирование: «Think of AGENTS.md as a README for agents» — отдельное предсказуемое место для контекста и инструкций; README остаётся для людей, AGENTS.md — для агентов; формат выбран открытым, чтобы не плодить проприетарные файлы — [agents.md](https://agents.md/)
- Масштаб: используется более чем в 60k open-source проектов (поиск GitHub `path:AGENTS.md NOT is:fork NOT is:archived`); примеры включают openai/codex, apache/airflow, temporalio/sdk-java — [agents.md](https://agents.md/)
- Обязательных полей нет: «AGENTS.md is just standard Markdown. Use any headings you like; the agent simply parses the text you provide» — [agents.md FAQ](https://agents.md/)
- Разрешение конфликтов: «The closest AGENTS.md to the edited file wins; explicit user chat prompts override everything» — [agents.md FAQ](https://agents.md/)
- Вложенность для монорепо: «Place another AGENTS.md inside each package. Agents automatically read the nearest file in the directory tree, so the closest one takes precedence»; в главном репо OpenAI на момент написания было 88 файлов AGENTS.md — [agents.md](https://agents.md/)
- Рекомендуемое содержимое (популярные разделы): project overview, build and test commands, code style guidelines, testing instructions, security considerations; плюс «anything you'd tell a new teammate» — commit message / PR guidelines, security gotchas, большие датасеты, шаги деплоя — [agents.md](https://agents.md/)
- Типовой пример структуры: `## Dev environment tips`, `## Testing instructions`, `## PR instructions` — с конкретными командами (`pnpm dlx turbo run where <project>`, `pnpm vitest run -t "<test name>"`), требованием «Fix any test or type errors until the whole suite is green» и «Add or update tests for the code you change, even if nobody asked» — [agents.md](https://agents.md/)
- Стейкхолдерство: AGENTS.md теперь под опекой Agentic AI Foundation при Linux Foundation; возник как коллаборация OpenAI Codex, Amp, Jules (Google), Cursor, Factory — [agents.md](https://agents.md/)
- Поддержка в экосистеме: Codex, Jules, Factory, Aider, goose, opencode, Zed, Warp, VS Code, Devin, UiPath, Junie, Amp, Cursor, RooCode, Gemini CLI, Kilo Code, Phoenix, Semgrep, GitHub Copilot coding agent, Ona, Windsurf, Augment Code — [agents.md](https://agents.md/)
- Миграция: переименовать существующий файл и сделать симлинк для обратной совместимости: `mv AGENT.md AGENTS.md && ln -s AGENTS.md AGENT.md`; Aider настраивается через `read: AGENTS.md` в `.aider.conf.yml`; Gemini CLI — `{"context": {"fileName": "AGENTS.md"}}` в `.gemini/settings.json` — [agents.md FAQ](https://agents.md/)

**Как Codex CLI находит и подаёт инструкции:**
- Цепочка строится при старте (один раз за run; в TUI — обычно один раз за запуск сессии), без кеша; «If instructions look stale, restart Codex» — [Codex: Custom instructions with AGENTS.md](https://developers.openai.com/codex/guides/agents-md)
- Глобальный уровень: Codex home (по умолчанию `~/.codex`, переопределяется `CODEX_HOME`) — читается `AGENTS.override.md`, иначе `AGENTS.md`; используется только первый непустой файл — там же
- Проектный уровень: от корня проекта (обычно git root) вниз до CWD; в каждом каталоге порядок `AGENTS.override.md` → `AGENTS.md` → имена из `project_doc_fallback_filenames`; максимум один файл на каталог; если корень не найден — проверяется только текущий каталог — там же
- Слияние: конкатенация от корня вниз через пустую строку; файлы ближе к CWD «переопределяют» ранние, потому что идут позже в объединённом промпте — там же
- Лимиты: пустые файлы пропускаются; загрузка останавливается при достижении `project_doc_max_bytes` (по умолчанию **32 KiB**); настраивается в `~/.codex/config.toml` вместе с `project_doc_fallback_filenames` — там же
- Практическое следствие: «Codex stops searching once it reaches your current directory, so place overrides as close to specialized work as possible» — там же
- Формат инъекции (из Cookbook): каждый найденный файл становится отдельным **user-role** сообщением:
  ```
  # AGENTS.md instructions for <directory>
  <INSTRUCTIONS>
  ...file contents...
  </INSTRUCTIONS>
  ```
  сообщения вставляются «near the top of the conversation history, before the user prompt», в порядке root-to-leaf (сначала глобальные, потом корень, потом глубже); при использовании `AGENTS.override.md` в заголовке всё равно стоит имя каталога — [Codex Prompting Guide](https://developers.openai.com/cookbook/examples/gpt-5/codex_prompting_guide)
- Обучение модели: «the model has been trained to closely adhere to these instructions» — там же
- Раздел `## Code Review Rules` в AGENTS.md, ближайшем к коду: repo-wide проверки в корне, сервис-специфичные — во вложенном файле; правила краткие, с описанием «что флагать» и «safe path / exception»; форматирование и линт оставить CI — [Codex: Custom instructions with AGENTS.md](https://developers.openai.com/codex/guides/agents-md)
- Практика OpenAI (слайды Codex 101, 2026-03-18): `/init` генерирует стартовый AGENTS.md; «Most of OpenAI's AGENTS.md files are less than 100 lines»; крупные темы выносить в отдельные .md и ссылаться из AGENTS.md (`Plans.md`, `Code_review.md`, `Architecture.md`); типовые разделы: repo map, how to run, engineering guardrails, how work gets verified / definition of done — [OpenAI Academy: Codex 101](https://academy.openai.com/public/clubs/builders-etkn1/resources/codex-101-introduction-and-onboarding-2026-03-18) *(слайд-дек, вторичный источник; численные утверждения не проверялись независимо)*
- Политика обновления (official docs, получено через зеркало официальной страницы, не первичным fetch): «Keep it small»; обновлять при repeated mistakes, «too much reading» (добавить routing guidance — какие каталоги/файлы читать первыми), recurring PR feedback; сочетать с pre-commit hooks, линтерами, type checkers; в GitHub можно тегнуть `@codex add this to AGENTS.md` — [Codex: Customization](https://developers.openai.com/codex/concepts/customization) *(неуверенно: страница не открывалась напрямую, цитата из зеркала официального текста)*

### Inferences
- Выбор user-role, а не system/developer, для AGENTS.md — осознанный компромисс: инструкции репозитория не получают высший приоритет в chain of command, но модель дообучена их соблюдать; явный чат-промпт пользователя поэтому действительно может их переопределить, что совпадает с FAQ agents.md.
- Лимит 32 KiB + «ближайший файл побеждает» превращают AGENTS.md в механизм маршрутизации, а не в энциклопедию: всё, что больше пары экранов, должно жить в отдельных документах, на которые AGENTS.md ссылается (это же советует слайд-дек Academy).
- Пересборка цепочки на каждый запуск без кеша — причина, по которой «устаревшие инструкции» лечатся рестартом, а не очисткой кеша; это также означает, что стоимость инструкций платится в каждом запросе (и должна попадать в кешируемый префикс — см. раздел про prompt caching).

### Gaps
- Нет первоисточника, который задавал бы верхнюю границу размера AGENTS.md, кроме технического лимита 32 KiB; рекомендация «<100 строк» — только слайды Academy.
- Не удалось подтвердить первичным fetch раздел про обновление AGENTS.md (страница Customization открывалась только через зеркало); цитата помечена как неуверенная.
- Не проверялось, как именно Codex CLI ведёт себя при конфликте `AGENTS.override.md` в `~/.codex` и проектном файле (переопределяет ли override глобальные инструкции целиком или только одноимённый уровень) — в доке сказано «files closer override earlier», но без примера cross-scope конфликта.

## Codex CLI / Codex-агент: управление контекстом, компакция, промпты, скиллы

### Takeaway
Компакция — первоклассная возможность Codex-моделей: модель сама генерирует сжатое представление состояния (включая reasoning) в виде непрозрачного `encrypted_content`-item, который передаётся в следующие запросы; это не наивная обрезка, а обученная суммаризация, ZDR-совместимая. Промпт Codex — жёстко секционированный: autonomy/persistence, реализация, editing constraints, exploration (parallel-first), plan tool, формат финального ответа; скиллы — прогрессивное раскрытие с бюджетом ~2% контекстного окна.

### Cited Findings
- Компакция заявлена как «first-class compaction support»: «Compaction enables multi-hour reasoning without hitting context limits and longer continuous user conversations without needing to start new chat sessions» — [Codex Prompting Guide](https://developers.openai.com/cookbook/examples/gpt-5/codex_prompting_guide)
- Механика: отправляете input items как обычно; при разрастании контекста вызываете `/compact`, который генерирует новое компактное окно; окно, отправляемое в `/compact`, должно помещаться в контекст модели; endpoint ZDR-совместим и возвращает item `encrypted_content`, который передаётся в будущие запросы; далее передаёте обновлённый список items вместе с compaction item — там же
- API-уровень: серверная компакция включается `context_management: [{type: "compaction", compact_threshold: N}]` в `POST /responses`; отдельный вызов не нужен; item возвращается в стриме; ZDR-friendly при `store=false`; item «opaque and not intended to be human-interpretable» — [API: Compaction](https://developers.openai.com/api/docs/guides/compaction)
- Экономия латентности: после добавления output items можно отбросить items до последнего compaction item — «The latest compaction item carries the necessary context»; но при цепочке через `previous_response_id` вручную прунить нельзя — там же
- Standalone endpoint `/responses/compact`: полностью stateless, ZDR-friendly; на вход — полное окно (messages, tools, items), на выход — каноническое новое окно; **output прунить нельзя**, передавать как есть; окно может содержать не только compaction item, но и retained items — там же
- Ограничение standalone: `/responses/compact` отклоняет историю с `configuration_update` items (включая унаследованные через `previous_response_id`); обходной путь — вынуть updates, сохранить последние `reasoning.effort`/`text.format`, компактить остальное, затем добавить свежий `configuration_update` перед новым user-сообщением — там же
- `additional_tools`, добавленные мид-разговор, автоматически сохраняются внутри encrypted compaction item (в порядке добавления); при standalone-компакции — не сохраняются, инструменты надо передать заново; hosted MCP сохраняет `server_label`, но endpoint/credentials надо передать на следующем запросе — там же
- Оптимизация промпта: для Codex-Max-поколения рекомендовано **удалить** из промпта требования «сообщать upfront plan, preambles, status updates» — это может заставлять модель резко останавливаться до завершения rollout — [Codex Prompting Guide](https://developers.openai.com/cookbook/examples/gpt-5/codex_prompting_guide)
- Начиная с `gpt-5.3-codex` preambles снова штатны и управляемы промптом; для них обязателен параметр `phase` (`null` | `"commentary"` | `"final_answer"`) на assistant-output items: его нужно сохранять и передавать обратно, иначе «significant performance degradation»; на user-сообщения `phase` ставить нельзя — там же
- Каденс preambles для 5.3-codex: 1 предложение подтверждения + 1–2 предложения плана перед tool calls; большинство апдейтов 1–2 предложения; «aim every 1–3 execution steps; hard floor: at least within every 6 steps or 10 tool calls»; содержание — outcome/impact, следующие 1–3 шага, открытые вопросы; тон — «real person pairing, low-ceremony» — там же
- Две личности в Codex app/CLI: **Friendly** (эмпатия, «we/let's», больше поддержки) и **Pragmatic** (сжато, «let's ship», меньше социальных оборотов); обе даны как prompt snippets — там же
- Секции стартового промпта (полный текст в источнике): `# General` (rg вместо grep; предпочитать dedicated tools вместо shell; параллелить вызовы; `Lxxx:` в выводе — метаданные, не код; «deliver working code, not just a plan»), `# Autonomy and Persistence` («autonomous senior engineer», «Persist until the task is fully handled end-to-end within the current turn whenever feasible», «Bias to action»), `# Code Implementation` (conform to conventions, no broad catches, no silent failures, keep type safety, DRY), `# Editing constraints` (ASCII, редкие комментарии, apply_patch, не откатывать чужие изменения, «NEVER use destructive commands like git reset --hard»), `# Exploration and reading files` («Think first», «Batch everything», parallelize), `# Plan tool` (скипать для простых задач, не делать одношаговых планов, закрывать все пункты), `# Special user requests`, `# Frontend tasks` (антi-«AI slop»: не Inter/Roboto/system, не purple-on-white, осмысленные анимации), `# Presenting your work and final message` — там же
- Параллельные tool calls: `parallel_tool_calls: true` + отдельный блок инструкций; порядок items для «in-distribution» вида: `function_call`, `function_call`, `function_call_output`, `function_call_output` — там же
- Обрезка tool-вывода (рекомендация OpenAI): лимит **10k токенов**, дешёвая аппроксимация `num_bytes/4`; при превышении — половина бюджета на начало, половина на конец, в середине `…3 tokens truncated…` — там же
- Дефолтные инструменты: `apply_patch` (нативный в Responses API или freeform с context-free grammar; «model has been trained to excel at this diff format»), `shell_command` (command — строка, не список; обязательный `workdir`; `timeout_ms`; `with_escalated_permissions` + `justification`), `update_plan` (не более одного `in_progress`), `view_image` — там же
- Терминальные обёртки: «the name of the tool, the arguments, and the output are as close as possible to those from the underlying command» — так модель остаётся «in-distribution» — там же
- Кастомные инструменты (semantic search, MCP, memory): имена и аргументы семантически точные (`semantic_search`, параметр `query`), явно описать когда/зачем/как использовать с good/bad примерами, и делать формат результатов непохожим на ripgrep, чтобы модель не сваливалась в старые привычки — там же
- Металромптинг как штатный приём: в конце неудачного turn попросить модель отрефлексировать собственные инструкции и предложить точечные правки; проверять правки eval'ом, а не на одном примере — там же

**Скиллы:**
- Скиллы — «agent skills» поверх открытого стандарта [agentskills.io](https://agentskills.io); пакет инструкций + ресурсов + опциональных скриптов; авторский формат для переиспользуемых workflow, плагины — формат дистрибуции — [Codex: Build skills](https://developers.openai.com/codex/skills)
- Прогрессивное раскрытие: сначала только `name` + `description`, полный `SKILL.md` читается при выборе скилла; в Codex в начальный список входит ещё и путь к файлу — там же
- Бюджет начального списка: по умолчанию **не более 2% контекстного окна модели, или 8 000 символов**, если окно неизвестно; при большом числе скиллов Codex сначала укорачивает описания, затем может опустить часть с предупреждением; `skills.max_context_tokens` поднимает бюджет до 10 000 токенов; бюджет не ограничивает чтение полного SKILL.md — там же
- Структура: каталог с `SKILL.md` (обязательны `name` и `description`) + опциональные `scripts/`, `references/`, `assets/`, `agents/openai.yaml` — там же
- Вызов: явный (`/skills` или `$` в CLI/IDE; `@` в ChatGPT) и неявный (по совпадению задачи с `description`); поэтому описание должно быть кратким, с scope/boundaries и trigger-словами в начале — там же
- Локации: `$CWD/.agents/skills`, `$CWD/../.agents/skills`, `$REPO_ROOT/.agents/skills`, `$HOME/.agents/skills`, `/etc/codex/skills`, системные (встроенные `skill-creator`, `skill-installer`); одноимённые скиллы не мержатся — оба видны в селекторе — там же
- Отключение без удаления: `[[skills.config]]` с `path` или `name` в `~/.codex/config.toml`; `[skills.bundled] enabled = false` для встроенных — там же
- Best practices: один скилл — одна работа; инструкции предпочтительнее скриптов (скрипты — когда нужна детерминированность/внешний тулинг); императивные шаги с явными входами/выходами; тестировать триггеры по описанию — там же

### Inferences
- Смысл компакции именно в сохранении reasoning-состояния: обычная суммаризация текста теряет цепочку решений, а encrypted item переносит её в сжатом виде — поэтому OpenAI называет это «integrated with the model», а не «ad-hoc scaffolding».
- Требование сохранять `phase` — пример общего правила: метаданные assistant-items стали частью контракта производительности; потеря поля при реконструкции истории деградирует поведение, хотя запрос формально валиден.
- Бюджет 2% на список скиллов — прямая иллюстрация принципа «контекст — дефицитный ресурс»: даже метаданные инструментов/навыков конкурируют за окно, поэтому описания укорачиваются раньше, чем отбрасываются скиллы.
- Рекомендация убрать preambles для Codex-Max и вернуть их для 5.3+ показывает, что «tool preambles» — не универсальная константа, а свойство конкретного обучения модели; переносить паттерн между поколениями без проверки нельзя.

### Gaps
- Нет публичного первоисточника о том, при каком проценте заполнения контекста Codex CLI автоматически запускает компакцию и какой у него дефолтный `compact_threshold`; доки описывают endpoint и ручной `/compact`, не CLI-дефолты.
- Не проверялась механика Codex «Memories» (упоминается во вторичных обзорах) — первичной страницы не открывал.
- Не удалось открыть страницу Codex про context window/лимиты (если она существует отдельно) — выводы о поведении CLI сделаны по prompting guide и API-доке компакции.

## OpenAI Agents SDK и Responses API: instructions vs input, кеширование, усечение, состояние, MCP

### Takeaway
`instructions` — это инструкции на один запрос с приоритетом выше user-сообщений; всё переиспользуемое надо класть первым `developer`-сообщением в `input`, иначе на новых моделях (GPT-6.2+) токены instructions биллятся как uncached на каждом запросе и не участвуют в кеш-префиксе. Состояние диалога — на выбор: ручной массив items, `previous_response_id`, или Conversations API с durable id. Легальная стратегия усечения — компакция; кеш любит append-only историю и стабильные определения инструментов.

### Cited Findings
- Иерархия авторитета: `instructions` дают high-level указания (тон, цели, примеры) и «take priority over user messages in `input`»; роли `developer` > `user` > `assistant` описаны в Model Spec (chain of command) — [API: Prompt engineering](https://developers.openai.com/api/docs/guides/prompt-engineering)
- Ментальная модель: developer-сообщения — «function definition» (правила и бизнес-логика), user-сообщения — «arguments» — там же
- `instructions` — только на текущий запрос; чтобы гайденс жило между ходами, класть его первым `developer`-сообщением в `input`; при цепочке `previous_response_id` initial developer message остаётся в истории — [API: Conversation state](https://developers.openai.com/api/docs/guides/conversation-state)
- Рекомендуемая структура developer-сообщения, в таком порядке: **Identity** (роль, стиль, цели) → **Instructions** (правила, что делать/не делать) → **Examples** (входы/желаемые выходы) → **Context** (данные, «usually best positioned near the end of your prompt», т.к. меняется от запроса к запросу) — [API: Prompt engineering](https://developers.openai.com/api/docs/guides/prompt-engineering)
- Разметка: Markdown-заголовки/списки для секций и иерархии; XML-теги для границ вставляемого контента (документов) и метаданных через атрибуты — там же
- Версионирование промптов: хранить промпты в коде (typed inputs, code review, tests, деплой), prompt builders — в маленьком модуле рядом с фичей; для нового — первым developer-сообщением reusable, `instructions` — turn-specific — там же
- Агентные задачи: просить модель планировать от начала до конца, объяснять major tool calls, трекать прогресс task list; цитируемый промпт: «keep going until the user's query is completely resolved… Do not stop after completing only part of the request» — там же
- Reasoning-модели vs GPT: «A reasoning model is like a senior co-worker… A GPT model is like a junior coworker» — первым достаточно high-level цели, вторым — явные инструкции — там же

**Prompt caching:**
- Кеш включён по умолчанию для поддерживаемых моделей; переиспользует KV-тензоры по префиксу; выгоды: меньше вычислений, cached-input со скидкой **до 95%**, ниже latency — [API: Prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching)
- В кешируемый префикс входят: OpenAI-provided instructions, developer messages, tool definitions, история (текст, изображения, документы, аудио); совпадение требует, чтобы весь отрендеренный префикс совпал — там же
- Ломают префикс (таблица «settings affecting the cached prefix»): `model`, `tools` (имена/описания/схемы/**порядок**), `parallel_tool_calls`, `text.format`, `reasoning.effort`, `text.verbosity`, `context_management` (компакция «replaces earlier conversation content… can prevent reuse from the first changed token onward») — там же
- GPT-5.6+: минимум кешируемого префикса **1 024 видимых input-токена** (скрытые system-токены не считаются); явные breakpoints (`prompt_cache_options.mode: "explicit"` + `prompt_cache_breakpoint` на content block); до 4 cache writes на запрос; top-level `instructions` **не может** содержать breakpoint — переиспользуемые инструкции класть в `input_text` внутри developer-сообщения — там же
- Цены записи/чтения (GPT-5.6+): write 1.25× (TTL 30m) или 2.5× (TTL 12h) от обычной input-цены; чтение 0.1× (0.05× на части GPT-6.x); пример: одна запись + одно полное переиспользование = 1.35× против 2× без кеша; 1 запись + 9 чтений = 2.15× против 10× — там же
- Implicit-режим: breakpoint ставится в конце последнего «eligible» сообщения (user; последний tool response в группе; последний developer в начальной серии developer-сообщений); можно добавлять явные breakpoints, не выключая implicit — там же
- GPT-6.2+: top-level `instructions` **дописываются после `input`**, вне кеш-границ, биллятся по uncached-ставке даже при идентичном повторе и не переезжают через `previous_response_id`; reusable-инструкции — в первый developer message — там же (и то же в [Prompt engineering](https://developers.openai.com/api/docs/guides/prompt-engineering))
- Best practices: держать стабильный префикс (timestamps/user-specific — в конец или в поздние сообщения); **preserve conversation history** — аппендить, не переписывать (суммаризация/компакция/truncation сбрасывают переиспользование); менять `reasoning.effort` через `configuration_update` item, а не через top-level параметр, чтобы не переписывать префикс; управлять инструментами append-only (`tool_choice: "none"` вместо удаления, `allowed_tools`, tool search с `defer_loading: true`, `additional_tools`); `prompt_cache_options.prewarm: true` для прогрева; измерять `usage.input_tokens_details.cached_tokens` и `cache_write_tokens` — там же
- `prompt_cache_key`: до GPT-5.6 — стабильный ключ для роутинга связанных запросов (ориентир ~15 req/min на ключ, партиционировать трафик); на GPT-5.6+ не нужен для оптимизации, полезен для раздельного учёта (защита от cache-hit probing между пользователями) — там же
- TTL: `"30m"` (дефолт) vs `"12h"` (для стабильных инструкций/справочников между длинными паузами); можно смешивать на разных breakpoints в одном запросе — там же
- Эмпирика из доки (иллюстративная, не гарантия): single-turn LLM-judge с explicit breakpoint после рубрики — cache-hit ~70%; multi-turn агент с explicit breakpoint после каждого tool result и `prompt_cache_key` — >90% — там же
- «Escape the minimum cacheable length cost trap»: если общий префикс чуть меньше минимума, иногда дешевле **расширить** его полезным стабильным контентом до минимума, чем платить uncached каждый раз; формула break-even приведена — там же

**Состояние диалога и окно:**
- Три способа: ручной массив (stateless, `store: false`), Conversations API (durable object с id, items переживают сессии/устройства), `previous_response_id` (цепочка ответов) — [API: Conversation state](https://developers.openai.com/api/docs/guides/conversation-state)
- При stateless-запросах с reasoning-моделями сохранять **весь** `output` (включая encrypted reasoning items и `phase`): «Replaying the complete output keeps reasoning items and assistant `phase` values intact» — там же
- Ретенция: Response objects хранятся 30 дней по умолчанию (`store:false` отключает); Conversations и их items — без 30-дневного TTL — там же
- Биллинг: «Even when using `previous_response_id`, all previous input tokens for responses in the chain are billed as input tokens» — там же
- Контекстное окно = input + output + reasoning tokens; «Tokens generated in excess of the context window limit may be truncated»; для оценки — tokenizer/tiktoken — там же
- Компакция — рекомендуемый путь вместо ручного усечения (см. раздел Codex); при ручном усечении сохранять префикс: есть отдельный гайд «Keep the prefix unchanged» — [API: Compaction](https://developers.openai.com/api/docs/guides/compaction), [API: Keep the prefix unchanged](https://developers.openai.com/api/docs/guides/keep-prefix-unchanged)

**Agents SDK:**
- Примитивы: Agents (LLM + instructions + tools), handoffs / agents-as-tools, guardrails; плюс sessions (persistent memory), tracing, MCP tool calling, human-in-the-loop, встроенный loop «until the task is complete» — [Agents SDK: Intro](https://openai.github.io/openai-agents-python/)
- Выбор: Responses API напрямую — когда сами владеете loop, tool dispatch и state; SDK — когда нужен runtime для turns, tool execution, guardrails, handoffs, sessions — там же
- Два вида контекста: **local** (`RunContextWrapper`, НЕ отправляется в LLM — данные/зависимости для tools и хуков) и **LLM context** (только то, что попало в историю) — [Agents SDK: Context management](https://openai.github.io/openai-agents-python/context/)
- Способы положить данные в LLM-контекст: instructions (system/developer, могут быть функциями от контекста), input в `Runner.run`, FunctionTool (on-demand), retrieval/web search — там же
- Перенос состояния между ходами: `result.to_input_list()`, `session`, `conversation_id`, `previous_response_id` — явно перечислены как альтернативы — там же
- MCP: встроенная интеграция remote MCP tools рядом с function tools; динамическая фильтрация через `tool_filter`, получающий `ToolFilterContext` с `run_context` — [Agents SDK: Intro](https://openai.github.io/openai-agents-python/), [Context management](https://openai.github.io/openai-agents-python/context/)
- В extensions SDK есть `Tool output trimmer` — отдельный механизм обрезки вывода инструментов — [Agents SDK: Tool output trimmer](https://openai.github.io/openai-agents-python/ref/extensions/tool_output_trimmer/) *(виден в навигации доки; страницу не открывал)*
- Hosted MCP в Responses API: при компакции сохраняется `server_label`, но текущий endpoint и credentials надо передать заново на следующем запросе — [API: Compaction](https://developers.openai.com/api/docs/guides/compaction)

### Inferences
- Разделение «instructions на один ход» vs «developer-сообщение в input» — это не только про приоритет, но и про деньги: на GPT-6.2+ instructions физически дописываются после input, поэтому любой повторяющийся гайденс в instructions гарантированно платится по полной ставке каждый ход.
- Требование append-only истории и стабильного порядка tools объясняет, почему «динамическая сборка промпта» (пересортировка инструментов, вставка timestamp в начало) убивает кеш: кеш сравнивает отрендеренный префикс побайтово, а не семантически.
- Компакция формально конфликтует с кешем (первый изменённый токен обнуляет переиспользование после него), но выигрывает на длинных траекториях: лучше один раз переписать окно, чем упереться в лимит или деградировать на длинном контексте.
- `RunContextWrapper` vs LLM-context — хорошая понятийная рамка: «локальный контекст» ничего не стоит по токенам, поэтому всё, что нужно только коду (policy, dependencies, approvals), должно жить там, а не в промпте.

### Gaps
- Не удалось открыть первичную страницу гайда по hosted MCP в Responses API (несколько вероятных URL вернули 404); утверждения про MCP ограничены тем, что видно в доке компакции (server_label) и в навигации/тексте Agents SDK.
- Не проверял страницу `agent-evals` и не нашёл cookbook-ноутбука именно про context management (см. следующий раздел).
- Не подтверждено, есть ли у `truncation` отдельный параметр Responses API в текущей версии; в доке, которую открывал, усечение описано через компакцию и предупреждение о truncated outputs, а не через параметр `truncation`.

## GPT-5.x prompting guide: структура, краткость, tool preambles, persistence, agentic coding

### Takeaway
Гайды 5.x задают две ортогональные шкалы: **краткость финального ответа** (бюджеты по размеру изменения) и **подробность процесса** (preambles с каденсом, persistence). Ключевой паттерн — не «короче вообще», а «коротко в финале, регулярно и конкретно в процессе». Для Codex-моделей преемственность другая: preambles до 5.3-codex вредны, с 5.3 — обязательны вместе с `phase`.

### Cited Findings
- GPT-5.1 (гайд от 13.11.2025): лучше калибруется под сложность промпта, «consuming far fewer tokens on easy inputs»; более управляем по personality/tone/formatting; есть отдельный параметр `verbosity` — [Cookbook: GPT-5.1 Prompting Guide](https://developers.openai.com/cookbook/examples/gpt-5/gpt-5-1_prompting_guide)
- Бюджеты финального ответа (coding agent), дословно: tiny/small single-file (≤ ~10 строк) — 2–5 предложений или ≤3 буллета, без заголовков, 0–1 сниппет ≤3 строк; medium (одна область/несколько файлов) — ≤6 буллетов или 6–10 предложений, максимум 1–2 сниппета ≤8 строк; large/multi-file — по 1–2 буллета на файл, код только если критично, всего ≤2 сниппета; «Never include before/after pairs, full method bodies, or scrolling code blocks» — [Cookbook: GPT-5.1 Prompting Guide](https://developers.openai.com/cookbook/examples/gpt-5/gpt-5-1_prompting_guide)
- Запрет process-narration: «Do not include process/tooling narration (e.g., build/lint/test attempts, missing yarn/tsc/eslint) unless explicitly requested by the user or it blocks the change. If checks succeed silently, don't mention them» — там же
- Persistence: «Persist until the task is fully handled end-to-end within the current turn whenever feasible: do not stop at analysis or partial fixes; carry changes through implementation, verification, and a clear explanation of outcomes unless the user explicitly pauses or redirects you» — там же
- Если ответ на вопрос «should we do x?» — «yes», надо сразу выполнить действие — там же
- Adaptive politeness: тёплый пользователь — одно краткое подтверждение и назад к работе; high stakes — без подтверждений; не повторять acknowledgments; «Efficiency is respect» — там же
- Tool preambles: модель обучена держать пользователя в курсе планов, инсайтов, решений; при длинной работе — короткая заметка «heads-down» с причиной и когда вернётесь, затем саммари — там же
- Каденс прогресс-апдейтов (GPT-5.1): «every 6 execution steps or 8 tool calls, whichever comes first»; каждый апдейт содержит минимум один конкретный результат, а не только следующие шаги — там же
- Для Codex-моделей до 5.3: preambles/upfront plan в промпте могут вызывать «abrupt stop» — убрать — [Codex Prompting Guide](https://developers.openai.com/cookbook/examples/gpt-5/codex_prompting_guide)
- 5.3-codex: preambles вернулись с явным каденсом (1–3 шага, floor 6 шагов/10 вызовов) и `phase`-контрактом — там же
- Металромптинг: попросить модель предложить правки собственных инструкций, обобщить, проверить eval'ом — там же
- GPT-5.3-codex: рекомендованный reasoning effort «medium» как хороший баланс для интерактивного кодинга; `high`/`xhigh` — для самых сложных задач; «will work autonomously for hours» — там же
- Официальные рекомендации для агентных задач (общий prompt engineering guide): планировать от начала до конца, объяснять major tool calls перед вызовом, трекать прогресс task list; цитата persistence-промпта — [API: Prompt engineering](https://developers.openai.com/api/docs/guides/prompt-engineering)
- Named tools `apply_patch` и `shell` в Responses API снизили долю сбоев apply_patch на 35% — утверждение из вторичной компиляции (prompt-engineering-skill), в первичном Codex-гайде такой цифры не встретил: [CodeAlive: gpt5-family-prompting.md](https://github.com/codealive-ai/prompt-engineering-skill/blob/HEAD/references/gpt5-family-prompting.md) *(помечено как вторичное и непроверенное)*
- Внешняя компиляция эволюции 5.x (GPT-5 → 5.5): reasoning levels расширялись (minimal → none → xhigh), verbosity политики менялись от «steerable» к «concise by default»; для 5.5 заявлен `text.verbosity` API (default medium) — [CodeAlive: gpt5-family-prompting.md](https://github.com/codealive-ai/prompt-engineering-skill/blob/HEAD/references/gpt5-family-prompting.md) *(вторичный источник, не проверено по официальным гайдам 5.2/5.4/5.5)*

### Inferences
- «Brevity по бюджетам» и «preambles по каденсу» решают конфликт, который иначе выглядит противоречием: финальный ответ не должен превращаться в лог, но процесс обязан быть наблюдаемым; поэтому бюджеты применяются к final answer, а не к промежуточным сообщениям.
- Запрет «before/after» и полных тел методов — это экономия контекста на следующем ходу: пользователь и агент не тащат в историю дублирующийся код.
- Persistence-инструкция («do not stop at analysis») — прямое лекарство от failure mode «модель заканчивает ход планом»; в Codex-промпте она усилена «Bias to action» и правилом «Every rollout should conclude with a concrete edit or an explicit blocker».
- Разница 5.1 vs Codex-линейки показывает, что «preambles» — обученное поведение, а не бесплатный трюк: один и тот же текст может улучшить 5.1 и ухудшить Codex-Max.

### Gaps
- Не открывал официальные гайды для GPT-5.2 / 5.4 / 5.5 / 5.6 — сведения о них только из вторичной компиляции, поэтому эволюция linearity не подтверждена.
- Цифра «35% снижение сбоев apply_patch» не найдена в первичном источнике; возможно, она из внутренних материалов, недоступных публично.
- Точные значения `verbosity` по умолчанию для 5.1/5.3-codex в первичных доках не зафиксированы (упоминается только сам параметр).

## Cookbook: примеры для агентов, eval'ов и управления контекстом

### Takeaway
Канонический материал по промптам кодинг-агента живёт в Cookbook: там лежит **полный production system prompt** Codex с инструментами, компакцией и рецептом обрезки tool-вывода — это лучший публичный референс структуры промпта. Отдельной cookbook-главы именно про context management нет: управление контекстом описано в API-гайдах (compaction, prompt caching, conversation state), а eval'ы — в гайде agent-evals, на который ссылается SDK.

### Cited Findings
- Codex Prompting Guide — это cookbook-страница: содержит полный стартовый промпт («Recommended Starter Prompt», выросший из `gpt-5.1-codex-max_prompt.md` в репо openai/codex), схемы инструментов (apply_patch, shell_command, update_plan, view_image), раздел Compaction, Parallel Tool Calling, Tool Response Truncation — [Cookbook: Codex Prompting Guide](https://developers.openai.com/cookbook/examples/gpt-5/codex_prompting_guide)
- Гайд явно позиционирован для тех, кто использует модель напрямую через API «for maximum customizability», с отсылкой к Codex SDK для простых интеграций; лучший референс реализации — open-source codex-cli на GitHub — там же
- Миграционный чеклист для своего harness: (1) взять Codex-Max prompt за базу, критичные фрагменты — autonomy/persistence, codebase exploration, tool use, frontend quality; убрать upfront plan/preambles/status updates; (2) обновить инструменты, включая apply_patch — «This is a major lever» — там же
- GPT-5.1 Prompting Guide также опубликован в Cookbook (дата 13.11.2025), включает финальные форматы, personality, tool preambles, persistence — [Cookbook: GPT-5.1 Prompting Guide](https://developers.openai.com/cookbook/examples/gpt-5/gpt-5-1_prompting_guide)
- Cookbook индексируется по темам; тематическая подборка Codex — `cookbook.openai.com/topic/codex` (упомянута в слайдах Academy) — [OpenAI Academy: Codex 101](https://academy.openai.com/public/clubs/builders-etkn1/resources/codex-101-introduction-and-onboarding-2026-03-18) *(вторичный источник)*
- Eval'ы: Agents SDK позиционирует tracing как способ «turn failures into repeatable workflow evaluations» со ссылкой на гайд `agent-evals` — [Agents SDK: Intro](https://openai.github.io/openai-agents-python/)
- Операционная петля для промптов: pinning model snapshots + собственные тесты/eval-сьюты, чтобы отслеживать поведение при смене модели — [API: Prompt engineering](https://developers.openai.com/api/docs/guides/prompt-engineering)
- Инструменты диагностики кеша: Prompt Caching Dashboard и Prompt Cache Diagnostics tool; метрики — `cached_tokens`, `cache_write_tokens`, hit rate = cached/total input — [API: Prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching)

### Inferences
- Cookbook играет роль «эталонного harness»: вместо абстрактных советов он публикует целиком системный промпт и JSON-схемы инструментов, что делает его пригодным для диффов между версиями модели (что именно OpenAI меняет в промпте при переходе 5.1 → 5.3).
- Отсутствие cookbook-главы по context management — сигнал, что OpenAI считает компакцию API-фичей, а не паттерном промптинга: «правильный» способ уложиться в окно — вызвать endpoint, а не изобретать summarization-промпт.

### Gaps
- Не нашёл и не открывал cookbook-ноутбук, посвящённый именно context management / context engineering; возможно, он существует под другим названием.
- Не открывал страницу `agent-evals`; её содержание (метрики, формат eval'ов) не проверено.
- Тематическая страница `cookbook.openai.com/topic/codex` подтверждена только слайдами Academy, не прямым fetch.
