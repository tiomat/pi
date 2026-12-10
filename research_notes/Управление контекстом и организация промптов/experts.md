# Эксперты и практика: управление контекстом и организация агентов

Легенда достоверности в квадратных скобках:
**[И]** — измерено/посчитано автором либо нормативно зафиксировано (спека, документация);
**[Н]** — наблюдение практика на клиентских проектах, без контролируемого эксперимента;
**[М]** — мнение, позиция, эвристика без данных;
**[?]** — не подтверждено первичным источником (пересказ, сторонний блог, таймаут при фетче).

Все цитаты — в оригинальной формулировке (английский), обрамление — по-русски.

---

## 1. Karpathy: «LLM OS» и контекстная инженерия

### Takeaway
Карпаты дали два мема, на которых стоит вся дисциплина: (1) LLM — это не чат-бот, а процесс-ядро новой ОС, где контекстное окно = RAM, а файлы/эмбеддинги = диск; (2) «context engineering» — это «delicate art and science of filling the context window with just the right information for the next step». Важно: сам термин он не придумал, а поддержал через шесть дней после Tobi Lütke, и сам же назвал контекстную инженерию лишь «one small piece» всей инженерной обвязки.

### Cited Findings
- «LLMs not as a chatbot, but the kernel process of a new Operating System», сентябрь 2023; в этой же формулировке LLM оркестрирует ввод-вывод по модальностям, code interpreter, запись и запуск кода — [твит @karpathy, 28.09.2023](https://x.com/karpathy/status/1707437820045062561), цитата приведена в [разборе frenxt](https://www.frenxt.com/cables/claude-code/karpathy-02-llm-os#1) **[М]**
- Конкретизация через шесть недель: «LLM OS. Bear with me I'm still cooking. Specs: — LLM: OpenAI GPT-4 Turbo 256 core (batch size) processor @ 20Hz (tok/s) — RAM: 128Ktok — Filesystem: Ada002» — [твит @karpathy, 10.11.2023](https://x.com/karpathy/status/1723140519554105733) через [frenxt](https://www.frenxt.com/cables/claude-code/karpathy-02-llm-os#1) **[М]**
- В докладе «Intro to Large Language Models» (ноябрь 2023, ~42:00) отображение такое: диск = интернет или локальные файлы через browsing, RAM = контекстное окно, «a finite, precious working memory the kernel pages information into and out of»; отдельно — аналогия «ОС = harness» — [видео](https://www.youtube.com/watch?v=zjkBMFhNj_g), конспект с таймкодами — [playback-notes](https://github.com/AgwaB/playback-notes/blob/main/examples/karpathy-intro-llms/deep-dive.md#2) **[М]**
  - Тонкость: в твите 2023 «файловая система» — это Ada002, т.е. векторный индекс; в докладе «диск» — это уже файлы/интернет. Метафора не строгая, и это важно для аргументов про «файлы как контекст».
- Про «амнезию»: сравнивает LLM с героем «Memento» — нет консолидации долговременной памяти, есть только контекстное окно (YC AI Startup School, 2025) — [конспект первоисточников](https://raw.githubusercontent.com/alchaincyf/nuwa-skill/HEAD/examples/andrej-karpathy-perspective/references/research/01-writings.md#2) **[?]** (пересказ, не стенограмма)
- Определение контекстной инженерии, 25.06.2025: «the delicate art and science of filling the context window with just the right information for the next step. Science because doing this right involves task descriptions and explanations, few shot examples, RAG, related (possibly multimodal) data, tools, state and history, compacting... Too little or of the wrong form and the LLM doesn't have the right context for optimal performance. Too much or too irrelevant and the LLM costs might go up and performance might come down» — [твит @karpathy](https://x.com/karpathy/status/1937902205765607626) **[М]**
- Термин предложил не он: 19.06.2025 Tobi Lütke («the art of providing all the context for the task to be plausibly solvable by the LLM»), Карпаты 25.06.2025 сделал quote-tweet с «+1 for "context engineering" over "prompt engineering"». Атрибуция «Карпаты придумал» — массовая ошибка — [подборка с таймстампами и текстами](https://raw.githubusercontent.com/ismailkhan313/tech-llm-wiki/refs/heads/main/references/context-engineering-coinage-tweets.md#1) **[?]** (компиляция, но с verbatim-цитатами и временем постов)
- Самокритика термина изнутри твита: контекстная инженерия — «just one small piece of an emerging thick layer of non-trivial software that coordinates individual LLM calls», рядом: разбиение задачи на control flows, диспетчеризация вызовов моделей разной capability, generation-verification UI/UX, guardrails, security, evals, parallelism, prefetching; «"ChatGPT wrapper" is tired and really, really wrong» — [твит](https://x.com/karpathy/status/1937902205765607626) **[М]**
- «Software 3.0» / partial autonomy: приложения с «ползунком автономности», где человек вмешивается в любой момент; «the hottest new programming language is English»; «build for agents» — [обзор YC-доклада 2025](https://github.com/langchain-ai/multi-modal-researcher/blob/main/example/report/karpathy_os.md#1) **[?]** (пересказ доклада, не стенограмма)
- 2026, «LLM knowledge bases»: агенты компилируют сырые источники в вики; «Important to note that the LLM writes and maintains all of the data of the wiki, I rarely touch it directly»; масштаб ~100 статей / 400k слов; агент ходит по автоподдерживаемым индекс-файлам и кратким summary, углубляется по необходимости; результаты заново архивируются в вики — [пост @karpathy](https://x.com/karpathy/status/2039805659525644595), пересказ и цитаты — [Sanity](https://www.sanity.io/blog/taking-karpathys-wiki-to-work#1) **[М]**

### Inferences
- «RAM»-метафора объясняет, почему контекст — дефицитный ресурс, но не объясняет, почему больше контекста хуже. Второе приходит из измерений (context rot, §8), а не из метафоры.
- Пара «контекстная инженерия = искусство+наука» и «это лишь малая часть» задаёт правильную рамку: промпт/контекст — не продукт, а один из слоёв harness’а (ср. Weng, §2).
- Идея «файлы как диск + индексы» у Карпаты 2026 — это фактически «just-in-time retrieval» для личной базы знаний, а не «запихнуть всё в окно».

### Gaps
- Не удалось открыть первоисточники X (X блокирует фетч); все цитаты Карпаты — через компиляции/пересказы, поэтому точные формулировки в «Software 3.0» и «Memento» могут отличаться.
- Нет ни одного количественного утверждения Карпаты о размере контекста или о том, сколько токенов тратить на системный промпт.

---

## 2. Lilian Weng: агент 2023 → harness 2026

### Takeaway
Уэнг прошла путь от канонической формулы «agent = LLM + memory + tools + planning + action» (2023) до тезиса 2026 года: узкое место — не модель, а harness вокруг неё (workflow, контекст-менеджмент, персистентное состояние, субагенты, оценка). Её главный практический вывод: не тащить весь workflow и логи в контекст, а держать состояние в файлах; параллелизм субагентов должен быть явным и инспектируемым.

### Cited Findings
- 2023: планирование, память, использование инструментов как три компонента автономного агента; обзор ReAct, Reflexion, Toolformer и т.п. — [Lil'Log, 23.06.2023](https://lilianweng.github.io/posts/2023-06-23-agent/) **[М]**
- 2026: «A harness is the system surrounding a base model that orchestrates execution and decides how the model thinks and plans, calls tools and acts, perceives and manages context, stores artifacts, and evaluates results» — [Lil'Log, 04.07.2026](https://lilianweng.github.io/posts/2026-07-04-harness/) **[М]**
- Три паттерна harness: (1) workflow-петля plan → execute → observe/test → improve до достижения цели; (2) файловая система как персистентная память; (3) субагенты и backend-jobs — [там же](https://lilianweng.github.io/posts/2026-07-04-harness/) **[М]**
- Дословно про контекст: «A harness should not carry the entire workflow and all logs in context; instead, it should keep durable state in files»; артефакты (логи экспериментов, диффы, трейсы ошибок, прошлые rollout’ы) «often grow much longer than the context window that the model has trained for» — [там же](https://lilianweng.github.io/posts/2026-07-04-harness/) **[М]**
- Про субагентов: «The key design choice is to make parallelism explicit and inspectable. If subagent outputs only live in a transient chat context, they quickly become obsolete and hidden» — [там же](https://lilianweng.github.io/posts/2026-07-04-harness/) **[М]**
- Лестница объектов оптимизации: instruction prompts → structured context → workflow → harness code → optimizer code — [там же](https://lilianweng.github.io/posts/2026-07-04-harness/) **[М]**
- ACE (Agentic Context Engineering, Zhang et al. 2025): контекст как «playbook» из bullet-записей (identifier, description), а не растущий промпт; Generator/Reflector/Curator; curator **не** переписывает весь prompt blob, а выдаёт инкрементальные пункты, которые детерминированно мержатся — защита от context collapse и brevity bias — [там же](https://lilianweng.github.io/posts/2026-07-04-harness/) **[М]** (обзор статьи, не её эксперимент)
- MCE (Ye et al. 2026): разделяет «как управлять контекстом» (meta-уровень, эволюция skill’ов) и «что лежит в контексте» (base-уровень); skill = `skill.md` + динамические операторы поиска/фильтрации/форматирования — [там же](https://lilianweng.github.io/posts/2026-07-04-harness/) **[М]**
- DGM: эволюция harness-кода агентом; с Claude 3.5 Sonnet SWE-bench Verified 20% → 50% — [там же](https://lilianweng.github.io/posts/2026-07-04-harness/) **[И]** (эксперимент авторов DGM, не Уэнг)
- Прогноз: многие улучшения harness’а будут «internalized» в поведение модели, как ранее manual prompt tricks после instruction tuning, «but the need to specify goals, constraints, context, and evaluation did not disappear» — [там же](https://lilianweng.github.io/posts/2026-07-04-harness/) **[М]**
- Отдельно: контекст-инженерия «will and should become a core part of intelligence, rather than staying in the software system layer» — [там же](https://lilianweng.github.io/posts/2026-07-04-harness/) **[М]**
- Список проблем: слабые/размытые evaluator’ы; жизненный цикл контекста и памяти; негативные результаты; diversity collapse; reward hacking; конфликт краткосрочного успеха и долгосрочного здоровья кода; роль человека — [там же](https://lilianweng.github.io/posts/2026-07-04-harness/) **[М]**
- Наблюдение из её обзора авто-исследований: из четырёх идей, отобранных людьми, только одна была полностью доведена до статьи; среди режимов отказа — «memory and context degradation: long-horizon projects lose critical details unless logs are written as persistent artifacts» — [там же](https://lilianweng.github.io/posts/2026-07-04-harness/) **[И]** (эксперимент Trehan & Chopra 2026)

### Inferences
- Уэнг — главный источник аргумента «файлы вместо контекста»: это не только дешевле, но и переживает рестарты и смену агента.
- Её лестница «prompt → context → workflow → harness code» — удобная шкала зрелости: если команда всё ещё спорит о формулировках промпта, она на первой ступени.
- ACE-механика (инкрементальные пункты вместо перезаписи) — прямой рецепт против «сжатия, которое теряет детали»; ср. с антроповским «recall first, then precision».

### Gaps
- Не проверял первоисточники ACE/MCE/Meta-Harness (arXiv) — только изложение Уэнг.
- Нет цифр по тому, насколько файловая память лучше длинного контекста в её собственном эксперименте (она ссылается на чужие работы).

---

## 3. Chip Huyen: агент как система, а не промпт

### Takeaway
Хюйен даёт инженерную декомпозицию: агент = модель + инструменты + память + control flow; планирование надо отделять от исполнения и валидировать; ценность агента ограничена качеством инструментов и планировщика. Оценка агентов — отдельная трудность, потому что задачи открытые и промежуточные шаги не оцениваются.

### Cited Findings
- Формула «AI Agent = Model + Memory + Tools access + Control Flow»; ключевые способности — планировать, рефлексировать, итерировать по обратной связи, выполнять и read-, и write-действия — [huyenchip.com/2025/01/07/agents.html](https://huyenchip.com/2025/01/07/agents.html), структура и тезисы сверены по [конспекту](https://github.com/alirezadir/Agentic-AI-Systems/blob/f8bd4210a7aec5cc65eb1b12367137497cc185b6/01_foundations/agents/huyen-agents.md#1) **[?]** (первоисточник не открылся — таймаут)
- «Planning should be decoupled from Execution and only executed after Validation»; схема planner → plan → validator → executor; валидатор также проверяет валидность результата и завершённость задачи — [конспект](https://github.com/alirezadir/Agentic-AI-Systems/blob/f8bd4210a7aec5cc65eb1b12367137497cc185b6/01_foundations/agents/huyen-agents.md#1) **[?]**
- Trade-off гранулярности плана: более детальный план труднее сгенерировать, но легче исполнять; иерархическое планирование high-level → low-level — [там же](https://github.com/alirezadir/Agentic-AI-Systems/blob/f8bd4210a7aec5cc65eb1b12367137497cc185b6/01_foundations/agents/huyen-agents.md#1) **[?]**
- «Generated plans may appear coherent but often fail at execution»; LLM хороши в извлечении знаний, но плохо производят исполнимые планы (со ссылкой на Kambhampati) — [там же](https://github.com/alirezadir/Agentic-AI-Systems/blob/f8bd4210a7aec5cc65eb1b12367137497cc185b6/01_foundations/agents/huyen-agents.md#1) **[?]**
- Память: internal (веса) / short-term (контекст, эфемерная) / long-term (векторные БД, SQL-логи, файлы); операции — add/delete, summarize/compress, detect contradictions; стратегии — FIFO, суммаризация, reflection-based curation — [там же](https://github.com/alirezadir/Agentic-AI-Systems/blob/f8bd4210a7aec5cc65eb1b12367137497cc185b6/01_foundations/agents/huyen-agents.md#1) **[?]**
- Выбор инструментов — экспериментальная задача: чем больше инструментов, тем выше способности и тем труднее ими пользоваться; если инструмент плохо осваивается даже с промптами и fine-tuning — менять инструмент — [там же](https://github.com/alirezadir/Agentic-AI-Systems/blob/f8bd4210a7aec5cc65eb1b12367137497cc185b6/01_foundations/agents/huyen-agents.md#1) **[?]**
- Эссе разбирает типовые режимы отказа и сложности оценки агентов — [описание](https://verifywise.ai/ai-governance-library/agentic-foundations/agent-chip-huyen-agents-2025#1) **[?]**
- 2026, косвенно: в её рабочем сетапе «217 agents», где агенты взаимозаменяемы, потому что задача, доказательства, контекст и состояние вынесены наружу; одна сильная модель планирует, слабые исполняют — [пост Hugo Bowne-Anderson](https://www.linkedin.com/posts/hugo-bowne-anderson-045939a5_this-morning-at-7am-chip-huyen-showed-me-activity-7487678789611569152-A6IE#1) **[?]** (свидетельство третьего лица, не её текст)

### Inferences
- «Planning decoupled from execution + validator» — это тот же паттерн, что у Уэнг (plan/execute/observe/improve) и у Антропик (planner + subagent), просто описанный раньше и на уровне архитектуры, а не контекста.
- Её тезис «ценность ограничена инструментами» напрямую бьёт по практике «дать агенту 200 MCP-тулов»: ср. Manus §8 и MCP §9.
- Формула «model + tools + memory + control flow» полезна как чек-лист: если в системе нет явного control flow, это не агент, а чат с инструментами.

### Gaps
- Первоисточник (huyenchip.com) дважды отдал таймаут; все детали выше — из стороннего конспекта. Точные формулировки и цифры из её эссе не проверены.
- Нет доступа к её главе «Agents» в книге AI Engineering (2025) — возможны более поздние уточнения, например что более способным моделям требуется меньше скаффолдинга (не цитата, пересказ по памяти; не проверено).

---

## 4. Eugene Yan: evals, которые различают, а не создают иллюзию измерения

### Takeaway
Ян — голос «дешёвых, но различающих» evals: accuracy слишком груба; нужны precision/recall и, главное, разделимость распределений; n-gram и vector-similarity метрики как гардрейлы не работают, потому что распределения позитива и негатива слишком близко. Плюс отрезвляющая цифра: 5–10% фактических ошибок — норма даже после RAG, ниже 2% — «prohibitively hard».

### Cited Findings
- «IMHO, accuracy is too coarse a metric to be useful. We'd need to separate it into recall and precision at minimum, ideally across thresholds» — [Task-Specific LLM Evals That Do & Don't Work, 31.03.2024](https://eugeneyan.com/writing/evals/) **[М]**
- Разделимость распределений важнее агрегата: «a model can have high ROC-AUC and PR-AUC but still not be suitable for production», если вероятности класса сконцентрированы в 0.4–0.6 и порог невозможно выбрать — [там же](https://eugeneyan.com/writing/evals/) **[И]** (демонстрация на данных)
- «The plot above also shows why n-gram and vector similarity evals/guardrails don't work. The similarity distributions of positive and negative instances are too close. Thus, they are not discriminative enough to cut a threshold on» — [там же](https://eugeneyan.com/writing/evals/) **[И]**
- «I seldom see grammatical errors or incoherent text from a decent LLM (maybe 1 in 10k). Thus, no need to invest in evaluating fluency and coherence» — [там же](https://eugeneyan.com/writing/evals/) **[Н]**
- Про G-Eval: «empirically, it's unreliable (low recall), costly (at least double the token count), and has poor sensitivity (to nuanced inconsistencies)» — [там же](https://eugeneyan.com/writing/evals/) **[Н]**
- «the typical factual inconsistency/irrelevance rate is 5 - 10%, even after grounding via RAG and good prompt engineering. And from what I've learned from LLM providers, it may be prohibitively hard to go below 2%» — [там же](https://eugeneyan.com/writing/evals/) **[Н]**
- Бинарные метрики упрощают active learning: выбирать на разметку примеры с высокой вероятностью позитива (искать FP), с низкой (искать FN), и в зоне неопределённости 0.4–0.6 — [там же](https://eugeneyan.com/writing/evals/) **[М]**
- Human evaluation остаётся gold standard для QA, reasoning и доменных знаний; автоматические evals почти всегда наследуют человеческую разметку — [там же](https://eugeneyan.com/writing/evals/) **[М]**
- Калибровать планку под риск: internal vs external, free-form input vs нет; «Don't be paralyzed by the need for perfection or zero risk» — [там же](https://eugeneyan.com/writing/evals/) **[М]**
- AlignEval (его инструмент): загрузить данные, разметить binary good/bad, сравнить LLM-судью с человеком, увидеть расхождения — [описание у Hamel](https://hamel.dev/blog/posts/field-guide/#maintaining-trust-in-evals-is-critical); [eugeneyan.com/writing/aligneval/](https://eugeneyan.com/writing/aligneval/)

### Inferences
- Практический вывод для гардрейлов: если метрика не даёт двух раздельных пиков распределения, она не годится как threshold-based guardrail, сколько бы она ни коррелировала «в среднем».
- Цифра 5–10% — хороший калибратор ожиданий для стейкхолдеров: «ноль ошибок» не является инженерной целью.
- Его позиция согласуется с Hamel (§6): сначала смотреть на данные и строить task-specific бинарные оценки, а не покупать дашборд с generic-метриками.

### Gaps
- Не открыл «What We've Learned From a Year of Building with LLMs» (applied-llms.org) — таймаут; совместное эссе Яна, Hamel, Shreya Shankar, Bryan Bischof, Charles Frye, Jason Liu осталось непроверенным.
- Нет его количественных данных по агентам (только по классификации/суммаризации/переводу).

---

## 5. Simon Willison: skills, «tools in a loop» и цена MCP

### Takeaway
Уиллисон сформулировал самое короткое определение агента («LLMs autonomously using tools in a loop») и самый сильный аргумент за skills: метаданные скилла занимают «a few dozen extra tokens», а полный текст грузится только по необходимости. Его претензия к MCP — токеновая цена: описания инструментов съедают контекст, тогда как CLI и `--help` дешевле и универсальнее.

### Cited Findings
- Определение агента: «LLMs autonomously using tools in a loop» — [Simon Willison, 18.09.2025](https://simonwillison.net/2025/Sep/18/agents/), на него ссылается и Anthropic в [CE-посте](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) **[М]**
- Skills — это папка с Markdown + опциональными скриптами; на старте сессии harness сканирует frontmatter YAML и читает короткое описание: «This is *very* token efficient: each skill only takes up a few dozen extra tokens, with the full details only loaded in should the user request a task that the skill can help solve» — [Claude Skills are awesome, 16.10.2025](https://simonwillison.net/2025/Oct/16/claude-skills/) **[Н]**
- Skills «entirely dependent on the model having access to a filesystem, tools to navigate it and the ability to execute commands» — без кодового окружения они не работают — [там же](https://simonwillison.net/2025/Oct/16/claude-skills/) **[М]**
- Про MCP: «GitHub's official MCP on its own famously consumes tens of thousands of tokens of context, and once you've added a few more to that there's precious little space left for the LLM to actually do useful work» — [там же](https://simonwillison.net/2025/Oct/16/claude-skills/) **[Н]** (оценка, не замер)
- «LLMs know how to call `cli-tool --help`, which means you don't have to spend many tokens describing how to use them — the model can figure it out later when it needs to» — [там же](https://simonwillison.net/2025/Oct/16/claude-skills/) **[М]**
- «MCP is a whole protocol specification... Skills are Markdown with a tiny bit of YAML metadata and some optional scripts... The simplicity is the point» — [там же](https://simonwillison.net/2025/Oct/16/claude-skills/) **[М]**
- Про термин «context engineering»: ему нравится, потому что «inferred definitions are the ones that stick», а «prompt engineering» люди поняли как «pretentious term for typing things into a chatbot» — [27.06.2025](https://simonwillison.net/2025/jun/27/context-engineering/) **[М]**
- Честность про прогнозы: в январе 2025 предсказывал, что агенты снова «провалятся»; «I was entirely wrong about that. 2025 really has been the year of "agents"» — [16.10.2025](https://simonwillison.net/2025/Oct/16/claude-skills/) **[М]**
- Ожидает «Cambrian explosion in Skills which will make this year's MCP rush look pedestrian» — [там же](https://simonwillison.net/2025/Oct/16/claude-skills/) **[М]**

### Inferences
- «Skills = progressive disclosure над инструкциями» и «MCP = прогрессивное раскрытие над инструментами» — это один и тот же приём на двух уровнях; ср. MCP client best practices §9.
- Аргумент «CLI дешевле MCP» верен для сред, где есть shell и модель умеет `--help`; для песочниц без shell и для не-кодовых клиентов он не работает — это ограничение, которое Уиллисон сам признаёт («skills depend on a coding environment»).
- Его «I was wrong» — полезный маркер: консенсус 2025–2026 сложился быстрее, чем ожидали даже оптимисты.

### Gaps
- Нет его собственных замеров токенов для skills vs MCP (только «tens of thousands» про GitHub MCP).
- Не раскрыта безопасность skills при prompt injection — он сам говорит «The word safe there is doing a lot of work» и оставляет вопрос открытым.

---

## 6. Hamel Husain: evals как процесс, а не дашборд

### Takeaway
Главный тезис: команды проигрывают не из-за инструментов, а из-за отсутствия error analysis. «Generic metrics are worse than useless». Работает: простой кастомный вьюер данных, разметка открытыми заметками, бинарные pass/fail с критикой, синтетика для старта, и roadmap из экспериментов, а не фич.

### Cited Findings
- «Most AI teams focus on the wrong things»; типичная сцена — показывают архитектуру RAG/роутеров, а на вопрос «как вы измеряете, что это работает?» — тишина — [A Field Guide to Rapidly Improving AI Products, 24.03.2025](https://hamel.dev/blog/posts/field-guide/) **[Н]** (30+ внедрений)
- «Generic metrics are worse than useless»: создают ложное чувство прогресса и фрагментируют внимание — [там же](https://hamel.dev/blog/posts/field-guide/) **[М]**
- Кейс NurtureBoss: ошибки обработки дат — 66% отказов на формулировках вида «через две недели»; после категоризации и точечных тестов success rate 33% → 95% — [там же](https://hamel.dev/blog/posts/field-guide/) **[Н]**
- Bottom-up анализ: три категории проблем дали >60% всех ошибок (conversation flow, handoff failures, rescheduling) — [там же](https://hamel.dev/blog/posts/field-guide/) **[Н]**
- «Teams with thoughtfully designed data viewers iterate 10x faster than those without them»; такой вьюер можно собрать за часы с AI-ассистентом — [там же](https://hamel.dev/blog/posts/field-guide/) **[Н]**
- Доменные эксперты должны писать промпты сами: «prompts are just English»; инженеры-переводчики создают лишнее трение; интегрированное prompt-окружение (admin-режим реального UI) лучше отдельного плейграунда — [там же](https://hamel.dev/blog/posts/field-guide/) **[Н]**
- Синтетика: генерировать **входы**, а не выходы, чтобы не наследовать biases генератора; измерения — features × scenarios × personas; проверять, что сгенерированный кейс действительно триггерит нужный сценарий — [там же](https://hamel.dev/blog/posts/field-guide/) **[М]**
- Бинарные решения лучше шкал 1–5: «When faced with a 1-5 scale, evaluators frequently struggle with the difference between a 3 and a 4»; нюанс уходит в текстовую критику — [там же](https://hamel.dev/blog/posts/field-guide/) **[Н]**
- Критики как few-shot в judge-промпте: «often yields 15-20% higher agreement rates between human and LLM evaluations» — [там же](https://hamel.dev/blog/posts/field-guide/) **[Н]**
- Honeycomb: три итерации до >90% согласия LLM-судьи с человеком; без валидации судьи дрейфуют при смене распределения входов — [там же](https://hamel.dev/blog/posts/field-guide/) **[Н]**
- Criteria drift (Shankar et al., «Who Validates the Validators?»): «it is impossible to completely determine evaluation criteria prior to human judging of LLM outputs» — [там же](https://hamel.dev/blog/posts/field-guide/) со ссылкой на [arXiv 2404.12272](https://arxiv.org/abs/2404.12272) **[И]**
- Roadmap: считать эксперименты, а не фичи; capability funnel (Bryan Bischof); GitHub Copilot строил offline eval на существующих unit-тестах в репозиториях — [там же](https://hamel.dev/blog/posts/field-guide/) **[Н]**

### Inferences
- «Error analysis → таксономия → бинарные тесты → фикс» — воспроизводимый цикл, который не требует ни одной новой библиотеки; это самый дешёвый вход в evals.
- Связка с §4: Hamel и Yan сходятся в бинарности и в «смотри на данные»; расходятся в акценте — Yan строит learned metrics (NLI/reward model), Hamel — процесс и UI для людей.
- Тезис «доменные эксперты пишут промпты» объясняет, почему «prompt engineering» как отдельная роль инженера часто вреден: он создаёт посредника.

### Gaps
- Все цифры — клиентские проекты, не контролируемые исследования; выборка и базовая линия не раскрыты.
- Нет рекомендаций по размеру системного промпта или по структуре секций.

---

## 7. swyx / Latent Space: как дисциплина получила имя и треки

### Takeaway
swyx — не исследователь, а куратор и «усилитель»: он закрепил за собой названия треков «harness engineering» и «context engineering» на AI Engineer, и через его сцену прошли почти все практики. Его формулировка «everything that makes agents good is context engineering» — самая цитируемая строчка движения.

### Cited Findings
- «everything that makes agents good is context engineering — excited to release @dexhorthy's talk at @aiDotEngineer, coiner of Context Engineering which has captured the zeitgeist...» — [твит @swyx, июль 2025](https://x.com/swyx/status/1940877277476409563), приведён в [research-логе](https://github.com/johnnichev/nv-context/blob/main/research/logs/twitter_research.md#1) **[?]** (цитата через компиляцию)
- Там же: Dex Horthy (HumanLayer) дал «OG context engineering talk» 03.06.2025, и swyx кредитует его как автора термина — [research-лог](https://github.com/johnnichev/nv-context/blob/main/research/logs/twitter_research.md#1) **[?]**; это противоречит версии «термин предложил Tobi Lütke 19.06.2025» (§1) — см. «Разногласия».
- AIE Europe 2026: три главных темы — OpenClaw, harness engineering, context engineering; «Harness engineering» и «context engineering» — названия треков, которые swyx придумал сам и которые «now widely accepted across the community»; harness = loop, tools, file system, sub-agents, memory; context engineering = «what context to feed in at each inference step (RAG, retrieval, progressive disclosure)» — [разбор эпизода](https://ain3xt.com/en/posts/20260504-swyx-2026-coding-agents-eat-world/#1) **[?]** (пересказ подкаста, не стенограмма)
- Про skills: «skills may be the minimal viable packaging format for agents» — «a markdown file plus a few scripts, I can't see how it gets simpler than that» — [эпизод Latent Space × Unsupervised Learning, 23.04.2026](https://www.latent.space/p/unsupervised-learning-2026#1) **[М]**
- AIE WF 2026, тренд №1: фокус сместился «from agents to the systems around them»; контраст двух эссе Уэнг (2023 про анатомию агента vs 2026 про harness) как иллюстрация сдвига — [5 Trends That Defined AI Engineering at World's Fair 2026](https://latent.space/p/aiewf26trends/) **[М]**
- Интервью с создателями MCP (апрель 2025): «tool calling is necessary, but very insufficient»; три примитива — tools (действия), resources (данные/контекст, application-controlled, с URI), prompts (user-initiated шаблоны); сожаление, что мало серверов поставляют prompts как примеры использования своих же tools; resources задуманы так, чтобы клиент мог построить RAG-индекс по контенту, который не влезет в окно — [Latent Space, 02.04.2025](https://latent.space/p/mcp/) **[М]**
- Контекст: swyx ввёл термин «AI engineer» в июне 2023 — [Latent Space](https://latent.space/p/aiewf26trends/) **[М]**
- Jeff Huber (Chroma): «RAG is Dead, Long Live Context Engineering»; утверждается, что его аргументы убедили swyx убрать RAG-трек с AIE WF — [research-лог](https://github.com/johnnichev/nv-context/blob/main/research/logs/twitter_research.md#1) **[?]** (низкая достоверность)

### Inferences
- Институциональный вклад swyx важнее технического: он сделал «context engineering» и «harness engineering» названиями треков, а значит — бюджетов, вакансий и конференционных слотов.
- Его определение harness’а (loop + tools + FS + subagents + memory) почти дословно совпадает с формулой Уэнг и с набором инструментов в её таблице — конвергенция независимых источников.
- «Everything that makes agents good is context engineering» — полезный лозунг, но он противоречит тезису Карпаты «это лишь малая часть»; см. «Разногласия».

### Gaps
- Все цитаты swyx — через пересказы/компиляции; первоисточники (X, подкаст-стенограммы) не открывались.
- Утверждение про снятый RAG-трек — только один низкокачественный источник, считать непроверенным.

---

## 8. Что реально делают практики: рычаги и их цена

### Takeaway
Набор рычагов у всех один и тот же — retrieval, just-in-time, compaction, заметки, субагенты, кеш, маскирование инструментов — но выбор диктуется не вкусом, а метрикой: у Manus это KV-cache hit rate и стоимость, у Anthropic — «smallest set of high-signal tokens» и связность на длинных горизонтах. Два прямых конфликта: (а) few-shot примеры полезны (Anthropic) vs вредны в агентской петле (Manus); (б) ошибки надо сохранять в контексте (Manus) vs вычищать tool-результаты (Anthropic).

### Cited Findings

**Anthropic, «Effective context engineering for AI agents» (29.09.2025, Applied AI team)** — [ссылка](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
- Цель: «finding the *smallest possible* set of high-signal tokens that maximize the likelihood of some desired outcome» **[М]**
- Context rot: с ростом числа токенов точность recall падает; «this characteristic emerges across all models»; причина — n² попарных связей и training-распределение в пользу коротких последовательностей; отсюда «attention budget» и «performance gradient rather than a hard cliff» **[М]** (ссылаются на исследование Chroma; по стороннему обзору — 18 моделей, включая Claude 4, GPT-4.1, Gemini 2.5, Qwen3 — [trantorinc](https://www.trantorinc.com/insights/context-engineering#1) **[?]**)
- System prompt: «right altitude» — между «brittle if-else hardcoded prompts» и «overly general or falsely assume shared context»; организовывать в секции (`<background_information>`, `<instructions>`, `## Tool guidance`, `## Output description`) через XML-теги или Markdown-заголовки; «minimal does not necessarily mean short»; начинать с минимального промпта на лучшей модели и добавлять по мере обнаружения failure modes **[М]**
- Tools: «One of the most common failure modes we see is bloated tool sets that cover too much functionality or lead to ambiguous decision points about which tool to use. If a human engineer can't definitively say which tool should be used in a given situation, an AI agent can't be expected to do better»; инструменты должны быть token-efficient на возврате, self-contained, с минимальным перекрытием функций, с описательными и однозначными параметрами **[Н]**
- Few-shot: «examples are the "pictures" worth a thousand words»; курировать «diverse, canonical examples», а не «laundry list of edge cases» **[М]**
- Just-in-time: хранить «lightweight identifiers (file paths, stored queries, web links)» и подгружать данные инструментами; Claude Code пишет целевые запросы и читает через `head`/`tail`, не загружая объекты целиком; метаданные (имя файла, папка, таймстамп) сами несут сигнал; «progressive disclosure» — сборка понимания слой за слоем **[Н]**
- Цена JIT: «runtime exploration is slower than retrieving pre-computed data»; без хороших эвристик агент «waste context by misusing tools, chasing dead-ends»; гибрид: `CLAUDE.md` грузится сразу, `glob`/`grep` — JIT, чтобы обойти «stale indexing and complex syntax trees» **[М]**
- Compaction: суммаризация близко к лимиту и реинициализация; сохранять «architectural decisions, unresolved bugs, and implementation details», выбрасывать «redundant tool outputs or messages»; продолжать с «the five most recently accessed files»; тюнить промпт сначала на максимум recall, потом на precision; «one of the safest lightest touch forms of compaction is tool result clearing» **[Н]**
- Structured note-taking: `NOTES.md`, to-do list, memory tool; кейс Claude playing Pokémon — точные подсчёты через тысячи шагов, карты, стратегии, продолжение после ресетов **[Н]**
- Sub-agents: изолированные окна, «explore extensively, using tens of thousands of tokens or more, but returns only a condensed, distilled summary... often 1,000-2,000 tokens»; «substantial improvement over single-agent systems on complex research tasks» **[Н]**
- Выбор: compaction — для диалогов с интенсивным back-and-forth; заметки — для итеративной разработки с вехами; multi-agent — для параллельного исследования **[М]**

**Manus, Yichao «Peak» Ji (18.07.2025)** — [ссылка](https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus)
- «If I had to choose just one metric, I'd argue that the KV-cache hit rate is the single most important metric for a production-stage AI agent»; среднее отношение input:output ≈ 100:1; у Claude Sonnet cached input $0.30/MTok vs uncached $3/MTok — 10x **[И]**
- Стабильный префикс: не ставить timestamp (особенно с секундами) в начало системного промпта; append-only контекст; детерминированная сериализация JSON (порядок ключей!); явные cache breakpoints, минимум — конец системного промпта; для self-hosted — prefix caching в vLLM + session IDs для маршрутизации **[И]**
- «Mask, don't remove»: не добавлять/удалять инструменты в середине итерации — это ломает KV-cache (определения тулов стоят в начале контекста) и путает модель, когда история ссылается на исчезнувшие тулы; вместо этого — контекстный state machine и маскирование логитов; консистентные префиксы имён (`browser_*`, `shell_*`), чтобы ограничивать выбор группы инструментов без stateful-процессоров **[И]**
- Файловая система как контекст: «unlimited in size, persistent by nature, and directly operable by the agent itself»; сжатие обязано быть восстановимым — выбросить содержимое страницы, оставив URL; выбросить документ, оставив путь **[М]**
- Recitation: `todo.md`, переписываемый по шагам, «pushes the global plan into the model's recent attention span, avoiding "lost-in-the-middle" issues»; средняя задача ~50 tool calls **[И]**
- «Keep the wrong stuff in»: не прятать ошибки и стектрейсы; «Erasing failure removes evidence. And without evidence, the model can't adapt»; «error recovery is one of the clearest indicators of true agentic behavior» **[Н]**
- «Don't get few-shotted»: однообразные action-observation пары провоцируют мимикрию и ритм (кейс с 20 резюме); лечится «small amounts of structured variation» в сериализации, формулировках, порядке **[Н]**
- Процесс: «Stochastic Graduate Descent», четыре переписывания агентского фреймворка **[М]**

**LangChain (Harrison Chase), четыре стратегии** — [blog.langchain.com/context-engineering-for-agents](https://blog.langchain.com/context-engineering-for-agents/) **[?]** (первоисточник не открывался; изложение по [обзору](https://www.sundeepteki.org/blog/archives/07-2025#1)):
- **Write** — сохранять состояние вовне (scratchpad, memory, план); **Select** — подтягивать нужное (RAG, инструменты, память); **Compress** — суммаризация/триминг; **Isolate** — разделять контекст (субагенты, отдельные окна). Удобная таксономия, но пересекается с ACE/compaction у Anthropic.

**Сводная таблица рычагов**

| Рычаг | Кто и что говорит | Цена/риск |
|---|---|---|
| Retrieval (RAG) | Anthropic: embedding-based pre-inference retrieval как база, дополняется JIT — [ссылка](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) | stale index, latency, «similarity evals не различают» (Yan) |
| Just-in-time | Anthropic: file paths/URLs + tools; Karpathy 2026: индекс + summary + drill-down — [ссылка](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents), [Sanity](https://www.sanity.io/blog/taking-karpathys-wiki-to-work#1) | медленнее precomputed; нужны хорошие эвристики навигации |
| Compaction | Anthropic: summary + 5 последних файлов, recall→precision — [ссылка](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) | потеря «subtle but critical context»; ACE-лечение — инкрементальные пункты (Weng) |
| Заметки/файлы | Weng: файлы как персистентная память; Manus: restorable compression — [Weng](https://lilianweng.github.io/posts/2026-07-04-harness/), [Manus](https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus) | дисциплина именования; риск «свалки» без индекса |
| Субагенты | Anthropic: 1–2k токенов на возврат; Weng: явный и инспектируемый параллелизм — [Anthropic](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents), [Weng](https://lilianweng.github.io/posts/2026-07-04-harness/) | потеря неявных решений; нужен process manager |
| Prompt caching | Manus: KV-cache hit rate — главная метрика, стабильный префикс, append-only — [Manus](https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus) | любая правка префикса обнуляет кеш; конфликт с динамическими тулами |
| Маскирование тулов | Manus: state machine + logit masking вместо add/remove — [Manus](https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus) | требует поддержки prefill/constrained decoding у провайдера |
| Progressive disclosure | Simon Willison (skills), MCP client best practices, Anthropic JIT — [Willison](https://simonwillison.net/2025/Oct/16/claude-skills/), [MCP](https://modelcontextprotocol.io/docs/2025-11-25/develop/clients/client-best-practices.md) | нужен слой метаданных и поиска |

### Inferences
- «Контекстная инженерия» на практике распадается на две несвязанные задачи: (1) что положить в окно сейчас, (2) как не платить за это повторно (кеш, префиксы, file refs). Вторая часто важнее для юнит-экономики.
- Конфликт «few-shot vs don't get few-shotted» разрешается типом задачи: канонические примеры формата — да; примеры поведения в длинной петле — риск мимикрии.
- Конфликт «keep errors» vs «clear tool results» разрешается по смыслу: ошибки — это сигнал для обучения в рамках задачи, сырые большие tool-выводы — балласт. Общее правило: сохранять вывод, а не данные.

### Gaps
- Нет ни одного публичного замера «сколько токенов системного промпта оптимально»; все советы качественные.
- Нет данных, как compaction влияет на качество в процентах (Anthropic говорит «minimal performance degradation», без цифр).

---

## 9. MCP: практики экосистемы

### Takeaway
Спецификация MCP различает три серверных примитива (resources / prompts / tools) и требует считать описания инструментов недоверенными. Главная практическая проблема 2025–2026 — не протокол, а контекст: наивная загрузка сотен инструментов съедает окно, поэтому в клиентских best practices появились progressive discovery и programmatic tool calling (code mode).

### Cited Findings
- Спека 2025-06-18: серверные фичи — **Resources** («Context and data, for the user or the AI model to use»), **Prompts** («Templated messages and workflows for users»), **Tools** («Functions for the AI model to execute»); клиентские — Sampling, Roots, Elicitation — [modelcontextprotocol.io/specification/2025-06-18](https://modelcontextprotocol.io/specification/2025-06-18) **[И]** (нормативный текст)
- Безопасность: «Tools represent arbitrary code execution and must be treated with appropriate caution. In particular, descriptions of tool behavior such as annotations should be considered untrusted, unless obtained from a trusted server»; требуется явное согласие пользователя на вызов инструмента и на передачу данных — [там же](https://modelcontextprotocol.io/specification/2025-06-18) **[И]**
- Client Best Practices (docs 2025-11-25): «Loading every tool definition into the model's context window upfront wastes tokens, increases latency, and degrades model performance»; пример — ~150,000 токенов на определения против ~2,000 при progressive discovery — [Client Best Practices](https://modelcontextprotocol.io/docs/2025-11-25/develop/clients/client-best-practices.md) **[М]** (иллюстрация в документации, не независимый замер)
- Порог переключения: «Implement a threshold as a percentage of the context window. For example, 1%-5%» — как только определения тулов превышают эту долю, включать progressive discovery — [там же](https://modelcontextprotocol.io/docs/2025-11-25/develop/clients/client-best-practices.md) **[М]** (рекомендация)
- Трёхслойный паттерн: **Catalog** (`search_tools` → имена + однострочные описания), **Inspect** (`get_tool_details` → полная схема одного тула), **Execute** (вызов с полным знанием интерфейса) — [там же](https://modelcontextprotocol.io/docs/2025-11-25/develop/clients/client-best-practices.md) **[М]**
- Стратегии поиска: keyword (BM25/regex), embedding, subagent (маленькая быстрая модель выбирает тулы), hybrid; у OpenAI и Anthropic есть встроенный tool search — [там же](https://modelcontextprotocol.io/docs/2025-11-25/develop/clients/client-best-practices.md) **[М]**
- Взаимодействие с prompt caching: «Most providers cache the prompt prefix, including the `tools` array. Adding or removing tool definitions mid-conversation invalidates that cache, and the resulting miss can cost more tokens than the definitions you removed»; лечится добавлением новых определений **после** cache breakpoint или единым стабильным `call_tool({name, args})` — [там же](https://modelcontextprotocol.io/docs/2025-11-25/develop/clients/client-best-practices.md) **[М]** (прямо перекликается с Manus)
- Programmatic tool calling / code mode: модель пишет скрипт, песочница исполняет, в контекст возвращается только финальный результат (~200-токенный скрипт → ~15-токенный summary в примере); безопасность: per-call авторизация, сеть запрещена, креды у хоста, лимиты, фильтрация вывода — [там же](https://modelcontextprotocol.io/docs/2025-11-25/develop/clients/client-best-practices.md) **[М]**
- Самая свежая версия спеки в индексе на декабрь 2026 — 2026-07-28; в индексе есть расширение **Skills** («Discover and read Agent Skills from MCP servers») и SEP-2575 «Make MCP Stateless», SEP-2577 «Deprecate Roots, Sampling, and Logging» — [llms.txt](https://modelcontextprotocol.io/llms.txt), [Skills extension](https://modelcontextprotocol.io/extensions/skills/overview.md) **[?]** (статус SEP не проверял)
- Есть SEP-986 «Specify Format for Tool Names» — стандартизация формата имён инструментов обсуждается на уровне протокола — [SEP-986](https://modelcontextprotocol.io/seps/986-specify-format-for-tool-names.md) **[?]**
- От создателей MCP: «tool calling is necessary, but very insufficient»; resources задуманы application-controlled (клиент может построить RAG-индекс по контенту, который не влезет в окно), prompts — user-initiated; сожаление, что мало серверов дают prompts как примеры использования tools — [Latent Space, 02.04.2025](https://latent.space/p/mcp/) **[М]**

### Inferences
- MCP-экосистема повторяет путь HTTP-API: сначала «просто отдай все тулы», потом — каталог, поиск, версионирование, права. Progressive discovery — это фактически «service discovery» для инструментов.
- Требование «описания тулов недоверенные» — важный, часто игнорируемый пункт: prompt injection через tool description — это архитектурная дыра, а не баг конкретного сервера.
- Конвергенция skills и MCP (Skills extension, `skill.md` в MCE у Уэнг) — сильный сигнал, что «markdown + скрипты + метаданные» становится общей упаковкой знаний для агентов.

### Gaps
- Не проверял, является ли 2026-07-28 финальной ratified-версией или draft’ом; в индексе также есть `draft`.
- Нет данных о том, насколько progressive discovery реально улучшает accuracy выбора инструмента (документация утверждает «can improve», без чисел).

---

## 10. Чек-листы и эвристики: размер, секции, имена, описания

### Takeaway
Единого «бюджета токенов» на системный промпт никто не публикует. Вместо числа практики дают три правила: минимально достаточно (а не минимально коротко), «правильная высота» абстракции, и секционирование с явными заголовками. Для инструментов — минимальный набор без перекрытий, описательные имена и параметры, и «если человек не может выбрать инструмент, модель тем более не сможет».

### Cited Findings
- Размер: «you should be striving for the minimal set of information that fully outlines your expected behavior. (Note that minimal does not necessarily mean short; you still need to give the agent sufficient information up front...)» — [Anthropic](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) **[М]**
- Процедура: «start by testing a minimal prompt with the best model available... then add clear instructions and examples to improve performance based on failure modes found during initial testing» — [там же](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) **[М]**
- Секции: организовывать в `<background_information>`, `<instructions>`, `## Tool guidance`, `## Output description`; использовать XML-теги или Markdown-заголовки; «the exact formatting of prompts is likely becoming less important as models become more capable» — [там же](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) **[М]**
- «Правильная высота»: не хардкодить if-else логику в промпте (fragility, maintenance), не давать расплывчатых указаний (модель угадывает); баланс — «specific enough to guide behavior effectively, yet flexible enough to provide the model with strong heuristics» — [там же](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) **[М]**
- Примеры: «diverse, canonical examples» вместо перечисления краевых случаев; «examples are the "pictures" worth a thousand words» — [там же](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) **[М]**
- Инструменты: self-contained, устойчивые к ошибкам, «extremely clear with respect to their intended use»; параметры «descriptive, unambiguous, and play to the inherent strengths of the model»; минимальный жизнеспособный набор; частая ошибка — «bloated tool sets» с неоднозначными точками выбора — [там же](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) **[Н]**
- Тест на однозначность: «If a human engineer can't definitively say which tool should be used in a given situation, an AI agent can't be expected to do better» — [там же](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) **[М]**
- Токен-эффективность возврата инструмента — отдельное требование, а не побочное: «tools promote efficiency, both by returning information that is token efficient and by encouraging efficient agent behaviors» — [там же](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) **[М]**
- Имена инструментов: у Manus — консистентные префиксы по семействам (`browser_`, `shell_`), чтобы маскировать группы логитов; в MCP обсуждается SEP-986 про формат имён — [Manus](https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus), [SEP-986](https://modelcontextprotocol.io/seps/986-specify-format-for-tool-names.md) **[М]**
- Доменные эксперты как авторы промптов: «prompts are just English»; избегать жаргона («agent», «RAG») в разговоре с экспертами — [Hamel](https://hamel.dev/blog/posts/field-guide/) **[Н]**
- Альтернатива длинным описаниям: CLI + `--help`, чтобы модель сама выясняла использование — [Willison](https://simonwillison.net/2025/Oct/16/claude-skills/) **[М]**
- Порог для tool definitions: 1–5% контекстного окна как триггер progressive discovery — [MCP Client Best Practices](https://modelcontextprotocol.io/docs/2025-11-25/develop/clients/client-best-practices.md) **[М]**
- «Dumb zone»: по непроверенным данным, 40–60% заполнения окна — зона деградации recall/reasoning (атрибутируется Dex Horthy, «~100,000 developer sessions») — [сторонний гайд](https://github.com/FlorianBruniaux/claude-code-ultimate-guide/blob/0e1c839c96d214dceb7130104738840015e97742/guide/core/context-engineering.md#1) **[?]** — первичного источника не нашёл, цифру не использовать как факт.

### Inferences
- Рабочий чек-лист системного промпта: (1) одна фраза о роли и цели; (2) секции с заголовками; (3) явные границы («не делай X»); (4) 2–5 канонических примеров; (5) описание формата вывода; (6) ничего, что можно вынести в skill/файл/инструмент. Всё остальное — по failure modes, а не заранее.
- «Минимально достаточно» и «не коротко» вместе означают: критерий — не длина, а отсутствие неоднозначности. Спор о «500 токенах vs 2000» бессмыслен без задачи.
- Для тулов правило «один инструмент = один глагол + один объект» и «описание отвечает на когда, а не только что» — прямой вывод из теста Антропик и из проблемы перекрытий.

### Gaps
- Нет опубликованного численного бюджета системного промпта; «dumb zone» 40–60% не подтверждён.
- Нет сравнительных данных «XML vs Markdown vs plain» — Антропик прямо говорит, что форматирование становится менее важным, но не приводит замеров.
- Не проверял SEP-986 и актуальные гайды MCP по именованию (могли измениться к декабрю 2026).

---

## 11. Разногласия и спорные утверждения

### Takeaway
Дисциплина согласна в том, что контекст — дефицитный ресурс, и расходится в трёх местах: кто автор термина, нужны ли субагенты/мультиагентность, и что делать с длинным контекстом — ждать больших окон или инженерить вокруг них. Отдельно расходится отношение к few-shot и к сохранению ошибок в контексте.

### Cited Findings
- **Авторство термина.** Версия A: Tobi Lütke предложил 19.06.2025, Карпаты популяризовал 25.06.2025 — [компиляция с таймстампами](https://raw.githubusercontent.com/ismailkhan313/tech-llm-wiki/refs/heads/main/references/context-engineering-coinage-tweets.md#1) **[?]**. Версия B: Dex Horthy дал «OG context engineering talk» 03.06.2025, swyx называет его coiner’ом — [твит swyx](https://x.com/swyx/status/1940877277476409563) через [research-лог](https://github.com/johnnichev/nv-context/blob/main/research/logs/twitter_research.md#1) **[?]**. Версия C (низкая достоверность): AI Engineer 2026 материалы называют coiner’ом Horthy, с антицедентом «dumb zone» — [сторонний гайд](https://github.com/FlorianBruniaux/claude-code-ultimate-guide/blob/0e1c839c96d214dceb7130104738840015e97742/guide/core/context-engineering.md#1) **[?]**. Вывод: термин циркулировал в узком кругу до июня 2025;public attribution — вопрос веры, не факта.
- **«Контекстная инженерия — это всё» vs «это малая часть».** swyx: «everything that makes agents good is context engineering» — [твит](https://x.com/swyx/status/1940877277476409563) **[М]**. Карпаты: «context engineering is just one small piece of an emerging thick layer of non-trivial software» — [твит](https://x.com/karpathy/status/1937902205765607626) **[М]**. Уэнг: harness шире контекста (workflow, permissions, evals, persistent state) — [Lil'Log](https://lilianweng.github.io/posts/2026-07-04-harness/) **[М]**.
- **Мультиагентность: за.** Anthropic: субагенты дают «substantial improvement over single-agent systems on complex research tasks», возвращая 1–2k токенов вместо десятков тысяч — [Anthropic](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) **[Н]**. Уэнг: третий паттерн harness’а, но с требованием «explicit and inspectable» — [Lil'Log](https://lilianweng.github.io/posts/2026-07-04-harness/) **[М]**.
- **Мультиагентность: против.** Cognition (Walden Yan), «Don't Build Multi-Agents»: принципы — делиться полным трейсом, а не отдельными сообщениями, потому что «actions carry implicit decisions»; фрагментация контекста ломает согласованность — [cognition.ai/blog/dont-build-multi-agents](https://cognition.ai/blog/dont-build-multi-agents) **[?]** — **не перепроверял в этой сессии**, цитирую по памяти; считать позицией, требующей проверки.
- **Длинный контекст: ждать или инженерить.** Anthropic: «Waiting for larger context windows might seem like an obvious tactic. But it's likely that for the foreseeable future, context windows of all sizes will be subject to context pollution and information relevance concerns» — [Anthropic](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) **[М]**, с опорой на context rot **[И]**. Контртезис: Уэнг признаёт, что long-context research продолжит улучшаться и «long-context intelligence and context engineering sometimes intertwines» — [Lil'Log](https://lilianweng.github.io/posts/2026-07-04-harness/) **[М]**. Manus: «even if the window technically supports it» качество падает, длинные входы дороги даже с prefix caching — [Manus](https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus) **[Н]**.
- **Few-shot: за.** Anthropic: «we continue to strongly advise» примеры, но курировать канонические — [Anthropic](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) **[М]**. **Против.** Manus: «in agent systems, it can backfire», модель имитирует паттерн и застревает в ритме; лечится вариативностью — [Manus](https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus) **[Н]**. Разрешение: разные объекты — примеры *формата/выхода* vs примеры *поведения в петле*.
- **Ошибки в контексте: сохранять.** Manus: «leave the wrong turns in the context», иначе модель не адаптируется — [Manus](https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus) **[Н]**. **Вычищать.** Anthropic: «clearing tool calls and results» — самый безопасный вид compaction — [Anthropic](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) **[М]**. Разрешение: сохранять *вывод* (что пошло не так), удалять *данные* (сырой вывод инструмента).
- **RAG vs контекст.** Jeff Huber: «RAG is Dead, Long Live Context Engineering»; утверждается, что радикальная позиция повлияла на программу AIE — [research-лог](https://github.com/johnnichev/nv-context/blob/main/research/logs/twitter_research.md#1) **[?]**. Контртезис: Anthropic описывает гибрид pre-inference retrieval + JIT, а не отказ от RAG — [Anthropic](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) **[М]**. Simon Willison: MCP-тулы заменимы на CLI, но это не отменяет retrieval — [Willison](https://simonwillison.net/2025/Oct/16/claude-skills/) **[М]**.
- **LLM-as-judge: масштабировать.** Hamel: при валидации против человека >90% согласия достижимо за три итерации — [Hamel](https://hamel.dev/blog/posts/field-guide/) **[Н]**. **Не доверять.** Yan: G-Eval «unreliable (low recall)», HaluEval — 53.8–58.5% accuracy у ChatGPT/Claude 2 на различении фактичных и галлюцинированных саммари — [Yan](https://eugeneyan.com/writing/evals/) **[И]**. Разрешение: судья валиден только для узкой задачи и после калибровки; «generic judge» — нет.
- **Skills vs MCP.** Willison: skills проще и дешевле по токенам, MCP — «whole protocol specification»; при этом зависит от кодового окружения — [Willison](https://simonwillison.net/2025/Oct/16/claude-skills/) **[М]**. Экосистема отвечает: Skills становится расширением самого MCP — [Skills extension](https://modelcontextprotocol.io/extensions/skills/overview.md) **[?]**. То есть это не «или-или», а слияние.

### Inferences
- Большинство «разногласий» — не о фактах, а о разных единицах анализа: токены (Карпаты), harness (Уэнг), юнит-экономика (Manus), опыт команды (Hamel). Отсюда кажущиеся противоречия.
- Там, где есть измерение (context rot, стоимость кеша, agreement rate), спор почти сразу заканчивается; там, где его нет (few-shot, мультиагенты), позиции держатся на кейсах.
- Практический вывод: не выбирать «лагерь», а выбрать метрику (стоимость, accuracy, latency) и по ней решать, какой рычаг включать.

### Gaps
- Позиция Cognition про мультиагентов не проверена по первоисточнику в этой сессии.
- Утверждение про снятый RAG-трек и про «18 моделей» в context rot — из сторонних обзоров.
- Никто из перечисленных не даёт формального определения «context engineering», которое было бы операционализируемо (например, метрика «качество контекста»).
