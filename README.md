# Hearth Nudges

The right re-engagement push, to the right member, at the right time, instead of a blast to everyone.

Hearth is a fictional dating app, and every row of data here is synthetic. The build runs end to end on Databricks: raw files land, a pipeline cleans them, a model scores who is about to lapse, rules pick the nudge and hour, an LLM writes the message and a second model checks it, Lakebase serves the decision to the notification service, marketers approve it in an app, and Genie answers how campaigns are doing.

## The business problem

Hearth's lifecycle team sends the same push notifications to everyone through a third-party messaging tool. To hit a reactivation goal, they tripled the weekly "we miss you" blast. What happened, in Hearth's data:

- **Weekly opt-outs rose 2.6x**, and reactivations of members away 7+ days rose only 1.06x.
- **Reachable members fell from 47,300 to 34,400** over the 60 days. Every opt-out is a member Hearth can never nudge again.
- **The blast goes out at one time for everyone.** For a quarter of members, that's 6:00 in the morning.
- **Segments arrive overnight by reverse ETL**, so they're stale before a campaign goes out, and each segment query takes about a minute.

Alongside the blast, Hearth runs a small nudge experiment. Members who have been away for 2 or more days get one nudge, picked at random, at a random hour, at most once every 3 days. A random 15% of them get no push at all. Comparing how many come back in each group shows what each nudge actually does. That experiment showed the better path. Some nudges bring members back, some do nothing, and some backfire, depending on who gets them.

**Who this is for.** The VP of Growth, who owns reactivation, retention and paid conversion. And the Director of Platform Engineering, whose in-house notification service has to read each decision fast, with PII protected.

## What it changes

Each day the platform decides for every member **whether to nudge, which nudge, when, and with what words**. It writes that decision straight to Lakebase, where the notification service reads it by member ID. There's no reverse ETL.

**Results on held-out days.** The backtest used decisions from 10/15 to 10/27, with rules learned only from earlier data. It compared the picker with the blast on the same 122,113 member-days.

| KPI | Blast | Picker | Change |
|---|---|---|---|
| Extra comebacks within 72 hours | 833 | 5,075 | **6.1x** |
| Comebacks per 1,000 pushes | 6.8 | 56.5 | **8.3x** |
| Pushes sent | 122,113 | 89,774 | **26% fewer** |
| Estimated opt-outs | 3,135 | 1,219 | **61% fewer** |
| Share of the best possible result (an oracle that knows the true effects) | | 88% | |

Source: [`picker-backtest.txt`](docs/evidence/picker-backtest.txt).

**For the marketer.** A segment of tomorrow's plan comes back from Lakebase in 5 to 42 ms inside the console, against about a minute today ([`console-api.txt`](docs/evidence/console-api.txt)).

**For the notification service.** It reads a member's next action in 3.1 ms at p50 and 7.6 ms at p95, from the same region as Lakebase ([`lakebase-serving.txt`](docs/evidence/lakebase-serving.txt)).

**Freshness.** The whole daily flow, from new raw files to the plan in Lakebase, runs in 11.3 minutes ([`full-run.txt`](docs/evidence/full-run.txt)).

## What it's worth

> [!NOTE]
> **These are estimates.** The comebacks and opt-outs come from the backtest. The conversion rate, price and retention are assumptions, and Hearth would replace them with its own numbers. All figures are at Hearth's synthetic size of 75,000 members, scaled from the 13-day backtest to a month.

| Value | Estimate | How |
|---|---|---|
| **Retained revenue** | About $10,000 a month | 9,800 extra comebacks a month × 1% become paying × $35.55 a month (the blended price of the paid plans) × 3 months kept. The 1% sits between the 0.6% of returners who don't get a match and the 3.0% who do |
| **Protected reach** | 4,400 members a month stay reachable | Opt-outs avoided. Hearth values each reachable member at 2 comebacks, the picker's "value of reach" setting, so that's worth about 8,800 comebacks |
| **Fewer pushes** | 75,000 fewer pushes a month | Fewer, better sends, which also lowers the messaging vendor's volume |
| **Platform savings** | Hearth's numbers | The nightly reverse ETL job and the vendor's segmenting are retired |
| **Cost to run** | About $525 a month at list price | About $6 per daily run (an upper bound: two daily runs and a data drop cost $12 in the hour they ran), plus $11.40 a day for the always-on console. Lakebase and the serving endpoint scale to zero and cost cents. Measured from `system.billing.usage` |

