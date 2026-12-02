import type { Role } from '@projx/shared';

export interface NavItem { href: string; label: string; icon: string; milestone: string; blurb: string }

/** Navigation per role, copied from the prototype's NAV. `milestone` = when the page gets real content. */
export const NAV: Record<Role, NavItem[]> = {
  student: [
    { href: '/student', label: 'My assessments', icon: 'tasks', milestone: 'M2', blurb: 'Your open assessments, deadlines and what to do next.' },
    { href: '/student/overview', label: 'Overview', icon: 'home', milestone: 'M3', blurb: 'Your term at a glance: submissions, vivas and grades.' },
    { href: '/student/viva', label: 'Viva', icon: 'viva', milestone: 'M5', blurb: 'Take your AI viva once your submission is checked.' },
    { href: '/student/results', label: 'Results', icon: 'results', milestone: 'M7', blurb: 'Grades and feedback appear here after faculty publish.' },
  ],
  faculty: [
    { href: '/faculty', label: 'My courses', icon: 'dash', milestone: 'M1', blurb: 'Courses and sections assigned to you by the programme office.' },
    { href: '/faculty/students', label: 'Students', icon: 'people', milestone: 'M1', blurb: 'Students in your sections, grouped by batch.' },
    { href: '/faculty/queue', label: 'Grading queue', icon: 'queue', milestone: 'M6', blurb: 'Draft scorecards to review, red cases first.' },
    { href: '/faculty/appeals', label: 'Appeals', icon: 'appeal', milestone: 'M7', blurb: 'Appeals returned to you for review.' },
    { href: '/faculty/assessments', label: 'Assessments', icon: 'create', milestone: 'M2', blurb: 'Create assessments, rubrics and viva settings.' },
  ],
  programme_admin: [
    { href: '/admin', label: 'Programme dashboard', icon: 'dash', milestone: 'M1', blurb: 'Progress of submissions, vivas and grading across courses.' },
    { href: '/admin/rosters', label: 'Rosters', icon: 'roster', milestone: 'M1', blurb: 'Import students by CSV and fix rejected rows.' },
    { href: '/admin/outcomes', label: 'Outcomes', icon: 'outcome', milestone: 'M1', blurb: 'Programme outcomes (POs, PSOs) and the CO-PO matrix.' },
    { href: '/admin/templates', label: 'Rubric templates', icon: 'tpl', milestone: 'M2', blurb: 'Rubric templates faculty can reuse.' },
    { href: '/admin/reports', label: 'Reports', icon: 'report', milestone: 'M7', blurb: 'NAAC, NBA and CO-PO attainment reports and the audit log.' },
    { href: '/admin/grievances', label: 'Grievances', icon: 'appeal', milestone: 'M7', blurb: 'Non-grade problems raised by students.' },
    { href: '/admin/privacy', label: 'Privacy and data', icon: 'policy', milestone: 'M7', blurb: 'Data requests, access log and retention.' },
    { href: '/admin/students', label: 'Students', icon: 'people', milestone: 'M1', blurb: 'Every student in the programme.' },
    { href: '/admin/settings', label: 'Settings', icon: 'gear', milestone: 'M1', blurb: 'Term setup, policies, people and roles.' },
  ],
};

export const SECTION_ROLE: Record<string, Role> = { admin: 'programme_admin', faculty: 'faculty', student: 'student' };
