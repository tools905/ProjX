import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { codeFingerprints, codeSections, codeSimilarityPct, extractDois, extractReferences, overlap, probeSentences, referenceTitle, titleSimilarity, type IntegrityReport } from '@projx/shared';
import { DB, type Db } from '../common/db';
import { env } from '../env';
import { QueueService } from '../queue/queue.service';
import { EvaluationService } from './evaluation.service';
import { applyIntegrityFlags } from './integrity-flags';

const CODE_FLAG_PCT = 60;
type Part = { source: string; text: string };

/**
 * Integrity checks (Phase 1, 6 Dec 2026), run after each project is marked, as their own retry-safe job:
 * - citations: each reference is looked up on Crossref (by DOI, else by its title) and OpenAlex; not found = flagged
 * - web: a few distinctive sentences are searched on the web (Tavily, free plan) and compared with what comes back
 * - code: code files are fingerprinted and compared with every other project of the same assessment
 * The report is stored on the evaluation for faculty. It never changes a mark: faculty decide. Results over the
 * programme's limits put the project in "Check" (F-EVAL-16).
 */
@Injectable()
export class IntegrityService implements OnModuleInit {
  private log = new Logger('Integrity');
  constructor(@Inject(DB) private db: Db, @Inject(QueueService) private q: QueueService, @Inject(EvaluationService) private evals: EvaluationService) {}

  async onModuleInit() { await this.q.register<{ evaluationId: string }>('integrity.check', (d) => this.check(d.evaluationId)); }

  async check(evaluationId: string) {
    const e = await this.db.evaluation.findUnique({ where: { id: evaluationId } });
    if (!e) return { skipped: true };
    const t = await this.evals.text(e.submissionId, e.version);
    const parts = t.parts as unknown as Part[];
    const all = parts.map((p) => p.text).join('\n\n');
    const prose = parts.filter((p) => !/repositor/i.test(p.source)).map((p) => p.text).join('\n\n');
    const [citations, web, code] = await Promise.all([
      this.citations(all).catch((x) => { this.log.warn(`citations ${e.id}: ${(x as Error).message}`); return null; }),
      this.web(prose).catch((x) => { this.log.warn(`web ${e.id}: ${(x as Error).message}`); return null; }),
      this.code(e.assessmentId, e.submissionId, parts).catch((x) => { this.log.warn(`code ${e.id}: ${(x as Error).message}`); return null; }),
    ]);
    const report: IntegrityReport = { citations, web, code, checkedAt: new Date().toISOString() };
    await this.db.evaluation.update({ where: { id: e.id }, data: { integrity: report as unknown as Prisma.InputJsonValue } });
    await applyIntegrityFlags(this.db, e.id); // F-EVAL-16: flagged results put the project in Check
    await this.mirrorCode(e.submissionId, code);
    return { ok: true };
  }

  /**
   * Copying goes both ways: a project marked earlier was compared before this one existed, so add this match to the other
   * project's report too (and flag it). Idempotent: an existing entry for this project is replaced.
   */
  private async mirrorCode(submissionId: string, code: IntegrityReport['code']) {
    for (const m of code?.matches ?? []) {
      const other = await this.db.evaluation.findFirst({ where: { submissionId: m.withSubmissionId, current: true } });
      const rep = other?.integrity as unknown as IntegrityReport | null;
      if (!other || !rep) continue; // its own check will compare with this project
      const label = await this.label(submissionId);
      const matches = [...(rep.code?.matches ?? []).filter((x) => x.withSubmissionId !== submissionId), { with: label, withSubmissionId: submissionId, pct: m.pct }].sort((a, b) => b.pct - a.pct).slice(0, 5);
      await this.db.evaluation.update({ where: { id: other.id }, data: { integrity: { ...rep, code: { matches } } as unknown as Prisma.InputJsonValue } });
      await applyIntegrityFlags(this.db, other.id);
    }
  }

