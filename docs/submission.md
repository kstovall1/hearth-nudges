# FE Bar submission answers

Answers for the Submission - Build form, in plain text so they paste cleanly. Hearth is fictional and the data is synthetic.

## Customer name

Hearth (fictional dating app)

## Industry / vertical

Digital natives, consumer apps (next-best-action and retention)

## What is the business challenge you are solving?

Hearth is a dating app with 75,000 members. Its lifecycle team sends the same push notifications to everyone through a third-party messaging tool. To hit a reactivation goal, they tripled the weekly "we miss you" blast. Opt-outs rose 2.6x and reactivations of members away 7+ days rose only 1.06x. Reachable members fell from 47,300 to 34,400 in 60 days, and every opt-out is a member Hearth can't nudge again.

The blast also goes out at one time for everyone, which is 6:00 in the morning for a quarter of members. Segments arrive overnight by reverse ETL, so they're stale before a campaign goes out, and each segment query takes about a minute.

Alongside the blast, Hearth runs a small nudge experiment. Members who have been away for 2 or more days get one nudge, picked at random, at a random hour, at most once every 3 days. A random 15% of them get no push at all. Comparing how many come back in each group shows what each nudge actually does. It shows some nudges bring members back, some do nothing, and some backfire, depending on who gets them.

The VP of Growth needs more members back with fewer pushes. The Director of Platform Engineering needs the in-house notification service to read each decision fast, with PII protected.

## How does your Databricks solution address this challenge?

One daily job decides, for every member, whether to nudge, which nudge, when, and with what words. It writes that decision straight to Lakebase, where the notification service reads it by member ID. There's no reverse ETL.

- Lakeflow. An SDP pipeline ingests five raw feeds with Auto Loader. Expectations drop or quarantine bad rows, and gold builds member features, lapse labels, nudge outcomes and KPIs.
- Unity Catalog. Column masks hide names, contact details, gender and orientation from everyone outside a PII group. Tags mark every sensitive column, and marketing's grants are in the bundle.
- ML. A model predicts who goes inactive in the next 7 days, tracked in MLflow and registered in Unity Catalog behind a promotion gate. Rules built on what Hearth's nudge experiment measured pick the nudge and send hour. A serving endpoint scores brand-new members live.
- GenAI. Claude Haiku writes each message through ai_query, from nudge facts only. OpenJev checks it through ai_decide for personal information, sensitive traits, false claims, pressure and tone. Nothing unchecked is sent.
- Lakebase. The next action and member segments sync from Delta to Postgres after each run. The console writes approvals and pauses to Lakebase, and the daily job copies them back to Delta.
- Genie Agent. "Hearth Campaigns" answers questions like "Which nudges brought back the most members last week?" from four metric views, so every KPI is defined once.
- Databricks App. A lifecycle console with tomorrow's plan, a segment builder, copy review with approve and pause, member lookup with live scoring, and the Genie Agent embedded.

The README has a table with the code and the committed run output for each layer, and docs/evidence/full-run.txt shows one run from new raw files to the app in 11.3 minutes.

## What AI tools did you use, and what was your workflow? What decisions and trade-offs did you have to make for your build?

Tools. Claude Code with the Databricks skills (pipelines, Unity Catalog, model serving, Lakebase, Genie, apps, bundles), the Databricks CLI, and the FE Vending Machine for the workspace.

Workflow.
- I set the problem, the audiences and the six-layer plan first, in AGENTS.md, which every session reads. It also holds a running list of gotchas so the same mistake doesn't cost time twice.
- I worked one layer at a time. For each, I asked for a design, approved or changed it, had Claude Code write the code and bundle config, ran it on the workspace, and committed the real output as text in docs/evidence/.
- I used subagents for independent pieces, like the pre-commit leak check, and reviewed their files before anything went in the repo.
- I logged every session in docs/build-log.md with the decisions, why, and the prompts that shaped the work. Examples are "Make sure the decisions make sense for a real dating-app customer, not just the certification" and "I don't want to fix the gap. Leave it as a gap. Intentional."

Where I checked the AI and changed course.
- A subagent's report said its evidence was redacted, but the file held six real workspace values. I deleted it and added a pre-commit check that blocks workspace details, and now I check an agent's files, not its summary.
- I first gated the lapse model on AUC 0.75, a number picked before seeing the data. When it failed, I replaced it with what the picker relies on, beating the hand-written rule with honest probabilities and no regression.
- Haiku came back empty on half its calls at 300 tokens, with no error. A rule-by-rule test traced it to hidden reasoning using up the budget, and 1,000 tokens with low reasoning effort fixed it (30 of 30).
- I measured the copy check on 45 hand-written messages before trusting it (15 of 15 good passed, 29 of 30 bad caught), and didn't tune it on that set.
- A browser review of the app caught a headline that blamed the whole reach drop on the blast, though reach was already falling.

Trade-offs, each explained in the README.
- Lakebase over a cache. The next action stays a governed table, answers in single-digit milliseconds, and takes the console's writes in the same database.
- Batch scoring over calling the endpoint at send time. The decision needs the whole day's data. The endpoint covers new members with no batch score.
- SDP over Jobs for ingestion, for incremental loads, expectations and lineage without hand-written plumbing.
- Rules before an uplift model. Rules built on the nudge experiment are easy to explain and already reach 88% of the best possible result.
- Batch copy over live copy, so every message is checked before it can reach Lakebase.
- A synced table over writing to Lakebase directly, so Delta stays the one source of truth for Genie and the backtest.
- Value of reach as a business dial. One opt-out is weighed as 2 comebacks, an estimate Hearth would set, and it's a job parameter.

## What are the business outcomes and impact?

On held-out days, with rules learned only from earlier data, the new approach beat the blast on the same 122,113 member-days.
- 6.1x the extra members back within 72 hours (5,075 against 833)
- 26% fewer pushes and 61% fewer estimated opt-outs
- 88% of an oracle that knows the true effect of every nudge

For marketers, a segment comes back in 5 to 42 ms instead of about a minute. The notification service reads a member's next action in 3.1 ms at p50 from the same region. The whole daily flow, raw files to Lakebase, runs in 11.3 minutes.

Value, as estimates with the assumptions named in the README. About $10,000 a month in retained revenue at Hearth's size (1% of extra comebacks become paying, at $35.55 a month, kept 3 months), 4,400 members a month kept reachable, and 75,000 fewer pushes a month. It costs about $525 a month at list price to run, mostly the always-on console. The data is synthetic, so the next step with a real customer is to turn it on in one market, send no push to a small random group there, and compare how many come back in each group.

## GitHub repo link

https://github.com/kstovall1/hearth-nudges
