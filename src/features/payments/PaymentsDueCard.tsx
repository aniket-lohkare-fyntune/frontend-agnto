import { BellRing, ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { PERMS, useAuth } from '../../lib/auth';
import { moneyText } from '../../lib/format';
import { usePaymentReminderSummary } from './api';

/** Today: premium installments overdue or due today, linking to Payments. Hidden when there are none. */
export function PaymentsDueCard() {
  const { can } = useAuth();
  const summary = usePaymentReminderSummary(can(PERMS.policyRead) || can(PERMS.paymentRecord));
  const s = summary.data;
  if (!s || s.overdueCount + s.dueTodayCount === 0) return null;
  const amount = Math.round((s.overdueAmount + s.dueTodayAmount) * 100) / 100;
  return (
    <section aria-labelledby="payments-due">
      <h2 id="payments-due" className="mb-3 text-lg font-medium">Premiums due</h2>
      <Link to="/payments" className="flex items-center gap-3 rounded-xl border border-line p-4 hover:bg-rail md:max-w-md">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-warn-soft text-warn"><BellRing className="size-5" aria-hidden /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">
            {[s.overdueCount && `${s.overdueCount} overdue`, s.dueTodayCount && `${s.dueTodayCount} due today`].filter(Boolean).join(' · ')}
          </span>
          <span className="block text-sm text-muted">{moneyText(String(amount))} to remind customers about</span>
        </span>
        <ChevronRight className="size-5 text-muted" aria-hidden />
      </Link>
    </section>
  );
}
