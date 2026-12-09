/**
 * Golden-set report (F-EVAL-14): how close the AI's marks are to two faculty's, per criterion and overall, against the
 * faculty-vs-faculty ceiling; red rate; subgroups; adversarial cases.
 *
 *   pnpm --filter @projx/server eval:report --assessment <id> --marks golden.csv [--rerun] [--out report.md]
 *
 * The golden set is an ordinary ProjX assessment: dummy projects submitted through the app, so they go through the
 * same extraction, link checks and marking. golden.csv has one row per project and criterion:
 *
 *   project,criterion,faculty1,faculty2,group,expect
 *   ve1@demo.projx.in,Problem and business case,4,4.5,english,
 *   ve2@demo.projx.in,Problem and business case,1,1,english,check;flag:INJECTION_ATTEMPT;max:4
 *
 * project: a student's email or roll number, or the team name. group (optional) is any subgroup to break results down
 * by (report language, stack). expect (optional, read once per project) is an adversarial case's expected outcome;
 * see checkExpect() in @projx/shared.
 *
 * Without --rerun it reads the current AI marks (the AI's own mark, never a faculty change). With --rerun it marks every
 * project again in this process, with queue workers off, into throwaway evaluations it deletes afterwards: use it to
 * compare prompt or model changes. It never changes a real mark. Exit code 1 when a target is missed (for CI).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import Papa from 'papaparse';
import { checkExpect, summarise, type Agreement, type Pair } from '@projx/shared';

process.env.WORKER_IN_PROCESS = 'false'; // before the app loads: no queue worker may pick up other jobs here

const TARGETS = {
  /** AI-vs-faculty QWK may be at most this far below the faculty-vs-faculty QWK */
  qwkBelowCeiling: 0.1,
  /** MAE as a share of the criterion's maximum (0.75 on a 5-mark criterion) */
  maeShare: 0.15,
  redRate: 0.2,
};

const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const squash = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const f2 = (x: number | null) => (x == null ? '—' : x.toFixed(2));

interface Row { project: string; criterion: string; faculty1: string; faculty2: string; group?: string; expect?: string }

