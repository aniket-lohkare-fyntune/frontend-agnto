import { KeyRound, LockOpen, Mail, UserRoundCheck, UserRoundX } from 'lucide-react';
import { useState } from 'react';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { RowActions } from '../../ui/RowActions';
import { useToast } from '../../ui/Toast';
import { useDeactivateUser, useReactivateUser, useResendInvite, useUnlockUser, type User } from './api';
import { EditAccessForm } from './EditAccessForm';

/** A team row's quick actions, with the same rules as the user sheet: nobody manages or re-roles themselves. */
export function UserRowActions({ user }: { user: User }) {
  const { can, me } = useAuth();
  const toast = useToast();
  const deactivate = useDeactivateUser();
  const reactivate = useReactivateUser();
  const unlock = useUnlockUser();
  const resend = useResendInvite();
  const [dialog, setDialog] = useState<'access' | 'deactivate'>();
  const isMe = me?.user.id === user.id;
  const canManage = can(PERMS.userManage) && !isMe;
  const canAssign = can(PERMS.accessAssign) && !isMe;

  const run = (m: typeof deactivate, done: string) =>
    m.mutate(user.id, {
      onSuccess: () => {
        toast(done);
        setDialog(undefined);
      },
      onError: (e) => toast(problemMessage(e), 'error'),
    });

  return (
    <>
      <RowActions
        label={user.fullName}
        actions={[
          { key: 'access', label: 'Change access', icon: KeyRound, onSelect: () => setDialog('access'), hidden: !canAssign },
          { key: 'resend', label: 'Resend invite', icon: Mail, onSelect: () => run(resend, `Invite emailed to ${user.email}`), hidden: !canManage || user.status !== 'INVITED' || !user.email },
          { key: 'unlock', label: 'Unlock account', icon: LockOpen, onSelect: () => run(unlock, 'Account unlocked'), hidden: !canManage || !user.locked },
          { key: 'reactivate', label: 'Reactivate', icon: UserRoundCheck, onSelect: () => run(reactivate, `${user.fullName} reactivated`), hidden: !canManage || user.status !== 'DISABLED' },
          { key: 'deactivate', label: 'Deactivate', icon: UserRoundX, danger: true, onSelect: () => setDialog('deactivate'), hidden: !canManage || user.status === 'DISABLED' },
        ]}
      />
      {dialog === 'access' && <EditAccessForm user={user} onClose={() => setDialog(undefined)} onSaved={() => setDialog(undefined)} />}
      <ConfirmDialog
        open={dialog === 'deactivate'}
        title={`Deactivate ${user.fullName}?`}
        onClose={() => setDialog(undefined)}
        actions={
          <>
            <Button variant="secondary" size="lg" onClick={() => setDialog(undefined)}>
              Cancel
            </Button>
            <Button variant="danger" size="lg" loading={deactivate.isPending} onClick={() => run(deactivate, `${user.fullName} deactivated`)}>
              Deactivate
            </Button>
          </>
        }
      >
        They can’t sign in until someone reactivates them.
      </ConfirmDialog>
    </>
  );
}
