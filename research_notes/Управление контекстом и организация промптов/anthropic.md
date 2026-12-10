# Anthropic: управление контекстом и организация промптов для coding-агентов

> Все ссылки проверены 2026-12-09. Документация Claude Code — живая (в тексте встречаются версии v2.1.2xx–v2.1.3xx), поэтому это снимок состояния на декабрь 2026.
>
> О датах: после миграции блога Anthropic на страницах engineering-постов дата публикации не отображается. Даты ниже — по индексу/архиву блога (возможен сдвиг на день из-за таймзоны); для «Introducing advanced tool use» дата (Nov 24, 2025) подтверждена на самой странице. Даты docs — это дата доступа, а не публикации.

## Что «Building effective agents», «Effective context engineering» и prompt-engineering docs рекомендуют для системных промптов, инструментов и длинного горизонта

### Takeaway

Anthropic формулирует контекст как конечный «бюджет внимания», а не как бесплатное хранилище: цель — минимальный набор высокосигнальных токенов. Системный промпт должен быть на «правильной высоте» (конкретные эвристики, а не жёсткая логика и не общие слова), разбит на явные секции; инструменты — проектироваться как интерфейс (ACI), а не оборачивать каждый API-эндпоинт; длинный горизонт закрывается не большим окном, а компакцией, внешними заметками и субагентами.

### Cited Findings

**Системный промпт**

- «Context engineering» определён как набор стратегий курирования и поддержания оптимального набора токенов во время инференса, включая всё, что попадает в контекст помимо промпта: системные инструкции, инструменты, MCP, внешние данные, историю сообщений — [Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) (29 сен 2025).
- Главный принцип: «finding the smallest possible set of high-signal tokens that maximize the likelihood of some desired outcome» — там же.
- «Right altitude» системного промпта — зона между двумя провалами: (1) захардкоженная хрупкая логика, (2) расплывчатые общие указания, которые «falsely assumes shared context». Оптимум: «specific enough to guide behavior effectively, yet flexible enough to provide the model with strong heuristics» — там же.
- Промпт рекомендуется организовывать в отдельные секции (`<background_information>`, `<instructions>`, `## Tool guidance`, `## Output description`) и разделять их XML-тегами или Markdown-заголовками; «the exact formatting of prompts is likely becoming less important as models become more capable» — там же.
- Стремиться к минимальному набору информации, но «minimal does not necessarily mean short»: агенту всё равно нужно достаточно информации upfront. Метод: начать с минимального промпта на лучшей модели, затем добавлять инструкции и примеры по наблюдаемым failure modes — там же.
- Few-shot: «curate a set of diverse, canonical examples», а не «laundry list of edge cases»; примеры — «the pictures worth a thousand words» — там же.
- Prompting best practices: быть ясным и прямым; тест — показать промпт коллеге без контекста, «if they'd be confused, Claude will be too»; давать мотивацию/причину инструкции («your response will be read aloud by a TTS engine, so never use ellipses»), потому что модель обобщает из объяснения — [Prompting best practices](https://docs.claude.com/en/docs/build-with-claude/prompt-engineering/system-prompts) (docs, доступ 2026-12-09).
- Примеры должны быть relevant, diverse, structured: оборачивать в `<example>` / `<examples>` — там же. XML-теги — для однозначного разбора смешанных инструкций, контекста, примеров и входных данных; вложенность для иерархии (`<documents><document index="n">`) — там же.
- Роль в системном промпте: даже одного предложения достаточно, чтобы сфокусировать поведение и тон — там же.
- Long context (20k+ токенов): длинные данные ставить в начало промпта, выше запроса и инструкций; оборачивать каждый документ в `<document>` с `<source>` и `<document_content>`; просить модель сначала цитировать релевантные фрагменты, потом отвечать — там же.

**Определения инструментов (tool definitions)**

