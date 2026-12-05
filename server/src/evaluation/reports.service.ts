import { Inject, Injectable } from '@nestjs/common';
import * as XLSX from 'xlsx';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from '../common/db';
import type { Truth } from './truth.service';

export interface RankRow {
  rank: number; name: string; members: string; ids: string; final: number | null; total: number | null;
  scores: Record<string, number | null>; max: number; latePenaltyPct: number; similarityPct: number | null; copyingPenaltyPct: number;
  check: boolean; grievances: number; reevaluating: boolean; receipt: string | null; submittedAt: string | null;
}
type Sheet = { name: string; rows: Record<string, unknown>[] };
const pct = (n: number | null | undefined) => (n == null ? null : Math.round(n * 10) / 10);

/**
 * Reports for faculty (one batch ranking) and the programme manager (everything in the programme).
 * One definition of "ranking" for the screen and the Excel file. Read-only.
 */
@Injectable()
export class ReportsService {
  constructor(@Inject(DB) private db: Db) {}

  /** The ranking of one assessment, as faculty see it: current finished evaluations, best first. */
  async ranking(assessmentId: string): Promise<{ criteria: { name: string; max: number }[]; rows: RankRow[] }> {
    const [evals, subs, teams, truth] = await Promise.all([
      this.db.evaluation.findMany({ where: { assessmentId, current: true }, include: { scores: { orderBy: { position: 'asc' } }, grievances: { where: { state: 'open' } } } }),
      this.db.submission.findMany({ where: { assessmentId }, include: { versions: { orderBy: { number: 'desc' }, take: 1 } } }),
      this.db.team.findMany({ where: { assessmentId }, include: { members: { include: { user: true } } } }),
      this.db.sourceOfTruth.findFirst({ where: { assessmentId }, orderBy: { version: 'desc' } }),
    ]);
    const users = new Map((await this.db.user.findMany({ where: { id: { in: subs.map((s) => s.userId).filter((x): x is string => !!x) } } })).map((u) => [u.id, u]));
    const teamOf = new Map(teams.map((t) => [t.id, t]));
    // A project being re-evaluated keeps its last finished result.
    const busy = evals.filter((e) => e.state === 'queued' || e.state === 'running');
    const prev = busy.length ? await this.db.evaluation.findMany({ where: { submissionId: { in: busy.map((b) => b.submissionId) }, current: false, state: 'done' }, orderBy: { createdAt: 'desc' }, include: { scores: { orderBy: { position: 'asc' } }, grievances: { where: { state: 'open' } } } }) : [];
    const shown = [...evals.filter((e) => e.state === 'done'), ...busy.map((b) => prev.find((p) => p.submissionId === b.submissionId)).filter((p): p is NonNullable<typeof p> => !!p)];
    const criteria = truth ? (truth.data as unknown as Truth).criteria.map((c) => ({ name: c.name, max: c.marks })) : [];
    const rows = shown.sort((a, b) => (b.final ?? 0) - (a.final ?? 0)).map((e, i): RankRow => {
      const s = subs.find((x) => x.id === e.submissionId);
      const t = s?.teamId ? teamOf.get(s.teamId) : null;
      const one = s?.userId ? users.get(s.userId) : null;
      const people = t ? t.members.map((m) => m.user) : one ? [one] : [];
      const v = s?.versions[0];
      return {
        rank: i + 1, name: t?.name ?? one?.name ?? '—', members: people.map((p) => p.name).join(', '), ids: people.map((p) => p.rollNo ?? '').filter(Boolean).join(', '),
        final: e.final, total: e.total, max: e.scores.reduce((n, x) => n + x.max, 0),
        scores: Object.fromEntries(e.scores.map((x) => [x.name, x.adjusted ?? x.score])),
        latePenaltyPct: e.latePenaltyPct, similarityPct: pct(e.similarityPct), copyingPenaltyPct: e.penaltyPct,
        check: e.needsReview, grievances: e.grievances.length, reevaluating: busy.some((b) => b.submissionId === e.submissionId),
        receipt: v?.receiptCode ?? null, submittedAt: v?.submittedAt.toISOString() ?? null,
      };
    });
    return { criteria, rows };
  }

  rankingSheet(title: string, r: Awaited<ReturnType<ReportsService['ranking']>>): Sheet {
    return {
      name: title,
      rows: r.rows.map((x) => ({
        Rank: x.rank, 'Team / student': x.name, Members: x.members, 'University IDs': x.ids,
        ...Object.fromEntries(r.criteria.map((c) => [`${c.name} (/${c.max})`, x.scores[c.name] ?? null])),
        'Total before penalties': x.total, 'Late penalty %': x.latePenaltyPct, 'Copying %': x.similarityPct, 'Copying penalty %': x.copyingPenaltyPct,
        [`Final (/${x.max})`]: x.final, 'Needs check': x.check ? 'Yes' : '', 'Open grievances': x.grievances, Receipt: x.receipt, Submitted: x.submittedAt,
      })),
    };
  }

