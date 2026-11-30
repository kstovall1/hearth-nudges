# Hearth Nudges: project context

Context for anyone (human or AI agent) working in this repo. `CLAUDE.md` points here.

## What this is

A working AI prototype for **Hearth**, a fictional dating app, built for the Databricks FE Bar. It solves one customer problem end to end on synthetic data: sending the right re-engagement notification to the right member at the right time, instead of blasting everyone.

**Due 11/30/2026.** Target first submission 11/21, leaving the last week for the live demo and resubmits.

### What the build has to show
- **Six layers, connected in one flow:** Lakeflow ingests, Unity Catalog governs, Lakebase serves, ML/GenAI adds intelligence, a Genie Agent answers questions (a real Genie, not a chatbot in the app), and a Databricks App brings it to the business.
- **A real customer problem**, not an internal one, framed by business outcome before architecture.
- **Proof it ran, as text.** Reviewers read text only, so commit notebook outputs, pipeline logs, metrics and query results. Screenshots don't count.
- **Ingestion built as an SDP pipeline**, not a Job (a Job-only ingestion has failed review as "no build construct").

## The story

**Problem.** Hearth sends the same push notifications to everyone through a third-party messaging tool. Members tire of them, opt out and uninstall. Marketers wait about a minute for every segment query, and segments arrive overnight by reverse ETL, so they're stale before a campaign goes out. Lapsing members get generic nudges at the wrong time, and the ones most likely to come back are missed.

**Solution.** The Databricks Data Intelligence Platform decides for each member **whether to nudge, which nudge, when, and with what words**. It writes that decision straight to an operational store the notification service reads, with no reverse ETL. Marketers review and approve campaigns in a lifecycle console and ask Genie how campaigns are doing in plain English.

**Industry fit.** Digital natives, consumer apps. Next-best-action and retention optimization, with real-time personalization as a secondary fit.

### Audiences for the demo
- **Business stakeholder, VP of Growth / Lifecycle.** Reactivation, retention, paid conversion, cost, time to value.
- **Technical stakeholder, Director of Platform Engineering.** Latency, freshness, how the notification service connects, PII governance, reliability, fit with an in-house platform.

## Architecture

```mermaid
flowchart LR
    A[Raw synthetic data<br/>UC Volume] --> B[Lakeflow SDP<br/>bronze to silver to gold]
    B --> C[Unity Catalog<br/>governed gold tables<br/>PII masks, grants, lineage]
    C --> D[Lapse-risk model<br/>MLflow + UC registry]
    C --> E[ai_query copy<br/>+ ai_decide check]
    D --> F[Next-best-action table]
    E --> F
    F --> G[Lakebase<br/>synced NBA table<br/>+ approvals table]
    G --> H[Notification service<br/>simulator]
    G --> I[Databricks App<br/>lifecycle console]
    D -.->|new members, live| K[Serving endpoint]
    K -.-> H
    K -.-> I
    I -->|approvals| G
    G -->|approvals copy-back| C
    C --> J[Genie Agent<br/>campaign Q&A]
```

| Layer | What it does in Hearth |
|---|---|
| **Lakeflow (SDP)** | Auto Loader ingests app events, notification decisions and callbacks, members and subscriptions from a UC Volume. Bronze → silver (cleaned, sessionized, funnel) → gold (member daily features, labels, nudge outcomes, campaign KPIs), with expectations for data quality |
| **Unity Catalog** | Schemas in `katie_febar_catalog`, column masks on PII, sensitive-attribute tags, grants for a marketing group, lineage from raw files to the app |
| **ML** | Lapse-risk model (will this member go inactive in the next 7 days), tracked in MLflow and registered in UC. Rules pick the nudge and send hour in phase 1, an uplift model in phase 2 |
| **GenAI** | `ai_query` with Claude Haiku writes the copy. OpenJev via `ai_decide` checks it for PII, tone and policy before it can reach Lakebase. When a marketer edits copy in the app, the same SQL check runs on the warehouse. The app makes no direct LLM calls, so the Unity AI Gateway isn't used yet |
| **Lakebase** | Synced next-best-action table (member, nudge, send hour, score, copy) that the notification service reads by member ID, plus an approvals table the app writes to. This replaces reverse ETL |
| **Genie Agent** | "Hearth Campaigns", over four metric views and the nudge test readout. "Which nudges brought back the most members last week?", "Opt-out rate by nudge type", "Lapse risk by cohort" |
| **Databricks App** | Lifecycle console to build or pick a segment, preview the next-action queue, review and approve copy, look up a member live, and watch the KPIs |

