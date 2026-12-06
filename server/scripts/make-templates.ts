/**
 * Builds the ProjX assessment Word template (blank) and a filled example used by the e2e tests.
 * Run: pnpm --filter @projx/server exec tsx scripts/make-templates.ts
 * The prefill parser (src/evaluation/template.ts) reads "Label: value" lines and "- a | b | c" list lines.
 */
import JSZip from 'jszip';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const para = (text: string, style?: 'Title' | 'Heading1' | 'Hint') => {
  const pPr = style === 'Title' ? '<w:pPr><w:pStyle w:val="Title"/></w:pPr>' : style === 'Heading1' ? '<w:pPr><w:pStyle w:val="Heading1"/></w:pPr>' : '';
  const rPr = style === 'Hint' ? '<w:rPr><w:i/><w:color w:val="777777"/></w:rPr>' : '';
  return `<w:p>${pPr}<w:r>${rPr}<w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`;
};
async function docx(lines: [string, ('Title' | 'Heading1' | 'Hint')?][], file: string) {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  zip.file('word/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:rPr><w:b/><w:sz w:val="40"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:spacing w:before="240"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style></w:styles>');
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${lines.map(([t, s]) => para(t, s)).join('')}</w:body></w:document>`);
  writeFileSync(file, await zip.generateAsync({ type: 'nodebuffer' }));
  console.log('wrote', file);
}

const blank: [string, ('Title' | 'Heading1' | 'Hint')?][] = [
  ['ProjX assessment template', 'Title'],
  ['Fill in what you know and upload this file in ProjX (Create assessment → From a document). Keep the labels before each colon. Anything you leave blank you can fill in on screen.', 'Hint'],
  ['Basics', 'Heading1'],
  ['Title: '], ['Type: Individual or Team'], ['Team size: 2-4'], ['Opens: 2027-01-10 09:00'], ['Due: 2027-02-10 17:00'], ['Team lock: 2027-01-20 17:00'],
  ['Weight in final grade (%): '], ['Late policy: e.g. 3 days, 10% a day — or "none"'],
  ['Batch: '], ['Students: '], ['For Batch, write the batch or section this is for (e.g. Gen AI Batch 4), or leave it blank for every batch in the course.', 'Hint'],
  ['Brief:', 'Heading1'], ['Write the project brief here, in as many paragraphs as you need.', 'Hint'],
  ['What students submit:', 'Heading1'], ['One line each: - type | name | required or optional | file types (for files). Types: File, Repository, Link, Text.', 'Hint'],
  ['- File | Project report | required | pdf, docx'], ['- Repository | Code repository | optional'],
  ['Rubric:', 'Heading1'], ['One line each: - criterion | marks | what it means. Marks add up to 10.', 'Hint'],
  ['- Problem understanding | 2 | '], ['- Solution design | 3 | '], ['- Implementation | 3 | '], ['- Evaluation and results | 2 | '],
  ["How you'll judge it:", 'Heading1'], ['This is what the AI marks against. The more you say, the fairer the marking.', 'Hint'],
  ['Overall: In a few sentences, what is this project about?'], ['Goals: What should a student be able to show by the end?'], ['Must have: What must every good submission include?'],
  ['Ignore: What should never affect the mark?'], ['Notes: Anything else the examiner should know?'],
  ['Repeat this block for each rubric criterion:', 'Hint'],
  ['Criterion: Problem understanding'], ['Excellent: '], ['Average: '], ['Weak: '], ['Must have: '], ['Common mistakes: '], ['Ignore: '],
  ['Similarity threshold (%): 40'], ['Similarity penalty (%): 20'],
  ['Viva questions:', 'Heading1'], ['Optional. One question per line, starting with "-". The AI viva asks these first.', 'Hint'],
  ['- '], ['Viva length (minutes): 8'],
];
const filled: [string, ('Title' | 'Heading1' | 'Hint')?][] = [
  ['ProjX assessment template', 'Title'],
  ['Title: GenAI Customer Support Assistant'], ['Type: Team'], ['Team size: 2-3'], ['Opens: 2026-12-01 09:00'], ['Due: 2027-01-15 17:00'], ['Team lock: 2027-01-05 17:00'],
  ['Weight in final grade (%): 40'], ['Late policy: 2 days, 10% a day'], ['Batch: Gen AI Batch 4'],
  ['Brief:'], ['Build a retrieval-augmented assistant that answers customer support questions from a company knowledge base.'],
  ['It must cite the source document for every answer and refuse questions it cannot answer from the knowledge base.'],
  ['What students submit:'], ['- File | Project report | required | pdf, docx'], ['- Repository | Code repository | required'], ['- Text | Reflection | optional'],
  ['Rubric:'], ['- Retrieval design | 3 | Chunking, embeddings and retrieval quality'], ['- Grounded answers | 3 | Citations and refusal behaviour'], ['- Evaluation | 2 | How the team measured quality'], ['- Report clarity | 2 | Clear explanation of choices'],
  ["How you'll judge it:"],
  ['Overall: Teams build a RAG support assistant. I care most that answers are grounded in the knowledge base with citations, and that the team measured quality honestly rather than claiming it works.'],
  ['Goals: Show they can design retrieval, ground answers and evaluate an LLM system.'], ['Must have: citations, a refusal path, an evaluation with numbers.'], ['Ignore: UI polish and which vector database they used.'],
  ['Criterion: Retrieval design'], ['Excellent: Explains chunk size and embedding choices with experiments comparing at least two options.'], ['Weak: Uses defaults with no justification.'], ['Must have: chunking strategy, embedding model, top-k choice.'],
  ['Criterion: Grounded answers'], ['Excellent: Every answer cites a source; unanswerable questions are refused.'], ['Common mistakes: hallucinated citations.'],
  ['Criterion: Evaluation'], ['Excellent: A test set with accuracy or faithfulness numbers and error analysis.'], ['Ignore: the absolute accuracy number; judge the method.'],
  ['Similarity threshold (%): 40'], ['Similarity penalty (%): 20'],
  ['Viva questions:'], ['- Why did you choose this chunk size?'], ['- Show one question your assistant refuses, and explain why.'], ['Viva length (minutes): 6'],
];
const root = join(__dirname, '../..');
(async () => {
  await docx(blank, join(root, 'client/public/templates/projx-assessment-template.docx'));
  await docx(filled, join(root, 'client/e2e/fixtures/assessment-filled.docx'));
})();