  /** Everything the programme manager oversees, for the programme the admin runs (active term). */
  async oversight(programmeId: string) {
    const term = await this.db.term.findFirst({ where: { programmeId, status: 'active' }, orderBy: { startsOn: 'desc' } });
    if (!term) return { faculty: [], batches: [], assessments: [], grievances: [], learning: [] };
    const courses = await this.db.course.findMany({
      where: { termId: term.id },
      include: { staff: { include: { user: true } }, sections: { include: { enrolments: { where: { status: 'active' }, select: { userId: true } } } } },
    });
    const courseIds = courses.map((c) => c.id);
    const [assessments, subs, members, evals, grievances, truths] = await Promise.all([
      this.db.assessment.findMany({ where: { courseId: { in: courseIds } }, include: { sections: true } }),
      this.db.submission.findMany({ where: { assessment: { courseId: { in: courseIds } }, versions: { some: {} } }, select: { id: true, assessmentId: true, teamId: true, userId: true } }),
      this.db.teamMember.findMany({ where: { team: { assessment: { courseId: { in: courseIds } } } }, select: { teamId: true, userId: true } }),
      this.db.evaluation.findMany({ where: { current: true, assessment: { courseId: { in: courseIds } } }, select: { id: true, assessmentId: true, submissionId: true, state: true, final: true, needsReview: true, penaltyPct: true } }),
      this.db.grievance.findMany({ where: { evaluation: { assessment: { courseId: { in: courseIds } } } }, include: { score: { select: { name: true } }, evaluation: { select: { assessmentId: true, submissionId: true } } }, orderBy: { createdAt: 'desc' } }),
      this.db.sourceOfTruth.findMany({ where: { assessment: { courseId: { in: courseIds } }, version: { gt: 1 } }, orderBy: { createdAt: 'desc' } }),
    ]);
    const userIds = [...new Set([...grievances.map((g) => g.raisedBy), ...grievances.map((g) => g.ruledBy).filter((x): x is string => !!x), ...truths.map((t) => t.createdBy).filter((x): x is string => !!x)])];
    const names = new Map((await this.db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
    const aById = new Map(assessments.map((a) => [a.id, a]));
    const courseOf = new Map(courses.map((c) => [c.id, c]));
    const teamPeople = new Map<string, string[]>();
    for (const m of members) teamPeople.set(m.teamId, [...(teamPeople.get(m.teamId) ?? []), m.userId]);
    const peopleOfSub = (s: { teamId: string | null; userId: string | null }) => (s.teamId ? teamPeople.get(s.teamId) ?? [] : s.userId ? [s.userId] : []);
    const subById = new Map(subs.map((s) => [s.id, s]));
    const doneEvals = evals.filter((e) => e.state === 'done');

    const faculty = new Map<string, { id: string; name: string; email: string; courses: Set<string>; sections: Set<string>; students: Set<string> }>();
    for (const c of courses) for (const st of c.staff) {
      const f = faculty.get(st.userId) ?? { id: st.userId, name: st.user.name, email: st.user.email, courses: new Set(), sections: new Set(), students: new Set() };
      f.courses.add(c.id);
      for (const s of c.sections) { f.sections.add(s.id); s.enrolments.forEach((e) => f.students.add(e.userId)); }
      faculty.set(st.userId, f);
    }
    const facultyRows = [...faculty.values()].map((f) => {
      const as = assessments.filter((a) => f.courses.has(a.courseId));
      const ids = new Set(as.map((a) => a.id));
      const gs = grievances.filter((g) => ids.has(g.evaluation.assessmentId));
      return {
        id: f.id, name: f.name, email: f.email, batches: f.sections.size, students: f.students.size, assessments: as.filter((a) => a.status !== 'draft').length,
        submitted: subs.filter((s) => ids.has(s.assessmentId)).length, evaluated: doneEvals.filter((e) => ids.has(e.assessmentId)).length,
        published: as.filter((a) => a.resultsPublishedAt).length,
        grievancesOpen: gs.filter((g) => g.state === 'open').length, grievancesUpheld: gs.filter((g) => g.state === 'upheld').length, grievancesRejected: gs.filter((g) => g.state === 'rejected').length,
        flagged: doneEvals.filter((e) => ids.has(e.assessmentId) && e.needsReview).length,
      };
    }).sort((a, b) => a.name.localeCompare(b.name));

    const batchRows = courses.flatMap((c) => c.sections.map((s) => {
      const students = new Set(s.enrolments.map((e) => e.userId));
      const touches = (sub: { teamId: string | null; userId: string | null }) => peopleOfSub(sub).some((u) => students.has(u));
      const mySubs = subs.filter(touches);
      const mySubIds = new Set(mySubs.map((x) => x.id));
      const finals = doneEvals.filter((e) => mySubIds.has(e.submissionId) && e.final != null).map((e) => e.final!);
      const teams = new Set(members.filter((m) => students.has(m.userId)).map((m) => m.teamId));
      const avg = finals.length ? Math.round((finals.reduce((n, x) => n + x, 0) / finals.length) * 100) / 100 : null;
      return {
        id: s.id, name: s.name, course: `${c.code} ${c.name}`, faculty: c.staff.map((x) => x.user.name).join(', '), students: students.size, teams: teams.size,
        assessments: assessments.filter((a) => a.status !== 'draft' && a.sections.some((x) => x.sectionId === s.id)).length,
        submitted: mySubs.length, average: avg, highest: finals.length ? Math.max(...finals) : null, lowest: finals.length ? Math.min(...finals) : null,
        grievances: grievances.filter((g) => mySubIds.has(g.evaluation.submissionId)).length,
        copyingFlags: doneEvals.filter((e) => mySubIds.has(e.submissionId) && e.penaltyPct > 0).length,
      };
    }));

    const assessmentRows = assessments.filter((a) => a.status !== 'draft').map((a) => ({
      id: a.id, title: a.title, course: `${courseOf.get(a.courseId)?.code ?? ''} ${courseOf.get(a.courseId)?.name ?? ''}`.trim(),
      faculty: courseOf.get(a.courseId)?.staff.map((x) => x.user.name).join(', ') ?? '', mode: a.mode,
      submitted: subs.filter((s) => s.assessmentId === a.id).length, evaluated: doneEvals.filter((e) => e.assessmentId === a.id).length,
      published: a.resultsPublishedAt?.toISOString() ?? null,
    }));

    const grievanceRows = grievances.map((g) => {
      const a = aById.get(g.evaluation.assessmentId);
      const sub = subById.get(g.evaluation.submissionId);
      return {
        id: g.id, student: names.get(g.raisedBy) ?? '—', assessment: a?.title ?? '—', faculty: courseOf.get(a?.courseId ?? '')?.staff.map((x) => x.user.name).join(', ') ?? '',
        criterion: g.score?.name ?? 'Overall', text: g.text, state: g.state, ruling: g.ruling, clarification: g.clarification, ruledBy: g.ruledBy ? names.get(g.ruledBy) ?? null : null,
        raisedAt: g.createdAt.toISOString(), daysOpen: g.state === 'open' ? Math.floor((Date.now() - g.createdAt.getTime()) / 864e5) : null, team: !!sub?.teamId,
      };
    });

    const learning = truths.map((t) => {
      const data = t.data as unknown as Truth;
      const last = data.clarifications[data.clarifications.length - 1];
      const crit = data.criteria.find((c) => c.id === last?.criterionId);
      return {
        assessment: aById.get(t.assessmentId)?.title ?? '—', version: t.version, criterion: crit?.name ?? 'Whole assessment', rule: last?.text ?? '',
        source: last?.fromOverride ? 'Faculty mark change' : last?.fromGrievanceId ? 'Upheld grievance' : '—',
        addedBy: t.createdBy ? names.get(t.createdBy) ?? '—' : '—', addedAt: t.createdAt.toISOString(),
        remarked: evals.filter((e) => e.assessmentId === t.assessmentId).length, // projects on this assessment marked with the latest rules
      };
    });

    return { term: term.name, faculty: facultyRows, batches: batchRows, assessments: assessmentRows, grievances: grievanceRows, learning };
  }

  /** Builds an .xlsx workbook. Sheet names are cut to Excel's 31 characters and made unique. */
  workbook(sheets: Sheet[]) {
    const wb = XLSX.utils.book_new();
    const used = new Set<string>();
    for (const s of sheets) {
      let name = s.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31).trim() || 'Sheet';
      for (let i = 2; used.has(name); i++) name = `${name.slice(0, 28)} ${i}`;
      used.add(name);
      const ws = s.rows.length ? XLSX.utils.json_to_sheet(s.rows) : XLSX.utils.aoa_to_sheet([['Nothing here yet']]);
      const cols = s.rows.length ? Object.keys(s.rows[0]!) : ['x'];
      ws['!cols'] = cols.map((c) => ({ wch: Math.min(48, Math.max(10, c.length + 2, ...s.rows.slice(0, 50).map((r) => String(r[c] ?? '').length + 1))) }));
      XLSX.utils.book_append_sheet(wb, ws, name);
    }
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }

  /** GET downloads are not covered by the audit interceptor, so each one is written here. */
  audit(u: AuthUser, action: string, entityType: string, entityId: string | null) {
    return this.db.auditLog.create({ data: { actorId: u.id, activeRole: u.activeRole, action, entityType, entityId, statusCode: '200' } }).catch(() => undefined);
  }
}
