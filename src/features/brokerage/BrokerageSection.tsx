import { useState } from 'react';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { moneyText, plainDate } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { Spinner } from '../../ui/Spinner';
import { useBrokerage } from './api';
import { BrokerageSheet } from './BrokerageSheet';
import { BASIS_LABEL } from './types';

const rupees = (v: number) => moneyText(String(v));

/**
 * The brokerage a policy earns: what is expected from the insurer, what has come in and what is outstanding.
 * Hidden for users without `brokerage:view`; the edit sheet needs `brokerage:edit`.
 */
export function BrokerageSection({ policyId }: { policyId: string }) {
  const { can } = useAuth();
  const allowed = can(PERMS.brokerageView) || can(PERMS.brokerageEdit);
  const brokerage = useBrokerage(policyId, allowed);
  const [editing, setEditing] = useState(false);
  if (!allowed) return null;
  const b = brokerage.data;
  const canEdit = !!b?.editable && can(PERMS.brokerageEdit);
  return (
    <section aria-labelledby="brokerage" className="flex flex-col gap-4 rounded-xl border border-line p-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="brokerage" className="font-semibold">Brokerage</h3>
        {canEdit && (
          <Button variant="secondary" onClick={() => setEditing(true)}>
            {b.recorded ? 'Edit brokerage' : 'Record brokerage'}
          </Button>
        )}
      </header>
      {brokerage.isLoading && <Spinner className="size-5 text-muted" aria-label="Loading brokerage" />}
      {brokerage.error && <Alert>{problemMessage(brokerage.error)}</Alert>}
      {b && !b.recorded && <p className="text-sm text-muted">No brokerage recorded for this policy yet.</p>}
      {b?.recorded && (
        <>
          <dl className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-3">
            <div className="min-w-0">
              <dt className="text-[13px] text-muted">Expected</dt>
              <dd className="mt-0.5 break-words font-semibold tabular-nums">{rupees(b.expectedTotal)}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[13px] text-muted">Received{b.receivedOn ? ` ${plainDate(b.receivedOn)}` : ''}</dt>
              <dd className="mt-0.5 break-words font-semibold tabular-nums">{rupees(b.receivedAmount)}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[13px] text-muted">{b.outstanding < 0 ? 'Received extra' : 'Outstanding'}</dt>
              <dd className={`mt-0.5 break-words font-semibold tabular-nums ${b.outstanding > 0 ? 'text-warn' : ''}`}>{rupees(Math.abs(b.outstanding))}</dd>
            </div>
          </dl>
          <ul className="divide-y divide-line text-sm" aria-label="Brokerage lines">
            {b.lines.map((l) => (
              <li key={l.basis} className="flex items-baseline justify-between gap-3 py-2.5">
                <span className="min-w-0">
                  {BASIS_LABEL[l.basis]}
                  {(l.ratePercent != null || l.premiumBase != null) && (
                    <span className="text-muted">
                      {' · '}
                      {l.ratePercent != null ? `${l.ratePercent}%` : ''}
                      {l.ratePercent != null && l.premiumBase != null ? ' of ' : ''}
                      {l.premiumBase != null ? rupees(l.premiumBase) : ''}
                    </span>
                  )}
                </span>
                <span className="tabular-nums">{rupees(l.brokerageAmount)}</span>
              </li>
            ))}
            <li className="flex items-baseline justify-between gap-3 py-2.5">
              <span>GST{b.gstRatePercent != null && <span className="text-muted"> · {b.gstRatePercent}%</span>}</span>
              <span className="tabular-nums">{rupees(b.gstAmount)}</span>
            </li>
          </ul>
          {b.remarks && <p className="text-sm text-muted">{b.remarks}</p>}
        </>
      )}
      {editing && b && <BrokerageSheet policyId={policyId} brokerage={b} onClose={() => setEditing(false)} />}
    </section>
  );
}