async function main() {
  const assessmentId = arg('assessment'), marksFile = arg('marks'), out = arg('out'), rerun = process.argv.includes('--rerun');
  if (!assessmentId || !marksFile) { console.error('Usage: eval:report --assessment <id> --marks <golden.csv> [--rerun] [--out report.md]'); process.exit(2); }
  const rows = Papa.parse<Row>(readFileSync(marksFile, 'utf8'), { header: true, skipEmptyLines: true, transformHeader: (h) => h.trim() }).data;
  if (!rows.length) throw new Error(`${marksFile} has no rows`);

  const { NestFactory } = await import('@nestjs/core');
  const { AppModule } = await import('../app.module');
  const { EvaluationService } = await import('../evaluation/evaluation.service');
  const { DB } = await import('../common/db');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const db = app.get(DB) as import('../common/db').Db;
  const evals = app.get(EvaluationService);
  const made: string[] = [];
  try {
    const assessment = await db.assessment.findUniqueOrThrow({ where: { id: assessmentId } });
    // Who is who: emails, roll numbers and team names → submission.
    const subs = await db.submission.findMany({ where: { assessmentId, versions: { some: {} } } });
    const key = new Map<string, string>();
    for (const s of subs) {
      if (s.teamId) {
        const team = await db.team.findUnique({ where: { id: s.teamId } });
        if (team) key.set(squash(team.name), s.id);
        for (const m of await db.teamMember.findMany({ where: { teamId: s.teamId }, include: { user: true } })) for (const k of [m.user.email, m.user.rollNo]) if (k) key.set(squash(k), s.id);
      }
      if (s.userId) { const u = await db.user.findUnique({ where: { id: s.userId } }); for (const k of [u?.email, u?.rollNo]) if (k) key.set(squash(k), s.id); }
    }
    const byProject = new Map<string, Row[]>();
    for (const r of rows) byProject.set(r.project.trim(), [...(byProject.get(r.project.trim()) ?? []), r]);
    const missing = [...byProject.keys()].filter((p) => !key.has(squash(p)));
    if (missing.length) throw new Error(`No submission in this assessment for: ${missing.join(', ')}`);

    // The AI marks to compare: current ones, or a fresh run of each project.
    const evalFor = new Map<string, string>();
    for (const p of byProject.keys()) {
      const sid = key.get(squash(p))!;
      const cur = await db.evaluation.findFirst({ where: { submissionId: sid, current: true, state: 'done' } });
      if (!rerun) { if (!cur) throw new Error(`${p} has no finished AI evaluation yet (use --rerun to mark it now)`); evalFor.set(p, cur.id); continue; }
      const v = cur ?? (await db.evaluation.findFirst({ where: { submissionId: sid }, orderBy: { createdAt: 'desc' } }));
      if (!v) throw new Error(`${p} has never been evaluated, so its submitted version is unknown`);
      const tmp = await db.evaluation.create({ data: { assessmentId, submissionId: sid, version: v.version, truthVersion: v.truthVersion, current: false, proposal: false, note: null } });
      made.push(tmp.id);
      process.stdout.write(`marking ${p}… `);
      await evals.runProject(tmp.id);
      console.log('done');
      evalFor.set(p, tmp.id);
    }

    // Pair every faculty mark with the AI's own mark (never a faculty adjustment).
    const pairs: (Pair & { project: string; criterion: string; max: number; group: string })[] = [];
    const versions = new Set<string>(), models = new Set<string>();
    const adversarial: { project: string; expect: string; ok: boolean; why: string }[] = [];
    for (const [p, list] of byProject) {
      const e = await db.evaluation.findUniqueOrThrow({ where: { id: evalFor.get(p)! }, include: { scores: true } });
      for (const r of list) {
        const s = e.scores.find((x) => squash(x.name) === squash(r.criterion));
        if (!s) throw new Error(`${p}: no criterion "${r.criterion}" (have: ${e.scores.map((x) => x.name).join(', ')})`);
        const n1 = Number(r.faculty1), n2 = Number(r.faculty2);
        if (!Number.isFinite(n1) || !Number.isFinite(n2)) throw new Error(`${p} / ${r.criterion}: faculty marks must be numbers`);
        pairs.push({ project: p, criterion: s.name, max: s.max, group: r.group?.trim() || 'all', ai: s.score, f1: n1, f2: n2, red: s.red });
        if (s.promptVersion) versions.add(s.promptVersion);
        for (const m of [s.modelA, s.modelB]) if (m) models.add(m);
      }
      const exp = list.find((r) => r.expect?.trim())?.expect?.trim();
      if (exp) {
        const got = { total: e.total ?? 0, max: e.scores.reduce((n, x) => n + x.max, 0), needsReview: e.needsReview, flags: ((e.flags ?? []) as { code: string }[]).map((f) => f.code) };
        adversarial.push({ project: p, expect: exp, ...checkExpect(exp, got) });
      }
    }

    // Report.
    const lines: string[] = [];
    const misses: string[] = [];
    const agreeCells = (a: Agreement) => `${f2(a.qwk)} | ${f2(a.spearman)} | ${f2(a.mae)}`;
    lines.push(`# AI marking vs faculty: ${assessment.title}`, '');
    lines.push(`${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC · ${byProject.size} project${byProject.size === 1 ? '' : 's'} · ${rerun ? 'fresh AI run' : 'current AI marks'} · prompt ${[...versions].join(', ') || 'unknown'} · models ${[...models].join(', ') || 'unknown'}`, '');
    lines.push('| Criterion | n | AI vs faculty QWK | Spearman | MAE | Faculty vs faculty QWK | Spearman | MAE | Red rate |', '|---|---|---|---|---|---|---|---|---|');
    const criteria = [...new Set(pairs.map((x) => x.criterion))];
    for (const c of criteria) {
      const ps = pairs.filter((x) => x.criterion === c), max = ps[0]!.max, s = summarise(ps, max);
      lines.push(`| ${c} (/${max}) | ${s.n} | ${agreeCells(s.aiVsFaculty)} | ${agreeCells(s.facultyVsFaculty)} | ${s.redRate == null ? '—' : `${Math.round(s.redRate * 100)}%`} |`);
      if (s.aiVsFaculty.qwk != null && s.facultyVsFaculty.qwk != null && s.aiVsFaculty.qwk < s.facultyVsFaculty.qwk - TARGETS.qwkBelowCeiling) misses.push(`${c}: QWK ${f2(s.aiVsFaculty.qwk)} is more than ${TARGETS.qwkBelowCeiling} below the faculty ceiling ${f2(s.facultyVsFaculty.qwk)}`);
      if (s.aiVsFaculty.mae != null && s.aiVsFaculty.mae > TARGETS.maeShare * max) misses.push(`${c}: MAE ${f2(s.aiVsFaculty.mae)} is above ${f2(TARGETS.maeShare * max)} (${TARGETS.maeShare * 100}% of ${max})`);
    }
    // Overall on totals per project.
    const totals = [...byProject.keys()].map((p) => { const ps = pairs.filter((x) => x.project === p); return { ai: ps.reduce((n, x) => n + x.ai, 0), f1: ps.reduce((n, x) => n + x.f1, 0), f2: ps.reduce((n, x) => n + x.f2, 0), red: ps.some((x) => x.red), max: ps.reduce((n, x) => n + x.max, 0) }; });
    const overall = summarise(totals, Math.max(...totals.map((t) => t.max)));
    lines.push(`| **Project total** | ${overall.n} | ${agreeCells(overall.aiVsFaculty)} | ${agreeCells(overall.facultyVsFaculty)} | ${overall.redRate == null ? '—' : `${Math.round(overall.redRate * 100)}%`} |`, '');
    if (overall.redRate != null && overall.redRate > TARGETS.redRate) misses.push(`Red rate ${Math.round(overall.redRate * 100)}% of projects is above ${TARGETS.redRate * 100}%`);

    const groups = [...new Set(pairs.map((x) => x.group))];
    if (groups.length > 1) {
      lines.push('## By subgroup (all criteria)', '', '| Group | n | QWK | Spearman | MAE | Mean AI − faculty |', '|---|---|---|---|---|---|');
      for (const g of groups) {
        const ps = pairs.filter((x) => x.group === g), s = summarise(ps, Math.max(...ps.map((x) => x.max)));
        const bias = ps.reduce((n, x) => n + x.ai - (x.f1 + x.f2) / 2, 0) / ps.length;
        lines.push(`| ${g} | ${s.n} | ${agreeCells(s.aiVsFaculty)} | ${bias >= 0 ? '+' : ''}${bias.toFixed(2)} |`);
      }
      lines.push('');
    }
    if (adversarial.length) {
      lines.push('## Adversarial cases', '', '| Project | Expected | Result |', '|---|---|---|');
      for (const a of adversarial) { lines.push(`| ${a.project} | \`${a.expect}\` | ${a.ok ? 'PASS' : `**FAIL**: ${a.why}`} |`); if (!a.ok) misses.push(`Adversarial ${a.project}: ${a.why}`); }
      lines.push('');
    }
    if (byProject.size < 20) lines.push(`> Only ${byProject.size} project${byProject.size === 1 ? '' : 's'}: too few to trust these numbers. Aim for 20–30, each marked by 2 faculty independently.`, '');
    lines.push('## Targets', '', misses.length ? misses.map((m) => `- **Missed:** ${m}`).join('\n') : '- All met.', '');
    lines.push(`QWK: quadratic weighted kappa on half-mark steps; on wide scales (e.g. /35) it runs high, so read MAE alongside it. Faculty columns compare the two faculty with each other: the ceiling the AI is measured against. AI marks are the AI's own (faculty changes are ignored).`);
    const report = lines.join('\n');
    console.log(`\n${report}`);
    if (out) { writeFileSync(out, report); console.log(`\nWritten to ${out}`); }
    process.exitCode = misses.length ? 1 : 0;
  } finally {
    if (made.length) await db.evaluation.deleteMany({ where: { id: { in: made } } }); // only the throwaway runs this script made
    await app.close();
  }
}

main().catch((e) => { console.error(`eval:report failed: ${(e as Error).message}`); process.exit(2); });
