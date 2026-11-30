# FE Bar submission answers

Drafts for the submission form. Hearth is fictional and the data is synthetic.

**Customer name.** Hearth (fictional)

**Industry.** Digital natives, consumer apps

## Business challenge

Hearth is a dating app with 75,000 members. Its lifecycle team sends the same push notifications to everyone through a third-party messaging tool. To hit a reactivation goal, they tripled the weekly "we miss you" blast. Opt-outs rose 2.6x and reactivations of members away 7+ days rose only 1.06x. Reachable members fell from 47,300 to 34,400 in 60 days, and every opt-out is a member Hearth can't nudge again.

The blast also goes out at one time for everyone, which is 6:00 in the morning for a quarter of members. Segments arrive overnight by reverse ETL, so they're stale before a campaign goes out, and each segment query takes about a minute.

The VP of Growth needs more members back with fewer pushes. The Director of Platform Engineering needs the in-house notification service to read each decision fast, with PII protected.

## How Databricks addresses it

One daily job decides, for every member, whether to nudge, which nudge, when, and with what words. It writes that decision straight to Lakebase, where the notification service reads it by member ID. There's no reverse ETL.

- **Lakeflow** ingests five raw feeds with Auto Loader in an SDP pipeline. Expectations drop or quarantine bad rows, and gold builds member features, lapse labels, nudge outcomes and KPIs.
- **Unity Catalog** masks names, contact details, gender and orientation for everyone outside a PII group, tags every sensitive column, and grants marketing access through the bundle.
- **ML** predicts who goes inactive in the next 7 days, tracked in MLflow and registered in Unity Catalog behind a promotion gate. Rules built on Hearth's randomized test pick the nudge and send hour. A serving endpoint scores brand-new members live.
- **GenAI** writes each message with Claude Haiku through `ai_query`, from nudge facts only. OpenJev checks it through `ai_decide` for personal information, sensitive traits, false claims, pressure and tone. Nothing unchecked is sent.
- **Lakebase** serves the next action and member segments, synced from Delta. The console writes approvals to Lakebase, and the daily job copies them back to Delta.
- **A Genie Agent** answers questions like "Which nudges brought back the most members last week?" from four metric views, so every KPI is defined once.
- **A Databricks App** gives marketers tomorrow's plan, a segment builder, copy review with approve and pause, member lookup with live scoring, and the Genie Agent embedded.

## AI tools, workflow and trade-offs

I built this with Claude Code and the Databricks skills. The problem, the data story, the business dials and the trade-offs were my decisions, and `docs/build-log.md` records them session by session with the prompts that shaped the work.

AI wrote most of the code and config, and I checked what it produced against real output. That caught real problems. A subagent's evidence file held six real workspace values its report said were redacted, so I added a pre-commit leak check. A model gate I set before seeing the data (AUC 0.75) was the wrong bar, so I replaced it with what the picker relies on, beating the hand-written rule with honest probabilities. Haiku came back empty on half its calls at 300 tokens, which a rule-by-rule test traced to hidden reasoning using up the budget. I measured the copy check on 45 hand-written messages before trusting it, and didn't tune it on that set.

The main trade-offs, each explained in the README.

- **Lakebase over a cache**, because the next action stays a governed table, answers in single-digit milliseconds, and takes the console's writes in the same database.
- **Batch scoring over calling the endpoint at send time**, because the decision needs the whole day's data. The endpoint covers new members with no batch score.
- **SDP over Jobs for ingestion**, for incremental loads, expectations and lineage without hand-written plumbing.
- **Rules before an uplift model**, because rules on the randomized test are easy to explain and already reach 88% of the best possible result.
- **Batch copy over live copy**, so every message is checked before it can reach Lakebase.
- **A synced table over writing to Lakebase directly**, so Delta stays the one source of truth for Genie and the backtest.

## Business outcomes and impact

On held-out days, with rules learned only from earlier data, the picker beat the blast on the same 122,113 member-days.

- **6.1x the extra comebacks** (5,075 against 833)
- **26% fewer pushes** and **61% fewer estimated opt-outs**
- **88% of an oracle** that knows the true effects

For the marketer, a segment comes back in 5 to 42 ms instead of about a minute. The notification service reads a member's next action in 3.1 ms at p50 from the same region. The whole daily flow, raw files to Lakebase, runs in 11.3 minutes.

These are estimates, with the assumptions named in the README. About $10,000 a month in retained revenue at Hearth's size (1% of extra comebacks become paying, at $35.55 a month, kept 3 months), 4,400 members a month kept reachable, and 75,000 fewer pushes a month. It costs about $525 a month at list price to run, mostly the always-on console. The data is synthetic, so the next step for a real customer is a live holdout to measure the lift in production.
