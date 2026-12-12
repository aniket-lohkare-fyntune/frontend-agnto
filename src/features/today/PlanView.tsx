import { CalendarCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { compactMoney, daysFrom } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { EmptyState } from '../../ui/EmptyState';
import { PageSpinner } from '../../ui/Spinner';
import { useCaseAttention } from '../cases/api';
import { RequirementsDue, ReturnedToYou } from '../cases/AttentionCards';
import { DraftsToFinish } from '../cases/DraftsToFinish';
import { usePaymentReminderSummary } from '../payments/api';
import { PaymentsDueCard } from '../payments/PaymentsDueCard';
import { useRenewalSummary } from '../renewals/api';
import { useDueFollowUps, useHotLeads } from '../leads/api';
import { LogActivityForm } from '../leads/forms/LogActivityForm';
import type { LeadListItem } from '../leads/types';
import { AgendaChips } from './AgendaChips';
import { FollowUpCard } from './FollowUpCard';
import { PerformanceLink } from '../performance/PerformanceLink';

const endOfTomorrow = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(23, 59, 59, 999);
  return d.toISOString();
};

export function PlanView() {
  const { can } = useAuth();
  const [due] = useState(endOfTomorrow);
  const leads = can(PERMS.leadRead);
  const followUps = useDueFollowUps(due, leads);
  const hot = useHotLeads(leads);
  const [logging, setLogging] = useState<LeadListItem | null>(null);

  const groups = useMemo(() => {
    const items = [...(followUps.data ?? [])].sort((a, b) => a.followUp.dueAt.localeCompare(b.followUp.dueAt));
    return {
      overdue: items.filter((i) => daysFrom(i.followUp.dueAt) < 0),
      today: items.filter((i) => daysFrom(i.followUp.dueAt) === 0),
      tomorrow: items.filter((i) => daysFrom(i.followUp.dueAt) === 1),
    };
  }, [followUps.data]);

  const scheduledIds = new Set((followUps.data ?? []).map((f) => f.lead.id));
  const hotLeads = (hot.data ?? []).filter((l) => !scheduledIds.has(l.id));
  const dueNow = groups.overdue.length + groups.today.length;

  return (
    <>
      <Agenda overdue={groups.overdue.length} today={groups.today.length} />

      {/* Each card group loads and fails on its own: a lead query failing never hides the proposal cards. */}
      <div className="flex flex-col gap-7">
        {leads && followUps.isLoading && <PageSpinner />}
        {leads && followUps.error && <Alert>{problemMessage(followUps.error)}</Alert>}
        <Group id="overdue" title="Overdue" tone="danger" items={groups.overdue.map((i) => [i.lead, i.followUp.dueAt])} onLog={setLogging} />
        <Group id="today" title="Today" items={groups.today.map((i) => [i.lead, i.followUp.dueAt])} onLog={setLogging} />
        <div id="proposals" className="flex scroll-mt-4 flex-col gap-7 empty:hidden">
          <ReturnedToYou />
          <RequirementsDue />
        </div>
        <div id="premiums" className="scroll-mt-4 empty:hidden">
          <PaymentsDueCard />
        </div>
        {leads && followUps.isSuccess && dueNow === 0 && (
          <EmptyState icon={CalendarCheck} title="No follow-ups due">
            {hotLeads.length ? 'Work through your high-priority leads below, or capture a new enquiry.' : 'Capture a new enquiry, or check your lead list for anyone to call.'}
          </EmptyState>
        )}
        <DraftsToFinish />
        <Group title="Tomorrow" items={groups.tomorrow.map((i) => [i.lead, i.followUp.dueAt])} onLog={setLogging} />
        <Group title="High priority, no follow-up set" items={hotLeads.map((l) => [l, undefined])} onLog={setLogging} />
      </div>

      {logging && <LogActivityForm lead={logging} onClose={() => setLogging(null)} />}
    </>
  );
}

/**
 * The agenda chips for the user's own work; a kind the user has no permission for, or with nothing waiting, is left
 * out. Chips jump to their section on this page; renewals has no section here, so it opens its list filtered to
 * exactly its count (bucket=DUE_7).
 */
function Agenda({ overdue, today }: { overdue: number; today: number }) {
  const { can } = useAuth();
  const cases = can(PERMS.caseRead);
  const renewals = can(PERMS.renewalWork);
  const payments = can(PERMS.policyRead) || can(PERMS.paymentRecord);
  const attention = useCaseAttention(cases);
  const renewalSummary = useRenewalSummary(renewals);
  const premiums = usePaymentReminderSummary(payments);
  return (
    <div className="mb-7 flex flex-col gap-2">
      <AgendaChips
        items={[
          { key: 'overdue', label: 'overdue', count: overdue, tone: 'danger', target: 'overdue' },
          { key: 'today', label: 'due today', count: today, target: 'today' },
          {
            key: 'proposals',
            label: 'proposals need you',
            count: attention.data ? attention.data.returned.count + attention.data.requirementsDue.count : 0,
            tone: 'warn',
            target: 'proposals',
          },
          { key: 'renewals', label: 'renewals in 7 days', count: renewalSummary.data?.dueIn7Count ?? 0, to: '/renewals?bucket=DUE_7' },
          {
            key: 'premiums',
            label: 'premiums overdue',
            count: premiums.data?.overdueCount ?? 0,
            extra: premiums.data ? compactMoney(premiums.data.overdueAmount) : undefined,
            tone: 'danger',
            target: 'premiums',
          },
        ]}
      />
      <PerformanceLink />
    </div>
  );
}

function Group({ id, title, items, tone, onLog }: { id?: string; title: string; items: [LeadListItem, string | undefined][]; tone?: 'danger'; onLog: (l: LeadListItem) => void }) {
  if (!items.length) return null;
  return (
    <section id={id} className="scroll-mt-4">
      <h2 className={`mb-3 flex items-baseline gap-2 text-lg font-medium ${tone === 'danger' ? 'text-danger' : ''}`}>
        {title} <span className="text-sm font-normal text-muted">{items.length}</span>
      </h2>
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {items.map(([lead, dueAt]) => (
          <FollowUpCard key={lead.id + (dueAt ?? '')} lead={lead} dueAt={dueAt} onLog={() => onLog(lead)} />
        ))}
      </ul>
    </section>
  );
}
