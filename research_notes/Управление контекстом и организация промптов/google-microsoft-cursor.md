# Google, Microsoft и Cursor: управление контекстом и организация промптов для агентов

Дата сбора: 2026-12-09. Все URL проверены в этот день. Где на странице была видна дата обновления, она указана; где нет — стоит пометка «дата не видна».

## Gemini CLI: иерархия GEMINI.md, импорты, MCP, checkpointing и работа с контекстом; ADK: агенты, инструменты, state

### Takeaway
Gemini CLI строит контекст как слоёный пирог: глобальный `~/.gemini/GEMINI.md` → файлы в workspace и родительских каталогах → just-in-time файлы, которые подхватываются при обращении инструмента к файлу/каталогу; всё найденное конкатенируется и отправляется с каждым промптом. ADK переносит ту же идею на уровень приложения: инструкции агента, инструменты и `session.state` разделены, а длинная история сжимается компакцией по токенам или по числу ходов.

### Cited Findings

**Статус продукта и документации**
- Документация проекта `google-gemini/gemini-cli` (сайт geminicli.com) несёт баннер: «Unpaid tier and Google One users: Gemini CLI was replaced by Antigravity CLI on June 18th, 2026», а также «Gemini CLI has not been optimized for Gemini 4 Neon» — [geminicli.com](https://geminicli.com/docs/cli/gemini-md/), дата не видна (баннер на всех страницах), accessed 2026-12-09. Это важный риск: документация ещё живёт, но продукт для части тарифов заменён.
- Страница `GEMINI.md` обновлена 18 июня 2026 — [geminicli.com/docs/cli/gemini-md](https://geminicli.com/docs/cli/gemini-md/).

**Иерархия GEMINI.md**
- CLI загружает контекст иерархически: (1) глобальный `~/.gemini/GEMINI.md`; (2) файлы `GEMINI.md` в настроенных workspace-каталогах и их родителях; (3) just-in-time (JIT) файлы — когда инструмент обращается к файлу или каталогу, CLI сканирует `GEMINI.md` в этом каталоге и его предках до trusted root. «The CLI concatenates the contents of all found files, and sends them to the model with every prompt» — [geminicli.com/docs/cli/gemini-md](https://geminicli.com/docs/cli/gemini-md/), 2026-06-18.
- JIT-слой задуман, чтобы модель обнаруживала узкоспециальные инструкции компонента только тогда, когда они нужны; счётчик загруженных файлов показывается в футере CLI — там же.
- Порядок разрешения конфликтов между уровнями на странице не описан: сказано только, что всё конкатенируется. Это пробел, а не доказательство приоритета.
- Имя файла настраивается через `context.fileName`; пример самой документации — массив `["AGENTS.md", "CONTEXT.md", "GEMINI.md"]` — [geminicli.com/docs/cli/gemini-md](https://geminicli.com/docs/cli/gemini-md/), 2026-06-18. То есть при такой настройке Gemini CLI читает AGENTS.md как один из context-файлов, но не придаёт ему семантику frontmatter (globs/alwaysApply), как это делают нативные форматы Cursor или Copilot.

**Импорты и модульность**
- `GEMINI.md` поддерживает импорт через `@file.md` с относительными и абсолютными путями; пример: `@./components/instructions.md`, `@../shared/style-guide.md` — [geminicli.com/docs/cli/gemini-md](https://geminicli.com/docs/cli/gemini-md/), 2026-06-18.
- За импорт отвечает отдельный Memory Import Processor — [geminicli.com/docs/reference/memport](https://geminicli.com/docs/reference/memport) (ссылка со страницы; отдельно не открывался).
- Управление: `/memory show` печатает полный конкатенированный контекст, `/memory reload` пересканирует файлы — [geminicli.com/docs/cli/gemini-md](https://geminicli.com/docs/cli/gemini-md/), 2026-06-18; учебный гид добавляет, что `/memory show` показывает «raw text the model receives at the start of the session» и полезен для отладки, почему агент игнорирует правило — [geminicli.com/docs/cli/tutorials/memory-management](https://geminicli.com/docs/cli/tutorials/memory-management/), 2026-05-13.

**MCP-серверы**
- MCP-серверы задаются в `~/.gemini/settings.json` или проектном `.gemini/settings.json` в блоке `mcpServers`; поля `command`, `args`, `env`; переменные окружения подставляются как `${GITHUB_PERSONAL_ACCESS_TOKEN}` — [geminicli.com/docs/cli/tutorials/mcp-setup](https://geminicli.com/docs/cli/tutorials/mcp-setup/), 2026-04-10.
- Проверка и перезагрузка: `/mcp list` показывает статус, `/mcp reload` заставляет CLI заново запросить возможности сервера; в reference упомянуты SSE и HTTP транспорты для удалённых серверов (ссылка на `/docs/tools/mcp-server`) — там же.
- Инструменты MCP появляются у агента как обычные tools с именами вида `mcp_github_list_pull_requests`; отдельного синтаксиса вызова не требуется — там же.

**Checkpointing**
- При approve инструмента, меняющего файловую систему (`write_file`, `replace`), CLI создаёт checkpoint: git-снимок в теневом репозитории `~/.gemini/history/<project_hash>` (не трогает git проекта), историю диалога и сам tool call — [geminicli.com/docs/cli/checkpointing](https://geminicli.com/docs/cli/checkpointing/), 2026-04-10.
- `/restore` откатывает файлы, восстанавливает историю и заново предлагает исходный tool call; `/restore <checkpoint_file>` — конкретный checkpoint. Данные локальны: снимок в shadow repo, история и tool calls — JSON в `~/.gemini/tmp/<project_hash>/checkpoints` — там же.
- По умолчанию выключено; включается только через `settings.json` (`general.checkpointing.enabled`); флаг `--checkpointing` удалён в 0.11.0 — там же.

**Работа с контекстом и памятью**
- Память (memory) — это редактируемые агентом Markdown-файлы: пользователь говорит «Remember that…», агент правит нужный memory-файл, факт загружается в будущих сессиях — [geminicli.com/docs/cli/tutorials/memory-management](https://geminicli.com/docs/cli/tutorials/memory-management/), 2026-05-13.
- Auto Memory (experimental, off by default) в фоне сканирует прошлые сессии и предлагает патчи памяти и `SKILL.md`. Критерии: сессия простаивала ≥3 часов и содержит ≥10 пользовательских сообщений; активные, тривиальные и sub-agent сессии игнорируются. Кандидаты попадают в project-local inbox (`/memory inbox`), применяются только после approve; Auto Memory не может напрямую править `GEMINI.md`, настройки или credentials — [geminicli.com/docs/cli/auto-memory](https://geminicli.com/docs/cli/auto-memory/), 2026-05-13.
- Ограничение Auto Memory: проектные/workspace-инструкции в `GEMINI.md` не извлекаются автоматически; можно предлагать только private project memory, global personal memory и skills — там же.
- Практические советы Google: держать `GEMINI.md` сфокусированным, использовать негативные ограничения («Do not use class components»), периодически удалять устаревшее — [geminicli.com/docs/cli/tutorials/memory-management](https://geminicli.com/docs/cli/tutorials/memory-management/), 2026-05-13.

**ADK: агенты**
- Агент (`LlmAgent`) — «a self-contained execution unit» из модели, инструкций и опциональных инструментов; приложение с более чем одним агентом или исполняемым узлом считается workflow — [google.github.io/adk-docs/agents/](https://google.github.io/adk-docs/agents/), дата не видна, copyright 2026.
- ADK прямо называет причины выходить за пределы одного агента: падение качества следования инструкциям при росте их длины/сложности; превышение контекстного окна; модульность кода; необходимость смешивать детерминированный код с недетерминированным LLM — там же.
- Skills (agentskills.io) позиционируются как расширение возможностей «in a way that works efficiently inside AI context window limits» — там же.

**ADK: инструменты**
- Tool — программная функция со структурированным входом/выходом; типы: function tools (включая agents-as-tools и long-running), built-in (Google Search, code execution, RAG), third-party — [google.github.io/adk-docs/tools-custom/](https://google.github.io/adk-docs/tools-custom/), дата не видна.
- В инструкции агента рекомендуется ссылаться на инструмент по имени функции и описывать: когда его вызывать, как обрабатывать разные возвращаемые значения (error → retry/give up/ask user) и предполагаемую последовательность вызовов — там же.
- `tool_context` инжектится фреймворком после решения LLM; его нельзя включать в docstring, иначе он «can confuse the LLM». Через `tool_context.state` инструмент читает и пишет состояние сессии; изменения трекаются как delta и персистятся — там же.

**ADK: state**
- `session.state` — key-value «scratchpad»; ключи всегда строки, значения должны быть сериализуемыми; сложные объекты (классы, функции, соединения) хранить нельзя — [google.github.io/adk-docs/sessions/state/](https://google.github.io/adk-docs/sessions/state/), дата не видна.
- Префиксы задают область: без префикса — текущая сессия; `user:` — все сессии пользователя в рамках `app_name`; `app:` — все пользователи и сессии приложения; `temp:` — только текущий invocation, не персистится, но разделяется с субагентами в той же цепочке вызовов — там же.
- Персистентность зависит от `SessionService`: `InMemorySessionService` теряет состояние при рестарте, `DatabaseSessionService`/`VertexAiSessionService` сохраняют — там же.
- Значения state можно подставлять в инструкцию через `{key}`; `{key?}` делает ключ опциональным; для литеральных фигурных скобок (JSON) нужен `InstructionProvider`, иначе ADK попытается сделать подстановку — там же.
- Обновлять state рекомендуется через `context.state` (трекается фреймворком) или через `output_key`/`EventActions.state_delta`; прямое изменение `session.state` у объекта, полученного из `SessionService`, обходит event tracking и может привести к потере данных — там же.

**ADK: компакция контекста**
- ADK Context Compaction суммирует старую историю сессии, чтобы снизить latency и стоимость, сохраняя последние взаимодействия — [google.github.io/adk-docs/context/compaction/](https://google.github.io/adk-docs/context/compaction/), дата не видна.
- Две стратегии: token-based (primary safety net; `token_threshold` + `event_retention_size` — сколько последних событий оставить «сырыми») и sliding-window (turn-based; `compaction_interval` + `overlap_size`). Если заданы обе, token-based имеет приоритет и sliding-window пропускается на этом ходу — там же.
- Token-based проверяется перед вызовом модели в SingleFlow через `CompactionRequestProcessor` и ещё раз в `Runner` после invocation; sliding-window — в `Runner` после завершения invocation — там же.
- Можно задать свой summarizer (отдельная модель, например Gemini Flash) и кастомный prompt template с плейсхолдером `{conversation_history}` — там же.
- Поддержка: Python v1.16.0, Go v2.3.0, Java v0.2.0, TypeScript v0.6.0, Kotlin v0.7.0 — там же.

### Inferences
- Слои Gemini CLI оптимизируют баланс «всегда нужное vs редкое»: глобальный и корневой файлы платят токенами каждый ход, JIT — только при касании соответствующего каталога. Это прямая аналогия Cursor `alwaysApply` vs `globs`, но без frontmatter.
- Поскольку Gemini CLI конкатенирует все уровни и не документирует приоритет, конфликтующие инструкции (например, глобальное «no semicolons» и проектное «semicolons») могут оба попасть в промпт. Практический вывод: не дублировать правила на разных уровнях и формулировать их так, чтобы они не противоречили.
- `temp:` state в ADK — это механизм передачи промежуточных данных между инструментами внутри одного invocation без раздувания персистентной истории; его можно рассматривать как «scratchpad на один ход».
- ADK compaction по токенам — более надёжная стратегия, чем по числу ходов, для агентов с большими tool outputs и вставками кода; retention последних событий нужен для разрешения местоимений и локального контекста.
- ADK — редкий пример, когда вендор прямо связывает декомпозицию агента с деградацией instruction following и лимитом контекста; это хороший аргумент против «одного агента с мега-промптом».

### Gaps
- Не проверял, сохраняется ли иерархия `GEMINI.md` и JIT-загрузка в Antigravity CLI, которым Google заменил Gemini CLI для части тарифов; документации Antigravity в рамках этого исследования не открывал.
- Не открывал отдельную страницу Memory Import Processor; неизвестны ограничения импорта (глубина, циклы, максимальный размер).
- ADK docs не дают опубликованной даты; версии поддержки компакции указаны, но дата релиза не зафиксирована.
- Не исследовал, как ADK считает токены для `token_threshold` (токенизатор модели или оценка) и что происходит с tool-call парами при суммаризации.

## Google: prompting guide для Gemini — структура промпта и long-context best practices

### Takeaway
Google рекомендует для Gemini 3+ прямой, хорошо структурированный промпт с явными секциями (XML-теги или Markdown-заголовки), критичными инструкциями в system instruction/начале и — для больших контекстов — порядком «сначала все данные, в самом конце вопрос/инструкция». Few-shot примеры настоятельно рекомендуются, а не считаются опцией.

### Cited Findings

**Базовые принципы Gemini 3**
- «Be precise and direct»: ясная цель, без лишней убеждающей риторики — [ai.google.dev/gemini-api/docs/prompting-strategies](https://ai.google.dev/gemini-api/docs/prompting-strategies), дата не видна; страница уже упоминает Gemini 4 и Gemini 3.6+, то есть актуальна на 2026-12-09.
- «Use consistent structure»: явные разделители, XML-теги (`<context>`, `<task>`) или Markdown-заголовки; выбрать один формат и держать его в пределах промпта — там же.
- «Define parameters»: явно объяснять неоднозначные термины и параметры — там же.
- «Control output verbosity»: Gemini 3 по умолчанию отвечает прямо и кратко; более развёрнутый ответ нужно явно запросить — там же.
- «Prioritize critical instructions»: ключевые поведенческие ограничения, роль и формат вывода — в system instruction или в самом начале user prompt — там же.
- «Structure for long contexts»: «supply all the context first. Place your specific instructions or questions at the very end of the prompt» — там же.
- «Anchor context»: после большого блока данных использовать переходную фразу вроде «Based on the information above…», чтобы связать данные и запрос — там же.

**Шаблоны структуры**
- XML-шаблон: `<role>`, `<constraints>`, `<context>` (помечен как данные, не инструкции), `<task>` — там же.
- Markdown-шаблон: `# Identity`, `# Constraints`, `# Output format` — там же.
- Полный шаблон system instruction: `<role>`, `<instructions>` (Plan → Execute → Validate → Format), `<constraints>` (verbosity/tone), `<output_format>`; user prompt: `<context>`, `<task>`, `<final_instruction>` — там же.
- Для агентов Google предлагает отдельный большой system-instruction шаблон, который требует планировать до любого действия и явно перечисляет измерения: logical dependencies, risk assessment, abductive reasoning, outcome evaluation, information availability, precision/grounding, completeness, persistence, «inhibit your response» — там же. Шаблон заявлен как оценённый исследователями на agentic-бенчмарках.

**Few-shot и порядок**
- «We recommend to always include few-shot examples in your prompts. Prompts without few-shot examples are likely to be less effective» — там же.
- Примеры должны быть согласованы по формату (XML-теги, пробелы, переводы строк, разделители); слишком много примеров ведёт к overfitting — там же.
- Порядок контента может влиять на ответ; Google предлагает экспериментировать с перестановкой `[examples]`, `[context]`, `[input]` — там же. Это не противоречит правилу «контекст сначала, инструкция в конце», а уточняет, что порядок зависит от задачи.

**Декомпозиция и итерации**
- Сложный промпт разбивать на компоненты: одна инструкция на промпт, chain prompts (выход одного — вход следующего), aggregate responses для параллельных задач — там же.
- Итерации: переформулировать, перейти к аналогичной задаче, менять порядок контента — там же.
- Для агентов: настраивать trade-off между стоимостью (latency/tokens) и точностью по трём группам — reasoning/strategy, execution/reliability, interaction/output (adaptability, persistence/recovery, risk assessment, ambiguity handling, verbosity, precision) — там же.

**Модельные параметры**
- Gemini 4 и Gemini 3.6+ игнорируют `temperature`, `top_p`, `top_k` и возвращают deprecation warning headers; в будущем — `400`. Для более ранних Gemini 3 эти параметры нужно держать на дефолтах, иначе деградирует reasoning — там же. Это важно для «детерминизма» промптов: на новых моделях он не достигается через temperature.

### Inferences
- Структура Google (system: role/constraints/output format; user: context → task → final instruction) хорошо ложится на файлы инструкций: стабильные правила — в system-слой (аналог always-on файла), данные задачи — в user-слой, финальная команда — в конец.
- Рекомендация «контекст сначала, вопрос в конце» согласуется с recency bias: модель сильнее реагирует на последние токены. Microsoft формулирует тот же эффект как «repeat instructions at the end». Обе рекомендации сходятся в том, что критичная инструкция должна быть на границе, а не в середине длинного блока.
- Требование «few-shot always» для агентских instruction-файлов означает, что примеры желаемых диффов/команд могут быть важнее абстрактных правил стиля.

### Gaps
- Страница не даёт численных лимитов long-context (сколько токенов, при какой длине деградация); только качественные правила порядка.
- Не проверял отдельные страницы Gemini API по context caching и thinking; влияние кэширования на организацию промпта не исследовано.
- Неясно, применимы ли рекомендации «few-shot always» к Gemini 4 в той же мере: страница обновляется, но явных оговорок для 4-й модели нет.

## Microsoft: AutoGen/AG2, Magentic-One, GitHub Copilot custom instructions и prompt engineering

### Takeaway
Microsoft пережила смену поколений: AutoGen архивирован, его прямым преемником объявлен Microsoft Agent Framework, а AG2 живёт как отдельный open-source проект. Для организации инструкций самый полезный актуальный материал — GitHub Copilot: три типа файлов (repo-wide, path-specific, AGENTS.md), но с важной оговоркой: поддержка AGENTS.md зависит от поверхности. Magentic-One даёт эталон управления контекстом через Task Ledger и Progress Ledger.

### Cited Findings

**AutoGen: статус**
- На главной странице AutoGen: «Project archived and no longer maintained»; Microsoft не предоставляет bug fixes, security fixes, new features или support; «we continue to advise against production use» — [microsoft.github.io/autogen/stable/](https://microsoft.github.io/autogen/stable/), дата не видна, accessed 2026-12-09.
- Там же: новым пользователям начинать с Microsoft Agent Framework; существующим — мигрировать по AutoGen → Agent Framework migration guide — там же.
- Архитектура AutoGen: AgentChat (conversational single/multi-agent), Core (event-driven distributed), Extensions (MCP `McpWorkbench`, OpenAI Assistant, Docker code executor, gRPC runtime), Studio (no-code UI) — там же.
- AutoGen требует Python 3.10+ для AgentChat — там же.

**AG2**
- AG2 (ag2ai/ag2) позиционируется как «The Open-Source AgentOS» для production-ready агентов; ключевые концепции — Conversable Agent, Group Chat, Swarm, tools; есть Playground и «Path to v1.0» — [docs.ag2.ai/latest/](https://docs.ag2.ai/latest/), © 2026, дата не видна.
- На landing page AG2 не упоминает AutoGen и не заявляет формально о происхождении; терминология (Conversable Agent, Group Chat) совпадает с AutoGen 0.2. Связь «AG2 — community continuation of AutoGen 0.2» — это вывод, а не цитата с указанной страницы.
- AG2 documents «built-in conversation patterns» и «seamless human-AI collaboration» как ключевые возможности — там же.

**Microsoft Agent Framework**
- Agent Framework объявлен «the direct successor» и AutoGen, и Semantic Kernel, созданный теми же командами; сочетает простые абстракции AutoGen с enterprise-возможностями Semantic Kernel (session-based state, type safety, middleware, telemetry) — [learn.microsoft.com/en-us/agent-framework/overview/agent-framework-overview](https://learn.microsoft.com/en-us/agent-framework/overview/agent-framework-overview), updated 2026-10-28.
- Четыре области: Agents (LLM + tools + MCP), Harness Agent (planning/todo, context compaction, file access/memory, don't-ask-again tool approval, observability), Workflows (functional/graph), Integrations — там же.
- Foundational blocks: model clients, agent session для state, context providers для памяти, middleware, MCP clients — там же.
- Явная рекомендация: «If you can write a function to handle the task, do that instead of using an AI agent» — там же.

**Magentic-One**
- Magentic-One — generalist multi-agent system для open-ended web/file задач; впервые выпущен в ноябре 2024, позже портирован на `autogen-agentchat`; orchestrator `MagenticOneGroupChat`, агенты `MultimodalWebSurfer`, `FileSurfer`, `MagenticOneCoderAgent`, helper `MagenticOne` — [microsoft.github.io/autogen/stable/user-guide/agentchat-user-guide/magentic-one.html](https://microsoft.github.io/autogen/stable/user-guide/agentchat-user-guide/magentic-one.html), дата не видна.
- Управление контекстом: Orchestrator начинает с плана и ведёт **Task Ledger** (факты и обоснованные предположения), затем на каждом шаге ведёт **Progress Ledger**, где self-reflects о прогрессе и завершённости; если прогресса нет несколько шагов — обновляет Task Ledger и строит новый план. Это внешний цикл (Task Ledger) и внутренний цикл (Progress Ledger) — там же.
- Состав: Orchestrator (декомпозиция, планирование, делегирование, корректировка), WebSurfer (Chromium, accessibility tree + set-of-marks prompting), FileSurfer (markdown preview локальных файлов), Coder (специализирован system prompt), ComputerTerminal (shell для запуска кода и установки библиотек) — там же.
- Модель-агностик; на момент публикации по умолчанию GPT-4o; для Orchestrator рекомендуется сильная reasoning-модель, в экспериментах внешний цикл и Coder работали на o1-preview — там же.
- Предупреждения: запускать в контейнерах, в venv, мониторить логи, human-in-the-loop, ограничивать доступ; Magentic-One «may be susceptible to prompt injection attacks from webpages» — там же.

**GitHub Copilot: типы инструкций**
- Три типа repository custom instructions: repository-wide `.github/copilot-instructions.md`; path-specific `NAME.instructions.md` в `.github/instructions/` (frontmatter `applyTo` с glob); agent instructions `AGENTS.md` в любом месте репозитория, «the nearest AGENTS.md file in the directory tree will take precedence», либо один корневой `CLAUDE.md`/`GEMINI.md` — [docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions](https://docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions), дата не видна, accessed 2026-12-09.
- Path-specific файлы поддерживают `excludeAgent: "code-review"` или `"cloud-agent"`, чтобы не применять инструкцию к одной из поверхностей — там же.
- Инструкции — обычный Markdown; пробелы между инструкциями игнорируются, можно писать абзацем, строками или с пустыми строками — там же.
- Copilot cloud agent умеет сам сгенерировать `copilot-instructions.md` по специальному промпту; в промпте заданы ограничения: не длиннее 2 страниц, не task-specific; цели — снизить вероятность отклонения PR из-за CI, уменьшить bash/build failures, сократить исследование репозитория — там же.

**Copilot: приоритет и поверхности**
- На GitHub.com (Copilot Chat) приоритет: personal → path-specific → repository-wide → agent instructions (`AGENTS.md`) → organization; при этом «all relevant instructions are provided to Copilot» — [docs.github.com/en/copilot/concepts/prompting-and-context/custom-instructions](https://docs.github.com/en/copilot/concepts/prompting-and-context/custom-instructions), дата не видна.
- На большинстве других поверхностей (Copilot CLI, VS Code, Visual Studio) применимые файлы объединяются без общего порядка приоритета — там же.
- Матрица поддержки: Copilot Chat на GitHub.com поддерживает personal/repo-wide/org, но **не** path-specific и **не** AGENTS.md; cloud agent и code review поддерживают repo-wide + path-specific + AGENTS.md/CLAUDE.md/GEMINI.md (code review также REVIEW.md); VS Code Chat поддерживает repo-wide + path-specific + AGENTS.md; JetBrains Chat — personal/repo-wide/path-specific (без agent instructions); Copilot CLI — все четыре типа, включая `~/.copilot/copilot-instructions.md` — [docs.github.com/en/copilot/reference/custom-instructions-support](https://docs.github.com/en/copilot/reference/custom-instructions-support), дата не видна.
- В документации есть несогласованность: раздел precedence для Copilot Chat на GitHub.com перечисляет path-specific и AGENTS.md, а матрица поддержки для того же Chat их не включает (только personal/repo-wide/org). Я не смог установить, что из этого отражает фактическое поведение; при проектировании лучше не полагаться на порядок приоритета для этих двух типов на GitHub.com — [precedence](https://docs.github.com/en/copilot/concepts/prompting-and-context/custom-instructions); [support matrix](https://docs.github.com/en/copilot/reference/custom-instructions-support), даты не видны.
- Code review читает repository instructions, agent instructions и agent skills из **head branch**, а не из base; это позволяет тестировать изменения инструкций в том же PR — [docs.github.com/en/copilot/concepts/prompting-and-context/custom-instructions](https://docs.github.com/en/copilot/concepts/prompting-and-context/custom-instructions), дата не видна.
- «Due to the non-deterministic nature of AI, Copilot may not always follow your custom instructions in exactly the same way» — там же.
- Рекомендации: инструкции короткие, самодостаточные, широко применимые, потому что отправляются с каждым сообщением; для больших репозиториев избегать отсылок к внешним ресурсам, стилевых требований и фиксированной длины ответа — там же.
- Organization instructions поддерживаются только для сессий на GitHub.com (cloud sandboxes/GitHub Actions) и code review; в локальных клиентах — нет; только Copilot Business/Enterprise — там же.
- Есть отдельный механизм prompt files для task-specific инструкций, которые пользователь выбирает вручную, в отличие от custom instructions — там же.

**Microsoft prompt engineering (Azure/Foundry)**
- Гид обновлён 2026-06-05; техники не рекомендуются для reasoning-моделей gpt-5 и o-series — [learn.microsoft.com/en-us/azure/ai-services/openai/concepts/prompt-engineering](https://learn.microsoft.com/en-us/azure/ai-services/openai/concepts/prompt-engineering), updated 2026-06-05.
- Компоненты промпта: instructions, primary content, examples (zero/few-shot), cue (затравка вывода), supporting content (дата, пользователь, предпочтения) — там же.
- «Start with clear instructions»: задача в начале, до контекста и примеров; но для ChatGPT/GPT-4 тесты показали одинаковый результат при переносе инструкции в конец — там же.
- «Repeat instructions at the end»: из-за recency bias информация в конце может влиять сильнее; стоит экспериментировать с повтором инструкции в конце — там же.
- «Prime the output»: затравка вроде «Here's a bulleted list of key points:\n- » задаёт формат — там же.
- «Add clear syntax»: разделители `---`, заголовки капсом, Markdown или XML; модели обучены на большом объёме XML/Markdown — там же.
- «Break the task down», «Use of affordances» (поиск как внешняя возможность), chain-of-thought только для не-reasoning моделей — там же.
- «Specifying the output structure»: просить цитаты; inline-цитаты лучше, чем цитаты в конце, потому что модели нужно предвидеть цитату на меньшем расстоянии — там же.
- Best practices: be specific, be descriptive, double down (повторять инструкцию до и после контента), order matters, give the model an «out» («respond with 'not found' if the answer isn't present») — там же.
- Space efficiency: таблицы экономнее JSON с повторяющимися именами полей; лишние пробелы — отдельные токены — там же.

### Inferences
- Microsoft и Google сходятся в главном: критичная инструкция должна стоять на границе контекста, а не тонуть в середине. Google делает акцент на «инструкция в конце», Microsoft — на «инструкция в начале и повтор в конце»; это два способа использовать один и тот же recency bias.
- Матрица Copilot — иллюстрация того, что «поддержка AGENTS.md» нельзя считать бинарной: один и тот же файл читается cloud agent и code review, но не в Chat на GitHub.com. Для кроссплатформенного репозитория нужен либо `copilot-instructions.md` как базовый слой, либо проверка матрицы для каждой поверхности.
- Magentic-One — пример «контекст-инжиниринга без compaction»: вместо сжатия истории orchestrator ведёт два коротких структурированных документа (Task Ledger, Progress Ledger), которые являются сжатой моделью задачи. Это альтернатива суммаризации, хорошо работающая для длинных многошаговых задач.
- Harness Agent в Microsoft Agent Framework (planning/todo, context compaction, memory) показывает, что эти функции переходят из «паттернов» в стандартную комплектацию агентского runtime.

### Gaps
- Не проверял, как именно AG2 соотносится с AutoGen юридически/исторически; на его docs нет заявления о форке. Формулировку «community continuation» нужно либо подтвердить первоисточником, либо оставить как осторожную гипотезу.
- Не открывал страницы Microsoft Agent Framework про Harness Agent, context providers и compaction; неизвестны алгоритм компакции и формат памяти.
- Матрица Copilot не покрывает не перечисленные среды (например, сторонние IDE); для них поддержка AGENTS.md не установлена.
- Несогласованность между precedence и матрицей поддержки Copilot Chat на GitHub.com не разрешена; какое поведение фактическое, по документации установить нельзя.
- Azure prompt engineering гид явно предупреждает, что примеры тестировались на GPT-4 и могут иначе работать на gpt-4.1/4.5; перенос на gpt-5/o-series ограничен.

## Cursor: формат rules, поддержка AGENTS.md и управление контекстом в agent mode

### Takeaway
На 2026-12-09 Cursor переименован в Grok Build после покупки SpaceX, а `docs.cursor.com` редиректит на документацию Grok Build. Формат правил при этом сохранился: `.cursor/rules/*.mdc` с frontmatter `description`/`globs`/`alwaysApply`, четыре режима активации, плюс `AGENTS.md` в корне и подкаталогах. Контекст в agent mode ведётся явно: кольцо показывает расход по категориям (system prompt, tools, rules, skills, MCP, subagents, summary, conversation), а при заполнении окна старые части разговора сжимаются в summary.

### Cited Findings

**Смена бренда и документации**
- Официальное объявление: «Cursor is now Grok Build»; Cursor становится desktop-приложением Grok Build, TUI получает agent harness Cursor; acquisition завершена в августе 2026 — [grok.com/news/cursor-is-now-grok-build](https://grok.com/news/cursor-is-now-grok-build), published 2026-11-29/30 (страница датирована 2026-11-29, текст говорит о переименовании 30 ноября 2026).
- `docs.cursor.com/context/rules` при fetch 2026-12-09 отдаёт страницу «Rules» в документации Grok Build, но путь и содержимое по-прежнему описывают `.cursor/rules`; в тексте есть разделение «Agents Window» и «Terminal UI», где TUI читает `.grok/rules/`, `.cursor/rules/` и `.claude/rules/` — [cursor.com/docs/context/rules](https://cursor.com/docs/context/rules), дата не видна.
- Это означает: старые ссылки и формат `.mdc` живы, но названия продуктов и поверхности разошлись; при цитировании «Cursor docs» нужно указывать, что это уже Grok Build docs.

**Четыре типа правил**
- Project Rules — `.cursor/rules`, версионируются, scoped по path patterns, manual или relevance; User Rules — глобальные для среды; Team Rules — из dashboard, Team/Enterprise; AGENTS.md — plain markdown как простой альтернативный вариант — [cursor.com/docs/context/rules](https://cursor.com/docs/context/rules), дата не видна.
- «Large language models don't retain memory between completions. Rules provide persistent, reusable context at the prompt level»; при применении содержимое правила включается «at the start of the model context» — там же.
- Precedence: Team Rules → Project Rules → User Rules; все применимые правила объединяются, при конфликте побеждает более ранний источник — там же.

**Анатомия .mdc**
- Project rules — файлы `.mdc`; plain `.md` в `.cursor/rules` игнорируется в Agents Window, потому что нет frontmatter для `description`, `globs`, `alwaysApply` — там же.
- Четыре типа активации: Always Apply (каждая сессия), Apply Intelligently (агент решает по description), Apply to Specific Files (по glob), Apply Manually (@-mention) — там же.
- Таблица взаимодействия полей: `alwaysApply: true` → всегда, globs/description игнорируются; `alwaysApply: false` + globs → auto-attach при совпадении файла в контексте; `alwaysApply: false` + description → агент подтягивает по релевантности; без всего → только @-mention — там же.
- Примеры frontmatter и glob-паттернов (`*`, `**`, `*.ts`, `src/**/*.tsx`, `docs/**/*.md, docs/**/*.mdx`) — там же.

**Ссылки на файлы vs встраивание**
- «Rule content reaches Agent as written. A file mention like `@migration-template.sql` tells Agent where to look, and Agent reads the file with its tools when it needs the content. The file's contents are not inlined into the prompt» — там же.
- Поэтому всё, что должно быть в контексте всегда, нужно писать в теле правила, а не ссылкой — там же.

**AGENTS.md в Cursor/Grok Build**
- `AGENTS.md` поддерживается в корне проекта и подкаталогах; вложенные файлы комбинируются с родительскими, более конкретные инструкции имеют приоритет — там же.
- Пример структуры: корневой `AGENTS.md`, `frontend/AGENTS.md`, `frontend/components/AGENTS.md`, `backend/AGENTS.md` — там же.
- `AGENTS.md` — «plain markdown file without metadata or complex configurations», альтернатива `.cursor/rules` для простых случаев — там же.

**Различие поверхностей (важно)**
- Agents Window читает `.mdc` в `.cursor/rules`; Terminal UI читает `*.md` в `.grok/rules/`, а также `*.md` в `.cursor/rules/` и `.claude/rules/` для совместимости, загружая каждое правило целиком каждую сессию.
- Обратное тоже верно: `.md` в `.cursor/rules` игнорируется Agents Window, а `.mdc` не читается Terminal UI. Правила для обеих поверхностей нужно дублировать в `.grok/rules/*.md` или держать в `AGENTS.md`, который читают обе — там же.
- Это заявлено как «real per-surface differences, not documentation drift» — там же.

**Best practices**
- Держать правило <500 строк; дробить большие правила на композируемые; давать конкретные примеры или ссылки на файлы; избегать расплывчатых указаний; переиспользовать правила вместо повторения промптов — там же.
- Чего избегать: копировать целые style guides (лучше линтер), документировать каждую команду (агент знает npm/git/pytest), добавлять редкие edge cases, дублировать код из репозитория (лучше указать канонический пример) — там же.
- «Start simple. Add rules only when you notice Agent making the same mistake repeatedly» — там же.
- Rules не влияют на Tab и другие AI-функции — там же.

**Управление контекстом в agent mode**
- «Every chat shares a fixed context window with the model. As you add files, run tools, and exchange messages, those tokens fill up. When the window gets close to full, Grok Build compresses older parts of the conversation into a summary to leave more room for new conversation» — [cursor.com/docs/context/mentions](https://cursor.com/docs/context/mentions), дата не видна, accessed 2026-12-09.
- Кольцо контекста рядом с полем ввода показывает заполнение окна; клик открывает breakdown tray с категориями: System prompt, Tools, Rules (project и user rules в промпте), Skills, MCP (инструкции и каталог подключённых серверов), Subagents, Summarized conversation, Conversation — там же.
- @-mentions добавляют в промпт файлы/папки (`@auth.ts`, `@src/components/`), вывод терминалов (`@Terminals`), прошлые чаты (`@Chats`), git-диффы (`@Commit`, `@Branch`) и контекст браузера (`@Browser`). Совет вендора: использовать @, когда relevant files известны; если нет — не указывать, агент найдёт файлы сам через поиск — там же.
- Custom Modes удерживают skill в контексте на каждом ходу, пока режим включён; обычный skill, прикреплённый к сообщению, «fades as the conversation moves on» — там же.
- Agent состоит из трёх компонентов: Instructions (system prompt + rules), Tools, Model; число tool calls за задачу не ограничено — [cursor.com/docs/agent/overview](https://cursor.com/docs/agent/overview), дата не видна.
- Checkpoints сохраняют снимки кодовой базы до значительных изменений; restore откатывает файлы, но «does not remove messages from the conversation» — там же.
- Прямой страницы с заголовком «context management» нет; расход контекста и сжатие описаны на странице Prompting agents, а цена правил следует из их режимов активации на странице Rules — [cursor.com/docs/context/mentions](https://cursor.com/docs/context/mentions); [cursor.com/docs/context/rules](https://cursor.com/docs/context/rules), даты не видны.
- Вложенные `AGENTS.md` и always-apply правила в подкаталогах применяются, когда агент редактирует/создаёт файл в этом подкаталоге, даже если он ещё не читал файл оттуда (это утверждение из стороннего обзора со ссылкой на release notes, не из официальной страницы) — [shattered.io, Cursor Rules Linter, 2026-11-06](https://shattered.io/cursor-rules-linter-agents-md-cursorignore-12-steps-2026/). Помечено как вторичный источник.

### Inferences
- Экономика контекста Cursor явно следует из режимов активации: `alwaysApply` — постоянный налог на каждый запрос; `globs` — платят только релевантные запросы; `description` — дешёвое «меню» с описаниями, пока правило не понадобится; manual — ноль до вызова. Breakdown tray с категорией Rules делает этот налог наблюдаемым.
- Разделение `.mdc` (Agents Window) и `.md` (TUI) — сильный аргумент в пользу `AGENTS.md` как общего слоя: он читается обеими поверхностями, тогда как формат с frontmatter привязан к конкретному UI.
- Правило «ссылки не встраиваются» меняет привычку писать «see styleguide.md»: такой файл не попадёт в промпт, пока агент сам не решит его прочитать. Для гарантированного применения правило должно содержать суть, а ссылка — только указатель.
- Сжатие истории в summary означает, что всегда-включённые правила должны быть короткими и не зависеть от деталей, которые могут быть вытеснены суммаризацией; правила, попавшие в начало системного контекста, вероятно, сохраняются лучше, чем упоминания в середине диалога (последнее — гипотеза, механизм не документирован).

### Gaps
- Неизвестны порог срабатывания суммаризации, формат summary и что именно сохраняется/теряется; документация говорит только «when the window gets close to full».
- Не проверял, переинжектируются ли project/user rules после суммаризации и могут ли они быть вытеснены из контекста.
- Утверждение о загрузке вложенных AGENTS.md «до чтения файла» взято из вторичного обзора; официальную release note не открывал.
- Не проверял, сохранился ли `.cursorrules` и его приоритет в текущей версии; страница Rules его не упоминает.
- Даты публикации страниц Grok Build docs не видны; неизвестно, когда именно правила переехали на `.grok/rules`.

## Общий формирующийся стандарт AGENTS.md и слоистых файлов инструкций

### Takeaway
AGENTS.md стал де-факто кросс-инструментальным форматом: plain Markdown без обязательных полей, вложенные файлы, ближайший к редактируемому файлу выигрывает, явный промпт пользователя перекрывает всё. Вокруг него сложился общий паттерн слоёв: глобальные/командные правила → корень репозитория → подкаталог/пакет → конкретный файл; инструменты добавляют к нему свои механизмы условной активации (glob, description, imports), потому что сам AGENTS.md их не имеет.

### Cited Findings

**Формат и масштаб**
- AGENTS.md — «A simple, open format for guiding coding agents», «README for agents»; используется «over 60k open-source projects» (со ссылкой на GitHub code search) — [agents.md](https://agents.md/), дата не видна, accessed 2026-12-09.
- Нет обязательных полей: «AGENTS.md is just standard Markdown. Use any headings you like; the agent simply parses the text you provide» — там же.
- Популярные разделы: project overview, build/test commands, code style, testing instructions, security considerations; можно добавлять commit/PR guidelines, deployment, Large datasets — там же.
- Для монорепозитория: вложенные AGENTS.md в каждом пакете; «Agents automatically read the nearest file in the directory tree, so the closest one takes precedence»; в OpenAI repo на момент написания было 88 AGENTS.md — там же.
- Конфликты: «The closest AGENTS.md to the edited file wins; explicit user chat prompts override everything» — там же.
- Агент будет пытаться выполнять тестовые команды из AGENTS.md и чинить падения до завершения задачи — там же (FAQ).
- AGENTS.md — «living documentation»; миграция: переименовать и сделать symlink для обратной совместимости (`mv AGENT.md AGENTS.md && ln -s AGENTS.md AGENT.md`) — там же.
- Происхождение: collaborative efforts OpenAI Codex, Amp, Jules (Google), Cursor, Factory; сейчас stewarded by Agentic AI Foundation под Linux Foundation — там же.

**Поддержка в инструментах**
- Список на agents.md включает Codex, Jules, Factory, Aider, goose, opencode, Zed, Warp, VS Code, Devin, UiPath, Junie, Amp, Cursor, RooCode, Gemini CLI, Kilo Code, Phoenix, Semgrep, GitHub Copilot coding agent, Ona, Windsurf, Augment — [agents.md](https://agents.md/), дата не видна.
- Gemini CLI: включается через `.gemini/settings.json` → `{ "context": { "fileName": "AGENTS.md" } }` — там же (FAQ).
- Aider: `read: AGENTS.md` в `.aider.conf.yml` — там же.
- GitHub Copilot: AGENTS.md в любом месте дерева, nearest wins; альтернатива — один корневой CLAUDE.md или GEMINI.md — [docs.github.com/.../add-repository-instructions](https://docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions), дата не видна.
- Cursor/Grok Build: AGENTS.md в корне и подкаталогах, вложенные комбинируются, более конкретные побеждают — [cursor.com/docs/context/rules](https://cursor.com/docs/context/rules), дата не видна.

**Слоистость у разных вендоров**
- Gemini CLI: global → workspace/parents → JIT по каталогу; всё конкатенируется, приоритет не документирован — [geminicli.com/docs/cli/gemini-md](https://geminicli.com/docs/cli/gemini-md/), 2026-06-18.
- Copilot: repo-wide → path-specific → agent instructions; на GitHub.com Chat приоритет personal → path-specific → repo-wide → agent → org; на других поверхностях общего приоритета нет — [docs.github.com/.../custom-instructions](https://docs.github.com/en/copilot/concepts/prompting-and-context/custom-instructions), дата не видна.
- Cursor: Team → Project → User; плюс вложенные AGENTS.md с приоритетом более конкретного — [cursor.com/docs/context/rules](https://cursor.com/docs/context/rules), дата не видна.
- AGENTS.md: ближайший файл выигрывает; явный пользовательский промпт выше всего — [agents.md](https://agents.md/), дата не видна.

**Общие рекомендации, повторяющиеся у вендоров**
- Короткие, самодостаточные, широко применимые инструкции; не превращать файл в энциклопедию — Copilot: «short, self-contained statements», 2 pages max в генераторе — [docs.github.com/.../custom-instructions](https://docs.github.com/en/copilot/concepts/prompting-and-context/custom-instructions); Cursor: <500 строк, «start simple» — [cursor.com/docs/context/rules](https://cursor.com/docs/context/rules); Gemini: «keep it focused», негативные ограничения — [geminicli.com/docs/cli/tutorials/memory-management](https://geminicli.com/docs/cli/tutorials/memory-management/), 2026-05-13.
- Ссылаться на канонические файлы вместо копирования кода/стайлгайдов; но помнить, что Cursor не встраивает содержимое ссылок, а Gemini CLI импортирует `@file.md` в контекст — Cursor: [rules](https://cursor.com/docs/context/rules); Gemini: [gemini-md](https://geminicli.com/docs/cli/gemini-md/), 2026-06-18.
- Условная активация по пути — общий приём: Copilot `applyTo` glob, Cursor `globs`, Gemini JIT по каталогу. Это способ не платить токенами за инструкции, которые нужны редко.
- Явное указание, что инструкции не гарантируют поведение: Copilot прямо пишет о недетерминизме; ADK — о деградации instruction following при росте сложности инструкций.

### Inferences
- Формирующийся стандарт — не «один файл», а контракт из трёх частей: (1) предсказуемое имя и Markdown без схемы; (2) иерархия «ближайший выигрывает»; (3) пользовательский промпт как высший приоритет. Всё остальное (frontmatter, globs, imports) — расширения конкретных инструментов, которые не переносятся автоматически.
- AGENTS.md выигрывает у `.cursor/rules` и `copilot-instructions.md` там, где важна переносимость между инструментами; нативные форматы выигрывают там, где нужна условная активация и контроль токанов. Разумная стратегия — общий AGENTS.md как база + нативные файлы для scoped-правил.
- Разные правила приоритета (Gemini конкатенирует без приоритета, Copilot на большинстве поверхностей не задаёт порядок, Cursor задаёт) означают, что переносить иерархию между инструментами «как есть» рискованно: конфликт может разрешиться иначе.

### Gaps
- AGENTS.md — конвенция, а не формальная спецификация с JSON Schema; страница не описывает синтаксис, валидацию и поведение при конфликтах кроме «closest wins».
- Не проверял, как именно Agentic AI Foundation управляет стандартом и есть ли roadmap/versioning; ссылка ведёт на aaif.io, отдельно не открывал.
- Не установлено, читает ли Claude Code AGENTS.md нативно по состоянию на 2026-12-09; вторичные обзоры утверждают, что нет (только CLAUDE.md + импорт), но первоисточник Anthropic в этом исследовании не проверялся.
- Не проверял поддержку AGENTS.md в Antigravity CLI, Windsurf, Zed и других инструментах из списка; список на agents.md — заявление самого проекта, не независимая проверка.