**Paid conversion.** In the data, free members who come back and get a match upgrade within 14 days at 3.0%, against 0.6% for returners without one. Bringing back the right members feeds paid conversion directly.

## How it works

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

One job, `hearth-daily`, runs the whole flow in order: copy back yesterday's approvals, refresh the pipeline, apply access, rebuild the metric views, score lapse risk, pick tomorrow's nudges, write and check the copy, sync to Lakebase, and run the notification service simulator.

| Layer | What it does for Hearth | Code | Proof it ran |
|---|---|---|---|
| **Lakeflow** | An SDP pipeline in SQL. Auto Loader ingests five raw feeds into bronze, silver cleans and dedups them, gold builds daily member features, lapse labels, nudge outcomes, KPIs and reach. Expectations drop rows with no member and quarantine future-dated and unknown events | [`src/hearth_pipeline/`](src/hearth_pipeline/), [`hearth.pipeline.yml`](resources/hearth.pipeline.yml) | [`pipeline-run-1-initial.txt`](docs/evidence/pipeline-run-1-initial.txt), [`pipeline-run-3-current.txt`](docs/evidence/pipeline-run-3-current.txt) |
| **Unity Catalog** | Column masks hide names, contact details, gender and orientation from everyone outside `hearth_pii_readers`. Tags mark every PII and sensitive column. Schema grants for `hearth_marketing` are in the bundle. Lineage traces bronze through silver to gold | [`src/hearth_governance/`](src/hearth_governance/), [`schemas.yml`](resources/schemas.yml) | [`governance.txt`](docs/evidence/governance.txt) |
| **ML** | A gradient boosting model predicts who goes inactive in the next 7 days, tracked in MLflow and registered in Unity Catalog behind a promotion gate. It scores members in batch every day, and a serving endpoint scores brand-new members live. Rules then pick the nudge and send hour from what Hearth's nudge experiment measured | [`src/hearth_ml/`](src/hearth_ml/), [`lapse_model.yml`](resources/lapse_model.yml) | [`lapse-model-training.txt`](docs/evidence/lapse-model-training.txt), [`lapse-scoring.txt`](docs/evidence/lapse-scoring.txt), [`lapse-endpoint.txt`](docs/evidence/lapse-endpoint.txt), [`picker-daily.txt`](docs/evidence/picker-daily.txt) |
| **GenAI** | Claude Haiku writes each message through `ai_query`, from nudge facts only. OpenJev checks it through `ai_decide` for personal information, sensitive traits, false claims, pressure, topic and tone. Copy that fails gets one rewrite, then goes to a person. Nothing unchecked is sent | [`src/hearth_genai/`](src/hearth_genai/) | [`copy-daily.txt`](docs/evidence/copy-daily.txt), [`copy-judge-eval.txt`](docs/evidence/copy-judge-eval.txt) |
| **Lakebase** | The next-best-action table and member segments sync from Delta to Postgres after each run. The notification service reads them by member ID. The console writes approvals and pauses to its own schema, and the daily job copies them back to Delta | [`src/hearth_serving/`](src/hearth_serving/) | [`lakebase-serving.txt`](docs/evidence/lakebase-serving.txt), [`approvals-loop.txt`](docs/evidence/approvals-loop.txt) |
| **Genie Agent** | "Hearth Campaigns" answers questions like "Which nudges brought back the most members last week?" from four metric views, so every KPI is defined once. It sees aggregates only, so no member-level row is reachable | [`src/hearth_semantic/`](src/hearth_semantic/) | [`metric-views.txt`](docs/evidence/metric-views.txt), [`genie.txt`](docs/evidence/genie.txt) |
| **Databricks App** | The lifecycle console. KPIs, tomorrow's plan with approve and pause, a segment builder, copy review, member lookup with live scoring, and the Genie Agent embedded | [`console/`](console/), [`console.app.yml`](resources/console.app.yml) | [`console-api.txt`](docs/evidence/console-api.txt), [`full-run.txt`](docs/evidence/full-run.txt) |

### The numbers behind each layer

