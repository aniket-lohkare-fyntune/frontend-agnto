import { Check } from 'lucide-react';
import { useState } from 'react';
import { problemMessage } from '../../lib/api';
import { useMe } from '../../lib/auth';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { Spinner } from '../../ui/Spinner';
import { useToast } from '../../ui/Toast';
import { accessMessage, inheritedClosure, isProtectedRole, useDeleteRole, usePermissions, type Role } from './api';
import { DATA_SCOPES, groupPermissions } from './labels';

interface RoleSheetProps {
  role: Role;
  roles: Role[];
  canEdit: boolean;
  onClose: () => void;
  onEdit: () => void;
  onCopy: () => void;
}

/** Whether a role can be edited here: protected roles never, built-ins only by a tenant admin. */
export function useRoleEditable(canEdit: boolean) {
  const me = useMe();
  return (role: Role) => canEdit && !isProtectedRole(role) && (!role.system || !!me.user.roles?.includes('TENANT_ADMIN'));
}

/** One role: whose records it sees and everything it allows, including what it gets from the roles it includes. */
export function RoleSheet({ role, roles, canEdit, onClose, onEdit, onCopy }: RoleSheetProps) {
  const toast = useToast();
  const protectedRole = isProtectedRole(role);
  const editable = useRoleEditable(canEdit)(role);
  const catalogue = usePermissions();
  const remove = useDeleteRole();
  const [confirming, setConfirming] = useState(false);
  const scope = DATA_SCOPES.find((s) => s.value === role.dataScope);
  const inherited = inheritedClosure(role, roles);
  // Where each permission comes from: the role itself wins over an included role.
  const source = new Map<string, string | null>();
  for (const r of inherited) for (const p of r.permissions) source.set(p, r.name);
  for (const p of role.permissions) source.set(p, null);
  const groups = groupPermissions(catalogue.data ?? [])
    .map((g) => ({ ...g, items: g.items.filter((p) => source.has(p.code)) }))
    .filter((g) => g.items.length);

  const doDelete = () =>
    remove.mutate(role.id, {
      onSuccess: () => {
        toast(`${role.name} deleted`);
        onClose();
      },
      onError: (e) => {
        setConfirming(false);
        toast(accessMessage(e), 'error');
      },
    });

  const footer = !canEdit ? undefined : confirming ? (
    <div className="flex flex-wrap items-center gap-3">
      <p className="w-full text-sm md:w-auto md:flex-1">Delete {role.name}? Roles still held by someone can’t be deleted.</p>
      <Button variant="secondary" size="lg" onClick={() => setConfirming(false)}>
        Keep it
      </Button>
      <Button variant="danger" size="lg" loading={remove.isPending} onClick={doDelete}>
        Delete role
      </Button>
    </div>
  ) : (
    <div className="flex flex-wrap gap-3">
      {editable && (
        <Button size="lg" onClick={onEdit}>
          Edit role
        </Button>
      )}
      <Button variant="secondary" size="lg" onClick={onCopy}>
        Copy to a new role
      </Button>
      {!role.system && (
        <Button variant="danger" size="lg" className="md:ml-auto" onClick={() => setConfirming(true)}>
          Delete
        </Button>
      )}
    </div>
  );

  return (
    <Sheet open onClose={onClose} title={role.name} footer={footer}>
      <div className="flex flex-wrap items-center gap-2">
        {role.system ? <Badge>{protectedRole ? 'Built-in · protected' : 'Built-in'}</Badge> : <Badge tone="brand">Custom</Badge>}
        <span className="text-[13px] text-muted">{role.code}</span>
      </div>
      {role.description && <p className="mt-3">{role.description}</p>}
      {protectedRole && <p className="mt-2 text-sm text-muted">Administrator access is protected and can’t be changed.</p>}
      {role.system && !protectedRole && <p className="mt-2 text-sm text-muted">Tenant admins can edit this role. Built-in roles can’t be deleted.</p>}

      <h3 className="mt-6 text-[13px] font-medium text-muted">Whose records they see</h3>
      <p className="mt-1 font-medium">{scope?.label ?? role.dataScope}</p>
      <p className="text-sm text-muted">{scope?.hint}</p>

      {inherited.length > 0 && (
        <>
          <h3 className="mt-6 text-[13px] font-medium text-muted">Includes</h3>
          <p className="mt-1">{inherited.map((r) => r.name).join(', ')}</p>
        </>
      )}

      <h3 className="mt-6 text-[13px] font-medium text-muted">What they can do</h3>
      {catalogue.isLoading ? (
        <Spinner className="mt-2 size-5" />
      ) : catalogue.error ? (
        <Alert>{problemMessage(catalogue.error)}</Alert>
      ) : !groups.length ? (
        <p className="mt-1 text-muted">Nothing yet. This role only signs people in.</p>
      ) : (
        <div className="mt-2 flex flex-col gap-4">
          {groups.map((g) => (
            <section key={g.module}>
              <h4 className="font-semibold">{g.label}</h4>
              <ul className="mt-1 flex flex-col gap-1.5">
                {g.items.map((p) => (
                  <li key={p.code} className="flex items-start gap-2 text-sm">
                    <Check className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
                    <span>
                      {p.description}
                      {source.get(p.code) && <span className="text-muted"> · via {source.get(p.code)}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Sheet>
  );
}
