'use client';
import Link from 'next/link';
import { use } from 'react';
import { CoEditor } from '@/components/co-editor';
import { RoleGate } from '@/components/role-gate';

/** Faculty proposes COs and the CO-PO matrix (F-PROG-04). */
export default function CoursePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <RoleGate role="faculty">
      <main className="wrap">
        <Link className="back" href="/faculty/courses">← My courses</Link>
        <div className="head"><div><h1>Course outcomes</h1><p className="sub">What students should be able to do, and how each outcome maps to the programme outcomes. The programme admin approves changes.</p></div></div>
        <CoEditor courseId={id} />
      </main>
    </RoleGate>
  );
}
