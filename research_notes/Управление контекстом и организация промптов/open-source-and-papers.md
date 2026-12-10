# Open-source coding agents and papers on context management

Scope: how six open-source agent stacks organize system prompt, tools, memory and context; which concrete context mechanisms exist; what academic evidence says; DeepSeek/Qwen notes. Date of research: 2026-12-09. All repo/doc facts are from the current `main`/docs unless a date is given; preprints are marked.

## How OpenHands, SWE-agent, Aider, smolagents, Letta/MemGPT and LangGraph organize system prompts, tools, memory and context

### Takeaway

All six converge on the same shape: a stable prefix (role/system prompt + tool contracts + repo instructions), an append-only event/message log, and a *policy* for what leaves the log. They differ mainly in where the policy lives: OpenHands and SWE-agent put it in the harness (condensers/history processors), Aider in a token budget around a repo map and chat summary, smolagents in a code-centric prompt plus Python state, Letta in agent-editable memory blocks, LangGraph in user-defined graph nodes and state.

### Cited Findings

**OpenHands (All-Hands-AI / OpenHands software-agent-sdk).**
- Architecture is an event log plus a `View` that is rendered for the LLM; a `Condenser` transforms the event list before each model call. Responsibilities are history compression, threshold detection, summary generation, view management — [Condenser architecture](https://docs.openhands.dev/sdk/arch/condenser).
- Default `LLMSummarizingCondenser`: triggers at `max_size` events (default 120), always keeps the first `keep_first` events (default 4, "usually system prompts"), and summarizes the middle with a separate (often cheaper) LLM; condensation target is `max_size // 2`, i.e. it cuts history roughly in half — [Condenser architecture](https://docs.openhands.dev/sdk/arch/condenser).
- Condensation is recorded as a first-class `Condensation` event carrying `summary`, `summary_offset`, and `forgotten_event_ids`; `View.from_events()` filters forgotten events and inserts the summary after the prefix. History is not destroyed, only hidden from the view — [Condenser architecture](https://docs.openhands.dev/sdk/arch/condenser).
- Two trigger paths: proactive (`should_condense()` each step when over threshold) and forced (`CondensationRequest` event, raised by the agent on a context-window error or by application code); `conversation.condense()` forces one immediately — [Condenser architecture](https://docs.openhands.dev/sdk/arch/condenser).
- `PipelineCondenser` chains stages; the documented example pairs `LLMSummarizingCondenser` with `UnmatchedToolCallFilteringCondenser`, which removes tool calls whose result was dropped (or vice versa) because APIs reject unmatched pairs — [PR #181 example](https://github.com/OpenHands/software-agent-sdk/pull/181/files).
- The summarization prompt asks for structured state, including a `CODE_STATE: {File paths, function signatures, data structures}` section, i.e. it preserves code-level anchors, not just prose — [PR #181](https://github.com/OpenHands/software-agent-sdk/pull/181/files).
- Per-repo instructions: `.openhands/microagents/repo.md` is loaded automatically for that repo; `knowledge/*.md` microagents are loaded only when keyword triggers appear in the conversation — [agent_memory microagent](https://raw.githubusercontent.com/OpenHands/OpenHands/634a7691a286c26bdfb18d8d12af196edbc2435e/microagents/agent_memory.md).
- Current docs generalize this to `AGENTS.md` (full content in the initial system prompt) plus Agent Skills with three-level progressive disclosure: name+description advertised, full `SKILL.md` loaded on invocation, referenced files read only when needed — [Skills overview](https://docs.openhands.dev/overview/skills). `CLAUDE.md` and `GEMINI.md` are also recognized.
- Documented motivation for condensation is cost, latency and "LLMs become less effective when dealing with excessive irrelevant information"; the guide claims up to 2x lower per-turn API cost with "equivalent or better performance" on software tasks — vendor claim, not independent — [Context condenser guide](https://docs.openhands.dev/sdk/guides/context-condenser).

**SWE-agent (Princeton/Stanford; NeurIPS 2024).**
- Core thesis: the agent-computer interface (ACI) is a design surface; custom commands with guardrails for viewing, editing, searching and running tests measurably change solve rate — [SWE-agent paper, arXiv:2405.15793](https://arxiv.org/abs/2405.15793). Reported 12.5% pass@1 on SWE-bench and 87.7% on HumanEvalFix at publication (2024 numbers; do not compare to 2026 SOTA).
- Prompt is assembled from templates: `system_template`, `instance_template`, `next_step_template` (default `"Observation: {{observation}}"`), optional demonstration templates; all are Jinja strings in the agent config — [agents.py](https://github.com/SWE-agent/SWE-agent/blob/main/sweagent/agent/agents.py).
- Hard per-observation cap: `max_observation_length = 100_000` characters. When exceeded, the observation is replaced by a truncated version plus an actionable note: output was elided, use `head`/`tail`/`grep`/redirect, "Do not use interactive pagers" — [agents.py](https://github.com/SWE-agent/SWE-agent/blob/main/sweagent/agent/agents.py).
- Classic history policy `LastNObservations`: keep only the last `n` observations (n=5 in the original paper), replace older ones with `"Old environment output: (n lines omitted)"`; never removes the first observation (the instance template); supports `always_keep_output_for_tags` / `always_remove_output_for_tags` so tagged output survives elision — [history processor docs](https://swe-agent.com/latest/reference/history_processor_config/).
- Elision rewrites earlier messages every turn, which breaks prefix caching; `polling` delays the rewrite so the kept window changes only every `k` steps. Docs now note that with large-context models this processor "is not always needed anymore" — [history processor docs](https://swe-agent.com/latest/reference/history_processor_config/).
- The project now points most development at `mini-swe-agent` (~100 lines, bash-only, no custom ACI) and reports 65% on SWE-bench Verified (July 2025) — evidence that a minimal harness plus a strong model can match a heavily engineered scaffold — [SWE-agent README](https://github.com/SWE-agent/SWE-agent); [mini-swe-agent](https://github.com/SWE-agent/mini-swe-agent).

**Aider (Aider-AI/aider).**
- Context model is "user-curated files + repo map", not agentic retrieval. The repo map lists files and the key symbols/definition lines, built with tree-sitter; its size is controlled by `--map-tokens` (default 1k) and expands dynamically when no files are in the chat — [repo map docs](https://aider.chat/docs/repomap.html).
- The map is pruned by a graph-ranking algorithm over a file-dependency graph so the most-referenced identifiers fit the token budget; the goal is enough signature-level context to use an API without pasting whole files — [repo map blog](https://aider.chat/2023/10/22/repomap.html).
- Chat history is summarized by the *weak* model (the same model setting used for commit messages) once `--max-chat-history-tokens` is exceeded; the option is described as a "soft limit on tokens for chat history, after which summarization begins" — [options reference](https://aider.chat/docs/config/options.html).
- Summarization algorithm in `aider/history.py`: keep the most recent tail verbatim, summarize the head, recurse if summary+tail is still too large (depth-limited), and prepend the summary as a single message; the cut point is chosen so the head ends on an assistant message — [history.py](https://github.com/Aider-AI/aider/blob/main/aider/history.py).
- Aider does not enforce provider token limits; it reports the provider error and recommends `/drop`, `/clear`, smaller files, or a model that returns diffs — [token limits](https://aider.chat/docs/troubleshooting/token-limits.html). This is a deliberate "user owns the context" stance, unlike OpenHands/SWE-agent harness-side compaction.
- Edit format is part of context economics: whole-file replies burn output tokens; diff/udiff formats and "infinite output" exist to keep large edits inside output limits — [edit formats](https://aider.chat/docs/more/edit-formats.html); [token limits](https://aider.chat/docs/troubleshooting/token-limits.html).

**smolagents (Hugging Face).**
- `CodeAgent` is a ReAct loop whose actions are Python snippets; memory is the message list of `Thought:` / code / `Observation:` steps, and execution logs are appended back into memory each step — [README](https://github.com/huggingface/smolagents).
- The system prompt is a YAML/Jinja template with: role, the Thought→Code→Observation contract, ~6 few-shot trajectories using notional tools, tool signatures rendered as Python functions via `tool.to_code_prompt()`, managed agents rendered as callable functions, and 11 explicit rules — [code_agent.yaml](https://github.com/huggingface/smolagents/blob/main/src/smolagents/prompts/code_agent.yaml).
- Rule 10 states that Python state persists between code executions, so variables/imports created in one step are available later. This offloads working state from tokens into the interpreter (a form of context isolation) — [code_agent.yaml](https://github.com/huggingface/smolagents/blob/main/src/smolagents/prompts/code_agent.yaml).
- Separate planning prompts produce a "facts survey" (given / to look up / to derive) and a high-level plan; `planning_interval` re-runs this over the history and injects an updated plan — [code_agent.yaml](https://github.com/huggingface/smolagents/blob/main/src/smolagents/prompts/code_agent.yaml); [agents reference](https://huggingface.co/docs/smolagents/reference/agents).
- Managed agents are context-isolated: the manager calls a sub-agent like a function; the sub-agent must put everything into `final_answer` in three sections (short outcome, detailed outcome, additional context) because "everything that you do not pass as an argument to final_answer will be lost" — [code_agent.yaml](https://github.com/huggingface/smolagents/blob/main/src/smolagents/prompts/code_agent.yaml).
- A fallback `final_answer` prompt exists: if the agent gets stuck, another call is given the agent's memory and asked to answer the user task — [code_agent.yaml](https://github.com/huggingface/smolagents/blob/main/src/smolagents/prompts/code_agent.yaml).
- README claims code actions use ~30% fewer steps than JSON tool calls on some benchmarks, citing CodeAct — [README](https://github.com/huggingface/smolagents); [CodeAct, arXiv:2402.01030](https://arxiv.org/abs/2402.01030).

**Letta / MemGPT.**
- MemGPT frames the context window as RAM and external storage as disk: "virtual context management" moves data between tiers and uses interrupts to switch control flow between agent and user — [MemGPT, arXiv:2310.08560](https://arxiv.org/abs/2310.08560).
- Letta's tiers: core memory (always-in-context, editable blocks), recall memory (searchable raw conversation history), archival memory (external vector/graph store retrieved by tool call) — [Agent memory](https://www.letta.com/blog/agent-memory).
- A memory block = label + value + size limit + optional description; blocks are persisted with IDs, agent-editable via memory tools (or read-only for developer-owned blocks), and the prompt is "compiled" from DB state at request time (Jinja-customizable) — [Memory blocks](https://www.letta.com/blog/memory-blocks).
- Canonical blocks are `persona` (agent self-concept) and `human` (user facts); arbitrary blocks (task, project, safety) are allowed, and one block can be shared by multiple agents — [Memory blocks](https://www.letta.com/blog/memory-blocks); [PyPI README](https://pypi.org/project/letta/).
- Sleep-time agents run in the background on shared blocks, consolidating/rewriting memory off the critical path; because they are not latency-bound they can use a stronger model — [Agent memory](https://www.letta.com/blog/agent-memory); [sleep-time compute](https://www.letta.com/blog/sleep-time-compute).
- Current repo note: active source moved to `letta-ai/letta-code`; the old V1 API server is archived. Treat MemGPT-loop specifics (heartbeats, `send_message`) as legacy architecture, not current default — [letta README](https://github.com/letta-ai/letta).

**LangGraph (LangChain).**
- LangGraph supplies no prompt of its own; it exposes graph nodes over a shared state object, so "what the model sees" is whatever the node passes. Checkpointers persist thread-scoped state; the Store persists cross-thread memory — [LangGraph memory docs](https://docs.langchain.com/oss/python/langgraph/add-memory); [context engineering blog](https://blog.langchain.com/context-engineering-for-agents/).
- Built-in short-term pattern: add a `summary` key beside `messages`; a `summarize_conversation` node extends the existing summary with new messages, then deletes all but the last two messages via `RemoveMessage` — [LangGraph memory docs](https://docs.langchain.com/oss/python/langgraph/add-memory).
- LangMem provides a ready `SummarizationNode` with `max_tokens`, `max_tokens_before_summary`, `max_summary_tokens`, a `RunningSummary` kept in state, and custom initial/update prompts — [LangGraph memory docs](https://docs.langchain.com/oss/python/langgraph/add-memory).
- State-schema isolation is a first-class pattern: keep token-heavy tool output in a state field and expose only selected fields to the model, so the rest is retrievable but not in context — [context engineering blog](https://blog.langchain.com/context-engineering-for-agents/).

**Cross-cutting patterns.**
- Every stack keeps the system prompt/tool definitions at the front and treats history as append-only until a threshold; the differences are threshold policy (event count vs token count vs message count), what is preserved (head/tail/tagged/summary) and who decides (harness vs agent vs user).
- Memory files are converging: OpenHands `AGENTS.md`/skills, Claude Code `CLAUDE.md`, Cursor/Windsurf rules files are all "always-load a small procedural memory, load the rest on demand" — [OpenHands skills](https://docs.openhands.dev/overview/skills); [LangChain blog](https://blog.langchain.com/context-engineering-for-agents/).

### Inferences

- OpenHands is the most "compiler-like" design: an immutable event log plus a view/condenser pipeline gives reproducibility and lets you swap policies (masking vs summary vs pipeline) without losing history. This is the cleanest architecture to copy if auditability matters.
- SWE-agent's per-observation character cap plus actionable truncation message is cheaper and more predictable than summarization; its own docs now admit it is optional at large context sizes, which matches the "masking is enough" evidence below.
- Aider is optimized for a different regime: human-curated context and a small map, with no autonomous search. Copy its repo-map ranking only if the agent cannot grep/read files itself; otherwise a map is redundant context.
- smolagents' strongest idea is not the prompt text but the contract: actions are code, state lives in the interpreter, sub-agent returns are explicitly structured. That gives context isolation almost for free.
- Letta optimizes for cross-session state, not for a single coding task; its memory-block discipline (small, labeled, budgeted, editable) is transferable even without the server.
- LangGraph is a toolkit, not a policy: the same summarization node can be inserted at different graph points, which is useful for benchmarking policies but means there is no default to inherit.

### Gaps

- No fetched primary source quantifies OpenHands' "2x cost reduction / equivalent performance" claim; it is a vendor statement in the docs, and I did not find an independent replication.
- OpenHands' exact current condenser registry (observation masking, browser-output masking, recent-events, amortized forgetting) exists in code mirrors I saw, but I could not confirm the canonical current file paths; treat the list as indicative, not authoritative.
- smolagents' precise memory truncation behavior (whether observations are capped before being appended) was not verified; the YAML confirms structure, not limits.
- Letta's current V1 loop details (native reasoning, deprecated heartbeats) came from secondary summaries, not from a fetched primary doc; marked accordingly.

## Which concrete context-management mechanisms appear, and what they cost

### Takeaway

The mechanisms reduce to eight moves: (1) a stable prompt/tool prefix, (2) a repo map or just-in-time search, (3) truncation/elision of old observations, (4) LLM summarization/compaction at thresholds, (5) persistent notes/memory files, (6) retrieval, (7) sub-agent isolation, (8) cache-aware batching of rewrites. The strongest recent evidence says simple observation masking is competitive with LLM summarization at about half the cost, so summarization should be a threshold fallback, not the default.

### Cited Findings

**Repo maps.**
- Aider: tree-sitter extracts definitions/references; a graph-ranking pass selects the most important symbols to fit `--map-tokens` (default 1k); the map is resent with each request and can expand when the chat has no files — [repo map docs](https://aider.chat/docs/repomap.html); [repo map blog](https://aider.chat/2023/10/22/repomap.html).
- The map is signature-level, not body-level: it gives the model APIs and structure, and the model can then request specific files — [repo map docs](https://aider.chat/docs/repomap.html).
- OpenHands and SWE-agent do not use a repo map; they rely on file/search tools and, in OpenHands' case, an always-loaded `repo.md` for conventions — [agent_memory](https://raw.githubusercontent.com/OpenHands/OpenHands/634a7691a286c26bdfb18d8d12af196edbc2435e/microagents/agent_memory.md).

**Condensation / compaction (LLM summary).**
- OpenHands: keep first 4 + last half, summarize the middle, insert a `Condensation` event; summary prompt tracks task progress and code state (paths, signatures, data structures) — [architecture](https://docs.openhands.dev/sdk/arch/condenser); [PR #181](https://github.com/OpenHands/software-agent-sdk/pull/181/files).
- Aider: keep recent tail verbatim, recursively summarize the head with the weak model, prepend one summary message — [history.py](https://github.com/Aider-AI/aider/blob/main/aider/history.py).
- LangGraph: extend a running summary with new messages, delete all but the last two; or use `SummarizationNode` with token thresholds — [LangGraph memory](https://docs.langchain.com/oss/python/langgraph/add-memory).
- Claude Code (per Anthropic): compaction summarizes the trajectory, preserving "architectural decisions, unresolved bugs, and implementation details" while discarding redundant tool outputs, then continues with the summary plus the five most recently accessed files — [Anthropic context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents).
- Recommended tuning: maximize recall first so the summary captures every relevant detail, then improve precision; over-aggressive compaction loses context whose importance appears later — [Anthropic context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents).

**Observation masking / elision.**
- SWE-agent `LastNObservations`: keep last n=5, replace older observations with a one-line placeholder; never elide the first observation; tag-based keep/remove overrides — [history processor docs](https://swe-agent.com/latest/reference/history_processor_config/).
- SWE-agent caps any single observation at 100k characters and tells the model how to produce less output next time — [agents.py](https://github.com/SWE-agent/SWE-agent/blob/main/sweagent/agent/agents.py).
- Controlled comparison on SWE-bench Verified (SWE-agent, five model configurations): simple observation masking "halves cost relative to the raw agent while matching, and sometimes slightly exceeding," LLM summarization; a hybrid cuts cost a further 7% vs masking and 11% vs summarization; initial evidence generalizes to OpenHands — [The Complexity Trap, NeurIPS 2025](https://neurips.cc/virtual/2025/loc/san-diego/131688).

**Memory files / structured note-taking.**
- OpenHands `repo.md` is always loaded; knowledge microagents are keyword-triggered; skills advertise name+description and load bodies on demand — [agent_memory](https://raw.githubusercontent.com/OpenHands/OpenHands/634a7691a286c26bdfb18d8d12af196edbc2435e/microagents/agent_memory.md); [skills](https://docs.openhands.dev/overview/skills).
- Anthropic recommends agent-maintained `NOTES.md`-style memory and a file-based memory tool; notes survive context resets and let the agent continue multi-hour work — [Anthropic context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents).
- Letta's memory blocks are the structured version: fixed labels, per-block character budgets, agent-editable, persisted with IDs — [Memory blocks](https://www.letta.com/blog/memory-blocks).

**Retrieval / just-in-time context.**
- Anthropic's "just in time" pattern: keep lightweight identifiers (paths, queries, links) and load data with tools at runtime; Claude Code combines upfront `CLAUDE.md` with `glob`/`grep` retrieval to avoid stale indexes — [Anthropic context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents).
- Qwen-Agent's long-document agent is a three-level retrieval/decomposition stack, not a bigger prompt: BM25 chunk RAG, then per-chunk relevance scanning, then a multi-hop tool agent — [Qwen blog](https://qwenlm.github.io/blog/qwen-agent-2405/).
- LangChain notes that tool descriptions themselves can be retrieved: semantic search over tool descriptions to avoid an overloaded tool list — [LangChain blog](https://blog.langchain.com/context-engineering-for-agents/).

**Sub-agent isolation.**
- Anthropic: sub-agents can spend tens of thousands of tokens exploring but return only a condensed 1,000–2,000 token summary; this separates search context from the lead agent's synthesis context — [Anthropic context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents).
- Anthropic's multi-agent research system reports a 90.2% improvement over single-agent Claude Opus 4 on its internal research eval, at ~15x the token use of chat — [multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system).
- smolagents enforces the return contract in the prompt: the sub-agent's `final_answer` must contain short outcome, detailed outcome and additional context, and anything not passed there is lost — [code_agent.yaml](https://github.com/huggingface/smolagents/blob/main/src/smolagents/prompts/code_agent.yaml).
- LangGraph's multi-agent/supervisor patterns give each agent its own state and tool set; the state schema is the isolation boundary — [LangChain blog](https://blog.langchain.com/context-engineering-for-agents/).

**Tool-result truncation and tool design.**
- SWE-agent's truncation message is prescriptive (use head/tail/grep/redirect, not pagers) rather than a bare "output too long" — [agents.py](https://github.com/SWE-agent/SWE-agent/blob/main/sweagent/agent/agents.py).
- Anthropic recommends tools that return token-efficient information and a minimal, non-overlapping tool set; "if a human engineer can't say which tool to use, the agent can't either" — [Anthropic context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents).
- Claude Code's lightest compaction step is clearing old tool results; once a tool result is deep in history, the raw output rarely needs to stay — [Anthropic context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents).

**Cache interaction (the hidden cost of rewriting history).**
- Any rewrite of earlier messages invalidates the prefix cache; SWE-agent documents this for `LastNObservations` and offers `polling` to batch changes — [history processor docs](https://swe-agent.com/latest/reference/history_processor_config/).
- A Dec 2026 preprint measured 5,997 real SWE-agent sessions: sliding elision lowers prefix-cache hit rate from 95% to 70%; batched rewriting at a threshold is the norm (16 of 19 surveyed harnesses compact whole history at a threshold; five rewrite old tool output in batches by default) — [arXiv:2612.11419](https://arxiv.org/abs/2612.11419) (preprint, not peer-reviewed).
- Same paper: production Claude Code traces are almost append-only; the few rewrites replace the whole context rather than old tool output — [arXiv:2612.11419](https://arxiv.org/abs/2612.11419).

### Inferences

- The cost-optimal default for a coding agent is: stable prefix, append-only log, cap each tool result at the source, mask old observations in batches, and only invoke an LLM summarizer when the masked history still exceeds budget. This matches both The Complexity Trap and the cache measurements.
- Summarization earns its cost when the *decisions* matter more than the *outputs* (architecture choices, failed hypotheses, next step). Masking preserves the action sequence but loses the content; summaries should therefore be structured (goal, decisions, files/signatures, failures, next action), not free prose.
- Repo maps and just-in-time search are substitutes, not complements. If the model can grep/read, a map is mostly redundant tokens; if it cannot (single-shot edit), the map is the cheapest way to inject structure.
- Sub-agents are a token-cost multiplier (~15x) but a context-quality win; use them for parallel exploration or noisy search, not for work that fits in one window.

### Gaps

- No public benchmark isolates "repo map" vs "agentic grep" at equal token budget; the comparison is inferred from architecture docs, not measured.
- The Complexity Trap covers SWE-bench Verified with SWE-agent/OpenHands; I found no equivalent controlled study for Aider-style single-shot editing or Letta-style memory.
- The cache-hit numbers are from one preprint and one harness family; treat 95%→70% as directional, not universal.
- OpenHands' masking condenser defaults (e.g. attention window 100) appeared only in code mirrors; not verified against current release.

## Academic evidence: long context, position, structure and memory

### Takeaway

The evidence is consistent across methods: models do not use context uniformly, accuracy degrades with length and with middle position even on trivial tasks, advertised context sizes overstate usable context, and structured decomposition (retrieval, ReAct loops, reflection, tiered memory) beats "put everything in the window." Long context is a budget to spend, not a capacity to fill.

### Cited Findings

**Lost in the Middle (Liu et al., TACL 2023).**
- Multi-document QA and key-value retrieval: performance is highest when the relevant information is at the beginning or end of the input and "significantly degrades" when it is in the middle, even for models explicitly built for long context — [arXiv:2307.03172](https://arxiv.org/abs/2307.03172).
- The paper's contribution is the evaluation protocol (controlled position of the gold passage) as much as the result; it is the canonical citation for position sensitivity — [arXiv:2307.03172](https://arxiv.org/abs/2307.03172).

**Context rot (Chroma technical report, July 2025).**
- 18 LLMs including GPT-4.1, Claude 4, Gemini 2.5 and Qwen3; task complexity held constant while input length varied; performance degrades as input grows, including on a synthetic repeated-words task — [Context Rot](https://www.trychroma.com/research/context-rot).
- Degradation is non-uniform: it accelerates when needle-question semantic similarity is low and when topically related distractors are present; standard NIAH (lexical retrieval) overstates long-context ability — [Context Rot](https://www.trychroma.com/research/context-rot).
- LongMemEval: same information, focused prompt (~300 tokens) vs full prompt (~113k tokens); every model family scores significantly higher on the focused version — [Context Rot](https://www.trychroma.com/research/context-rot).
- Status: technical report, not peer-reviewed; Anthropic's engineering post independently describes the same phenomenon as "context rot" and an "attention budget" — [Anthropic context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents).

**RULER (COLM 2024).**
- 17 long-context LMs, 13 tasks; despite near-perfect vanilla NIAH scores, almost all degrade sharply as length grows; all claim ≥32K context but only half maintain satisfactory performance at 32K — [arXiv:2404.06654](https://arxiv.org/abs/2404.06654).
- RULER adds multi-hop tracing and aggregation, showing the gap is not just retrieval but reasoning over retrieved items — [arXiv:2404.06654](https://arxiv.org/abs/2404.06654).

**ReAct (ICLR 2023).**
- Interleaving reasoning traces with actions lets the model track/update plans and gather external information; on HotpotQA/FEVER it reduces hallucination and error propagation versus chain-of-thought by interacting with a Wikipedia API — [arXiv:2210.03629](https://arxiv.org/abs/2210.03629).
- On ALFWorld and WebShop it beats imitation/RL baselines by 34% and 10% absolute success rate with only one or two in-context examples — [arXiv:2210.03629](https://arxiv.org/abs/2210.03629).

**Reflexion (NeurIPS 2023).**
- Reinforcement via language, not weights: after a failed trial the agent writes a reflection, stores it in an episodic memory buffer, and conditions the next trial on it — [arXiv:2303.11366](https://arxiv.org/abs/2303.11366).
- Reported 91% pass@1 on HumanEval versus 80% for the then-SOTA GPT-4 baseline — [arXiv:2303.11366](https://arxiv.org/abs/2303.11366).
- Relevance: the memory is small, self-generated and task-scoped; it is closer to a "lessons learned" file than to transcript retention — [arXiv:2303.11366](https://arxiv.org/abs/2303.11366).

**MemGPT (2023).**
- Virtual context management: hierarchical memory tiers, data movement between fast (in-context) and slow (external) memory, and interrupts for control flow — [arXiv:2310.08560](https://arxiv.org/abs/2310.08560).
- Evaluated on document analysis beyond the window and multi-session chat where the agent "remembers, reflects, and evolves"; the architectural claim is that the OS analogy (paging, tiers) is the right abstraction, not a specific prompt — [arXiv:2310.08560](https://arxiv.org/abs/2310.08560).

**Prompt compression (LLMLingua, EMNLP 2023).**
- Coarse-to-fine compression with a budget controller, token-level iterative compression, and instruction tuning for distribution alignment; up to 20x compression with "little performance loss" on GSM8K, BBH, ShareGPT and arXiv summarization — [arXiv:2310.05736](https://arxiv.org/abs/2310.05736).
- Relevance to agents: compression is a last-resort lever for *input* tokens; it does not preserve action/observation semantics the way masking does, so it fits static retrieved documents better than live tool logs.

**Position/structure synthesis.**
- Anthropic explains the mechanism as n² pairwise attention and an "attention budget": longer context stretches pairwise modeling thin, and training distributions favor shorter sequences; the result is a performance gradient, not a hard cliff — [Anthropic context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents).
- LangChain groups practical responses into write / select / compress / isolate, and cites the four failure modes (poisoning, distraction, confusion, clash) as reasons context quality, not just size, matters — [LangChain blog](https://blog.langchain.com/context-engineering-for-agents/).

### Inferences

- The academic results justify harness-side curation even with 1M-token models: if accuracy at 32K is already below short-context accuracy for half the models (RULER), a 200K prompt is not a safe default.
- Lost-in-the-Middle and context rot predict exactly the failure a coding agent sees: the relevant stack trace or type definition sits in the middle of a long tool log and is ignored. Putting the task statement and latest observation at the edges, and keeping the middle short, is evidence-aligned.
- ReAct/Reflexion/MemGPT are three different answers to the same limit: act to get fresh context, reflect to compress experience, page to external storage. They compose; they are not competing papers.
- LLMLingua's 20x is not a license to compress agent logs: the method targets redundant natural-language prompts, while agent logs contain exact identifiers where a dropped token changes behavior.

### Gaps

- No peer-reviewed study I found measures context rot specifically on repository-scale code (multi-file type dependencies, test failures); the coding evidence is indirect (SWE-bench agent papers, vendor reports).
- Chroma's report is a vendor technical report; the 18-model sweep has not, to my knowledge, been replicated in a peer-reviewed venue.
- I did not fetch the full text of Lost in the Middle, so I do not quote its exact point-drop numbers; the abstract supports the U-shape claim but not a specific effect size.
- No controlled comparison of "structured summary with code state" vs "free-text summary" was found; OpenHands' structured prompt is a design choice, not an evaluated result.

## DeepSeek and Qwen agent docs worth noting

### Takeaway

DeepSeek's current agent story is model-level: sparse attention for long context plus a "thinking with tools" chat protocol, with explicit rules about when reasoning content is kept or dropped. Qwen's is harness-level: a three-level retrieval/decomposition agent that lets an 8K model handle 1M-token documents, plus a framework with function-calling templates, MCP and code execution.

### Cited Findings

**DeepSeek-V3.2 (released 2025-12-01).**
- Three stated pillars: DeepSeek Sparse Attention (DSA) for long-context efficiency, a scaled RL framework, and a large-scale agentic data synthesis pipeline covering 1,800+ environments and 85,000+ complex instructions — [HF model card](https://huggingface.co/deepseek-ai/DeepSeek-V3.2).
- DSA uses a "lightning indexer" + fine-grained token selection: each query attends to a selected subset of KV tokens (reported top-2048 at 128K training length), reducing attention cost from O(L²) toward O(kL); the model card states it is optimized for long context while preserving quality — [HF model card](https://huggingface.co/deepseek-ai/DeepSeek-V3.2); secondary summary of the report: [MarkTechPost](https://www.marktechpost.com/2025/12/01/deepseek-researchers-introduce-deepseek-v3-2-and-deepseek-v3-2-speciale-for-long-context-reasoning-and-agentic-workloads/).
- "Thinking with tools": V3.2 is the first DeepSeek model to integrate reasoning into tool use, supporting tool calls in both thinking and non-thinking modes; the chat template adds a `reasoning_content` field — [HF model card](https://huggingface.co/deepseek-ai/DeepSeek-V3.2).
- Context policy for multi-turn: reasoning content is kept across tool calls within a turn but cleared when a new user message arrives; secondary summaries also advise not feeding the previous turn's `reasoning_content` back in, to save tokens and avoid confusion — [MarkTechPost](https://www.marktechpost.com/2025/12/01/deepseek-researchers-introduce-deepseek-v3-2-and-deepseek-v3-2-speciale-for-long-context-reasoning-and-agentic-workloads/) (secondary); [CanopyWave](https://canopywave.com/blog/deepseek-v32-changes) (secondary).
- The template introduces a `developer` role reserved for search-agent scenarios, not accepted by the official API for general chat; `DeepSeek-V3.2-Speciale` is reasoning-only and does not support tool calling — [HF model card](https://huggingface.co/deepseek-ai/DeepSeek-V3.2).
- Practical implication: the model vendor now ships an explicit context contract (what persists across tool calls, what is dropped at user turns), so harnesses should follow it rather than replaying full reasoning traces.

**Qwen-Agent / Qwen long-context agent.**
- Qwen built a three-level agent so an 8K-context Qwen2 model could handle 1M-token documents: (L1) BM25 chunk retrieval after separating instruction from information and extracting multilingual keywords; (L2) scan every 512-token chunk in parallel for relevance, then BM25 over the extracted sentences; (L3) a tool-calling agent that asks sub-questions to the L2 agent and accumulates answers in memory — [Qwen blog](https://qwenlm.github.io/blog/qwen-agent-2405/).
- Reported result on 256K-context benchmarks (NeedleBench, LV-Eval): the 4K-Agent consistently surpasses both the 32K model and 4K-RAG as documents grow; the 32K model underperforms because it is undertrained at that length — [Qwen blog](https://qwenlm.github.io/blog/qwen-agent-2405/).
- They chose BM25 over vector retrieval because vector retrieval "does not offer a significant enough improvement to outweigh the additional complexity" in their setting — a useful counterweight to assuming embeddings are always better — [Qwen blog](https://qwenlm.github.io/blog/qwen-agent-2405/).
- Qwen-Agent the framework provides function calling (including parallel calls), MCP tool collections, RAG, a Docker-based code interpreter, and a `max_input_tokens` generation setting that truncates messages over the limit — [Qwen-Agent README](https://github.com/QwenLM/Qwen-Agent).
- The default function-call template is "nous"; Qwen3-Coder recommends vLLM's native tool parser plus `use_raw_api`, while other Qwen models parse tool output in Qwen-Agent — [Qwen-Agent README](https://github.com/QwenLM/Qwen-Agent).

### Inferences

- DeepSeek is betting that long context plus a protocol for ephemeral reasoning reduces the need for aggressive harness compaction; Qwen is betting that decomposition and retrieval beat long context at equal quality. Both can be true: DSA lowers the cost of *holding* tokens, while Qwen's results show that *using* them well is a separate problem.
- The `reasoning_content` rule is a concrete, cheap win: keeping chain-of-thought across tool calls preserves plan continuity, but replaying old reasoning on every new user turn is pure cost. A harness should store reasoning per assistant turn and drop it when the user speaks.
- Qwen's L2 "scan every chunk, then retrieve" is a map-reduce over context; it is expensive in calls but bounded in per-call tokens. It is the right pattern when recall matters more than latency (audit, compliance, large docs), not for interactive coding.

### Gaps

- I did not verify the DeepSeek-V3.2 technical report's arXiv id; the model card links a report but I only fetched the card. DSA complexity and top-2048 details rely partly on secondary summaries.
- The V3.2 "reasoning cleared on new user message" rule is from secondary descriptions of the guide, not the guide itself.
- Qwen-Agent's README does not document a context-compaction policy for long agent sessions; the long-context story is retrieval/decomposition, not history summarization. I found no primary source on Qwen Code's compaction behavior.
- No independent benchmark compares Qwen's 4K-Agent to a 2026 long-context model at equal cost; the published comparison is against contemporary 32K/4K baselines.

## What a coding agent should consider adopting

### Takeaway

Adopt in this order: (1) a stable, small prefix; (2) source-level tool-output caps with actionable messages; (3) batched observation masking as the default history policy; (4) structured summarization only at a threshold; (5) always-on repo instructions plus on-demand skills; (6) just-in-time file search instead of a repo map if the agent can grep; (7) sub-agents with strict return contracts for noisy exploration. Measure resolve rate, cost and cache hit rate together.

### Cited Findings

- Stable prefix + append-only history is what preserves prefix caching; rewriting old observations every turn is measured to cut cache hit rate from 95% to 70% on real SWE-agent sessions — [arXiv:2612.11419](https://arxiv.org/abs/2612.11419) (preprint). Batch rewrites at thresholds; most surveyed harnesses do — same source.
- Observation masking matches LLM summarization at about half the cost on SWE-bench Verified, with a hybrid improving further — [The Complexity Trap, NeurIPS 2025](https://neurips.cc/virtual/2025/loc/san-diego/131688).
- A single tool observation can dominate the window; SWE-agent caps at 100k characters and tells the model to use `head`/`tail`/`grep`/redirect next time — [agents.py](https://github.com/SWE-agent/SWE-agent/blob/main/sweagent/agent/agents.py).
- Compaction should preserve architectural decisions, unresolved bugs, implementation details and recent files, not just prose — [Anthropic context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents); OpenHands' summary prompt explicitly tracks file paths, signatures and data structures — [PR #181](https://github.com/OpenHands/software-agent-sdk/pull/181/files).
- Always-on repo instructions should be short; move specialized guidance into on-demand skills with name+description advertised first — [OpenHands skills](https://docs.openhands.dev/overview/skills); Claude Code's `CLAUDE.md` is the same pattern — [LangChain blog](https://blog.langchain.com/context-engineering-for-agents/).
- Just-in-time retrieval (paths + glob/grep) avoids stale indexes and is Anthropic's hybrid default for Claude Code — [Anthropic context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents).
- Sub-agents return 1,000–2,000 tokens from tens of thousands explored, but multi-agent runs cost ~15x chat tokens — [Anthropic context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents); [multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system).
- Do not replay old `reasoning_content` after a new user turn; DeepSeek's protocol keeps it across tool calls and clears it at user turns — [HF model card](https://huggingface.co/deepseek-ai/DeepSeek-V3.2).
- Model-level long context is not a substitute for curation: only half of 17 models claiming ≥32K performed satisfactorily at 32K on RULER — [arXiv:2404.06654](https://arxiv.org/abs/2404.06654); every one of 18 models degraded with length in Chroma's tests — [Context Rot](https://www.trychroma.com/research/context-rot).

### Inferences

- A defensible default policy for a coding agent: system + tool schemas + `AGENTS.md` (≤1–2k tokens) in the prefix; tool results capped per call; keep the last N observations verbatim; elide older ones in batches; when the view exceeds ~60–70% of the model's input budget, run a structured summarizer that keeps goal, decisions, files/signatures, failures and next step; keep the last few files/observations verbatim after the summary.
- Add a repo map only if the agent is single-shot or cannot search; otherwise invest in good `grep`/`glob`/read tools and file-path conventions.
- Treat summaries as a cache of decisions, not a transcript: store them as an event so they are auditable and re-summarizable (OpenHands' `Condensation` event is a good model).
- Instrument three numbers before and after any change: resolve rate, tokens per solved task, and prefix-cache hit rate. Without the third, elision looks free when it is not.
- Keep memory files boring and small. The evidence favors a short always-on procedural file plus progressive disclosure; large always-on rule files are just context rot with better intentions.

### Gaps

- No controlled study measures the proposed 60–70% threshold or the "last N observations" value for coding agents; these are engineering heuristics derived from the cited mechanisms, not measured optima.
- There is no benchmark that jointly scores resolve rate, cost and cache hit rate across harnesses; the recommendation to instrument all three is an inference from the separate findings.
- The best summary schema (which fields, in what order) is not empirically established; OpenHands' `CODE_STATE` block and Anthropic's compaction guidance are the closest primary evidence.
- Vendor claims (OpenHands 2x cost, Anthropic 90.2% multi-agent improvement) are not independently replicated in the sources I found; use them as directional.
