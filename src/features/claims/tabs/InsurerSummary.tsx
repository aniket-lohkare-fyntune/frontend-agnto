import { plainDate } from '../../../lib/format';
import { Facts } from '../../../ui/Facts';
import { documentTitle } from '../documentModel';
import { useClaimForm } from '../api';
import { insurerAmount, outcomeGroups } from '../insurerModel';
import { claimCurrency, claimStatusName } from '../labels';
import type { Claim } from '../types';

/** The latest statement of the insurer or TPA, as reported; an amount or date not reported shows as a dash or "Not provided". */
export function InsurerSummary({ claim }: { claim: Claim }) {
  const update = claim.insurerUpdate;
  const outcomeForm = useClaimForm(update?.outcome ? claim.benefitCode : undefined, claim.lob, 'OUTCOME');
  const groups = outcomeGroups(outcomeForm.data, update?.outcome, plainDate, claimCurrency(claim.details, claim.policySnapshot));
  const letters = (update?.documentIds ?? []).map((id) => (claim.documents ?? []).find((d) => d.documentId === id)).filter((d) => !!d);
  return (
    <section aria-labelledby="insurer-update-title" className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <h2 id="insurer-update-title" className="font-semibold">Latest insurer update</h2>
      <p className="text-sm text-muted">The insurer remains the source of truth. This portal keeps the claim record and follow-ups.</p>
      {update ? (
        <>
          <Facts
            rows={[
              ['Status reported', claimStatusName(update.status, claim.route)],
              ['Update from', `${update.sourceName} · ${update.source === 'TPA' ? 'TPA' : 'Insurer'}`],
              ['Update date', plainDate(update.updatedOn)],
              ['Insurer claim no.', update.insurerClaimNumber],
              ['Reference', update.reference],
              ['Registered on', update.registeredOn && plainDate(update.registeredOn)],
              ['Approved on', update.approvedOn && plainDate(update.approvedOn)],
              ['Settled on', update.settledOn && plainDate(update.settledOn)],
              ['Claimed', insurerAmount(update.claimedAmount)],
              ['Approved', insurerAmount(update.approvedAmount)],
              ['Settled', insurerAmount(update.settledAmount)],
              ['TDS', insurerAmount(update.tdsAmount)],
              ['Deducted', insurerAmount(update.deductedAmount)],
              ['Paid to date', insurerAmount(update.paidAmount)],
            ]}
          />
          {groups.map((g) => (
            <div key={g.code} data-testid="outcome-group">
              <p className="text-[13px] font-medium text-muted">{g.label}</p>
              <Facts rows={g.rows} />
            </div>
          ))}
          {letters.length > 0 && (
            <p className="text-sm"><span className="text-[13px] text-muted">Letters: </span>{letters.map((d) => documentTitle(d)).join(', ')}</p>
          )}
          <p className="whitespace-pre-wrap break-words text-sm">{update.note}</p>
          <p className="text-xs text-muted">Amounts are the source’s reported totals; nothing is added up here. Earlier updates remain in Activity.</p>
        </>
      ) : (
        <p className="text-sm text-muted">No insurer or TPA update recorded yet. Record the latest statement whenever it is available.</p>
      )}
    </section>
  );
}
