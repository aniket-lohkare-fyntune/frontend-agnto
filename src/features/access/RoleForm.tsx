import { useState } from 'react';
import { useController, useForm, type Control } from 'react-hook-form';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { Alert } from '../../ui/Alert';
import { Field } from '../../ui/Field';
import { Spinner } from '../../ui/Spinner';
import { TextArea, TextInput } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { FormSheet } from '../../ui/FormSheet';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { accessFailed, getRoleImpact, inheritedClosure, useCreateRole, useGrantablePermissions, usePermissions, useUpdateRole, type DataScope, type Role, type RoleImpact, type RoleInput } from './api';
import { DATA_SCOPES, groupPermissions } from './labels';

interface Values {
  name: string;
  code: string;
  description: string;
  dataScope: DataScope;
  inheritsRoles: string[];
  permissions: string[];
}

/** "Claims executive" → CLAIMS_EXECUTIVE; roles are referenced by code in imports and the API. */
const toCode = (name: string) =>
  name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^[^A-Z]+|_+$/g, '')
    .slice(0, 50);

interface RoleFormProps {
  /** The role being edited; absent when creating. */
  role?: Role;
  /** A role to start a new one from. */
  copyOf?: Role;
  roles: Role[];
  onClose: () => void;
}

/** Only permissions the caller holds can be given. Existing role changes require an impact review. */
export function RoleForm({ role, copyOf, roles, onClose }: RoleFormProps) {
  const toast = useToast();
  const { can } = useAuth();
  const catalogue = usePermissions();
  const grantable = useGrantablePermissions(can(PERMS.roleManage));
  const create = useCreateRole();
  const update = useUpdateRole(role?.id ?? '');
  const save = role ? update : create;
  const [banner, setBanner] = useState<string>();
  const [review, setReview] = useState<{ body: RoleInput; impact: RoleImpact }>();
  const [reviewing, setReviewing] = useState(false);
  const [codeTouched, setCodeTouched] = useState(!!role);
  const start = role ?? copyOf;
  const { control, register, handleSubmit, setError, setValue, watch, formState } = useForm<Values>({
    defaultValues: {
      name: role?.name ?? (copyOf ? `${copyOf.name} (copy)` : ''),
      code: role?.code ?? '',
      description: start?.description ?? '',
      dataScope: start?.dataScope ?? 'SELF',
      inheritsRoles: start?.inheritsRoles ?? [],
      permissions: start?.permissions ?? [],
    },
  });
  const { errors } = formState;
  const included = watch('inheritsRoles');

  // Permissions that come with the included roles, and which role brings each.
  const viaIncluded = new Map<string, string>();
  for (const r of inheritedClosure({ code: role?.code ?? '', inheritsRoles: included }, roles)) for (const p of r.permissions) viaIncluded.set(p, r.name);

  // A role can't include itself, directly or through roles that already include it.
  const includable = roles.filter((r) => !role || (r.code !== role.code && !inheritedClosure(r, roles).some((x) => x.code === role.code)));

  const persist = async (body: RoleInput) => {
    setBanner(undefined);
    try {
      await save.mutateAsync(body);
      toast(role ? `${body.name} saved` : `${body.name} created`);
      onClose();
    } catch (e) {
      setReview(undefined);
      setBanner(accessFailed(e, setError));
    }
  };

  const submit = handleSubmit(async (v) => {
    if (reviewing || save.isPending || review) return;
    setBanner(undefined);
    const body = {
      code: v.code.trim(),
      name: v.name.trim(),
      description: v.description.trim() || undefined,
      dataScope: v.dataScope,
      inheritsRoles: v.inheritsRoles,
      // Anything an included role already gives is implied; don't store it twice.
      permissions: v.permissions.filter((p) => !viaIncluded.has(p)),
    };
    if (!role) return persist(body);
    setReviewing(true);
    try {
      setReview({ body, impact: await getRoleImpact(role.id) });
    } catch (e) {
      setBanner(accessFailed(e, setError));
    } finally {
      setReviewing(false);
    }
  });

  return (
    <>
      <FormSheet
        title={role ? `Edit ${role.name}` : 'New role'}
        submitLabel={role ? 'Save role' : 'Create role'}
        onClose={onClose}
        onSubmit={submit}
        submitting={save.isPending || reviewing}
        submitDisabled={!!review}
        banner={banner}
      >
        <Field label="Name" htmlFor="name" required error={errors.name?.message} hint="What your team calls it, e.g. Claims executive">
          <TextInput
            id="name"
            autoCapitalize="words"
            invalid={!!errors.name}
            {...register('name', {
              required: 'Enter a name',
              maxLength: { value: 100, message: 'Keep it under 100 characters' },
              onChange: (e) => !codeTouched && setValue('code', toCode(e.target.value)),
            })}
          />
        </Field>
        <Field
          label="Code"
          htmlFor="code"
          required
          error={errors.code?.message}
          hint={role ? 'Can’t be changed once the role exists' : 'Used in the user import file. Letters, digits and underscores.'}
        >
          <TextInput
            id="code"
            autoCapitalize="characters"
            // Read-only rather than disabled: the form drops disabled fields from what it submits.
            readOnly={!!role}
            className={role ? 'bg-rail text-muted' : ''}
            invalid={!!errors.code}
            {...register('code', {
              required: 'Enter a code',
              maxLength: { value: 50, message: 'Keep it under 50 characters' },
              pattern: { value: /^[A-Za-z][A-Za-z0-9_]*$/, message: 'Start with a letter; use only letters, digits and underscores' },
              onChange: () => setCodeTouched(true),
            })}
          />
        </Field>
        <Field label="Description" htmlFor="description" error={errors.description?.message} hint="Optional. Shown when someone picks roles for a person.">
          <TextArea id="description" rows={2} {...register('description', { maxLength: { value: 255, message: 'Keep it under 255 characters' } })} />
        </Field>

        <ScopePicker control={control} />

        {includable.length > 0 && <IncludesPicker control={control} roles={includable} />}

        <fieldset>
          <legend className="text-sm font-medium">What they can do</legend>
          {catalogue.isLoading || grantable.isLoading ? (
            <Spinner className="mt-2 size-5" />
          ) : catalogue.error ? (
            <Alert>{problemMessage(catalogue.error)}</Alert>
          ) : (
            <PermissionPicker
              control={control}
              groups={groupPermissions(catalogue.data ?? [])}
              grantable={new Set((grantable.data ?? []).map((p) => p.code))}
              viaIncluded={viaIncluded}
            />
          )}
        </fieldset>
      </FormSheet>
      <ConfirmDialog
        open={!!review}
        title={`Save changes to ${role?.name}?`}
        onClose={() => { if (!save.isPending) setReview(undefined); }}
        actions={<>
          <Button variant="secondary" data-autofocus disabled={save.isPending} onClick={() => setReview(undefined)}>Keep editing</Button>
          <Button variant="danger" loading={save.isPending} onClick={() => { if (review) void persist(review.body); }}>Save changes</Button>
        </>}
      >
        {review && <>
          <p>This changes access for {review.impact.affectedUsers} {review.impact.affectedUsers === 1 ? 'user' : 'users'}, including inherited access. Changes take effect immediately.</p>
          {review.impact.inheritingRoles.length > 0 && <p className="mt-2">Also affects: {review.impact.inheritingRoles.map((code) => roles.find((r) => r.code === code)?.name ?? code).join(', ')}.</p>}
          {role?.system && <p className="mt-2">Your changes will be kept when built-in defaults are updated.</p>}
        </>}
      </ConfirmDialog>
    </>
  );
}

