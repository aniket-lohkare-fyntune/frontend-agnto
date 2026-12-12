import { Pencil, Plus } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { ENTITY_TYPE, INSURER_CATEGORY, PRINCIPAL_TYPE } from '../../lib/enums';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Sheet } from '../../ui/Sheet';
import { TextInput } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import type { Insurer } from '../platform/api';
import { useActivateEntity, useAddAppointment, useDeactivateEntity, useRenameEntity, useSetAppointmentStatus, useChangeAppointmentCode, type Appointment, type BusinessEntity } from './api';
import { activeAppointments, appointmentLine, appointmentCodeLabel, useAppointmentNames } from './appointment';
import { AppointmentSlots, categories, filledSlots, slotsValid, type Slots } from './AppointmentSlots';

/** One entity: its appointment, name, status and, for an agency or insurer POS, the insurers appointing it. */
export function EntitySheet({ entity, startRenaming = false, onClose }: { entity: BusinessEntity; startRenaming?: boolean; onClose: () => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const names = useAppointmentNames();
  const rename = useRenameEntity();
  const deactivate = useDeactivateEntity();
  const activate = useActivateEntity();
  const [current, setCurrent] = useState(entity);
  useEffect(() => setCurrent(entity), [entity]);
  const canManage = can(PERMS.entityManage);
  const [renaming, setRenaming] = useState(startRenaming && canManage);
  const [name, setName] = useState(entity.name);
  const sold = (current.insurerIds ?? []).map((id) => names.insurers.get(id)).filter((i) => !!i);

  const onError = (e: unknown) => toast(problemMessage(e), 'error');

  const saveName = () => {
    if (!name.trim()) return;
    rename.mutate(
      { id: current.id, name: name.trim() },
      {
        onSuccess: (e) => {
          setCurrent(e);
          setRenaming(false);
          toast('Name saved');
        },
        onError,
      },
    );
  };

  const toggle = () =>
    (current.status === 'ACTIVE' ? deactivate : activate).mutate(current.id, {
      onSuccess: (e) => {
        setCurrent(e);
        toast(e.status === 'ACTIVE' ? `${e.name} activated` : `${e.name} deactivated`);
      },
      onError,
    });

  return (
    <Sheet
      open
      onClose={onClose}
      title={current.name}
      footer={
        canManage &&
        (current.status === 'ACTIVE' ? (
          <Button variant="danger" size="lg" loading={deactivate.isPending} onClick={toggle}>
            Deactivate
          </Button>
        ) : (
          <Button size="lg" loading={activate.isPending} onClick={toggle}>
            Activate again
          </Button>
        ))
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="brand">{ENTITY_TYPE[current.type]}</Badge>
        <Badge tone={current.status === 'ACTIVE' ? 'success' : 'neutral'}>{current.status === 'ACTIVE' ? 'Active' : 'Inactive'}</Badge>
      </div>
      <p className="mt-3 text-lg">{appointmentLine(current, names)}</p>
      {current.status === 'INACTIVE' && current.principalType === 'INSURER' && (
        <p className="mt-1 text-sm text-muted">Nothing sells through it while it’s inactive. Its appointments keep their own status.</p>
      )}

      {renaming ? (
        <div className="mt-5 flex items-end gap-2">
          <Field label="Name" htmlFor="entityName" className="flex-1">
            <TextInput id="entityName" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} autoFocus />
          </Field>
          <Button size="lg" loading={rename.isPending} onClick={saveName} disabled={!name.trim()}>
            Save
          </Button>
        </div>
      ) : (
        canManage && current.type !== 'AGENCY' && (
          <Button variant="ghost" className="mt-3 -ml-3" onClick={() => setRenaming(true)}>
            <Pencil className="size-4" /> Rename
          </Button>
        )
      )}

      <dl className="mt-6 grid grid-cols-2 gap-4">
        {[
          ['Principal', PRINCIPAL_TYPE[current.principalType]],
          ['Contact', current.contactName],
          ['Licence', current.licenceNumber],
        ]
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="min-w-0">
              <dt className="text-[13px] text-muted">{k}</dt>
              <dd className="truncate font-medium">{v}</dd>
            </div>
          ))}
      </dl>
      {current.principalType !== 'INSURER' && (
        <div className="mt-5">
          <CodeEditor entity={current} canManage={canManage} onChanged={setCurrent} />
        </div>
      )}

      {current.principalType === 'INSURER' && (
        <Appointments entity={current} insurers={names.insurers} canManage={canManage} onChanged={setCurrent} />
      )}

      {sold.length > 0 && (
        <section className="mt-6">
          <h2 className="font-semibold">Insurers it sells</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {sold.map((i) => (
              <li key={i!.id}>
                <Badge>
                  {i!.name} ({INSURER_CATEGORY[i!.category]})
                </Badge>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Sheet>
  );
}

/** The insurers appointing an agency or insurer POS: one live per category, ended ones kept as history. */
function Appointments({
  entity,
  insurers,
  canManage,
  onChanged,
}: {
  entity: BusinessEntity;
  insurers: Map<string, Insurer>;
  canManage: boolean;
  onChanged: (e: BusinessEntity) => void;
}) {
  const toast = useToast();
  const setStatus = useSetAppointmentStatus();
  const add = useAddAppointment();
  const all = entity.appointments ?? [];
  const live = new Set(activeAppointments(entity).map((a) => a.insurerCategory));
  const free = categories().filter((c) => !live.has(c));
  const canAdd = canManage && entity.status === 'ACTIVE' && free.length > 0;
  const [adding, setAdding] = useState(false);
  const [slots, setSlots] = useState<Slots>({});
  const [error, setError] = useState<string>();
  const order = (a: Appointment) => (a.status === 'ACTIVE' ? 0 : 1) * 10 + categories().indexOf(a.insurerCategory);
  const rows = [...all].sort((a, b) => order(a) - order(b));
  const insurerName = (id: string) => insurers.get(id)?.name ?? 'An insurer';

  const toggle = (a: Appointment) =>
    setStatus.mutate(
      { entityId: entity.id, appointmentId: a.id, active: a.status !== 'ACTIVE' },
      {
        onSuccess: (e) => {
          onChanged(e);
          toast(a.status === 'ACTIVE' ? `${insurerName(a.insuranceCompanyId)} appointment ended` : `${insurerName(a.insuranceCompanyId)} appointment restored`);
        },
        onError: (e) => toast(problemMessage(e), 'error'),
      },
    );

  // Adds the chosen insurers one after another; each answer is the entity as it now stands.
  const save = async () => {
    const chosen = filledSlots(slots);
    if (!chosen.length) return setError('Choose an insurer');
    if (!slotsValid(slots)) return;
    setError(undefined);
    try {
      let latest = entity;
      for (const a of chosen) latest = await add.mutateAsync({ entityId: entity.id, ...a });
      onChanged(latest);
      setSlots({});
      setAdding(false);
      toast(chosen.length === 1 ? 'Insurer added' : `${chosen.length} insurers added`);
    } catch (e) {
      setError(problemMessage(e));
    }
  };

  return (
    <section className="mt-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">Appointing insurers</h2>
        {canAdd && !adding && (
          <Button variant="ghost" className="-mr-3" onClick={() => setAdding(true)}>
            <Plus className="size-4" /> Add insurer
          </Button>
        )}
      </div>
      {live.size === 0 && <p className="mt-1 text-sm text-warn">No live appointments, so it can’t sell any insurer right now.</p>}

      {rows.length > 0 && (
        <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
          {rows.map((a) => (
            <li key={a.id} className="px-3 py-3">
              <div className="flex items-center gap-3">
                <span className="min-w-0 flex-1">
                  <span className={`block truncate font-medium ${a.status === 'ACTIVE' ? '' : 'text-muted'}`}>{insurerName(a.insuranceCompanyId)}</span>
                  <span className="block truncate text-sm text-muted">
                    {INSURER_CATEGORY[a.insurerCategory]}
                  </span>
                </span>
                {a.status !== 'ACTIVE' && <Badge>Ended</Badge>}
                {canManage && (a.status === 'ACTIVE' || !live.has(a.insurerCategory)) && (
                  <Button variant="ghost" size="md" loading={setStatus.isPending && setStatus.variables?.appointmentId === a.id} onClick={() => toggle(a)}>
                    {a.status === 'ACTIVE' ? 'End' : 'Restore'}
                  </Button>
                )}
              </div>
              <CodeEditor entity={entity} appointment={a} canManage={canManage} onChanged={onChanged} />
            </li>
          ))}
        </ul>
      )}

      {adding && (
        <div className="mt-3 flex flex-col gap-3 rounded-xl bg-rail p-3">
          <p className="text-sm text-muted">Categories with a live appointment aren’t listed. End that appointment first to switch insurer.</p>
          <AppointmentSlots codeLabel={appointmentCodeLabel(entity.type)} insurers={[...insurers.values()].filter((i) => i.status === 'ACTIVE')} value={slots} onChange={setSlots} categories={free} error={error} />
          <div className="flex gap-2">
            <Button size="lg" loading={add.isPending} onClick={save}>
              Add
            </Button>
            <Button
              variant="secondary"
              size="lg"
              onClick={() => {
                setAdding(false);
                setSlots({});
                setError(undefined);
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

/** The same edit interaction for insurer, POS and partner codes. */
function CodeEditor({ entity, appointment, canManage, onChanged }: {
  entity: BusinessEntity; appointment?: Appointment; canManage: boolean; onChanged: (e: BusinessEntity) => void;
}) {
  const id = useId();
  const change = useChangeAppointmentCode();
  const toast = useToast();
  const currentCode = appointment ? appointment.appointmentCode : entity.appointmentCode;
  const label = appointmentCodeLabel(entity.type);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(currentCode ?? '');
  const [error, setError] = useState<string>();
  const save = async () => {
    const code = value.trim();
    if (code && (code.length > 50 || !/^[A-Za-z0-9][A-Za-z0-9_/-]*$/.test(code))) {
      setError('At most 50 characters; letters, digits, -, _ and / only');
      return;
    }
    setError(undefined);
    try {
      const updated = await change.mutateAsync({ entityId: entity.id, appointmentId: appointment?.id, appointmentCode: code || null });
      onChanged(updated);
      setEditing(false);
      toast(code ? `${label} saved` : 'Code marked as pending');
    } catch (e) {
      setError(problemMessage(e));
    }
  };
  if (!editing) return (
    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
      <p className="break-all text-sm text-muted">{label}: <span className="font-medium text-ink">{currentCode || 'Code pending'}</span></p>
      {canManage && <Button variant="ghost" size="md" aria-label={`Edit ${label.toLowerCase()}${appointment ? ` for ${appointment.insurerCategory.toLowerCase()}` : ''}`} onClick={() => {
        setValue(currentCode ?? ''); setError(undefined); setEditing(true);
      }}><Pencil className="size-3.5" /> Edit code</Button>}
    </div>
  );
  return (
    <form className="mt-3 flex flex-col gap-3" noValidate onSubmit={(event) => { event.preventDefault(); if (!change.isPending) void save(); }}>
      <Field label={label} htmlFor={id} error={error} hint="Leave blank to mark the code as pending.">
        <TextInput id={id} value={value} maxLength={50} autoFocus autoCapitalize="characters" spellCheck={false}
          invalid={!!error} disabled={change.isPending} aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => setValue(event.target.value)} />
      </Field>
      {error && <span id={`${id}-error`} className="sr-only">{error}</span>}
      <div className="flex gap-2">
        <Button type="submit" loading={change.isPending}>Save code</Button>
        <Button variant="secondary" disabled={change.isPending} onClick={() => setEditing(false)}>Cancel</Button>
      </div>
    </form>
  );
}
