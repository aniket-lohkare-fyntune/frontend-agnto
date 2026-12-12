import { FilePenLine, FileWarning, Repeat, RotateCcw } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import type { CaseStage, Lob } from '../../lib/enums';
import type { RowAction } from '../../ui/RowActions';
import { useToast } from '../../ui/Toast';
import { useOpenRenewal } from '../renewals/api';
import { claimsEnabledFor } from '../claims/api';
import { endorseHref } from '../endorsements/model';
import { reinstateHref } from './reinstateHref';
import type { PolicySummary } from './types';

/** Opens (or finds) the policy's renewal and goes to it; shared by the policy sheet and the list rows. */
export function useOpenPolicyRenewal() {
  const navigate = useNavigate();
  const toast = useToast();
  const openRenewal = useOpenRenewal();
  const open = (policyId: string) =>
    openRenewal.mutate(policyId, {
      onSuccess: (items) => {
        const next = items.find((i) => i.workState !== 'CLOSED') ?? items[0];
        if (next) navigate(`/renewals/${next.id}`);
      },
      onError: (e) => toast(problemMessage(e), 'error'),
    });
  return { open, isPending: openRenewal.isPending };
}

/** A policy row's quick actions. */
/** An issued or cancelled policy of a LOB claims are switched on for takes a claim report. */
export const canReportClaim = (p: { stage: CaseStage; lob: Lob }) => (p.stage === 'ISSUED' || p.stage === 'CANCELLED') && claimsEnabledFor(p.lob);

export function usePolicyRowActions() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const renewal = useOpenPolicyRenewal();
  return (p: Pick<PolicySummary, 'id' | 'stage' | 'lob' | 'renewable' | 'reinstateUntil'>): RowAction[] => [
    // The popup lives on the policy sheet: the row opens the sheet with ?do=endorse, keeping the list's search and filters.
    { key: 'endorse', label: 'Endorse', icon: FilePenLine, onSelect: () => navigate(endorseHref(p.id, location.search)), hidden: !can(PERMS.endorsementRaise) || p.stage !== 'ISSUED' },
    { key: 'reinstate', label: 'Reinstate policy', icon: RotateCcw, onSelect: () => navigate(reinstateHref(p.id, location.search)), hidden: !can(PERMS.servicingDecide) || !p.reinstateUntil },
    { key: 'renew', label: 'Open renewal', icon: Repeat, onSelect: () => renewal.open(p.id), hidden: !can(PERMS.renewalWork) || !p.renewable },
    { key: 'claim', label: 'Record claim', icon: FileWarning, onSelect: () => navigate(`/claims/new?policyId=${p.id}`), hidden: !can(PERMS.claimReport) || !canReportClaim(p) },
  ];
}
