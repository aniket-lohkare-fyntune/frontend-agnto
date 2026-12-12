import { ExternalLink } from 'lucide-react';
import { Link } from 'react-router';
import { LOB, LOB_INFO, planTypeInfo } from '../../../lib/enums';
import { subjectLabel } from '../labels';
import { LIFE_STATUS } from '../../servicing/types';
import { currencyAmountText, date, plainDate } from '../../../lib/format';
import { Button } from '../../../ui/Button';
import { Facts } from '../../../ui/Facts';
import type { OpenSheet } from '../ClaimPage';
import type { Claim } from '../types';

const range = (from?: string, to?: string) => (from || to ? `${from ? plainDate(from) : '…'} – ${to ? plainDate(to) : '…'}` : undefined);

/** The policy as it stood when the claim was linked, and the insured member the claim is for. */
export function PeopleCoverTab({ claim, open }: { claim: Claim; open: (s: OpenSheet) => void }) {
  const can = (a: Claim['allowedActions'][number]) => claim.allowedActions.includes(a);
  const snap = claim.policySnapshot;
  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="claim-policy" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="claim-policy" className="text-lg font-medium">Policy</h2>
          {snap && claim.policyVisible && (
            <Link to={`/policies/${claim.policyId}`} className="inline-flex min-h-10 items-center gap-1 text-sm font-medium text-brand hover:underline">
              Open policy <ExternalLink className="size-3.5" aria-hidden />
            </Link>
          )}
        </div>
        {!snap ? (
          <div className="rounded-xl border border-line p-4">
            <p className="font-medium">No policy linked</p>
            <p className="text-sm text-muted">
              {claim.policyHint ? `Reported as: ${claim.policyHint}. ` : ''}The policy’s cover is shown here once it is linked. </p>
            {can('LINK_POLICY') && <Button variant="secondary" className="mt-3" onClick={() => open({ name: 'linkPolicy' })}>Link policy</Button>}
          </div>
        ) : (
          <>
            {claim.policyChangedSinceIntake && (
              <p role="status" className="rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
                Policy corrected since intake. What is shown here is the policy as it was when this claim was linked
                {claim.snapshotAt ? ` (${date(claim.snapshotAt)})` : ''}.{claim.policyVisible ? ' Open the policy to see the current details.' : ''}
              </p>
            )}
            <Facts
              rows={[
                ['Policy number', <span className="tabular-nums">{snap.policyNumber}</span>],
                ['Insurer', snap.insurerName],
                ['Line of business', LOB[snap.lob] ?? snap.lob],
                ['Product', [snap.productName, snap.variantName].filter(Boolean).join(' · ') || undefined],
                ['UIN', snap.uin],
                ['Plan', planTypeInfo(snap.lob, snap.planTypeCode)?.label ?? snap.planTypeCode],
                ['Customer', snap.customerName],
                ['Cover period', range(snap.coverStartsOn, snap.coverEndsOn)],
                ['Own damage', range(snap.odStartsOn, snap.odEndsOn)],
                ['Third party', range(snap.tpStartsOn, snap.tpEndsOn)],
                ['Cancelled from', snap.cancellationEffectiveOn && plainDate(snap.cancellationEffectiveOn)],
                ['Life status', snap.lifeStatus && ((LIFE_STATUS as Record<string, string>)[snap.lifeStatus] ?? snap.lifeStatus)],
                [`${subjectLabel(LOB_INFO[snap.lob]?.group, 'fact', snap.lob)} for this claim`, claim.insuredItemName],
              ]}
            />
            {snap.coverages.length > 0 && (
              <div>
                <p className="mb-1 text-[13px] text-muted">Cover on the policy</p>
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {snap.coverages.map((c, i) => (
                    <li key={`${c.code}-${i}`} className="flex flex-wrap justify-between gap-2 px-4 py-2.5 text-sm">
                      <span className="font-medium">{c.code.replaceAll('_', ' ').toLowerCase().replace(/^./, (m) => m.toUpperCase())}</span>
                      <span className="tabular-nums text-muted">{c.sumInsured != null ? currencyAmountText(String(c.sumInsured), c.currency) : ''}{c.endsOn ? ` · until ${plainDate(c.endsOn)}` : ''}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {snap.insuredItems.length > 1 && (
              <p className="text-sm text-muted">Also on the policy: {snap.insuredItems.filter((i) => i.id !== claim.insuredItemId).map((i) => i.displayName ?? i.kind).join(', ')}.</p>
            )}
          </>
        )}
      </section>
    </div>
  );
}
