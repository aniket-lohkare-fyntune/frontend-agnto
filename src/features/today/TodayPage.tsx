import { useState } from 'react';
import { useMe } from '../../lib/auth';
import { ChipGroup } from '../../ui/ChipGroup';
import { DEFAULT_RECAP_FROM_HOUR, istHour, readMode, saveMode, type DashboardMode } from './mode';
import { PlanView } from './PlanView';
import { RecapView } from './RecapView';

const MODES: { value: DashboardMode; label: string }[] = [
  { value: 'plan', label: 'Plan' },
  { value: 'recap', label: 'Recap' },
];

function greeting() {
  const h = istHour(new Date());
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export function TodayPage() {
  const me = useMe();
  const recapFromHour = me.recapFromHour ?? DEFAULT_RECAP_FROM_HOUR;
  const [mode, setMode] = useState<DashboardMode>(() => readMode(new Date(), recapFromHour));
  const firstName = me.user.fullName.split(' ')[0];

  const choose = (next: DashboardMode) => {
    setMode(next);
    saveMode(next, new Date());
  };

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3 pb-5">
        <div>
          <p className="text-sm text-muted">
            {new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-brand">
            {greeting()}, {firstName}
          </h1>
        </div>
        <ChipGroup label="Dashboard mode" options={MODES} value={mode} onChange={choose} />
      </header>
      {mode === 'plan' ? <PlanView /> : <RecapView />}
    </>
  );
}
