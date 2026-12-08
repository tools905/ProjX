'use client';
import { OUTCOMES_ENABLED } from '@projx/shared';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { RoleGate } from '@/components/role-gate';
import { OutcomesTab, PeopleTab, PoliciesTab, TemplatesTab, TermTab } from '@/components/settings-tabs';

const TABS = [['term', 'Term and courses'], ['people', 'People and roles'], ['policies', 'Policies'], ['outcomes', 'Outcomes'], ['templates', 'Rubric templates']] as const;
type Tab = (typeof TABS)[number][0];

/** Settings (F-PROG-01, 02, 05, 06, 08, 11) as tabs on one page. */
export default function SettingsPage() { return <RoleGate role="programme_admin"><Settings /></RoleGate>; }

function Settings() {
  const router = useRouter();
  const params = useSearchParams();
  const [tab, setTab] = useState<Tab>((params.get('tab') as Tab) || 'term');
  useEffect(() => { const t = params.get('tab') as Tab | null; if (t) setTab(t); }, [params]);
  const go = (t: Tab) => { setTab(t); router.replace(`/admin/settings?tab=${t}`, { scroll: false }); };
  return (
    <main className="wrap">
      <div className="settop">
        <h1>Settings</h1>
        <nav className="stabs" aria-label="Settings sections">
          {TABS.filter(([k]) => OUTCOMES_ENABLED || k !== 'outcomes').map(([k, l]) => <a key={k} href={`?tab=${k}`} className={tab === k ? 'on' : ''} aria-current={tab === k ? 'page' : undefined} onClick={(e) => { e.preventDefault(); go(k); }}>{l}</a>)}
        </nav>
      </div>
      {tab === 'term' && <TermTab />}
      {tab === 'people' && <PeopleTab />}
      {tab === 'policies' && <PoliciesTab />}
      {tab === 'outcomes' && OUTCOMES_ENABLED && <OutcomesTab />}
      {tab === 'templates' && <TemplatesTab />}
    </main>
  );
}