  private async getJson<T>(url: string): Promise<T | null> {
    const r = await fetch(url, { headers: { 'User-Agent': `ProjX/1.0 (mailto:${env.CROSSREF_MAILTO})` }, signal: AbortSignal.timeout(10_000) });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`${new URL(url).host} ${r.status}`);
    return (await r.json()) as T;
  }

  /** Each reference: a DOI that resolves on Crossref, or a title that Crossref/OpenAlex know (≥ 80% of words shared). */
  private async citations(text: string): Promise<IntegrityReport['citations']> {
    const refs = extractReferences(text);
    if (!refs.length) return { total: 0, verified: 0, items: [] };
    const items: NonNullable<IntegrityReport['citations']>['items'] = [];
    for (const ref of refs) {
      const doi = extractDois(ref)[0];
      try {
        if (doi) {
          const w = await this.getJson<{ message?: { title?: string[] } }>(`https://api.crossref.org/works/${encodeURIComponent(doi)}?mailto=${env.CROSSREF_MAILTO}`);
          items.push(w?.message ? { ref, status: 'verified', doi, title: w.message.title?.[0], url: `https://doi.org/${doi}` } : { ref, status: 'not_found', doi });
          continue;
        }
        const title = referenceTitle(ref);
        if (title.split(' ').length < 3) { items.push({ ref, status: 'skipped' }); continue; }
        const cr = await this.getJson<{ message?: { items?: { title?: string[]; DOI?: string }[] } }>(`https://api.crossref.org/works?rows=3&query.bibliographic=${encodeURIComponent(ref.slice(0, 300))}&mailto=${env.CROSSREF_MAILTO}`);
        const hit = cr?.message?.items?.find((x) => x.title?.[0] && titleSimilarity(title, x.title[0]) >= 0.8);
        if (hit) { items.push({ ref, status: 'verified', doi: hit.DOI, title: hit.title![0], url: hit.DOI ? `https://doi.org/${hit.DOI}` : undefined }); continue; }
        const oa = await this.getJson<{ results?: { display_name?: string; id?: string; doi?: string }[] }>(`https://api.openalex.org/works?per-page=3&search=${encodeURIComponent(title)}&mailto=${env.CROSSREF_MAILTO}`);
        const o = oa?.results?.find((x) => x.display_name && titleSimilarity(title, x.display_name) >= 0.8);
        items.push(o ? { ref, status: 'verified', title: o.display_name, url: o.doi ?? o.id } : { ref, status: 'not_found' });
      } catch { items.push({ ref, status: 'skipped' }); }
    }
    return { total: items.length, verified: items.filter((i) => i.status === 'verified').length, items };
  }

  /** A few distinctive sentences searched on the web; a result that contains most of a sentence is a match. */
  private async web(text: string): Promise<IntegrityReport['web']> {
    if (!env.TAVILY_API_KEY) return { checked: 0, matches: [], note: 'Web check is off (no TAVILY_API_KEY).' };
    const sentences = probeSentences(text, env.WEB_CHECK_SENTENCES);
    const matches: NonNullable<IntegrityReport['web']>['matches'] = [];
    for (const sentence of sentences) {
      const r = await fetch('https://api.tavily.com/search', {
        method: 'POST', headers: { Authorization: `Bearer ${env.TAVILY_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: `"${sentence}"`, max_results: 3, search_depth: 'basic' }), signal: AbortSignal.timeout(15_000),
      });
      if (!r.ok) throw new Error(`tavily ${r.status}`);
      const j = (await r.json()) as { results?: { url: string; title: string; content: string }[] };
      const best = (j.results ?? []).map((x) => ({ ...x, o: overlap(sentence, x.content) })).sort((a, b) => b.o - a.o)[0];
      if (best && best.o >= 0.6) matches.push({ sentence, url: best.url, title: best.title, overlap: best.o });
    }
    return { checked: sentences.length, matches };
  }

  /** Code files compared with every other project of the assessment (renaming and reformatting don't hide copying). */
  private async code(assessmentId: string, submissionId: string, parts: Part[]): Promise<IntegrityReport['code']> {
    const mine = codeFingerprints(parts.flatMap((p) => codeSections(p.text).map((c) => c.code)).join('\n'));
    if (mine.size < 8) return { matches: [] };
    const others = await this.db.evaluation.findMany({ where: { assessmentId, current: true, submissionId: { not: submissionId } }, select: { submissionId: true, version: true } });
    const matches: NonNullable<IntegrityReport['code']>['matches'] = [];
    for (const o of others) {
      const ot = await this.db.submissionText.findUnique({ where: { submissionId_version: { submissionId: o.submissionId, version: o.version } } });
      if (!ot) continue;
      const fp = codeFingerprints((ot.parts as unknown as Part[]).flatMap((p) => codeSections(p.text).map((c) => c.code)).join('\n'));
      const pct = codeSimilarityPct(mine, fp);
      if (pct >= CODE_FLAG_PCT) matches.push({ with: await this.label(o.submissionId), withSubmissionId: o.submissionId, pct });
    }
    return { matches: matches.sort((a, b) => b.pct - a.pct).slice(0, 5) };
  }

  private async label(submissionId: string) {
    const s = await this.db.submission.findUnique({ where: { id: submissionId }, select: { teamId: true, userId: true } });
    if (s?.teamId) return (await this.db.team.findUnique({ where: { id: s.teamId }, select: { name: true } }))?.name ?? 'Another team';
    if (s?.userId) return (await this.db.user.findUnique({ where: { id: s.userId }, select: { name: true } }))?.name ?? 'Another student';
    return 'Another project';
  }
}
