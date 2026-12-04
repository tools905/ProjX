import type { Role } from '@projx/shared';

export interface NavItem { href: string; label: string; icon: string; milestone: string; blurb: string }

/** Navigation per role, copied from the prototype's NAV. `milestone` = when the page gets real content. */
export const NAV: Record<Role, NavItem[]> = {
  // Redesign (4 Dec 2026): Home, Assessments (Kanban) and Grades.
  student: [
    { href: '/student', label: 'Home', icon: 'home', milestone: 'M3', blurb: 'What to do now, what is being evaluated, and your results.' },
    { href: '/student/assessments', label: 'Assessments', icon: 'doc', milestone: 'P', blurb: 'All your projects on one board: to do, in progress, submitted.' },
    { href: '/student/grades', label: 'Grades', icon: 'bars', milestone: 'P', blurb: 'Your results with the reason for each mark.' },
  ],
  faculty: [
    // F-RPT-06: one dashboard per course (switch in the top bar); F-PROG-12: course settings and outcomes.
    { href: '/faculty', label: 'Dashboard', icon: 'dash', milestone: 'P', blurb: 'Your courses at a glance: what needs you, projects, AI marking and students.' },
    { href: '/faculty/assessments', label: 'Assessments', icon: 'create', milestone: 'M2', blurb: 'Create, publish and track assessments.' },
    { href: '/faculty/reports', label: 'Reports', icon: 'doc', milestone: 'P', blurb: 'Batch performance, students and grievances, with Excel download.' },
    { href: '/faculty/settings', label: 'Settings', icon: 'gear', milestone: 'P', blurb: 'Your courses, their outcomes and their students.' },
  ],
  // Simple admin experience (decision 2 Dec 2026): Dashboard is the action hub. Later items appear as milestones land.
  programme_admin: [
    { href: '/admin', label: 'Dashboard', icon: 'dash', milestone: 'M1', blurb: 'What needs your attention, and progress across courses.' },
    { href: '/admin/overview', label: 'Overview', icon: 'results', milestone: 'P', blurb: 'Every faculty member, batch, ranking and grievance, with Excel downloads.' },
    { href: '/admin/students', label: 'Students', icon: 'people', milestone: 'M1', blurb: 'Rosters by section, and importing students or staff.' },
    { href: '/admin/settings', label: 'Settings', icon: 'gear', milestone: 'M1', blurb: 'Term and courses, people, policies, outcomes and rubric templates.' },
  ],
};

export const SECTION_ROLE: Record<string, Role> = { admin: 'programme_admin', faculty: 'faculty', student: 'student' };
