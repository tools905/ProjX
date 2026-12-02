import type { Role } from '@projx/shared';

export const DOMAIN = 'demo.projx.in';
export const INSTITUTION = 'Demo University';

export interface SeedPerson { name: string; roles: Role[]; roll?: string }

const slug = (n: string) => n.replace(/^(Dr|Prof)\.\s+/, '').toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '');
export const emailOf = (p: SeedPerson) => `${slug(p.name)}@${DOMAIN}`;

/** People from the approved prototype (docs/design/source/projx-prototype.html). */
export const STAFF: SeedPerson[] = [
  { name: 'Dr. Vikram Nair', roles: ['programme_admin'] },
  { name: 'Prof. R. Menon', roles: ['faculty', 'programme_admin'] },
  { name: 'Prof. Divya Menon', roles: ['faculty'] },
  { name: 'Prof. K. Rao', roles: ['faculty'] },
  { name: 'Prof. S. Iyer', roles: ['faculty'] },
  { name: 'Prof. A. Joshi', roles: ['faculty'] },
];

const PROTO_STUDENTS = ['Diya Malhotra', 'Rohan Mehta', 'Divya Nair', 'Kiran Patel', 'Arjun Reddy', 'Pooja Das', 'Meera Krishnan', 'Rahul Gupta', 'Sneha Iyer', 'Farhan Ali', 'Nikhil Kumar', 'Vikram Singh', 'Isha Pillai', 'Lakshmi Raman'];
const FIRST = ['Aarav', 'Ananya', 'Aditya', 'Kavya', 'Ishaan', 'Riya', 'Karthik', 'Sanya', 'Vivaan', 'Tara', 'Harsh', 'Neha', 'Siddharth', 'Priya', 'Varun', 'Shruti', 'Abhinav', 'Pallavi', 'Yash', 'Nandini'];
const LAST = ['Sharma', 'Verma', 'Bose', 'Chopra', 'Kulkarni', 'Banerjee', 'Shetty', 'Naidu', 'Joshi', 'Agarwal', 'Rao', 'Hegde', 'Saxena', 'Mishra', 'Kapoor', 'Ghosh'];

export function students(): SeedPerson[] {
  const out: SeedPerson[] = PROTO_STUDENTS.map((name, i) => ({ name, roles: ['student'], roll: `CS22B${String(i + 1).padStart(3, '0')}` }));
  const used = new Set(PROTO_STUDENTS);
  let i = 0;
  while (out.length < 150) {
    const name = `${FIRST[i % FIRST.length]} ${LAST[Math.floor(i / FIRST.length) % LAST.length]}`;
    i++;
    if (used.has(name)) continue;
    used.add(name);
    out.push({ name, roles: ['student'], roll: `CS22B${String(out.length + 1).padStart(3, '0')}` });
  }
  return out;
}
