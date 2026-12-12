import { Copy, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { EmptyState } from '../../ui/EmptyState';
import { RowActions } from '../../ui/RowActions';
import { PageSpinner } from '../../ui/Spinner';
import { useToast } from '../../ui/Toast';
import { SetupSection } from '../setup/SetupLayout';
import { accessMessage, inheritedClosure, useDeleteRole, useRoles, type Role } from './api';
import { scopeLabel } from './labels';
import { RoleForm } from './RoleForm';
import { RoleSheet, useRoleEditable } from './RoleSheet';

/** Whether the signed-in user may manage roles here; built-ins have additional restrictions. */
export function useCanEditRoles() {
  const { can, hasCapability } = useAuth();
  return can(PERMS.roleManage) && hasCapability('CUSTOM_ROLES');
}

/** The tenant's roles: what each lets people do, and whose records they see. */
export function RolesPage() {
  const roles = useRoles();
  const canEdit = useCanEditRoles();
  const [open, setOpen] = useState<Role | null>(null);
  // A new role, optionally starting from a copy of an existing one.
  const [creating, setCreating] = useState<{ from?: Role } | null>(null);
  const [editing, setEditing] = useState<Role | null>(null);
  const [deleting, setDeleting] = useState<Role | null>(null);
  const editable = useRoleEditable(canEdit);
  const remove = useDeleteRole();
  const toast = useToast();
  const doDelete = (r: Role) =>
    remove.mutate(r.id, {
      onSuccess: () => toast(`${r.name} deleted`),
      onError: (e) => toast(accessMessage(e), 'error'),
      onSettled: () => setDeleting(null),
    });
  const all = roles.data ?? [];
  // System roles first, in the order the server returns them, then custom roles by name.
  const sorted = [...all].sort((a, b) => Number(b.system) - Number(a.system) || (a.system ? 0 : a.name.localeCompare(b.name)));

  return (
    <SetupSection
      title="Roles & access"
      description={
        canEdit
          ? 'A role decides what someone can do and whose records they see. Tenant admins can edit built-in team roles; administrator roles stay protected.'
          : 'A role decides what someone can do and whose records they see.'
      }
      action={
        canEdit && (
          <Button onClick={() => setCreating({})}>
            <Plus className="size-4" /> New role
          </Button>
        )
      }
    >
      {roles.isLoading ? (
        <PageSpinner />
      ) : roles.error ? (
        <Alert>{problemMessage(roles.error)}</Alert>
      ) : !all.length ? (
        <EmptyState icon={ShieldCheck} title="No roles yet">
          Roles appear here once your organisation is set up.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line">
          {sorted.map((r) => {
            const inherited = inheritedClosure(r, all);
            const count = new Set([...r.permissions, ...inherited.flatMap((i) => i.permissions)]).size;
            return (
              <li key={r.id} className="flex items-center gap-1 hover:bg-rail/60">
                <button type="button" onClick={() => setOpen(r)} className="flex min-w-0 flex-1 items-center gap-3 py-3 text-left md:px-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{r.name}</span>
                    <span className="block text-sm text-muted">
                      Sees {scopeLabel(r.dataScope).toLowerCase()} · {count} {count === 1 ? 'permission' : 'permissions'}
                      {r.inheritsRoles.length > 0 && ` · includes ${r.inheritsRoles.map((c) => all.find((x) => x.code === c)?.name ?? c).join(', ')}`}
                    </span>
                  </span>
                  {r.system && <Badge>Built-in</Badge>}
                </button>
                <RowActions
                  label={r.name}
                  actions={[
                    { key: 'edit', label: 'Edit role', icon: Pencil, onSelect: () => setEditing(r), hidden: !editable(r) },
                    { key: 'copy', label: 'Copy to a new role', icon: Copy, onSelect: () => setCreating({ from: r }), hidden: !canEdit },
                    { key: 'delete', label: 'Delete', icon: Trash2, danger: true, onSelect: () => setDeleting(r), hidden: !canEdit || r.system },
                  ]}
                />
              </li>
            );
          })}
        </ul>
      )}
      {open && (
        <RoleSheet
          role={open}
          roles={all}
          canEdit={canEdit}
          onClose={() => setOpen(null)}
          onEdit={() => {
            setEditing(open);
            setOpen(null);
          }}
          onCopy={() => {
            setCreating({ from: open });
            setOpen(null);
          }}
        />
      )}
      {creating && <RoleForm copyOf={creating.from} roles={all} onClose={() => setCreating(null)} />}
      {editing && <RoleForm role={editing} roles={all} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.name}?`}
        onClose={() => setDeleting(null)}
        actions={
          <>
            <Button variant="secondary" size="lg" onClick={() => setDeleting(null)}>
              Keep it
            </Button>
            <Button variant="danger" size="lg" loading={remove.isPending} onClick={() => deleting && doDelete(deleting)}>
              Delete role
            </Button>
          </>
        }
      >
        Roles still held by someone can’t be deleted.
      </ConfirmDialog>
    </SetupSection>
  );
}
