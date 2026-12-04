import type { Role } from '@projx/shared';

export const DOMAIN = 'demo.projx.in';
export const INSTITUTION = 'Demo University';

export interface SeedPerson { name: string; roles: Role[]; roll?: string; batch?: keyof typeof BATCHES }

const slug = (n: string) => n.replace(/^(Dr|Prof)\.\s+/, '').toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '');
export const emailOf = (p: { name: string }) => `${slug(p.name)}@${DOMAIN}`;

/** Staff from the approved prototype. */
export const STAFF: SeedPerson[] = [
  { name: 'Dr. Vikram Nair', roles: ['programme_admin'] },
  { name: 'Prof. R. Menon', roles: ['faculty', 'programme_admin'] },
  { name: 'Prof. Divya Menon', roles: ['faculty'] },
  { name: 'Prof. K. Rao', roles: ['faculty'] },
  { name: 'Prof. S. Iyer', roles: ['faculty'] },
  { name: 'Prof. A. Joshi', roles: ['faculty'] },
];

/** Batches from the prototype (BATCHES). Sizes topped up to 150 students in total. */
export const BATCHES = {
  b1: { programme: 'BTECH-CSE', section: 'CSE Sec A', batch: 'B.Tech CSE 2022–26 · Section A', size: 63, rollPrefix: 'CS21B' },
  b2: { programme: 'BTECH-CSE', section: 'CSE Sec B', batch: 'B.Tech CSE 2022–26 · Section B', size: 63, rollPrefix: 'CS21B' },
  b3: { programme: 'MTECH-AI', section: 'M.Tech AI', batch: 'M.Tech AI 2025–27', size: 24, rollPrefix: 'AI25M' },
  /** Prof. Divya Menon's Gen AI capstone batch (dummy students): only in GA401. */
  b4: { programme: 'BTECH-CSE', section: 'Gen AI Batch 4', batch: 'Gen AI for Business · Batch 4', size: 10, rollPrefix: 'GA26B' },
} as const;

/** Students named in the prototype, with their roll numbers and batch. */
const PROTO: [string, string, keyof typeof BATCHES][] = [
  ['Kiran Patel', 'CS21B031', 'b1'], ['Meera Krishnan', 'CS21B044', 'b1'], ['Arjun Reddy', 'CS21B007', 'b1'], ['Sneha Iyer', 'CS21B052', 'b1'],
  ['Rahul Gupta', 'CS21B019', 'b1'], ['Diya Malhotra', 'CS21B014', 'b1'], ['Rohan Mehta', 'CS21B026', 'b1'], ['Divya Nair', 'CS21B038', 'b1'],
  ['Nikhil Kumar', 'CS21B061', 'b1'], ['Pooja Das', 'CS21B072', 'b1'], ['Farhan Ali', 'CS21B080', 'b1'],
  ['Vikram Singh', 'CS21B112', 'b2'], ['Isha Pillai', 'CS21B118', 'b2'], ['Karan Joshi', 'CS21B121', 'b2'], ['Tanvi Bhat', 'CS21B127', 'b2'],
  ['Sahil Gupta', 'CS21B133', 'b2'], ['Lakshmi Raman', 'AI25M004', 'b3'], ['Aditya Rao', 'AI25M009', 'b3'], ['Maya Nambiar', 'AI25M015', 'b3'],
  // Gen AI Batch 4 (Prof. Divya Menon, GA401): dummy students who get the assessment, submit, and are marked by the AI.
  ['Arnav Desai', 'GA26B001', 'b4'], ['Meghna Rao', 'GA26B002', 'b4'], ['Zoya Sheikh', 'GA26B003', 'b4'], ['Tarun Pillai', 'GA26B004', 'b4'], ['Bhavna Iyer', 'GA26B005', 'b4'],
  ['Kabir Malhotra', 'GA26B006', 'b4'], ['Ira Menezes', 'GA26B007', 'b4'], ['Dev Khanna', 'GA26B008', 'b4'], ['Naina Sethi', 'GA26B009', 'b4'], ['Omar Qureshi', 'GA26B010', 'b4'],
];
const FIRST = ['Aarav', 'Ananya', 'Aditya', 'Kavya', 'Ishaan', 'Riya', 'Karthik', 'Sanya', 'Vivaan', 'Tara', 'Harsh', 'Neha', 'Siddharth', 'Priya', 'Varun', 'Shruti', 'Abhinav', 'Pallavi', 'Yash', 'Nandini'];
const LAST = ['Sharma', 'Verma', 'Bose', 'Chopra', 'Kulkarni', 'Banerjee', 'Shetty', 'Naidu', 'Agarwal', 'Hegde', 'Saxena', 'Mishra', 'Kapoor', 'Ghosh'];