- **Pipeline.** The first run ingested 61 days in 3 minutes. It dropped 33,249 rows with no member, and quarantined 11,061 future-dated and 21,954 unknown events. Every other expectation passed.
- **Governance.** As a member of neither group, the table owner sees `***` in all five protected columns for all 75,283 members. Added to `hearth_pii_readers`, the same query shows the values.
- **Lapse model.** On a held-out week of 361,000 member-days, AUC is 0.726 against 0.650 for the rule a lifecycle team would write by hand (days since the last session). Calibration error is 0.006, so a score of 0.3 means about a 30% chance.
- **Live scoring.** The endpoint matches batch scores to 4 decimal places, and answers in 174 ms at p50 from a laptop once warm.
- **Copy.** 96.8% of messages passed the check first time, and 4,439 of 4,449 after one rewrite. The other 10 waited for a person. On 45 hand-written test messages, the check passed 15 of 15 good ones and caught 29 of 30 bad ones.
- **Approvals.** Of 4,449 planned sends, the notification service sent 4,256 that passed the check and 1 that a marketer edited and approved. It skipped 184 in a paused nudge, 1 rejected and 7 waiting for review.
- **Genie.** 12 of 12 benchmark questions answered correctly.

## Decisions and trade-offs

The full record, with the reasoning and what changed along the way, is in [`docs/build-log.md`](docs/build-log.md). These are the trade-offs that matter most.

| Trade-off | Choice | Why |
|---|---|---|
| **Lakebase vs a cache** | Lakebase, synced from Delta | The next action is a governed table, not a copy someone has to keep in step. It answers in single-digit milliseconds, takes writes from the console in the same database, and the service connects with a workspace OAuth token instead of a stored password |
| **Batch scoring vs calling the endpoint at send time** | Batch for known members, the endpoint only for brand-new ones | The decision needs the whole day's data, and 52,000 scores a day are cheaper in batch. A new member has no batch score yet, so the endpoint covers that cold start |
| **SDP vs Jobs for the pipeline** | SDP | Incremental ingestion, expectations with counts, dependencies worked out from the SQL, and lineage, without writing any of it by hand. A job still orchestrates the steps around it |
| **Rules vs an uplift model** | Rules first | Rules built on Hearth's nudge experiment are easy to explain, and they reach 88% of the oracle. An uplift model is the next step, and only the picker changes |
| **Batch copy vs copy written live** | `ai_query` in the daily job | Every message is written and checked before it can reach Lakebase, so nothing unchecked is ever sent. It's also cheaper, because only the 13% of members picked for a send get a message |
| **Synced table vs writing to Lakebase directly** | Synced table | Delta stays the one source of truth, and Genie and the backtest read the same rows the service sends. The sync took 4 seconds and started 46 seconds after the copy step finished |

**Decisions Hearth owns.**
- **Value of reach.** This sets how many comebacks one opt-out is worth, and it's the main business dial. At 2, the picker sends to 74% of eligible members. At 3, it sends to 24% and gets more comebacks per push, but fewer in total. It's an estimate, not a measured number, so it's a job parameter Hearth can change.
- **Hold low-risk members.** A member with a low lapse score is 93% likely to be back within the week anyway. Holding them saves 16,401 pushes and loses no at-risk comebacks.
- **A known gap, left on purpose.** Likes waiting from before the data window aren't in any export, so the picker under-sends `new_likes` to members quiet since before it. That's the safe direction: it can only send less.

**Governance choices.**
- **PII never reaches a model.** The copy models see nudge facts only: nudge type, metro and days away. The check is a second line of defense, not the first.
- **Synced tables carry no PII.** Lakebase doesn't enforce Unity Catalog masks, so only non-PII tables are synced.
- **Genie reads aggregates only.** It's built on metric views, so member-level data is out of its reach by design, not just by masks.

## How I used AI

I built this with Claude Code, using Databricks skills for pipelines, Unity Catalog, model serving, Lakebase, Genie, apps and bundles. The problem, the data story, the business dials and every trade-off above were my decisions. The build log records them session by session, with the prompts that shaped the work.

**Where AI helped most**
- **Writing code and config fast.** That covered the SQL pipeline, the bundle, the training and picker notebooks, the console, and the evidence scripts.
- **Testing a platform feature before designing around it.** Before building, I checked that OpenJev answered through `ai_decide` and that account groups worked in grants.
- **Debugging from real output.** It found the partial last day that skewed the labels, and a `MERGE` that left stale copy behind.

**Where I checked it, and why**
- **A subagent's evidence leaked real values.** Its report said the evidence was redacted, but the file held six real values from my private notes. I now check an agent's files, not just its summary, and a pre-commit check blocks workspace details from the repo.
- **A model gate I set too early.** I first gated the lapse model on an AUC of 0.75, picked before seeing any data. When it failed, I replaced it with what the picker relies on: a better ranking than the hand-written rule, honest probabilities, and no regression.
- **Haiku came back empty.** At 300 tokens, half its calls returned nothing, with no error. A rule-by-rule test showed hidden reasoning was using up the budget. 1,000 tokens with low reasoning effort fixed it, 30 of 30.
- **Grading the copy check.** I measured it on hand-written messages before using it. I didn't tune it on that same set, because then the eval would stop measuring anything.
- **Reviewing the app in a browser.** A review caught a headline that blamed the whole reach drop on the blast, though reach was already falling. It also caught a test described as "targeted nudges", and a chart that hid the blast line.

