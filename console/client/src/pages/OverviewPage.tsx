// Overview: how push campaigns are doing, from the governed metric views. Every number comes from the latest data.
import {
  BarChart,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  useAnalyticsQuery,
} from '@databricks/appkit-ui/react';
import { useMemo } from 'react';
import { EmptyNote, ErrorNote, Loading, Source } from '../components/states';
import { day, dec, int, label, pct, pts } from '../lib/format';

const shortDay = (v: unknown) => day(v).replace(/, \d{4}$/, '');

function Tile({ title, value, unit, delta, deltaGood, note }: {
  title: string; value: string; unit: string; delta?: string; deltaGood?: boolean; note: string;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardDescription>{title}</CardDescription>
        <CardTitle className="text-3xl tabular-nums">
          {value} <span className="text-sm font-normal text-muted-foreground">{unit}</span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {delta && <p className={`text-sm font-medium ${deltaGood ? 'text-success' : 'text-destructive'}`}>{delta}</p>}
        <Source>{note}</Source>
      </CardContent>
    </Card>
  );
}

export function OverviewPage() {
  const weekly = useAnalyticsQuery('weekly_reach', {});
  const effects = useAnalyticsQuery('nudge_effects', {});
  const blast = useAnalyticsQuery('blast_vs_test', {});
  const cohorts = useAnalyticsQuery('lapse_cohorts', {});
  const fresh = useAnalyticsQuery('data_freshness', {});

  const summary = useMemo(() => {
    const rows = weekly.data ?? [];
    if (rows.length < 4) return null;
    const full = rows.slice(1, -1); // the first and last weeks are partial
    const last = full[full.length - 1];
    const prior = full.slice(-5, -1); // the 4 full weeks before the last one
    const base = full[Math.max(full.length - 5, 0)];
    return {
      reachNow: Number(rows[rows.length - 1].reachable_end),
      reachBase: Number(base.reachable_end),
      baseWeek: base.week,
      optLast: Number(last.opt_outs),
      optPrior: prior.reduce((t, r) => t + Number(r.opt_outs), 0) / Math.max(prior.length, 1),
      lastWeek: last.week,
    };
  }, [weekly.data]);

  const extraTotal = useMemo(
    () => (effects.data ?? []).reduce((s, r) => s + Number(r.extra_returns), 0),
    [effects.data],
  );
  const byType = useMemo(() => Object.fromEntries((blast.data ?? []).map((r) => [r.campaign_type, r])), [blast.data]);
  const through = fresh.data?.[0];
  const sourceNote = (view: string) =>
    `${view} metric view${through ? `, data through ${day(through.decisions_through)}` : ''}`;

  return (
    <div className="space-y-6 w-full max-w-7xl mx-auto">
      <div>
        <h2 className="text-2xl font-bold text-foreground">Campaign overview</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Push reach, opt-outs and results from Hearth&apos;s nudge experiment
          {through ? `, with data through ${day(through.decisions_through)}` : ''}.
        </p>
        <p className="text-sm text-muted-foreground mt-1">
          How the experiment works. Alongside the weekly blast, members who have been away for 2 or more days get one
          nudge, picked at random, at most once every 3 days. A random 15% of them get nothing instead. Comparing the two
          groups shows how many members each nudge actually brings back.
        </p>
      </div>

      {weekly.error && <ErrorNote message={weekly.error} />}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {weekly.loading || !summary ? (
          Array.from({ length: 4 }, (_, i) => (
            <Card key={i}><CardContent className="pt-6"><Loading rows={2} /></CardContent></Card>
          ))
        ) : (
          <>
            <Tile title="Reachable by push" value={int(summary.reachNow)} unit="members"
              delta={`${summary.reachNow >= summary.reachBase ? '+' : ''}${int(summary.reachNow - summary.reachBase)} since the week of ${day(summary.baseWeek)}`}
              deltaGood={summary.reachNow >= summary.reachBase}
              note={sourceNote('reach_metrics')} />
            <Tile title={`Opt-outs, week of ${day(summary.lastWeek)}`} value={int(summary.optLast)} unit="members"
              delta={`${dec(summary.optLast / Math.max(summary.optPrior, 1), 1)}x the 4-week average of ${int(summary.optPrior)}`}
              deltaGood={summary.optLast <= summary.optPrior}
              note="Last full week against the 4 full weeks before it. reach_metrics" />
            <Tile title="Extra returns from the nudge experiment" value={int(extraTotal)} unit="members"
              delta="Members who came back because of a push, not ones who would have come back anyway" deltaGood={extraTotal > 0}
              note={sourceNote('campaign_metrics, experiment only,')} />
            <Tile title="Opt-outs per push, blast vs experiment" value={pct(byType.blast?.opt_out_rate, 2)} unit="blast"
              delta={byType.nudge_test ? `${pct(byType.nudge_test.opt_out_rate, 2)} for the experiment` : undefined}
              deltaGood={false} note={sourceNote('campaign_metrics')} />
          </>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Opt-outs and blast pushes by week</CardTitle>
            <CardDescription>Per week, each on its own scale. The first and last weeks are partial.</CardDescription>
          </CardHeader>
          <CardContent>
            {weekly.loading && <Loading rows={6} />}
            {weekly.data && weekly.data.length > 0 && (
              <div className="space-y-1">
                <p className="text-sm font-medium">Opt-outs</p>
                <BarChart
                  data={weekly.data.map((r) => ({ week: shortDay(r.week), opt_outs: Number(r.opt_outs) }))}
                  xKey="week" yKey="opt_outs" orientation="vertical" height={160} colorPalette="categorical"
                  ariaLabel="Opt-outs per week" />
                <p className="text-sm font-medium">Blast pushes</p>
                <BarChart
                  data={weekly.data.map((r) => ({ week: shortDay(r.week), blast_pushes: Number(r.blast_pushes) }))}
                  xKey="week" yKey="blast_pushes" orientation="vertical" height={160} colorPalette="categorical"
                  ariaLabel="Blast pushes per week" />
              </div>
            )}
            {weekly.data && weekly.data.length === 0 && <EmptyNote title="No weeks yet" />}
            <Source>reach_metrics metric view</Source>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Extra returns by nudge</CardTitle>
            <CardDescription>
              How many more members came back within 72 hours because of the push, compared with similar members who got
              no push. Whole test. Negative means the push did harm.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {effects.loading && <Loading rows={6} />}
            {effects.error && <ErrorNote message={effects.error} />}
            {effects.data && effects.data.length > 0 && (
              <BarChart
                data={effects.data.map((r) => ({ nudge: label(r.nudge_type), extra_returns: Math.round(Number(r.extra_returns)) }))}
                xKey="nudge" yKey="extra_returns" orientation="horizontal" height={280} colorPalette="diverging"
                ariaLabel="Extra returns by nudge type" />
            )}
            <Source>{sourceNote('campaign_metrics')}</Source>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Nudge experiment results</CardTitle>
            <CardDescription>
              Uplift is the difference in how many members came back within 3 days. If 30% of members who got the nudge
              came back, and 25% of those who got nothing came back, the uplift is +5 points.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {effects.loading && <Loading />}
            {effects.data && (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nudge</TableHead>
                    <TableHead className="text-right">Pushes sent</TableHead>
                    <TableHead className="text-right">Uplift</TableHead>
                    <TableHead className="text-right">Extra returns</TableHead>
                    <TableHead className="text-right">Opt-outs per push</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {effects.data.map((r) => (
                    <TableRow key={r.nudge_type}>
                      <TableCell>{label(r.nudge_type)}</TableCell>
                      <TableCell className="text-right tabular-nums">{int(r.pushes_sent)}</TableCell>
                      <TableCell className={`text-right tabular-nums ${Number(r.uplift_pts) < 0 ? 'text-destructive' : ''}`}>{pts(r.uplift_pts)}</TableCell>
                      <TableCell className="text-right tabular-nums">{int(r.extra_returns)}</TableCell>
                      <TableCell className="text-right tabular-nums">{pct(r.opt_out_rate, 2)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
            <Source>{sourceNote('campaign_metrics')}</Source>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Lapse risk by age band and plan</CardTitle>
            <CardDescription>Members scored on {day(through?.scores_through)}, by age band and plan.</CardDescription>
          </CardHeader>
          <CardContent>
            {cohorts.loading && <Loading />}
            {cohorts.error && <ErrorNote message={cohorts.error} />}
            {cohorts.data && (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Age band</TableHead>
                    <TableHead>Plan</TableHead>
                    <TableHead className="text-right">Members</TableHead>
                    <TableHead className="text-right">Average risk</TableHead>
                    <TableHead className="text-right">High risk</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {cohorts.data.map((r) => (
                    <TableRow key={`${r.age_band}-${r.plan}`}>
                      <TableCell>{r.age_band}</TableCell>
                      <TableCell>{r.plan}</TableCell>
                      <TableCell className="text-right tabular-nums">{int(r.members)}</TableCell>
                      <TableCell className="text-right tabular-nums">{pct(r.mean_lapse_risk)}</TableCell>
                      <TableCell className="text-right tabular-nums">{int(r.high_risk_members)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
            <Source>lapse_risk_metrics metric view, scored by the lapse model</Source>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
