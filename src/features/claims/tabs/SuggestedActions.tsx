import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { PERMS, useAuth } from '../../../lib/auth';
import { problemMessage } from '../../../lib/api';
import { Alert } from '../../../ui/Alert';
import { Button } from '../../../ui/Button';
import { Spinner } from '../../../ui/Spinner';
import { useLifeStatus } from '../../servicing/api';
import { RecordLifeStatusSheet } from '../../servicing/LifeStatusCard';
import { CaptureServicingSheet } from '../../servicing/ServicingSheets';
import { claimKeys } from '../api';
import type { Claim, SuggestedPolicyAction } from '../types';

/**
 * What the claim's outcome suggests doing to the policy. Each opens the existing servicing sheet prefilled; nothing
 * changes until the user confirms there. Once it is saved the claim is reloaded, which drops the suggestion.
 */
export function SuggestedActions({ claim }: { claim: Claim }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [active, setActive] = useState<SuggestedPolicyAction>();
  const list = (claim.suggestedPolicyActions ?? []).filter((s) => (s.kind === 'CANCEL_POLICY' ? can(PERMS.servicingRequest) : can(PERMS.servicingDecide)));
  if (!list.length) return null;
  const refresh = () => void qc.invalidateQueries({ queryKey: claimKeys.one(claim.id) });
  const close = () => setActive(undefined);
  return (
    <>
      {list.map((s, i) => (
        <section key={`${s.kind}-${i}`} aria-label={s.label} className="flex flex-col gap-2 rounded-xl border border-brand/40 bg-brand-soft p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="font-semibold text-brand-strong">{s.label}</h2>
            <p className="text-sm">{s.reason}</p>
            <p className="text-xs text-muted">Only a suggestion: the policy changes once you confirm it in the next step.</p>
          </div>
          <Button className="shrink-0 self-start" onClick={() => setActive(s)}>{s.kind === 'CANCEL_POLICY' ? 'Review cancellation' : 'Review status'}</Button>
        </section>
      ))}
      {active?.kind === 'CANCEL_POLICY' && claim.policySnapshot && (
        <CaptureServicingSheet policyId={active.policyId} lob={claim.policySnapshot.lob} planTypeCode={claim.policySnapshot.planTypeCode} prefill={active.prefill} onSaved={refresh} onClose={close} />
      )}
      {active?.kind === 'LIFE_STATUS' && <LifeStatusSuggestion action={active} onSaved={refresh} onClose={close} />}
    </>
  );
}

function LifeStatusSuggestion({ action, onSaved, onClose }: { action: Extract<SuggestedPolicyAction, { kind: 'LIFE_STATUS' }>; onSaved: () => void; onClose: () => void }) {
  const life = useLifeStatus(action.policyId, true);
  if (life.data) return <RecordLifeStatusSheet policyId={action.policyId} life={life.data} prefill={action.prefill} onSaved={onSaved} onClose={onClose} />;
  return (
    <div role="status" className="fixed inset-x-0 bottom-0 z-50 flex items-center gap-3 border-t border-line bg-canvas p-4">
      {life.error ? <Alert>{problemMessage(life.error)}</Alert> : <Spinner className="size-5 text-muted" aria-label="Loading life status" />}
      {life.error && <Button variant="secondary" onClick={onClose}>Close</Button>}
    </div>
  );
}
