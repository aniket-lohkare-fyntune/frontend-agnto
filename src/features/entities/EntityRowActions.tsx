import { Pencil, Power, PowerOff } from 'lucide-react';
import { useState } from 'react';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { RowActions } from '../../ui/RowActions';
import { useToast } from '../../ui/Toast';
import { useActivateEntity, useDeactivateEntity, type BusinessEntity } from './api';

/** An entity row's quick actions: rename (opens the sheet in rename mode) and switching it on or off. */
export function EntityRowActions({ entity, onRename }: { entity: BusinessEntity; onRename: () => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const deactivate = useDeactivateEntity();
  const activate = useActivateEntity();
  const [confirming, setConfirming] = useState(false);
  const canManage = can(PERMS.entityManage);
  const active = entity.status === 'ACTIVE';

  const toggle = () =>
    (active ? deactivate : activate).mutate(entity.id, {
      onSuccess: (e) => toast(e.status === 'ACTIVE' ? `${e.name} activated` : `${e.name} deactivated`),
      onError: (e) => toast(problemMessage(e), 'error'),
      onSettled: () => setConfirming(false),
    });

  return (
    <>
      <RowActions
        label={entity.name}
        actions={[
          { key: 'rename', label: 'Rename', icon: Pencil, onSelect: onRename, hidden: !canManage },
          { key: 'activate', label: 'Activate', icon: Power, onSelect: toggle, hidden: !canManage || active },
          { key: 'deactivate', label: 'Deactivate', icon: PowerOff, danger: true, onSelect: () => setConfirming(true), hidden: !canManage || !active },
        ]}
      />
      <ConfirmDialog
        open={confirming}
        title={`Deactivate ${entity.name}?`}
        onClose={() => setConfirming(false)}
        actions={
          <>
            <Button variant="secondary" size="lg" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button variant="danger" size="lg" loading={deactivate.isPending} onClick={toggle}>
              Deactivate
            </Button>
          </>
        }
      >
        You can activate it again at any time.
      </ConfirmDialog>
    </>
  );
}
