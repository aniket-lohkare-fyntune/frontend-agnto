import { BadgeCheck } from 'lucide-react';
import { problemMessage } from '../../lib/api';
import { Button } from '../../ui/Button';
import { useToast } from '../../ui/Toast';
import { useWithdrawCase } from './api';
import type { CaseAutosave } from './autosave';
import type { CaseDetail } from './types';

/**
 * "This lead was won by policy X": shown on a proposal whose lead another case already won, with a one-tap
 * withdraw while the caller may. `engine` is the agent page's autosave, flushed first so the version sent is current.
 */
export function LeadWonBanner({ detail, engine, onWithdrawn }: { detail: CaseDetail; engine?: CaseAutosave | null; onWithdrawn?: () => void }) {
  const toast = useToast();
  const withdraw = useWithdrawCase(detail.id);
  const won = detail.leadWonBy;
  if (!won || won.caseId === detail.id) return null;
  const canWithdraw = !won.cancelled && detail.allowedActions.includes('WITHDRAW');
  const policy = won.policyNumber ? `policy ${won.policyNumber}` : 'a policy';
  const by = won.visible ? `${policy} (proposal ${won.caseReference})` : 'another proposal you can’t open';
  const onClick = async () => {
    try {
      await engine?.flush();
      await withdraw.mutateAsync({ reasonCode: 'ANOTHER_CASE_ISSUED', version: engine?.currentVersion() ?? detail.version });
      engine?.discard();
      toast(`Proposal ${detail.caseReference} withdrawn`);
      onWithdrawn?.();
    } catch (e) {
      toast(problemMessage(e), 'error');
    }
  };
  return (
    <div role="status" className="flex flex-wrap items-start gap-3 rounded-2xl border border-brand/20 bg-brand-soft px-4 py-3 text-brand-strong">
      <BadgeCheck className="mt-0.5 size-5 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1 text-sm">
        {won.cancelled ? (
          <>This lead was won by {by}, which was cancelled.</>
        ) : (
          <>This lead was won by {by}.</>
        )}
      </p>
      {canWithdraw && (
        <Button variant="secondary" size="md" loading={withdraw.isPending} onClick={() => void onClick()}>
          Withdraw this proposal
        </Button>
      )}
    </div>
  );
}