**AI inside the product**
- **Claude Haiku** writes the messages. It's fast and cheap for one-line copy.
- **OpenJev** checks them. Its structured yes-or-no answers and scores are cheaper and steadier than asking a chat model for a verdict.
- **Genie** gives marketers answers in plain English from governed definitions.

## Limits

- **The data is synthetic.** The patterns were planted on purpose ([`docs/data-design.md`](docs/data-design.md)), so the backtest shows the system finds them, not that real members behave this way. To measure it for real, Hearth would turn it on in one market and send no push to a small random group there, then compare how many come back in each group.
- **The backtest scores with planted effects.** Real results would come from that one-market test, which works the same way as the nudge experiment Hearth already runs.
- **There's no uplift model yet.** The rules choose segments with a significance test, and with 20 tests one false positive is likely.
- **Genie's wording varies.** "When did opt-outs start rising?" always names the right weeks, but describes the first rise differently between runs.
- **Cold starts.** The serving endpoint scales to zero, so its first call after idle time takes about 30 seconds.

## Run it yourself

You need a Databricks workspace with serverless, a Lakebase project, a catalog you can write to, and the Databricks CLI. Set your catalog and CLI profile in `databricks.yml`.

The full bundle looks up the two Lakebase sync pipelines and the Genie Agent, which don't exist on a new workspace. So the first pass builds the data and the model, and the second deploys everything. This is the order the build was stood up in.

```bash
# 1. First pass: deploy without the console and the sync tasks
#    (comment out resources/console.app.yml and the sync_lakebase, sync_segments,
#    simulate_notification_service and copy_back_approvals tasks in hearth_daily.job.yml)
databricks bundle deploy
databricks bundle run hearth_generate_data
databricks bundle run hearth_daily
databricks bundle run hearth_train_lapse
databricks bundle run hearth_daily        # now scores, picks and writes copy

# 2. Register the Lakebase branch as a catalog, then create the triggered synced tables
#    hearth_serving.next_best_action and hearth_serving.member_segments
#    with `databricks postgres create-synced-table`

# 3. Deploy the Genie Agent and save its id for the bundle
uv run python scripts/deploy_genie_space.py
uv run python scripts/set_bundle_overrides.py

# 4. Second pass: restore everything you commented out, deploy, start the console,
#    and let its service principal read the synced tables. The console's build reads
#    the metric views as its service principal, so add that principal to the
#    hearth_marketing account group (create both hearth_ groups first) and rerun if it fails
databricks bundle deploy && databricks bundle run console
uv run python scripts/grant_lakebase_reader.py

# 5. Run the whole flow, then add a day of data and run it again
databricks bundle run hearth_daily
databricks bundle run hearth_generate_data --params mode=drip
databricks bundle run hearth_daily
```

Tests run locally with `uv run pytest`.

## Repo map

| Path | What's there |
|---|---|
| [`docs/build-log.md`](docs/build-log.md) | Every decision and trade-off, session by session, and how AI was used |
| [`docs/data-design.md`](docs/data-design.md) | The synthetic data, the patterns planted in it, and governance |
| [`docs/evidence/`](docs/evidence/) | Output from every run, as text |
| [`src/hearth_data/`](src/hearth_data/) | The synthetic data generator |
| [`src/hearth_pipeline/`](src/hearth_pipeline/) | The SDP pipeline, one SQL file per table |
| [`src/hearth_governance/`](src/hearth_governance/) | Masks, grants and tags |
| [`src/hearth_ml/`](src/hearth_ml/) | Lapse model training and scoring, the nudge picker and its backtest |
| [`src/hearth_genai/`](src/hearth_genai/) | The copy functions and the daily copy step |
| [`src/hearth_serving/`](src/hearth_serving/) | The notification service simulator and the approvals copy-back |
| [`src/hearth_semantic/`](src/hearth_semantic/) | Metric views and the Genie Agent definition |
| [`console/`](console/) | The lifecycle console, a Databricks App |
| [`resources/`](resources/) | Bundle resources: jobs, pipeline, model, endpoint, app |
| [`tests/`](tests/) | Picker tests |
| [`AGENTS.md`](AGENTS.md) | Project context for people and AI agents working in the repo |