export function students(): SeedPerson[] {
  const out: SeedPerson[] = PROTO.map(([name, roll, batch]) => ({ name, roll, batch, roles: ['student'] }));
  const names = new Set(out.map((p) => p.name));
  const rolls = new Set(out.map((p) => p.roll));
  let i = 0;
  for (const b of ['b1', 'b2', 'b3', 'b4'] as const) {
    let n = 1 + (b === 'b2' ? 100 : 0);
    while (out.filter((p) => p.batch === b).length < BATCHES[b].size) {
      const name = `${FIRST[i % FIRST.length]} ${LAST[Math.floor(i / FIRST.length) % LAST.length]}`;
      i++;
      if (names.has(name)) continue;
      let roll: string;
      do { roll = `${BATCHES[b].rollPrefix}${String(n++).padStart(3, '0')}`; } while (rolls.has(roll));
      names.add(name); rolls.add(roll);
      out.push({ name, roll, batch: b, roles: ['student'] });
    }
  }
  return out;
}

/** Programme outcomes shown in the prototype (S.pos). */
export const OUTCOMES: { kind: 'PO' | 'PSO'; code: string; title: string }[] = [
  { kind: 'PO', code: 'PO1', title: 'Engineering knowledge' },
  { kind: 'PO', code: 'PO2', title: 'Problem analysis' },
  { kind: 'PO', code: 'PO3', title: 'Design of solutions' },
  { kind: 'PO', code: 'PO4', title: 'Investigation' },
  { kind: 'PO', code: 'PO5', title: 'Modern tool usage' },
  { kind: 'PO', code: 'PO9', title: 'Team work' },
  { kind: 'PSO', code: 'PSO1', title: 'Build software systems' },
  { kind: 'PSO', code: 'PSO2', title: 'Apply AI and data methods' },
];

export const PROGRAMMES = [
  { code: 'BTECH-CSE', name: 'B.Tech CSE', admin: 'Dr. Vikram Nair', term: 'Semester 7', semester: 7, sections: ['b1', 'b2', 'b4'] as const },
  { code: 'MTECH-AI', name: 'M.Tech AI', admin: 'Prof. R. Menon', term: 'Semester 3', semester: 3, sections: ['b3'] as const },
];

/** Courses and owners from the prototype. `batches`: the sections taking it (default: the programme's main sections). */
export const COURSES: { programme: string; code: string; name: string; owner: string; batches?: (keyof typeof BATCHES)[] }[] = [
  { programme: 'BTECH-CSE', code: 'CS4101', name: 'Capstone', owner: 'Prof. R. Menon' },
  { programme: 'BTECH-CSE', code: 'CS3202', name: 'DBMS', owner: 'Prof. Divya Menon' },
  { programme: 'BTECH-CSE', code: 'GA401', name: 'Gen AI for Business (Capstone)', owner: 'Prof. Divya Menon', batches: ['b4'] },
  { programme: 'BTECH-CSE', code: 'CS3101', name: 'Operating systems', owner: 'Prof. K. Rao' },
  { programme: 'BTECH-CSE', code: 'CS4305', name: 'Machine learning', owner: 'Prof. S. Iyer' },
  { programme: 'BTECH-CSE', code: 'CS3104', name: 'Computer networks', owner: 'Prof. A. Joshi' },
  { programme: 'MTECH-AI', code: 'AI5102', name: 'Applied ML project', owner: 'Prof. R. Menon' },
];

