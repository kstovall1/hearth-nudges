# FE Bar submission answers

Answers for the Submission - Build form, in plain text so they paste cleanly. Hearth is fictional and the data is synthetic.

## Customer name

Hearth (fictional dating app)

## Industry / vertical

Digital natives, consumer apps (next-best-action and retention)

## What is the business challenge you are solving?

Hearth is a dating app whose lifecycle team re-engages lapsing members by sending the same "we miss you" push to everyone. To hit a reactivation goal, they started sending it three times as often. Members began turning off notifications, reactivation barely moved, and every member who opts out is one Hearth can never reach by push again.

The push also goes out at one time for everyone, often early in the morning, and the audience lists arrive overnight from another system, so they're stale before a campaign goes out.

Hearth needs to bring more lapsing members back while sending fewer, better pushes. Its platform team needs the notification service to get each decision fast, with members' personal data protected.

## How does your Databricks solution address this challenge?

One daily job decides, for every member, whether to nudge, which nudge, when, and with what words. It writes that decision straight to Lakebase, where the notification service reads it by member ID. There's no reverse ETL.

- Lakeflow. An SDP pipeline ingests five raw feeds with Auto Loader. Expectations drop or quarantine bad rows, and gold builds member features, lapse labels, nudge outcomes and KPIs.
- Unity Catalog. Column masks hide names, contact details, gender and orientation from everyone outside a PII group. Tags mark every sensitive column, and marketing's grants are in the bundle.
- ML. A model predicts who goes inactive in the next 7 days, tracked in MLflow and registered in Unity Catalog behind a promotion gate. Hearth already runs a small experiment where lapsing members get a random nudge and a random group gets no push, and rules built on what it measured pick the nudge and send hour. A serving endpoint scores brand-new members live.
- GenAI. Claude Haiku writes each message through ai_query, from nudge facts only. OpenJev checks it through ai_decide for personal information, sensitive traits, false claims, pressure and tone. Nothing unchecked is sent.
- Lakebase. The next action and member segments sync from Delta to Postgres after each run. The console writes approvals and pauses to Lakebase, and the daily job copies them back to Delta.
- Genie Agent. "Hearth Campaigns" answers questions like "Which nudges brought back the most members last week?" from four metric views, so every KPI is defined once.
- Databricks App. A lifecycle console with tomorrow's plan, a segment builder, copy review with approve and pause, member lookup with live scoring, and the Genie Agent embedded.

## What AI tools did you use, and what was your workflow? What decisions and trade-offs did you have to make for your build?

I used Claude Code with the Databricks skills (pipelines, Unity Catalog, model serving, Lakebase, Genie, apps, bundles), the Databricks CLI, and the FE Vending Machine for the workspace.

Workflow

- I set the problem, the audiences and the six-layer plan first, in AGENTS.md, which every session reads. It also holds a running list of gotchas so the same mistake doesn't cost time twice.
- I worked one layer at a time. For each, I asked for a design, approved or changed it, had Claude Code write the code and bundle config, ran it on the workspace, and committed the real output as text in docs/evidence/.
- I used subagents for independent pieces, like a check that runs before every commit and blocks workspace URLs, IDs and secrets from reaching the public repo, and reviewed their files before anything went in the repo.
- I logged every session in docs/build-log.md with the decisions, why, and the prompts that shaped the work. Examples are "Make sure the decisions make sense for a real dating-app customer, not just the certification" and "I don't want to fix the gap. Leave it as a gap. Intentional."

Trade-offs

- I served the next action from Lakebase instead of a cache, so it stays a governed table, answers in single-digit milliseconds, and takes the console's writes in the same database.
- I scored known members in a daily batch instead of calling the model at send time, because the decision needs the whole day's data. The live endpoint only covers new members who don't have a batch score yet.
- I built ingestion as an SDP pipeline instead of a job, to get incremental loads, data quality checks and lineage without writing that plumbing by hand.
- I picked nudges with rules before building an uplift model, because rules built on the nudge experiment are easy to explain and already reach 88% of the best possible result.
- I wrote the messages in the daily batch instead of live in the app, so every message is checked before it can reach Lakebase.
- I synced the plan into Lakebase from Delta instead of writing to Lakebase directly, so Delta stays the one source of truth for Genie and the backtest.
- I made how much an opt-out costs a setting Hearth controls. Today one opt-out is weighed as 2 comebacks, an estimate Hearth would set.

## What are the business outcomes and impact?

Hearth stops paying for reactivation with its own reach. Instead of one blast that pushes members away, each lapsing member gets the nudge most likely to bring them back, at the hour they usually open the app, and members who'd come back anyway are left alone.

- More lapsing members come back. In a two-week test against the blast, on the same members and the same days, it brought back about 6 times as many.
- Reach stops shrinking. It sent 26% fewer pushes and cut opt-outs by 61%, which keeps about 4,400 more members a month reachable.
- Revenue follows. Members who come back and match are the ones who upgrade, and we estimate about $10,000 a month in retained revenue, for about $525 a month to run.
- The lifecycle team works differently. They approve tomorrow's plan instead of building blasts, see any segment in milliseconds instead of waiting a minute on yesterday's list, and every message is checked before it goes out.
- The platform team's job gets simpler. The notification service reads each decision from one table in about 3 ms, the nightly export goes away, and personal data never leaves governed tables.

The revenue figure is an estimate (1% of extra comebacks become paying, at the $35.55 average plan price, kept 3 months), and the data is synthetic. With a real customer, the next step is a one-city test against a random group that gets no push.

## GitHub repo link

https://github.com/kstovall1/hearth-nudges
