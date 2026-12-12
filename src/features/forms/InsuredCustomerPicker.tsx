import { useEffect, useRef, useState } from 'react';
import { useFormContext, useWatch, type Path } from 'react-hook-form';
import { api, problemMessage } from '../../lib/api';
import { GENDER } from '../../lib/enums';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import type { OptionValue } from '../../ui/OptionSelect';
import type { PartyDetail } from '../leads/types';
import { CustomerPicker } from '../customers/CustomerControls';
import { useRegistry } from './context';
import type { FormSection, FormValues, FieldValue } from './types';
import { compareValue, SELF_RELATION } from './values';

/** Identity selection is explicit; an unchanged existing item cannot be silently reassigned. */
export function InsuredCustomerPicker({ section, index }: { section: FormSection; index: number }) {
  const { proposerPartyId } = useRegistry();
  const { control, setValue, setError: setFormError, clearErrors } = useFormContext<FormValues>();
  const base = `${section.code}.items.${index}`;
  const storedId = useWatch({ control, name: `${base}.id` as Path<FormValues> });
  // A Self member is the proposer (filled and locked from the Proposer section), so there is no one to pick.
  const relation = useWatch({ control, name: `${base}.values.member_relation` as Path<FormValues> });
  const [picked, setPicked] = useState<OptionValue | null>(null);
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const revision = useRef(0);
  useEffect(() => () => { revision.current++; }, []);
  if (compareValue(relation) === SELF_RELATION && !loading) return null;
  if (storedId && !loading) return error ? <Alert>{error}<Button variant="secondary" onClick={() => { clearErrors(`${base}.partyId` as Path<FormValues>); setError(undefined); }}>Keep saved member</Button></Alert> : null;
  const select = async (value: OptionValue | null) => {
    const currentRevision = ++revision.current;
    setError(undefined);
    setPicked(value);
    if (!value?.id) {
      setLoading(false); clearErrors(`${base}.partyId` as Path<FormValues>);
      setValue(`${base}.partyId` as Path<FormValues>, undefined as never, { shouldDirty: true });
      for (const key of ['member_first_name','member_middle_name','member_last_name','member_dob','member_gender']) if (section.fields.some(f => f.key === key)) setValue(`${base}.values.${key}` as Path<FormValues>, '' as never, { shouldDirty: true });
      return;
    }
    setLoading(true);
    setFormError(`${base}.partyId` as Path<FormValues>, { message: 'Wait for customer details to load.' });
    try {
      const party = await api<PartyDetail>(`/parties/${value.id}`);
      // Ignore a late response after another customer has been selected.
      if (revision.current !== currentRevision) return;
      setValue(`${base}.partyId` as Path<FormValues>, party.id as never, { shouldDirty: true });
      const identity: Record<string, FieldValue> = { member_first_name: party.firstName ?? '', member_middle_name: party.middleName ?? '', member_last_name: party.lastName ?? '', member_dob: party.dateOfBirth ?? '', member_gender: party.gender ? { id: party.gender, text: GENDER[party.gender] } : null };
      for (const [key, fieldValue] of Object.entries(identity)) if (section.fields.some(f => f.key === key)) setValue(`${base}.values.${key}` as Path<FormValues>, fieldValue as never, { shouldDirty: true });
      if (party.id === proposerPartyId) setValue(`${base}.values.member_relation` as Path<FormValues>, { id: 'SELF', text: 'Self' } as never, { shouldDirty: true });
      setPicked({ id: party.id, text: party.displayName });
      clearErrors(`${base}.partyId` as Path<FormValues>);
    } catch (e) { if (revision.current === currentRevision) setError(problemMessage(e)); }
    finally { if (revision.current === currentRevision) setLoading(false); }
  };
  return <div className="rounded-lg bg-rail p-3"><CustomerPicker id={`member-picker-${index}`} label="Reuse an existing customer" value={picked} onChange={value => { void select(value); }} type="PERSON" familyOf={proposerPartyId} />
    <p className="mt-2 text-xs text-muted">Choose a family member or search customers. Leave this blank to create a new member. Self reuses the proposer.</p>{loading && <p role="status" className="mt-2 text-sm text-muted">Loading customer details…</p>}{error && <Alert>{error}</Alert>}
  </div>;
}