## Where things live

| File | What it holds |
|---|---|
| `AGENTS.md` | This file. Goals, architecture, plan, status, conventions |
| `docs/data-design.md` | Synthetic data design, planted patterns, governance |
| `docs/build-log.md` | **The one record of decisions and trade-offs**, plus how AI was used, session by session |
| `src/hearth_data/` | The synthetic data generator, built as a wheel and run by `resources/generator.job.yml` |
| `src/hearth_pipeline/` | The SDP pipeline in SQL, one file per table under `bronze/`, `silver/` and `gold/` |
| `src/hearth_ml/` | Model notebooks, run as serverless jobs. `train_lapse_model.py` trains and registers the lapse model, `score_lapse.py` writes daily scores, `pick_nudges.py` decides tomorrow's nudges with the rules in `picker.py`, `backtest_picker.py` scores those rules |
| `tests/` | `uv run pytest`. The picker rules are tested locally, including against a full simulation |
| `src/hearth_genai/` | The copy functions (`functions.sql`: brief, write with Haiku, check with OpenJev) and the daily copy step (`copy.sql`) |
| `src/hearth_serving/` | The notification service simulator, which reads next actions from Lakebase over Postgres |
| `src/hearth_semantic/` | The metric views (`metric_views.sql`) and the Genie Agent definition (`genie_space.py`), deployed by `scripts/deploy_genie_space.py` |
| `console/` | The lifecycle console, a Databricks App (AppKit, React). `server/console/routes.ts` is its API, `config/queries/` its warehouse queries, `client/src/pages/` its pages |
| `src/hearth_governance/` | Mask functions, the catalog grant and column tags, run by the `hearth-daily` job around the pipeline |
| `docs/evidence/` | Run output committed as text: deploys, checks, pipeline runs |
| `docs/submission.md`, `docs/deck/` | The submission form answers and the deck. Rebuild the PDF with headless Chrome `--print-to-pdf` from `deck.html` |
| `README.md` | For reviewers. Business outcome first, then value, architecture with proof per layer, trade-offs, how AI was used, limits and how to run it |

Decisions are recorded only in `docs/build-log.md`. Don't copy them elsewhere.

Internal details (workspace URL, resource IDs, FE Bar scoring and rules, internal links) are in `CLAUDE.local.md`, which is gitignored. Never move them into a committed file.

## ML approach

| Phase | Lapse model | Nudge picker |
|---|---|---|
| **1 (enough to pass)** | Classifier for inactive in the next 7 days | Rules on lapse risk, eligibility and past response by segment |
| **2 (for Exceeds)** | Same | **Uplift model** estimating how much each nudge raises the chance of return compared with no send, trained on the randomized arms and holdout. Only the picker step changes |

## KPIs and value

**KPIs.** Reactivation rate of lapsing members, opt-out and uninstall rate, notifications per active member (fewer, better), paid conversion of returners, marketer time to segment (about 60 seconds down to near instant).

**Value math (fill in during phase 4, label as estimates)**
- Monthly active members × lapse rate × lift in reactivation × ARPU × months retained = retained revenue
- Opt-outs avoided × lifetime value of a reachable member = protected reach
- Retired reverse ETL and vendor messaging costs = platform savings

**Trade-offs the README must explain**
- Lakebase vs a cache for serving the next action
- Batch scoring into Lakebase vs calling the endpoint live at send time
- SDP vs Jobs for the pipeline
- Rules vs an uplift model for picking the nudge
- `ai_query` batch copy vs generating copy live in the app
- Synced table vs writing to Lakebase directly

