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
    { href: '/faculty', label: 'My courses', icon: 'dash', milestone: 'M1', blurb: 'Courses assigned to you, and their course outcomes.' },
    { href: '/faculty/assessments', label: 'Assessments', icon: 'create', milestone: 'M2', blurb: 'Create, publish and clone assessments.' },
  ],
  // Simple admin experience (decision 2 Dec 2026): Dashboard is the action hub. Later items appear as milestones land.
  programme_admin: [
    { href: '/admin', label: 'Dashboard', icon: 'dash', milestone: 'M1', blurb: 'What needs your attention, and progress across courses.' },
    { href: '/admin/students', label: 'Students', icon: 'people', milestone: 'M1', blurb: 'Rosters by section, and importing students or staff.' },
    { href: '/admin/settings', label: 'Settings', icon: 'gear', milestone: 'M1', blurb: 'Term and courses, people, policies, outcomes and rubric templates.' },
  ],
};

export const SECTION_ROLE: Record<string, Role> = { admin: 'programme_admin', faculty: 'faculty', student: 'student' };
