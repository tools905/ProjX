'use client';
import { use } from 'react';
import { AssessmentBuilder } from '@/components/assessment-builder';
import { RoleGate } from '@/components/role-gate';

export default function BuilderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <RoleGate role="faculty"><AssessmentBuilder id={id} /></RoleGate>;
}
