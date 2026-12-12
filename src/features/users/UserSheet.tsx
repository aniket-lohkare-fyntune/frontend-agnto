import { useState } from 'react';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { USER_STATUS } from '../../lib/enums';
import { dateTime } from '../../lib/format';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { useToast } from '../../ui/Toast';
import { useRoleNames } from '../access/api';
import { useDeactivateUser, useReactivateUser, useResendInvite, useUnlockUser, type User } from './api';
import { EditAccessForm } from './EditAccessForm';

export function UserSheet({ user, onClose }: { user: User; onClose: () => void }) {
  const { can, me } = useAuth();
  const toast = useToast();
  const deactivate = useDeactivateUser();
  const reactivate = useReactivateUser();
  const unlock = useUnlockUser();
  const resend = useResendInvite();
  const roleNames = useRoleNames();
  const isMe = me?.user.id === user.id;
  const canManage = can(PERMS.userManage) && !isMe;
  // Nobody changes their own roles; the server refuses it too.
  const canAssign = can(PERMS.accessAssign) && !isMe;
  const [editingAccess, setEditingAccess] = useState(false);

  const run = (m: typeof deactivate, done: string) =>
    m.mutate(user.id, {
      onSuccess: () => {
        toast(done);
        onClose();
      },
      onError: (e) => toast(problemMessage(e), 'error'),
    });

  return (
    <Sheet
      open
      onClose={onClose}
      title={user.fullName}
      footer={
        (canManage || canAssign) && (
          <div className="flex flex-wrap gap-3">
            {canAssign && (
              <Button variant="secondary" size="lg" onClick={() => setEditingAccess(true)}>
                Change access
              </Button>
            )}
            {canManage && user.status === 'INVITED' && user.email && (
              <Button variant="secondary" size="lg" loading={resend.isPending} onClick={() => run(resend, `Invite emailed to ${user.email}`)}>
                Resend invite
              </Button>
            )}
            {canManage && user.locked && (
              <Button variant="secondary" size="lg" loading={unlock.isPending} onClick={() => run(unlock, 'Account unlocked')}>
                Unlock account
              </Button>
            )}
            {canManage && (user.status === 'DISABLED' ? (
              <Button size="lg" loading={reactivate.isPending} onClick={() => run(reactivate, `${user.fullName} reactivated`)}>
                Reactivate
              </Button>
            ) : (
              <Button variant="danger" size="lg" loading={deactivate.isPending} onClick={() => run(deactivate, `${user.fullName} deactivated`)}>
                Deactivate
              </Button>
            ))}
          </div>
        )
      }
    >
      <div className="flex items-center gap-4">
        <Avatar name={user.fullName} size="lg" />
        <div>
          <p className="text-lg font-semibold">{user.fullName}</p>
          <div className="mt-1 flex gap-2">
            <Badge tone={user.status === 'ACTIVE' ? 'success' : user.status === 'INVITED' ? 'brand' : 'neutral'}>{USER_STATUS[user.status]}</Badge>
            {user.locked && <Badge tone="danger">Locked</Badge>}
          </div>
        </div>
      </div>
      <dl className="mt-6 grid grid-cols-2 gap-4">
        {[
          ['Mobile', user.mobile],
          ['Email', user.email],
          ['Employee code', user.employeeCode],
          ['Roles', roleNames(user.roles)],
          ['Last signed in', user.lastLoginAt ? dateTime(user.lastLoginAt) : 'Never'],
          ['Added', dateTime(user.createdAt)],
        ].map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-[13px] text-muted">{k}</dt>
            <dd className="truncate font-medium">{v || '—'}</dd>
          </div>
        ))}
      </dl>
      {editingAccess && <EditAccessForm user={user} onClose={() => setEditingAccess(false)} onSaved={onClose} />}
    </Sheet>
  );
}