/** CS4101 COs, approved, with the prototype's CO-PO matrix (S.copo) over OUTCOMES order. */
export const CAPSTONE_COS = [
  { code: 'CO1', statement: 'Identify a real problem and who it affects', bloom: 'Analyse', row: [3, 2, 1, 0, 0, 0, 2, 0] },
  { code: 'CO2', statement: 'Compare design options and justify the chosen design', bloom: 'Evaluate', row: [1, 3, 3, 1, 0, 0, 3, 0] },
  { code: 'CO3', statement: 'Build and test a working system that matches the design', bloom: 'Create', row: [0, 1, 2, 3, 3, 1, 3, 1] },
  { code: 'CO4', statement: 'Explain their own contribution and work in a team', bloom: 'Understand', row: [0, 0, 0, 1, 0, 3, 1, 0] },
];
/** Existing students who also take a batch's course (e.g. Diya Malhotra, CSE Sec A, also in Prof. Divya Menon's Gen AI Batch 4). */
export const ALSO_IN: Partial<Record<keyof typeof BATCHES, string[]>> = { b4: ['Diya Malhotra'] };

/** GA401 COs (approved), mapped to POs; the seed stores the 0-3 row as weightages (%) that add up to 100. */
export const GENAI_COS = [
  { code: 'CO1', statement: 'Define a clear business problem or opportunity and who it affects', bloom: 'Analyse', row: [1, 3, 1, 0, 0, 0, 0, 1] },
  { code: 'CO2', statement: 'Choose and justify an approach that uses generative AI with a human review step', bloom: 'Evaluate', row: [1, 1, 3, 1, 0, 0, 1, 2] },
  { code: 'CO3', statement: 'Build a working solution with suitable AI tools and applications', bloom: 'Create', row: [0, 0, 1, 0, 3, 0, 2, 3] },
  { code: 'CO4', statement: 'Assess the applicability, business value and risks of the solution', bloom: 'Evaluate', row: [1, 2, 0, 3, 0, 1, 0, 1] },
];
/** CS3202 COs proposed by the course owner, waiting for the admin (demo of the approve flow). */
export const DBMS_COS = [
  { code: 'CO1', statement: 'Design a normalised relational schema for a real case', bloom: 'Create' },
  { code: 'CO2', statement: 'Write SQL queries that answer business questions', bloom: 'Apply' },
];

/** Rubric templates from the prototype (S.templates). Marks total 10. */
export const TEMPLATES = [
  { name: 'Capstone project', description: 'Problem, design, build, testing, report and team work.', kind: 'capstone', published: true, usedCount: 3,
    criteria: [['Problem understanding', 2, 'States the real problem and who it affects'], ['Design', 2, 'Compares options and justifies the chosen design'], ['Implementation', 2, 'Working build that matches the design'], ['Testing and results', 1, 'Tests that show where it works and fails'], ['Report and explanation', 2, 'Explains the choices, trade-offs and each member’s part clearly'], ['Team contribution', 1, 'Fair, visible share of the team work']] },
  { name: 'Lab report', description: 'Method, results, analysis and conclusions.', kind: 'report', published: true, usedCount: 5,
    criteria: [['Method', 3, 'Steps another student could repeat'], ['Results', 3, 'Clear tables and figures'], ['Analysis', 2, 'Explains why results look the way they do'], ['Conclusions', 2, 'Draws conclusions the results support']] },
  { name: 'Mini project', description: 'A lighter capstone for 2 to 3 week projects.', kind: 'capstone', published: false, usedCount: 0,
    criteria: [['Problem', 3, ''], ['Build', 4, ''], ['Report', 3, 'Explains the work clearly']] },
  { name: 'Thesis milestone', description: 'For M.Tech research milestones.', kind: 'report', published: true, usedCount: 1,
    criteria: [['Literature review', 2, ''], ['Research question', 2, ''], ['Method', 2, ''], ['Progress', 2, ''], ['Writing', 2, 'Clear, well-structured writing']] },
] as const;
