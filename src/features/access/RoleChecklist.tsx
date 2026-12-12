import { useController, type Control, type FieldValues, type Path } from 'react-hook-form';
import { problemMessage } from '../../lib/api';
import { Spinner } from '../../ui/Spinner';
import { useAssignableRoles } from './api';
import { scopeLabel } from './labels';

interface RoleChecklistProps<T extends FieldValues> {
  control: Control<T>;
  name: Path<T>;
  /** Roles the person already has but the caller can't assign; shown so the caller sees why saving fails. */
  held?: string[];
}

/** Pick one or more roles from those the caller may assign. */
export function RoleChecklist<T extends FieldValues>({ control, name, held = [] }: RoleChecklistProps<T>) {
  const roles = useAssignableRoles();
  const { field, fieldState } = useController({ control, name, rules: { validate: (v: string[]) => v.length > 0 || 'Pick at least one role' } });
  const value: string[] = field.value ?? [];
  const toggle = (code: string) => field.onChange(value.includes(code) ? value.filter((c) => c !== code) : [...value, code]);
  const outside = held.filter((c) => roles.data && !roles.data.some((r) => r.code === c));

  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">
        Roles <span className="text-danger">*</span>
      </legend>
      {roles.isLoading ? (
        <Spinner className="size-5" />
      ) : roles.error ? (
        <p className="text-sm text-danger">{problemMessage(roles.error)}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {(roles.data ?? []).map((r) => (
            <li key={r.id}>
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3 has-checked:border-brand has-checked:bg-brand-soft/50">
                <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-(--brand)" checked={value.includes(r.code)} onChange={() => toggle(r.code)} />
                <span className="min-w-0">
                  <span className="block font-medium">{r.name}</span>
                  <span className="block text-sm text-muted">
                    Sees: {scopeLabel(r.dataScope)}
                    {r.description && ` · ${r.description}`}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {outside.length > 0 && (
        <p className="mt-2 text-[13px] text-muted">They also hold {outside.join(', ')}, which is beyond your own access; only someone with wider access can change their roles.</p>
      )}
      {fieldState.error && <p className="mt-1.5 text-[13px] text-danger">{fieldState.error.message}</p>}
    </fieldset>
  );
}