## Ways to reach Exceeds
- Uplift model (phase 2), not started
- Copy judge with OpenJev, plus an MLflow eval ✅ (11/4, 15 of 15 good passed, 29 of 30 bad caught)
- Optional cost test of an open-weight model against Haiku, both scored by the judge, not started
- Metric views behind Genie for governed KPI definitions ✅ (11/4)
- AI/BI dashboard for campaign performance, not started
- Strong decisions and "how I used AI" sections in the README

## Plan and status

### Phase 0, setup ✅ (10/26, last items 10/28)
- [x] Workspace, Lakebase project and public repo created
- [x] Workspace extended to 12/9 so it stays up for the live demo
- [x] AI Decide preview enabled; OpenJev, `ai_decide` and the Unity AI Gateway tested
- [x] Lakebase `CREATE CATALOG` access confirmed working (10/28)
- [x] Data Engineering certification is current (10/28)

### Phase 1, data, pipeline and governance ✅ (10/27 to 11/3)
- [x] Draft the synthetic data design (`docs/data-design.md`)
- [x] Answer the open questions in the data design
- [x] Bundle skeleton (`databricks.yml`, target using the `fevm-katie-febar` profile)
- [x] Synthetic data generator writing daily files to the UC Volume
- [x] SDP pipeline bronze → silver → gold with expectations
- [x] UC setup: PII masks, tags, grants
- [x] Pre-commit check for workspace URLs, tokens and real names
- [x] Commit pipeline run outputs as text

### Phase 2, intelligence and serving ✅ (11/3 to 11/4, planned to 11/9)
- [x] Feature table and lapse label (`hearth_gold.member_daily_features`, `lapse_labels`)
- [x] Train, track and register the lapse model (`hearth_ml.lapse_model@champion`, version 5)
- [x] Serving endpoint for live scoring (`hearth-lapse`), batch scoring step (`hearth_gold.member_lapse_scores`)
- [x] Rules-based nudge and send-hour picker (`hearth_gold.nudge_decisions`, `hearth_serving.next_best_action`, backtested)
- [x] `ai_query` copy generation and `ai_decide` copy check (`hearth_ml.write_nudge_copy`, `check_nudge_copy`, judge eval)
- [x] Next-best-action table synced to Lakebase (`hearth_lakebase.hearth.next_best_action`, triggered by `hearth-daily`)
- [x] Notification service simulator with latency output (laptop and in region)
- [x] Commit training metrics, scoring output and sample copy as text

### Phase 3, Genie and app ✅ (11/4 to 11/5, planned 11/10 to 11/16)
- [x] Genie Agent over the gold tables with instructions and sample questions ("Hearth Campaigns", on four metric views, benchmark 12 of 12)
- [x] Lifecycle console (segments, next-action queue, copy review and approval, member lookup, KPIs) (`hearth-console`, AppKit, in `console/`)
- [x] Approvals written to Lakebase and copied back to Delta (`console.copy_reviews`, `console.campaign_controls`, honored by the notification service)
- [x] Full test run from raw files to the app (drip day, `hearth-daily` in 11.3 minutes, console serving the new plan)

### Phase 4, narrative, evidence and first submit (11/17 to 11/23)
- [x] README (11/18)
- [x] Deck (PDF) (11/30, `docs/deck/hearth-nudges-deck.pdf`, built from `deck.html`)
- [x] Submission answers: business challenge, how Databricks addresses it, AI tools and trade-offs, outcomes and impact (11/30, `docs/submission.md`)
- [ ] Upload a clean `git clone`, not this working folder. It also holds `CLAUDE.local.md`, `.local/denylist.txt`, `.databricks/` (the Genie space id) and build output
- [ ] First submission by about 11/21

### Phase 5, demo and resubmits (11/24 to 11/30)
- [ ] Rerun the generator in full mode a day or two before the demo, then full-refresh the pipeline, so Genie's "last week" has data. Leave yesterday for a live drip run
- [ ] Before the demo, open the console and look up a new member so the `hearth-lapse` endpoint is warm (about 30 seconds from cold), and check the Lakebase branch isn't archived
- [ ] Rehearse tell-show-tell with the deck open, and show the whole build, not just the app and Genie
- [ ] Practice the objections below
- [ ] Run the live roleplay, read the feedback, resubmit as needed

