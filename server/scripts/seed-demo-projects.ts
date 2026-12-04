/**
 * Creates 3 small demo projects through the real API, so the real AI marks them:
 *  1. "GenAI Customer Support Assistant" (team): 2 teams submit, AI evaluates, faculty PUBLISH results.
 *  2. "Customer Churn Prediction" (individual): 4 students (one near-copy) submit, AI evaluates, faculty PUBLISH results.
 *  3. "Prompt Engineering Playbook" (individual): open, nobody has submitted (try submitting as Diya).
 * Faculty: Prof. R. Menon (CS4101, CSE Sec A). Demo students: Diya, Kiran, Meera, Arjun, Rahul, Sneha.
 *
 * Needs the API running (local or deployed): API_URL=http://localhost:4000 by default.
 * Run after reset-demo-data.ts:  cd server && npx tsx scripts/seed-demo-projects.ts
 */
import './_seed-env';
import { NestFactory } from '@nestjs/core';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import 'dotenv/config';
import { env } from '../src/env';
import { AppModule } from '../src/app.module';
import { DB, type Db } from '../src/common/db';
import { EvaluationService } from '../src/evaluation/evaluation.service';
import { TruthService } from '../src/evaluation/truth.service';

const API = process.env.API_URL ?? 'http://localhost:4000';
const D = '@demo.projx.in';
const tokens = new Map<string, string>();
async function tok(local: string) {
  if (tokens.has(local)) return tokens.get(local)!;
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const anon = createClient(env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: local + D });
  if (error) throw error;
  const v = await anon.auth.verifyOtp({ email: local + D, token: data.properties.email_otp, type: 'email' });
  if (!v.data.session) throw v.error ?? new Error('no session');
  tokens.set(local, v.data.session.access_token);
  return v.data.session.access_token;
}
async function call<T = any>(local: string, method: string, path: string, body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  const r = await fetch(API + path, { method, headers: { Authorization: `Bearer ${await tok(local)}`, ...(form ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : form ? body : JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${local} ${method} ${path} → ${r.status} ${JSON.stringify(j)}`);
  return j as T;
}
const iso = (h: number) => new Date(Date.now() + h * 36e5).toISOString();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const F = 'r.menon';

async function setup(o: { title: string; mode: 'team' | 'individual'; brief: string; understanding: Record<string, string>;
  criteria: { name: string; marks: number; description: string; guide: Record<string, string> }[]; items: unknown[]; docx?: string }) {
  const course = (await call(F, 'GET', '/v1/faculty/courses')).items.find((c: any) => c.code === 'CS4101');
  const { id } = await call(F, 'POST', '/v1/assessments', { courseId: course.id, title: o.title });
  if (o.docx) { const f = new FormData(); f.append('file', new Blob([readFileSync(o.docx)]), 'brief.docx'); await call(F, 'POST', `/v1/assessments/${id}/prefill`, f); }
  let a = await call(F, 'GET', `/v1/assessments/${id}`);
  const secA = a.sections.find((s: any) => s.name === 'CSE Sec A');
  await call(F, 'PATCH', `/v1/assessments/${id}`, { title: o.title, mode: o.mode, brief: o.brief, sectionIds: [secA.id], opensAt: iso(-24), dueAt: iso(24 * 10), weightPct: 40,
    latePolicy: { allowed: true, graceDays: 2, penaltyPctPerDay: 10 }, ...(o.mode === 'team' ? { teamMax: 3, teamLockAt: iso(24 * 5) } : {}) });
  const cos = a.cos.filter((c: any) => c.status === 'approved');
  // Weightage-based rubric: total marks plus each criterion's share (%).
  const totalMarks = o.criteria.reduce((n, c) => n + c.marks, 0);
  await call(F, 'PUT', `/v1/assessments/${id}/rubric`, { totalMarks, criteria: o.criteria.map((c, i) => ({ name: c.name, description: c.description, weightPct: (c.marks / totalMarks) * 100, courseOutcomeId: cos[i % cos.length].id, levels: null })) });
  // The AI marks against the project guidelines and syllabus; the demo's brief and notes stand in for the guidelines.
  { const f = new FormData(); f.append('file', new Blob([`${o.title}\n\n${o.brief}\n\n${Object.values(o.understanding).join('\n\n')}`]), 'guidelines.txt'); await call(F, 'POST', `/v1/assessments/${id}/guidelines`, f); }
  await call(F, 'PUT', `/v1/assessments/${id}/deliverables`, { items: o.items });
  a = await call(F, 'GET', `/v1/assessments/${id}`);
  await call(F, 'PUT', `/v1/assessments/${id}/judging`, { understanding: o.understanding, similarityThreshold: 40, similarityPenaltyPct: 20,
    guides: a.criteria.map((c: any) => ({ criterionId: c.id, guide: o.criteria.find((x) => x.name === c.name)!.guide })) });
  await call(F, 'POST', `/v1/assessments/${id}/publish`);
  return id as string;
}

async function submit(who: string, id: string, answers: Record<string, string>, parts?: { name: string; owner: string }[], teamMates: string[] = []) {
  const B = `/v1/student/assessments/${id}/submission`;
  let s = await call(who, 'GET', B);
  for (const it of s.items) if (answers[it.label]) await call(who, 'PUT', `${B}/answers/${it.id}`, { value: answers[it.label] });
  if (parts) {
    const me = async (l: string) => (await call(l, 'GET', '/v1/me')).user.id;
    s = await call(who, 'PUT', `${B}/parts`, { parts: await Promise.all(parts.map(async (p) => ({ name: p.name, ownerId: await me(p.owner) }))) });
  }
  for (const m of [...teamMates, who]) await call(m, 'POST', `${B}/declare`, { agree: true });
  s = await call(who, 'POST', `${B}/submit`);
  console.log(`  ${who} submitted ${s.receipt.code}`);
}

async function team(id: string, name: string, lead: string, mates: string[]) {
  const t = await call(lead, 'POST', `/v1/student/assessments/${id}/team`, { name });
  const classmates = (await call(lead, 'GET', `/v1/student/assessments/${id}/classmates`)).items;
  for (const m of mates) {
    const c = classmates.find((x: any) => x.name.toLowerCase().replace(/[^a-z]/g, '') === m.replace(/[^a-z]/g, ''))
      ?? classmates.find((x: any) => m.startsWith(x.name.split(' ')[0].toLowerCase()));
    await call(lead, 'POST', `/v1/student/teams/${t.team.id}/invites`, { userId: c.id });
    const inv = (await call(m, 'GET', `/v1/student/assessments/${id}/team`)).invites[0];
    await call(m, 'POST', `/v1/student/invites/${inv.id}/accept`);
  }
}

/**
 * Marks every submission of an assessment right here, with the real AI, 3 projects at a time (like the live cap).
 * Done in this process, not through the shared queue, so the live API's worker doesn't pick these up.
 */
let app: Awaited<ReturnType<typeof NestFactory.createApplicationContext>> | null = null;
async function evaluated(id: string, n: number) {
  app ??= await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const db = app.get<Db>(DB), evals = app.get(EvaluationService), truth = app.get(TruthService);
  const t = (await truth.latest(id))!;
  const subs = await db.submission.findMany({ where: { assessmentId: id, versions: { some: {} } }, include: { versions: { orderBy: { number: 'desc' }, take: 1 } } });
  const rows = [];
  for (const s of subs) rows.push(await db.evaluation.create({ data: { assessmentId: id, submissionId: s.id, version: s.versions[0]!.number, truthVersion: t.version, latePenaltyPct: s.versions[0]!.penaltyPct } }));
  console.log(`  AI marking ${rows.length} projects (${n} expected)…`);
  for (let i = 0; i < rows.length; i += 3) await Promise.all(rows.slice(i, i + 3).map((e) => evals.runProject(e.id).catch((err) => console.log('  failed:', (err as Error).message))));
  await evals.similarity(id);
  const r = await call(F, 'GET', `/v1/assessments/${id}/results`);
  for (const x of r.rows) console.log(`   #${x.rank} ${x.name.padEnd(22)} ${String(x.final).padStart(5)} / 10${x.penaltyPct ? `  (copying ${x.similarityPct}% → −${x.penaltyPct}%)` : ''}${x.needsReview ? '  [Check]' : ''}`);
  return r;
}

(async () => {
  await fetch(`${API}/v1/me/active-role`, { method: 'POST', headers: { Authorization: `Bearer ${await tok(F)}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'faculty' }) });

  console.log('1. GenAI Customer Support Assistant (team, results published)');
  const p1 = await setup({
    title: 'GenAI Customer Support Assistant', mode: 'team', docx: join(__dirname, '../../client/e2e/fixtures/assessment-filled.docx'),
    brief: 'Build a retrieval-augmented assistant that answers customer support questions from a company knowledge base. It must cite the source document for every answer and refuse questions it cannot answer from the knowledge base.',
    understanding: { summary: 'Teams build a RAG support assistant. I care most that answers are grounded in the knowledge base with citations, and that the team measured quality honestly rather than claiming it works.', mustHave: 'citations, a refusal path, an evaluation with numbers', ignore: 'UI polish and which vector database they used' },
    criteria: [
      { name: 'Retrieval design', marks: 3, description: 'Chunking, embeddings and retrieval quality', guide: { excellent: 'Explains chunk size and embedding choices with experiments comparing at least two options.', weak: 'Uses defaults with no justification.', mustHave: 'chunking strategy, embedding model, top-k choice' } },
      { name: 'Grounded answers', marks: 3, description: 'Citations and refusal behaviour', guide: { excellent: 'Every answer cites a source; unanswerable questions are refused.', mistakes: 'hallucinated citations' } },
      { name: 'Evaluation', marks: 2, description: 'How the team measured quality', guide: { excellent: 'A test set with accuracy or faithfulness numbers and error analysis.', ignore: 'the absolute accuracy number; judge the method' } },
      { name: 'Report clarity', marks: 2, description: 'Clear explanation of choices', guide: { excellent: 'Each design choice is explained with the reason and the alternative considered.' } },
    ],
    items: [{ kind: 'text', label: 'Project report', help: 'Paste your report.', required: true, config: { long: true, maxWords: null } }],
  });
  await team(p1, 'Team Nova', 'kiran.patel', ['diya.malhotra']);
  await team(p1, 'Team Orbit', 'meera.krishnan', ['arjun.reddy']);
  await submit('kiran.patel', p1, { 'Project report': 'Retrieval design: we split the 340-page knowledge base into chunks and compared 256 and 512 token chunks with two embedding models (text-embedding-3-small and bge-base). On an 80-question dev set, 512-token chunks with bge-base gave the best recall@5 (0.88 vs 0.79), so we use top-k = 5. Grounded answers: every answer shows the source document title and section. If the best chunk scores below 0.35 similarity, the assistant replies that it cannot answer from the knowledge base; it refused 27 of 30 out-of-scope questions. Evaluation: a test set of 120 real questions labelled by the support team gave faithfulness 0.91 and correctness 0.84. Most errors came from tables split across chunks, so we now keep tables whole. We chose bge-base over the hosted model because it was more accurate on our data and free to run.' },
    [{ name: 'Retrieval and evaluation harness', owner: 'diya.malhotra' }, { name: 'Answer generation and citations', owner: 'kiran.patel' }], ['diya.malhotra']);
  await submit('meera.krishnan', p1, { 'Project report': 'We built a chatbot for customer support using a vector database. We used the default chunking settings and the default embedding model because they worked well. The bot answers questions from the help articles and is very accurate. It shows the article title under some answers. We tested it by asking it about twenty questions ourselves and it answered almost all of them correctly. In future we want to add a nicer interface and voice support.' },
    [{ name: 'Chatbot backend', owner: 'meera.krishnan' }, { name: 'Testing', owner: 'arjun.reddy' }], ['arjun.reddy']);
  await team(p1, 'Team Pulse', 'rohan.mehta', ['divya.nair']);
  await submit('rohan.mehta', p1, { 'Project report': 'We chunked the knowledge base into 400-token pieces with 50-token overlap and used text-embedding-3-small, retrieving the top 4 chunks. We did not compare other settings because of time. Each answer lists the source article at the end. If no chunk is relevant the bot says it is not sure, but it still tries to answer. We checked 40 questions by hand: 31 were fully correct, 6 partly correct and 3 wrong, mostly when the answer was spread across two articles. We would test chunk sizes next.' },
    [{ name: 'Retrieval pipeline', owner: 'rohan.mehta' }, { name: 'Answer formatting and testing', owner: 'divya.nair' }], ['divya.nair']);
  await evaluated(p1, 3);
  await call(F, 'POST', `/v1/assessments/${p1}/results/publish`);
  console.log('  results published');

  console.log('2. Customer Churn Prediction (individual, evaluated, waiting for faculty)');
  const p2 = await setup({
    title: 'Customer Churn Prediction', mode: 'individual',
    brief: 'Predict which telecom customers will leave next month, explain the main drivers, and recommend one action the business can take.',
    understanding: { summary: 'Students build a churn model on the telecom dataset. I care about sound validation (no leakage), a fair comparison with a simple baseline, and a business recommendation tied to the model.', ignore: 'which library or algorithm they used' },
    criteria: [
      { name: 'Data preparation', marks: 3, description: 'Cleaning, features and leakage', guide: { excellent: 'Handles missing values, explains features, and checks for leakage.', mistakes: 'using post-churn information as a feature' } },
      { name: 'Modelling and validation', marks: 4, description: 'Model choice and honest evaluation', guide: { excellent: 'Compares against a baseline with cross-validation and reports precision and recall for the churn class.', weak: 'Reports only accuracy on an imbalanced dataset.' } },
      { name: 'Business recommendation', marks: 3, description: 'Insight the business can act on', guide: { excellent: 'One concrete action linked to the strongest churn drivers, with the expected impact.' } },
    ],
    items: [{ kind: 'text', label: 'Report', help: 'Your write-up.', required: true, config: { long: true, maxWords: null } }],
  });
  await submit('rahul.gupta', p2, { Report: 'Data: 7,043 customers, 26.5% churn. I filled 11 missing TotalCharges values with 0 because those customers had tenure 0, one-hot encoded contract and payment type, and dropped the churn-date column to avoid leakage. Modelling: a logistic regression baseline reached recall 0.52 for churners; gradient boosting with 5-fold cross-validation reached precision 0.66 and recall 0.71. The strongest drivers are month-to-month contracts, fibre internet and electronic-cheque payment. Recommendation: offer month-to-month fibre customers a discounted 12-month contract in their second month; the model flags 1,100 such customers, and converting a fifth of them would keep about 220 customers a month.' });
  await submit('sneha.iyer', p2, { Report: 'I trained a random forest on the churn data and got 80% accuracy, which is very good. Churn is affected by many factors like contract and charges. The company should improve customer service to reduce churn.' });
  await submit('nikhil.kumar', p2, { Report: 'I removed rows with missing values and encoded the categorical columns. I compared logistic regression and a decision tree on a 70/30 split; the tree had 79% accuracy and recall 0.58 for churners. Customers on month-to-month contracts churn the most. The company should give these customers a discount to move to yearly plans.' });
  // A near-copy of Rahul's report, so the copying check and penalty show up in the ranking.
  await submit('pooja.das', p2, { Report: 'Data: 7,043 customers, 26.5% churn. we filled 11 missing TotalCharges values with 0 because those customers had tenure 0, one-hot encoded contract and payment type, and dropped the churn-date column to avoid leakage. Modelling: a logistic regression baseline reached recall 0.52 for churners; gradient boosting with 5-fold cross-validation reached precision 0.66 and recall 0.71. The strongest drivers are month-to-month contracts, fibre internet and electronic-cheque payment. Recommendation: offer month-to-month fibre customers a discounted 12-month contract in their second month; the model flags 1,100 such customers, and converting a fifth of them would keep about 220 customers a month. We think this is the best approach.' });
  await evaluated(p2, 4);
  await call(F, 'POST', `/v1/assessments/${p2}/results/publish`);
  console.log('  results published');

  console.log('3. Prompt Engineering Playbook (individual, open)');
  await setup({
    title: 'Prompt Engineering Playbook', mode: 'individual',
    brief: 'Write a short playbook of prompt patterns for one business task (for example summarising support tickets). Show each pattern, a before/after example, and when not to use it.',
    understanding: { summary: 'Students document prompt patterns for a real task with evidence that each pattern helps. I care about concrete before/after examples and honest limits.', ignore: 'which LLM provider they used' },
    criteria: [
      { name: 'Patterns and examples', marks: 4, description: 'Clear patterns with before/after evidence', guide: { excellent: 'At least three patterns, each with a before/after example showing the improvement.' } },
      { name: 'Limits and risks', marks: 3, description: 'When not to use each pattern', guide: { excellent: 'States failure cases and risks such as hallucination or prompt injection for each pattern.' } },
      { name: 'Clarity', marks: 3, description: 'Easy for a colleague to apply', guide: { excellent: 'Short, structured and usable without the author present.' } },
    ],
    items: [{ kind: 'text', label: 'Playbook', help: 'Paste your playbook.', required: true, config: { long: true, maxWords: 1500 } }],
  });
  console.log('Done. Demo code 123456. Faculty: r.menon (Results pages). Students with grades: diya.malhotra, kiran.patel, rahul.gupta, pooja.das. Try submitting project 3 as diya.malhotra.');
  await app?.close();
})().catch((e) => { console.error(e); process.exit(1); });
