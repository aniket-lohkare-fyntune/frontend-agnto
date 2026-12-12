import { MailPlus, PauseCircle, PlayCircle } from 'lucide-react';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { RowActions } from '../../ui/RowActions';
import { useToast } from '../../ui/Toast';
import { useReactivateTenant, useResendInvitation, type Tenant } from './api';

/** A tenant row's quick actions; suspending needs a reason, so it opens the sheet with that step up. */
export function TenantRowActions({ tenant, onSuspend }: { tenant: Tenant; onSuspend: () => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const resend = useResendInvitation();
  const reactivate = useReactivateTenant();
  const canManage = can(PERMS.tenantManage);
  const fail = (e: unknown) => toast(problemMessage(e), 'error');

  const onResend = () =>
    resend.mutate(tenant.id, {
      onSuccess: (r) =>
        toast(r.invitationSent ? `New link sent to ${tenant.contactEmail}` : 'Link created, but the email could not be sent. Try again shortly.', r.invitationSent ? 'success' : 'error'),
      onError: fail,
    });

  const onReactivate = () => reactivate.mutate(tenant.id, { onSuccess: () => toast(`${tenant.legalName} reactivated`), onError: fail });

  return (
    <RowActions
      label={tenant.legalName}
      actions={[
        { key: 'resend', label: 'Resend activation link', icon: MailPlus, onSelect: onResend, hidden: tenant.status !== 'PENDING_ACTIVATION' || !can(PERMS.tenantOnboard) },
        { key: 'reactivate', label: 'Reactivate', icon: PlayCircle, onSelect: onReactivate, hidden: tenant.status !== 'SUSPENDED' || !canManage },
        { key: 'suspend', label: 'Suspend', icon: PauseCircle, danger: true, onSelect: onSuspend, hidden: tenant.status !== 'ACTIVE' || !canManage },
      ]}
    />
  );
}