### Objections to prepare for
**Business.** What does it cost to run and when does it pay back? How fast do we get value and what changes on our side? What if the model sends the wrong nudge, or too many? How do we know it's working (holdout, A/B)?

**Technical.** How does the notification service read the next action, and how fast? How fresh is the data, and what if the pipeline is late? How is PII protected? How is the model monitored and retrained? Why Lakebase over our cache or Postgres? How does this fit the platform we're building in-house?

## Environment

| Thing | Value |
|---|---|
| Workspace | `katie-febar` (AWS, us-west-2, serverless), expires 12/9/2026 |
| CLI profile | `fevm-katie-febar` (never put the workspace URL in the repo) |
| Catalog | `katie_febar_catalog` (no `CREATE CATALOG` on the shared metastore), schemas prefixed `hearth_` |
| Lakebase | Project `hearth-nudges`, branch `dev` |
| SQL warehouse | Serverless Starter Warehouse |
| Copy model | `system.ai.claude-haiku-5-5` |
| Decision model | `system.ai.openjev-qwen35-4b` (via `ai_decide` or the System One API) |

## Conventions

- **Synthetic data and the fictional Hearth brand only.** Never name real companies, customers or people, and never commit workspace URLs, IDs, tokens or real data.
- **Don't use Solution Builder** or anything from it.
- **Commits.** The agent commits with a Conventional Commit message and pushes when a piece of work is done and verified, without asking first. Commits are authored as `kstovall1`. The Databricks git hooks crash on Python 3.15. `~/.zshrc` defaults `python3` to 3.13, so plain `git commit` and `git push` work. After cloning, run `scripts/install-hooks.sh` so commits run `scripts/check_leaks.py`, and keep the real values it blocks in the gitignored `.local/denylist.txt`. Check `gh auth status` shows `kstovall1` before pushing.
- **Log every working session** in `docs/build-log.md`: what changed, decisions and why, and the prompts that shaped the work.
- **Writing style.** Plain, short sentences. No em dashes or en dashes. No hype.
- **Keep docs current as you go.** Tick the plan, log the session, commit evidence as text, and add a gotcha below whenever something costs time.

## Gotchas

Things that cost time on this build. The build log has the full story; this list is what to check before starting work.