function ScopePicker({ control }: { control: Control<Values> }) {
  const { field } = useController({ control, name: 'dataScope' });
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">
        Whose records they see <span className="text-danger">*</span>
      </legend>
      <div className="flex flex-col gap-2">
        {DATA_SCOPES.map((s) => (
          <label key={s.value} className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3 has-checked:border-brand has-checked:bg-brand-soft/50">
            <input type="radio" name="dataScope" className="mt-0.5 size-5 shrink-0 accent-(--brand)" checked={field.value === s.value} onChange={() => field.onChange(s.value)} />
            <span className="min-w-0">
              <span className="block font-medium">{s.label}</span>
              <span className="block text-sm text-muted">{s.hint}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="mt-1.5 text-[13px] text-muted">You can’t give wider visibility than you have yourself.</p>
    </fieldset>
  );
}

function IncludesPicker({ control, roles }: { control: Control<Values>; roles: Role[] }) {
  const { field } = useController({ control, name: 'inheritsRoles' });
  const value = field.value;
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">Includes everything from</legend>
      <div className="flex flex-wrap gap-2">
        {roles.map((r) => {
          const on = value.includes(r.code);
          return (
            <button
              key={r.code}
              type="button"
              aria-pressed={on}
              onClick={() => field.onChange(on ? value.filter((c) => c !== r.code) : [...value, r.code])}
              className={`h-10 rounded-full border px-4 text-sm font-medium transition-colors ${on ? 'border-brand bg-brand text-brand-ink' : 'border-line text-ink hover:bg-rail'}`}
            >
              {r.name}
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-[13px] text-muted">Optional. The role gets those roles’ permissions, and keeps up when they change.</p>
    </fieldset>
  );
}

interface PermissionPickerProps {
  control: Control<Values>;
  groups: ReturnType<typeof groupPermissions>;
  grantable: Set<string>;
  viaIncluded: Map<string, string>;
}

function PermissionPicker({ control, groups, grantable, viaIncluded }: PermissionPickerProps) {
  const { field } = useController({ control, name: 'permissions' });
  const value = new Set(field.value);
  const set = (codes: string[], on: boolean) => {
    const next = new Set(value);
    codes.forEach((c) => (on ? next.add(c) : next.delete(c)));
    field.onChange([...next]);
  };

  return (
    <div className="mt-2 flex flex-col gap-5">
      {groups.map((g) => {
        // Only the boxes the caller can actually tick count for "Select all".
        const free = g.items.filter((p) => grantable.has(p.code) && !viaIncluded.has(p.code)).map((p) => p.code);
        const allOn = free.length > 0 && free.every((c) => value.has(c));
        return (
          <section key={g.module} className="rounded-lg border border-line">
            <div className="flex items-center justify-between gap-3 border-b border-line px-3 py-2">
              <h3 className="font-semibold">{g.label}</h3>
              {free.length > 1 && (
                <button type="button" className="text-sm font-medium text-brand hover:underline" onClick={() => set(free, !allOn)}>
                  {allOn ? 'Clear' : 'Select all'}
                </button>
              )}
            </div>
            <ul className="divide-y divide-line">
              {g.items.map((p) => {
                const via = viaIncluded.get(p.code);
                const held = grantable.has(p.code);
                const disabled = !!via || !held;
                return (
                  <li key={p.code}>
                    <label className={`flex items-start gap-3 px-3 py-2.5 ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
                      <input
                        type="checkbox"
                        className="mt-0.5 size-5 shrink-0 accent-(--brand)"
                        checked={!!via || value.has(p.code)}
                        disabled={disabled}
                        onChange={(e) => set([p.code], e.target.checked)}
                      />
                      <span className={`min-w-0 ${disabled && !via ? 'text-muted' : ''}`}>
                        <span className="block text-[15px]">{p.description}</span>
                        {via ? (
                          <span className="block text-[13px] text-muted">Included from {via}</span>
                        ) : (
                          !held && <span className="block text-[13px] text-muted">You don’t have this yourself, so you can’t give it</span>
                        )}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
