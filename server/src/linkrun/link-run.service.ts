import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { isN8nUrl, linkSummarySchema, type LinkRunResult, type LinkSummary } from '@projx/shared';
import { AiService, type Schema } from '../ai/ai.service';
import { repoText } from '../ai/extract';
import { DB, type Db } from '../common/db';
import { QueueService } from '../queue/queue.service';
import { runGithub, runN8n } from './runner';

type VAnswer = { itemId: string; label: string; kind: string; value: string | { url: string; fullName: string; commit: string } };

const SUMMARY_SCHEMA: Schema = {
  type: 'object', required: ['summary', 'features'],
  properties: {
    summary: { type: 'string', description: 'Two or three sentences: what the project does and how far the run got.' },
    features: { type: 'array', items: { type: 'object', required: ['name', 'evidence', 'note'], properties: {
      name: { type: 'string' }, evidence: { type: 'string', description: 'worked | failed | not_shown' }, note: { type: 'string' },
    } } },
  },
};

/**
 * pg-boss job `link.run` (F-EVAL link runner): runs every GitHub and n8n link of one submitted version and stores
 * one LinkRun row per link. Idempotent: links that already have a row for this version are skipped.
 * The evaluation reads these rows (Ananya's half); this service only produces them.
 */
@Injectable()
export class LinkRunService implements OnModuleInit {
  private log = new Logger('LinkRun');
  constructor(@Inject(DB) private db: Db, @Inject(QueueService) private q: QueueService, @Inject(AiService) private ai: AiService) {}

  async onModuleInit() {
    // One at a time per instance: each GitHub run holds a sandbox for up to minutes.
    await this.q.register<{ submissionId: string; number: number }>('link.run', (d) => this.run(d.submissionId, d.number));
  }

  async run(submissionId: string, number: number) {
    const v = await this.db.submissionVersion.findUnique({ where: { submissionId_number: { submissionId, number } }, include: { submission: { select: { assessmentId: true } } } });
    if (!v) return { skipped: true };
    const answers = v.answers as unknown as VAnswer[];
    const items = await this.db.deliverableItem.findMany({ where: { assessmentId: v.submission.assessmentId } });
    const existing = new Set((await this.db.linkRun.findMany({ where: { submissionId, version: number }, select: { itemId: true } })).map((r) => r.itemId));
    let ran = 0;
    for (const a of answers) {
      if (existing.has(a.itemId)) continue;
      let result: LinkRunResult | null = null;
      if (a.kind === 'repo' && typeof a.value === 'object') {
        const { result: r, log } = await runGithub(a.value.url, a.value.fullName, a.value.commit);
        result = { ...r, summary: r.status === 'could_not_run' && r.step !== 'detect' ? null : await this.summarise(a.value.fullName, a.value.commit, r, log) };
      } else if (a.kind === 'url' && typeof a.value === 'string' && isN8nUrl(a.value)) {
        const cfg = (items.find((i) => i.id === a.itemId)?.config ?? {}) as { n8nSample?: unknown };
        result = { ...(await runN8n(a.value, cfg.n8nSample)), summary: null };
      }
      if (!result) continue;
      await this.db.linkRun.upsert({
        where: { submissionId_version_itemId: { submissionId, version: number, itemId: a.itemId } },
        create: { submissionId, version: number, itemId: a.itemId, ...this.row(result) },
        update: this.row(result),
      });
      this.log.log(`${result.kind} ${result.url}: ${result.status} at ${result.step} in ${result.durationMs} ms`);
      ran++;
    }
    return { ran };
  }

  /** Results for one version, in the agreed format. For the evaluation prompt and the results drawer. */
  async results(submissionId: string, version: number): Promise<(LinkRunResult & { itemId: string })[]> {
    const rows = await this.db.linkRun.findMany({ where: { submissionId, version }, orderBy: { createdAt: 'asc' } });
    return rows.map((r) => ({ itemId: r.itemId, kind: r.kind as LinkRunResult['kind'], url: r.url, status: r.status as LinkRunResult['status'], step: r.step, output: r.output, error: r.error, durationMs: r.durationMs, summary: (r.summary as LinkSummary | null) ?? null }));
  }

  private row(r: LinkRunResult) {
    return { kind: r.kind, url: r.url, status: r.status, step: r.step, output: r.output, error: r.error, durationMs: r.durationMs, summary: (r.summary ?? undefined) as Prisma.InputJsonValue | undefined };
  }

  /** What the project's core features are and which ones the run showed working. Null when the AI is offline or fails. */
  private async summarise(fullName: string, commit: string, r: Omit<LinkRunResult, 'summary'>, log: string): Promise<LinkSummary | null> {
    if (this.ai.offline) return null;
    try {
      const code = (await repoText(fullName, commit)).slice(0, 14_000);
      const out = await this.ai.json<unknown>('link.summary', 'a',
        'You review a student software project. From its README and code, list its 3-6 core features. For each, say whether the automated run below shows it working (worked), shows it broken (failed), or does not exercise it (not_shown). Judge only from the run log for evidence; never assume a feature works because the code exists.',
        `RUN RESULT: ${r.status} at step "${r.step}"${r.error ? ` — ${r.error}` : ''}\n\nRUN LOG:\n${log || r.output}\n\nREPOSITORY:\n${code || '[repository could not be read]'}`,
        SUMMARY_SCHEMA, false, 900);
      const parsed = linkSummarySchema.safeParse(out);
      return parsed.success ? parsed.data : null;
    } catch (e) {
      this.log.warn(`summary failed for ${fullName}: ${(e as Error).message}`);
      return null;
    }
  }
}