**Platform**
- Pipeline tables can't be changed with `ALTER` for masks or row filters. Declare them in the pipeline's `CREATE` statement.
- Masks run as the pipeline owner during a refresh. A mask on a pipeline source table writes masked values downstream, so mask the first table other people read, not its source.
- Unity Catalog group membership changes take up to about 4 minutes to reach SQL. Poll `is_account_group_member()` before testing access.
- Groups made with `databricks groups create` are workspace-local, and grants reject them. Create account groups through the workspace endpoint `/api/2.0/account/scim/v2/Groups`.
- Serverless jobs retry a failed task once on their own. Set `max_retries: 0` on anything that isn't idempotent, like model registration. A platform crash (SIGABRT) is still retried even with `max_retries: 0`, so keep tasks safe to rerun.
- Named job parameters with hyphens arrive with underscores (`end-date` becomes `--end_date`). Accept both, or use underscores.
- Zip writes, including `np.savez`, fail on Volume paths because they seek. Write locally, then copy.
- Serving endpoints pin a model version and can't follow an alias. Rolling out a new champion means updating `lapse_model_version` and deploying.
- System lineage covers table to table, but not landing files to bronze. Bronze rows keep `_source_file` for that link.
- Bundle resource keys must be unique across resource types, for example an experiment and a model can't both be `lapse_model`.
- Notebooks deployed by the bundle can `import` a sibling `.py` file, like `import picker`. Keep shared logic there so tests run it locally.
- `ai_query(..., failOnError => false)` returns a struct with `result` and `errorMessage`, not `response`.
- `ai_query`'s `modelParameters` must be a constant. To compare settings, make separate calls.
- Haiku 5.5 through `ai_query` rejects `temperature` and both JSON response formats. Its reasoning tokens count toward `max_tokens`: at 300, about half the calls returned an empty result with no error. Use `max_tokens` 1000 with `reasoning_effort` `low`.
- `ai_decide`'s boolean question type is spelled `noul` in the docs, and that's what works.
- An idle Lakebase branch is archived after a while, and its synced tables then show offline under `databricks database get-synced-database-table`. On 11/18 reading the branch with `databricks postgres get-branch` brought it back. On 11/30 that wasn't enough, and the first real connection (`scripts/check_console_api.py`) woke it in about 6 seconds. Check status with `databricks postgres get-synced-table synced_tables/<catalog>.<schema>.<table>`.
- The `febar_lakebase` catalog on the shared metastore belongs to someone else's workspace. Ours is `hearth_lakebase`.
- `CREATE CATALOG` for Lakebase comes from an FEVM metastore grant (use case `lakebase`, up to 5 days). Ask before requesting one. Catalogs and syncs keep working after it expires.
- Account groups need a workspace assignment (`/api/2.0/preview/permissionassignments/principals/{id}`, `USER`) before workspace object permissions accept them. UC grants work without it.
- Genie spaces aren't bundle resources. `scripts/deploy_genie_space.py` creates or updates the space by title, so no space id is stored.
- Metric view YAML can't take SQL parameters, so `metric_views.sql` names `katie_febar_catalog` in each source.
- Genie's eval results list has no assessments. Fetch each result with `genie-get-eval-result-details`.
- `bundle deploy` uploads an app's source but doesn't redeploy a running app. Run `databricks bundle run console` after it.
- An AppKit build runs `appkit generate-types` as the app's service principal. It fails until the service principal can read every query's tables, so give access before the first deploy. Here, the service principal is in `hearth_marketing`.
- The build can't fetch a custom model endpoint's schema, so the generated serving response type is empty. Narrow the response in code instead of relying on it.
- The app's service principal can't read synced tables until the project owner grants it. Run `scripts/grant_lakebase_reader.py` after the first deploy.
- `x-forwarded-user` is `<user id>@<workspace id>`. Redact it in evidence, as `scripts/check_console_api.py` does.
- The analytics plugin caches query results by parameters. Anything that must run every time, like the copy check, goes through a server route instead.
- Synced tables can't be bundle resources yet. `hearth_lakebase.hearth.next_best_action` was made with `databricks postgres create-synced-table`, and the daily job finds its pipeline by name with a bundle lookup.

**Data**
- The last landed day can leave a partial next day, from sessions that run past midnight. Anything date-bounded should end at the last day with a session start, as gold does.
- Streaming dedup needs a watermark, and the planted future-dated events would push it years ahead. Silver dedups in materialized views instead.
- The generator's starting state (likes and messages waiting before the window) isn't in any event or export. Event-based eligibility misses it for members quiet since before the data. **Left as an intentional gap (11/4):** the picker under-sends `new_likes` to those members, which is the safe direction.
- Tables that keep history per day should replace that day on rerun, not `MERGE` into it. A `MERGE` leaves rows from the earlier run that this run didn't write, like second copy attempts.
- Planted uplift in `generator_truth` is before the 100% ceiling. Members who'd come back anyway can't gain the full effect, so cap it at 1 minus `baseline_return_72h` when scoring.

**Tools**
- The CLI login for `fevm-katie-febar` expires after a few days. If a call fails with an invalid refresh token, ask Katie to run `databricks auth login --profile fevm-katie-febar`.
- An agent's shell keeps the environment from when the session started. If a git hook crashes on Python 3.15, check `python3 --version` and put `/opt/homebrew/opt/python@3.13/libexec/bin` first on `PATH`.
- `GID` is read-only in zsh, and `path` is tied to `PATH`. Don't use either as a variable name: `for path in ...` wipes out the command search path.
- The leak check flags any UUID, including the ones in Spark part-file names. Show folders, not file names, in evidence.
- Check a subagent's files, not just its report. One report said its evidence was redacted when the file held real values.