- «Tools are a new kind of software which reflects a contract between deterministic systems and non-deterministic agents» — [Writing effective tools for agents — with agents](https://www.anthropic.com/engineering/writing-tools-for-agents) (11 сен 2025).
- Инвестировать в agent-computer interface (ACI) столько же, сколько в HCI; хорошее описание инструмента включает «example usage, edge cases, input format requirements, and clear boundaries from other tools» — [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents) (дек 2024; страница сама отмечает, что ландшафт изменился «since December 2024»).
- Poka-yoke: менять аргументы так, чтобы ошибиться было труднее. В агенте для SWE-bench команда потратила больше времени на оптимизацию инструментов, чем на общий промпт; после перехода на обязательные абсолютные пути модель перестала ошибаться с относительными — там же.
- Формат инструмента: дать модели токены «подумать» до записи; держать формат близким к естественному тексту; избегать overhead вроде подсчёта строк в diff или экранирования кода в JSON — там же.
- Самый частый failure mode — «bloated tool sets» с неоднозначными точками выбора: «If a human engineer can’t definitively say which tool should be used in a given situation, an AI agent can’t be expected to do better» — Effective context engineering.
- Не оборачивать каждый существующий API-эндпоинт: инструмент `list_contacts` заставляет агента читать всю адресную книгу токен за токеном; лучше `search_contacts` или `message_contact`. «More tools don’t always lead to better outcomes» — Writing effective tools.
- Namespacing: группировать инструменты по общим префиксам (например, по серверам), чтобы границы функциональности были очевидны — там же.
- Ответы инструментов оптимизировать под токены: пагинация, фильтрация, краткие идентификаторы вместо вложенных структур; ошибки — actionable, с подсказкой, что делать дальше — там же.
- Оценка инструментов: генерировать реалистичные многошаговые задачи (не «песочные»), гонять агентный loop, логировать reasoning/feedback, число вызовов, ошибки, токены; смотреть не только на успех, но и на «where agents get stumped» — там же.
- Переписывание описания инструмента агентом дало «40% decrease in task completion time» для последующих агентов — [How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system) (13 июн 2025).
- Масштаб проблемы: 5 MCP-серверов (GitHub 35 инструментов ≈26K токенов, Slack 11 ≈21K, Sentry 5 ≈3K, Grafana 5 ≈3K, Splunk 2 ≈2K) — 58 инструментов ≈55K токенов до начала разговора; в Anthropic наблюдали 134K токенов определений до оптимизации — [Introducing advanced tool use](https://www.anthropic.com/engineering/advanced-tool-use) (24 ноя 2025).
- Tool Search Tool: upfront грузится только сам поиск (~500 токенов), потом 3–5 релевантных инструментов (~3K) — итого ~8.7K вместо ~77K, «85% reduction», сохранение 95% окна. Точность на MCP-eval: Opus 4 49%→74%, Opus 4.5 79.5%→88.1% — там же.
- Programmatic Tool Calling: промежуточные результаты обрабатываются кодом в sandbox, модель видит только финал; пример с 2 000+ строк расходов — «200KB of raw expense data to just 1KB of results» — там же.
- Tool Use Examples: JSON-схема описывает структуру, но не паттерны использования; примеры показывают, когда включать опциональные параметры и какие комбинации осмысленны — там же.
- Code execution with MCP: представить MCP-серверы как дерево файлов с кодом, агент читает только нужные определения; в примере расход упал со 150 000 до 2 000 токенов (−98.7%) — [Code execution with MCP](https://www.anthropic.com/engineering/code-execution-with-mcp) (4 ноя 2025).

**Длинный горизонт (long-horizon context)**

- Определение long-horizon задач: последовательность действий, где число токенов превышает окно (миграции кода, большие исследования). «Waiting for larger context windows might seem like an obvious tactic», но окна любого размера подвержены context pollution и проблемам релевантности — Effective context engineering.
- Три техники: compaction, structured note-taking (agentic memory), multi-agent architectures — там же.
- Compaction в Claude Code: история передаётся модели для суммаризации; сохраняются архитектурные решения, нерешённые баги, детали реализации; отбрасываются избыточные выводы инструментов; агент продолжает с сжатым контекстом «plus the five most recently accessed files» — там же.
- Настройка компакции: сначала максимизировать recall (промпт ловит всё релевантное), потом повышать precision; «overly aggressive compaction can result in the loss of subtle but critical context whose importance only becomes apparent later» — там же.
- Самый безопасный лёгкий вариант — tool result clearing; запущен как фича Claude Developer Platform — там же (см. также [Context editing](https://docs.claude.com/en/docs/build-with-claude/context-editing): стратегии `clear_tool_uses_20250919`, `clear_thinking_20251015`, порог по input tokens, `keep`, `clear_at_least`, `exclude_tools`).
- Structured note-taking: агент пишет заметки вне окна (TODO-лист, `NOTES.md`) и подтягивает их позже; пример Claude в Pokémon — точные tallies на тысячи шагов, карты исследованных регионов, стратегические заметки, продолжение после сброса контекста — Effective context engineering.
- Memory tool в public beta (запущен с Sonnet 4.5) — файловая система для хранения знаний вне окна, проектного состояния между сессиями — там же.
- Субагенты: каждый исследует «tens of thousands of tokens or more», но возвращает «often 1,000-2,000 tokens» конденсированного резюме; разделение ответственности, детальный поиск изолирован — там же.
- Матрица выбора: compaction — для задач с интенсивным back-and-forth; note-taking — для итеративной разработки с явными вехами; multi-agent — для сложного исследования с параллельным изучением — там же.
- Just-in-time retrieval: агент держит лёгкие идентификаторы (пути, запросы, ссылки) и подгружает данные инструментами; Claude Code пишет целевые запросы и использует `head`/`tail`, не загружая объекты целиком. Метаданные (имена файлов, папки, таймстампы) сами несут сигнал о назначении — там же.
- Progressive disclosure: агент собирает понимание слой за слоем, держит в рабочей памяти только необходимое; trade-off — runtime-исследование медленнее предварительной выборки, нужны хорошие инструменты и эвристики — там же.
- Гибрид: Claude Code «naively» кладёт `CLAUDE.md` в контекст upfront, а `glob`/`grep` дают just-in-time навигацию, обходя устаревшие индексы и AST — там же.
- Multi-agent research: Opus 4 lead + Sonnet 4 subagents дали +90.2% к single-agent Opus 4 на внутреннем research-eval; 3 фактора объяснили 95% дисперсии на BrowseComp, из них token usage — 80%; агенты тратят ~4× токенов чата, multi-agent — ~15× — Multi-agent research system.
- Multi-agent не бесплатен и не универсален: «most coding tasks involve fewer truly parallelizable tasks than research, and LLM agents are not yet great at coordinating and delegating to other agents in real time» — там же.
- Делегирование надо учить промптом: субагенту нужны objective, output format, guidance on tools/sources, clear task boundaries; иначе дублирование и пробелы. Правила масштабирования усилий: простой факт — 1 агент, 3–10 вызовов; сравнение — 2–4 субагента по 10–15 вызовов; сложное исследование — >10 субагентов с разделёнными зонами — там же.

### Inferences

- «Правильная высота» на практике = декларативные правила + 1–2 канонических примера на класс задач; процедуры (release, review, миграции) выносить из системного промпта в skill, иначе он либо хрупкий, либо слишком общий.
- Определения инструментов — такой же артефакт дизайна, как API: бюджет токенов на них надо считать до подключения серверов, а не после.
- Для coding-агента «большое окно» не отменяет компакцию: цена — не только лимит, но и деградация внимания (см. раздел про context rot).
- Порядок слоёв контекста должен быть стабильным: сначала редко меняющееся (системный промпт, определения инструментов, проектные инструкции), потом разговор. Это одновременно требование prompt caching (раздел 3).

### Gaps

- Anthropic не публикует шаблон системного промпта для coding-агента и не раскрывает системный промпт Claude Code; есть только принципы.
- Нет официальной количественной оценки, сколько именно качества теряется при компакции и как это зависит от задачи.
- Цифры Skills/Tool Search — внутренние измерения Anthropic, независимого воспроизведения не найдено.

## Как работают Agent Skills: SKILL.md, progressive disclosure, skills vs tools vs subagents

### Takeaway

Skill — это папка с `SKILL.md` (YAML `name` + `description`), которая живёт в файловой системе агента. Работает за счёт progressive disclosure: в системный промпт всегда попадают только имя и описание (~100 токенов), тело (`<5k` токенов) читается по триггеру, а файлы и скрипты — только по необходимости, поэтому общий объём вложений практически не ограничен. Skill — это знание, загружаемое в текущий контекст; subagent — изоляция контекста; MCP — доступ к внешним системам; это разные оси, а не конкуренты.

### Cited Findings

- Определение: «Agent Skills are modular capabilities… Each Skill packages instructions, metadata, and optional resources (scripts, templates)» — [Agent Skills overview](https://docs.claude.com/en/docs/agents-and-tools/agent-skills/overview) (docs, доступ 2026-12-09).
- Анатомия: директория + `SKILL.md`; обязательные поля `name` (≤64 символа, lowercase/цифры/дефисы, без XML, без слов `anthropic`/`claude`) и `description` (непустой, ≤1024 символа, без XML). `description` должен говорить и что делает skill, и когда его применять — там же.
- Уровни загрузки: Level 1 metadata — всегда, ~100 токенов на skill; Level 2 — тело `SKILL.md` при триггере, «Under 5k tokens»; Level 3+ — файлы и скрипты, «None until accessed»; скрипты исполняются через bash, в контекст попадает только их вывод — там же.
- Следствие: «you can install many Skills without context penalty»; «no practical limit on bundled content»; файлы не стоят токенов, пока не прочитаны — там же.
- Механика: при триггере Claude вызывает `bash: cat .../SKILL.md`; если инструкции ссылаются на `FORMS.md`/`REFERENCE.md`, читает их отдельно; код скрипта в контекст не попадает — там же.
- Engineering-обоснование: «At startup, the agent pre-loads the name and description of every installed skill into its system prompt»; progressive disclosure — «the core design principle», аналогия с manual: table of contents → chapters → appendix — [Equipping agents for the real world with Agent Skills](https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills) (16 окт 2025).
- Авторинг: начинать с evaluation и конкретных провалов; когда `SKILL.md` разрастается — дробить на файлы; если контексты взаимоисключающие — держать пути раздельно, это снижает токены; код может быть и инструментом, и документацией, но должно быть ясно, что запускать, а что читать — там же.
- «Think from Claude’s perspective»: следить за неожиданными траекториями и переиспользованием контекста; особое внимание `name` и `description`, потому что именно по ним принимается решение о триггере — там же.
- Итерация с Claude: просить его самого фиксировать успешные подходы и типичные ошибки в skill — там же.
- Безопасность: skill может исполнять код и вызывать инструменты, поэтому ставить только из доверенных источников, аудировать `SKILL.md`, скрипты, изображения; внешние URL — особый риск (prompt injection через загруженный контент) — Skills overview; там же отмечено, что в Claude Code у skills полный сетевой доступ, в API — сеть запрещена и пакеты не устанавливаются.
- Skills vs prompts vs Projects vs subagents vs MCP (сравнительная таблица Anthropic): skill даёт «procedural knowledge», prompt — «sequential instructions», Project — «background knowledge», subagent — «task delegation», MCP — «tool connectivity»; skill персистентен на всю беседу, prompt — на один ход, Project — на проект, subagent — на сессию, MCP — постоянное подключение; skill загружается динамически, MCP доступен всегда — [Skills explained: How Skills compares to prompts, Projects, MCP, and subagents](https://claude.com/blog/skills-explained) (дата в поисковой выдаче 2026-03-04; на странице дата не отображается).
- Skills vs subagents (Claude Code docs): skill — «Reusable content, reference docs, repeatable tasks», добавляет контент в основной контекст; subagent — «Isolated execution context that returns summarized results», нужен для изоляции контекста и параллелизма — [Extend Claude Code](https://code.claude.com/docs/en/features-overview).
- Subagent может предзагрузить skill: для этого в его frontmatter есть поле `skills`, а не список `Skill` в `tools` — [Create custom subagents](https://code.claude.com/docs/en/sub-agents).
- Skills можно комбинировать: «Compose capabilities: Combine Skills for complex, multistep tasks» — Skills overview.
- Октябрь 2026: Anthropic передала Agent Skills в Agentic AI Foundation — [анонс](https://www.anthropic.com/news/donating-agent-skills-to-the-agentic-ai-foundation) (22 окт 2026, по sitemap; содержание анонса не проверялось).

### Inferences

- `description` — это фактически API-контракт skill: плохое описание = skill никогда не триггерится или триггерится не там. Его надо писать как «что + когда», а не как маркетинговое название.
- Skill — механизм «подгрузки знаний», subagent — «изоляции работы». Если задача читает 20 файлов и возвращает вывод на 10 строк — это subagent; если задача требует процедуры на 200 строк — это skill.
- «Скрипт вместо инструкции» — самый недооценённый приём: детерминизм + ноль токенов на код, только вывод.
- Внешние skill'ы — это исполняемый код в контексте агента; модель угроз такая же, как у плагинов.

### Gaps

- Нет опубликованных данных, как часто модели ошибаются в выборе skill при большом каталоге (десятки/сотни skills) и как это зависит от формулировки `description`.
- Не опубликовано, как Skills соотносятся с `CLAUDE.md` по приоритету при конфликте инструкций (кроме общего «skill загружается по триггеру»).
- Не проверено, что анонс о передаче Agent Skills в Agentic AI Foundation меняет что-то в поведении продукта; это организационный, а не технический факт.

## Как Claude Code организует контекст: иерархия CLAUDE.md и импорты, субагенты, компакция, memory, prompt caching

### Takeaway

Claude Code собирает контекст слоями: системный промпт и определения инструментов → проектные инструкции (`CLAUDE.md`, auto memory, rules) → разговор. `CLAUDE.md` грузится целиком каждую сессию (поэтому ≤200 строк), вложенные файлы — по мере работы в подкаталогах, импорты `@path` не экономят контекст. Долгую сессию держат auto-compaction + `/compact` с фокусом, а сохраняемость обеспечивают только файлы на диске; prompt caching превращает стабильность префикса в архитектурное требование.

### Cited Findings

**Что загружается до первого сообщения (пример из docs, иллюстративные токены)**

- System prompt 4 200; auto memory `MEMORY.md` 680; environment info 280; MCP tool names 120; skill descriptions 450; `~/.claude/CLAUDE.md` 320; project `CLAUDE.md` 1 800 — [Explore the context window](https://code.claude.com/docs/en/context-window).
- Auto memory: заметки, которые Claude пишет сам, хранятся per git repository в `~/.claude/projects/`; «The first 200 lines or 25 KB of the `MEMORY.md` index loads at session start» — [Glossary](https://code.claude.com/docs/en/glossary).
- Auto memory переживает компакцию и переинжектится с диска — context-window.

**Иерархия CLAUDE.md**

- Файлы грузятся из текущей директории и всех родителей; корень файловой системы пропускается; все найденные файлы конкатенируются, а не переопределяют друг друга; порядок — от самого широкого к самому конкретному, `CLAUDE.local.md` идёт после `CLAUDE.md` в той же директории — [How Claude remembers your project](https://code.claude.com/docs/en/memory).
- Файлы в подкаталогах ниже рабочей директории не грузятся при старте: каждый загружается, когда Claude читает/пишет/редактирует другой файл в этом подкаталоге (включая `cat`/`head` как чтение) — там же.
- Импорты: `@path/to/import`, относительные пути разрешаются от файла с импортом, рекурсия до 4 хопов; пути с пробелами — с `\ `; в бэктиках импорт не парсится; код-спаны и fenced code blocks пропускаются — там же.
- Важно: «Imports help you organize a long file but don’t reduce its context cost, because imported files load together with the CLAUDE.md that imports them» — там же.
- Размер: «target under 200 lines per CLAUDE.md file. Longer files consume more context and reduce adherence»; противоречия между инструкциями опасны, потому что Claude может выбрать любую; `/doctor prompt-audit` ищет устаревшие/противоречивые инструкции — там же.
- `CLAUDE.local.md` — личные проектные настройки, добавлять в `.gitignore`; для нескольких worktree личный файл импортируют из home — там же.
- `.claude/rules/*.md`: rules без `paths` грузятся на старте с приоритетом `.claude/CLAUDE.md`; rules с YAML `paths:` грузятся, когда Claude читает/пишет/редактирует подходящий файл; это способ не платить контекстом за правила, нужные только в части кода — там же.
- Managed `CLAUDE.md` (организационный) грузится раньше user/project и не может быть исключён `claudeMdExcludes`; настройки — жёсткое принуждение, `CLAUDE.md` — только руководство — там же.
- Практика: `CLAUDE.md` должен содержать только то, что Claude не может узнать из кода: команды проверки, «misleading» места, решения вне репозитория, то, что приходилось исправлять дважды; «every line in it takes a little of Claude’s attention on every task» — [Best practices for Claude Code](https://www.anthropic.com/engineering/claude-code-best-practices) (URL редиректит на актуальную docs-страницу; доступ 2026-12-09).
- Там же: если строка игнорируется — либо файл слишком длинный, либо это правило без исключений, и ему место в hook; `IMPORTANT` не лечит.
- `/init` генерирует стартовый `CLAUDE.md`; `/context all` показывает, что реально загрузилось, включая Memory files — memory docs; best practices.

**Субагенты**

- Субагент — отдельное контекстное окно, свой системный промпт, свой набор инструментов и permission rules; отправляет собственные запросы, которые считаются в общий usage — [Create custom subagents](https://code.claude.com/docs/en/sub-agents).
- Описания субагентов занимают контекст: при суммарном размере описаний (кроме встроенных) >15 000 токенов Claude Code показывает предупреждение; детали надо переносить в системный промпт субагента, который грузится только при запуске — там же.
- Встроенные: Explore (поиск по коду, не меняет файлы, уровни thoroughness quick/medium/very thorough), Plan (research для plan mode, без Edit/Write), General-purpose; Explore и Plan стартуют без `CLAUDE.md` и git status snapshot, «to keep research fast and inexpensive» — там же.
- Субагент получает свой системный промпт плюс базовые детали окружения (working directory), но не системный промпт Claude Code — там же.
- Frontmatter: `tools`/`disallowedTools` (ограничение реально обеспечивается harness, а не просьбой в промпте), `model` (sonnet/opus/haiku/inherit), `maxTurns`, `autoCompactWindow`, `isolation: worktree`, `skills` — там же.
- Зачем: сохранить основной контекст, ограничить инструменты, переиспользовать конфигурацию, специализировать промпт, сэкономить на модели (Haiku) — там же.
- Цена: «every subagent sends its own requests and they count against the same usage»; свежий субагент сначала собирает контекст, которого уже нет в основном, поэтому может быть медленнее — best practices.
- Практика: просить короткие резюме обратно, «so twenty results don’t fill your context anyway» — best practices.

**Компакция**

- Auto-compaction запускается при приближении к auto-compact window; `/compact` можно запустить вручную с фокусом (`/compact keep the API changes and the test commands`); `/autocompact 500k` меняет порог; `/rewind` → «Summarize from here/up to here» сжимает часть разговора — context-window; [Manage costs effectively](https://code.claude.com/docs/en/costs).
- После компакции: системный промпт и output style применяются; project-root `CLAUDE.md` и unscoped rules переинжектятся с диска; auto memory переинжектится; описания skills пересобираются (v2.1.304+); git status snapshot обновляется; план из plan mode переинжектится; rules с `paths:` и nested `CLAUDE.md` перезагружаются on demand; до пяти файлов перечитываются, «most recently modified first», файл >5 000 токенов возвращается как path reference; тела вызванных skills переинжектятся с лимитом 5 000 токенов на skill и 25 000 суммарно, старые отбрасываются; фоновые команды и subagents продолжают работать — context-window.
- Не переживает: path-scoped rules и nested `CLAUDE.md` суммируются вместе с разговором; «instructions given only in conversation may not [survive]» — glossary; контекст, добавленный hooks, суммируется — context-window.
- Цена компакции: «`/compact` is itself a big request, since it reads the whole conversation to summarize it, and even more so once the cache has expired»; `/clear` бесплатен — best practices; costs.
- Кастомные инструкции компакции можно держать в `CLAUDE.md` (`# Compact instructions`), например «focus on test output and code changes» — costs.
- На 1-часовом кэше сессия >~200K токенов, которая простаивает, компактится незадолго до истечения кэша — best practices.
- Триггеры: «a context or auto-compact warning: not a usage limit… point the developer at reduce token usage» — costs.

**Prompt caching**

- Кэш работает по префиксу: `tools` → `system` → `messages`; изменение где угодно в префиксе пересчитывает всё после него; «There is no per-file or per-segment caching» — [Prompt caching](https://docs.claude.com/en/docs/build-with-claude/prompt-caching); [How Claude Code uses prompt caching](https://code.claude.com/docs/en/prompt-caching).
- Claude Code упорядочивает запрос так, чтобы редко меняющееся шло первым: system prompt + tool definitions → project context (CLAUDE.md, auto memory, unscoped rules) → conversation — Claude Code prompt-caching.
- Инвалидация: смена модели (у каждой модели свой кэш), смена effort, fast mode, подключение/удаление MCP-сервера, включение/выключение плагина, запрет целого инструмента, компакция, накопление изображений, апгрейд Claude Code — там же.
- Plan mode и загрузка skills добавляются как сообщения разговора, чтобы не ломать кэшированный префикс — там же.
- TTL: 5 минут по умолчанию, 1 час за доплату (2× базовой цены input); кэш обновляется при использовании бесплатно; до 4 explicit breakpoints; automatic caching ставит breakpoint на последний cacheable block и двигает его вперёд — platform prompt-caching.
- В Claude Code: 1 час на подписке, 5 минут на API-ключе/облаке/credits; субагенты получают 5 минут, если не изменить — best practices.
- Практика: выбирать модель и effort в начале сессии, `/compact` — на естественных границах задач; «The fewer changes you make mid-task, the higher your cache hit rate» — Claude Code prompt-caching.
- `/usage` показывает cache hit rate, misses, «expected rebuilds (compaction or tool-result clearing)», warm/cold и атрибуцию по skills/subagents/plugins/MCP — costs.

**Прочая организация**

- MCP-серверы добавляют имена инструментов и инструкции в контекст, даже когда не используются; неиспользуемые лучше отключать — best practices.
- `/clear` между несвязанными задачами; `/rename` + `/resume` вместо хранения всего в одной сессии — costs.
- `/usage` разбивает расход по skill/subagent/plugin/MCP и предлагает правки (например, «Trim CLAUDE.md · 49k tokens per request») — costs.
- `/doctor prompt-audit` проверяет `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, rules, skills, commands, subagents, output styles на устаревшие/противоречивые инструкции — memory docs.
- `AGENTS.md` читается как проектные инструкции, если нет `CLAUDE.md`; можно настроить чтение обоих — glossary.

### Inferences

- `CLAUDE.md` — единственный курируемый человеком слой, который гарантированно переживает компакцию. Всё, что должно выжить, живёт в файле, а не в разговоре.
- Импорты `@` — организация, а не экономия: если файл нужен всегда, он стоит токенов всегда. Реальная экономия — `paths:` rules и skills.
- Порядок «static → dynamic» — не стиль, а условие попадания в кэш; смена модели/effort/MCP посреди задачи стоит полного пересчёта.
- Субагент — не «более умный агент», а «другой контекст»; выигрыш только если промежуточные чтения действительно не нужны основному разговору.
- Компакция — lossy-операция с ненулевой ценой запроса; её надо ставить на границах задач, а не как аварийный тормоз.

### Gaps

- Нет опубликованного описания алгоритма выбора, что именно сохранять при auto-compaction (кроме списка категорий в docs и блоге).
- Нет данных о качестве суммаризации на код-задачах (например, сколько багов/решений теряется).
- Точные значения auto-compact window по умолчанию не приведены (только команда `/autocompact` и ссылка на model-config); в заметках их нет.
- Не раскрыто, как именно `MEMORY.md` обновляется и что попадает в первые 200 строк/25 KB.

## Что практика MCP говорит об организации tools, resources и prompts на стороне клиента

### Takeaway

MCP различает три примитива с разным управлением: tools — model-controlled, resources — application-driven, prompts — user-controlled. Клиент (host) отвечает за то, что попадёт в контекст, и именно на клиенте лежит основная работа по бюджету: не грузить все определения, namespace'ить, отключать неиспользуемые серверы, фильтровать результаты, а при больших каталогах — использовать поиск инструментов или code execution.

### Cited Findings

- Архитектура host/client/server: host создаёт клиентов, контролирует permissions и lifecycle, агрегирует контекст; каждый клиент — 1:1 к серверу, stateful session; серверы экспонируют resources, tools, prompts — [Architecture (MCP spec 2025-06-18)](https://modelcontextprotocol.io/specification/2025-06-18/architecture).
- Tools: «designed to be model-controlled», модель обнаруживает и вызывает их сама; для безопасности «there SHOULD always be a human in the loop with the ability to deny tool invocations»; клиенты MUST считать tool annotations недоверенными, если сервер не доверенный — [Tools](https://modelcontextprotocol.io/specification/2025-06-18/server/tools).
- Resources: «designed to be application-driven»; host решает, как включать контекст: UI-выбор, дерево/список, поиск и фильтрация, автоматическое включение по эвристикам или выбору модели; ресурс идентифицируется URI (`https://`, `file://`, `git://`, custom); протокол не навязывает UI-модель — [Resources](https://modelcontextprotocol.io/specification/2025-06-18/server/resources).
- Prompts: «designed to be user-controlled», шаблоны сообщений, обычно через slash commands; клиент обнаруживает, получает и подставляет аргументы — [Prompts](https://modelcontextprotocol.io/specification/2025-06-18/server/prompts).
- MCP в целом — открытый стандарт подключения AI-приложений к данным, инструментам и workflow; «USB-C port for AI applications» — [What is MCP](https://modelcontextprotocol.io/docs/getting-started/intro).
- Клиентская проблема №1: большинство MCP-клиентов грузят все определения upfront; при тысячах инструментов это «hundreds of thousands of tokens before reading a request» — [Code execution with MCP](https://www.anthropic.com/engineering/code-execution-with-mcp).
- Решение 1 — code execution: серверы как дерево файлов (`servers/google-drive/getDocument.ts`), агент листает и читает только нужное; 150K → 2K токенов (−98.7%); промежуточные результаты фильтруются в execution environment (10 000 строк → 5 строк в контексте); PII можно токенизировать до попадания в модель — там же.
- Решение 2 — Tool Search Tool: `defer_loading: true` для инструментов, upfront остаются только критичные; для MCP есть `mcp_toolset` с `default_config.defer_loading: true` и точечными исключениями для частых инструментов; поиск regex/BM25/custom — [Advanced tool use](https://www.anthropic.com/engineering/advanced-tool-use).
- Prompt caching не ломается: отложенные инструменты исключены из начального промпта и добавляются только после поиска — там же.
- Claude Code: tool search включён по умолчанию; `ENABLE_TOOL_SEARCH=false` — выключить; без него используется `WaitForMcpServers`; tool search работает не на всех провайдерах/моделях (ограничения для Google Cloud Agent Platform и Foundry) — [Connect Claude Code to tools via MCP](https://code.claude.com/docs/en/mcp).
- Namespacing инструментов по серверам/префиксам — рекомендация Writing effective tools; уменьшает неоднозначность выбора.
- Токен-эффективность ответов: пагинация, лимиты, `truncate`, фильтрация на стороне сервера; подробные ошибки с инструкцией — Writing effective tools.
- Оценка инструментов через MCP: локальный MCP-сервер или DXT для теста в Claude Code/Desktop, `claude mcp add <name> <command> [args...]`; evaluation-задачи должны быть реалистичными и многошаговыми — Writing effective tools.
- Клиентская практика Claude Code: «Connected servers add their tool names and instructions to the context even when you’re not using them, so it’s worth turning off the ones you don’t need» — best practices.
- MCP security: доверять серверам, проверять prompt injection risk; серверы, тянущие внешний контент, — источник инъекций — MCP docs (Claude Code).

### Inferences

- Бюджет MCP-контекста складывается из трёх частей: определения (можно отложить/искать), результаты (можно фильтровать кодом) и инструкции сервера (нельзя отложить, если сервер подключён — поэтому неиспользуемые серверы выключают).
- Resources и prompts — более дешёвые примитивы, чем tools: resources не обязаны быть в контексте, prompts вызываются пользователем. Для «справочников» (схемы БД, docs) ресурсы уместнее, чем набор tool-обёрток.
- Клиентская архитектура «tool search + programmatic calling» воспроизводит progressive disclosure из Skills: сначала каталог, потом определение, потом вызов.
- Для coding-агента практичнее держать MCP-серверы узкими (один сервер = одна система) и включать их per-task, а не глобально.

### Gaps

- Нет единого официального документа «MCP context budget best practices»; рекомендации разбросаны по engineering-постам и docs Claude Code.
- Не опубликовано, как разные клиенты (Claude Code, Desktop, сторонние) решают, какие resources включать автоматически; спека оставляет это приложению.
- Не найдено данных о том, насколько tool search ухудшает latency в реальных coding-сессиях (только общие trade-off из advanced tool use).

## Опубликованные данные о context rot / деградации на длинном контексте

### Takeaway

Деградация на длинном контексте — воспроизводимый эффект, а не миф: независимое исследование Chroma на 18 моделях показывает падение качества с ростом длины даже на простых контролируемых задачах, а Anthropic качественно описывает тот же эффект через «attention budget» и n²-внимание. Классический NIAH маскирует проблему, потому что проверяет лексический поиск, а не рассуждение и устойчивость к дистракторам.

### Cited Findings

- Chroma, «Context Rot: How Increasing Input Tokens Impacts LLM Performance», 14 июля 2025: оценены 18 LLM, включая GPT-4.1, Claude 4, Gemini 2.5, Qwen3; «model performance varies significantly as input length changes, even on simple tasks»; «performance grows increasingly unreliable as input length grows» — [Context Rot](https://research.trychroma.com/context-rot).
- Методология: сложность задачи держится постоянной, меняется только длина входа — чтобы отделить эффект длины от сложности; NIAH расширен на семантические (не лексические) совпадения, дистракторы, сходство needle-haystack и структуру haystack — там же.
- Результаты: деградация с длиной «across all experiments»; ниже сходство вопрос-игла → быстрее деградация; дистракторы влияют неравномерно, эффект сильнее с ростом длины; сходство needle-haystack не даёт равномерного эффекта; структура haystack (связный текст vs перемешанные предложения) стабильно влияет на обработку — там же.
- Практический вывод Chroma: реальные приложения сложнее контролируемых задач, поэтому эффект длины в них «may be even more pronounced» — там же.
- Anthropic: «as the number of tokens in the context window increases, the model’s ability to accurately recall information from that context decreases»; термин context rot; «this characteristic emerges across all models» — Effective context engineering.
- Механизм по Anthropic: transformer даёт n² pairwise relationships; с ростом длины способность захватывать связи «gets stretched thin»; паттерны внимания выучены на распределении, где короткие последовательности встречаются чаще; position encoding interpolation добавляет деградацию понимания позиций — там же.
- Anthropic прямо говорит, что это «performance gradient rather than a hard cliff»: модель остаётся способной на длинном контексте, но теряет точность retrieval и long-range reasoning — там же.
- Anthropic: «Context, therefore, must be treated as a finite resource with diminishing marginal returns»; аналогия с ограниченной рабочей памятью человека — там же.
- Классическая работа о позиции: «Lost in the Middle: How Language Models Use Long Contexts» (Liu et al., TACL 2024; arXiv 2307.03172) — качество выше, когда релевантная информация в начале или конце входа, и заметно падает, когда она в середине; U-образная кривая — [arXiv](https://arxiv.org/abs/2307.03172).
- Продуктовая рекомендация Anthropic при этом — ставить длинные документы в начало промпта, выше запроса и инструкций, и просить цитировать релевантные фрагменты перед ответом — Prompting best practices.
- Claude Code docs исходят из того, что окно большое («1M-token window on most current models») и компакция автоматическая, но контекст всё равно стоит денег: «a session that’s collected three unrelated tasks re-reads all three on every turn of the fourth» — best practices.
- Chroma — компания, делающая retrieval-продукт; это потенциальный конфликт интересов, хотя код экспериментов открыт — там же (раздел Contributions: «complete codebase to replicate your results»).

### Inferences

- «Lost in the middle» + context rot объясняют, почему порядок слоёв и компакция важнее, чем размер окна: даже 1M окно не делает равномерным внимание к середине.
- Для coding-агента это аргумент за just-in-time retrieval: держать в контексте указатели и резюме, а не полные файлы; полные файлы читать в момент работы.
- Рекомендация «длинные данные в начало» относится к одноразовому prompt с документом; в агентном цикле важнее не позиция одного документа, а общий объём и отсутствие нерелевантной истории.
- Замерять деградацию надо на своих задачах: эффект зависит от типа контента (дистракторы, структура), а не только от числа токенов.

### Gaps

- Anthropic не публиковала собственный бенчмарк context rot с числами по Claude; есть только качественное описание и ссылка на внешние NIAH-исследования.
- Нет опубликованных данных о том, как контекстная деградация проявляется именно в coding-задачах (правки в нескольких файлах, длинные traceback).
- Не найдено исследования, сравнивающего качество после компакции с полным контекстом на сопоставимых задачах.
- Chroma — независимый вендор с коммерческим интересом к retrieval; результаты стоит воспринимать как сильный сигнал, но не как нейтральный консенсус.
