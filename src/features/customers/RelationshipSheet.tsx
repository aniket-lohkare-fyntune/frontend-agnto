import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { api, problemMessage } from '../../lib/api';
import type { PartyDetail } from '../leads/types';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { Field } from '../../ui/Field';
import { FormSheet } from '../../ui/FormSheet';
import { SelectField } from '../../ui/SelectField';
import { TextInput } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { RELATIONS, useCustomerMutation } from './api';
import { CustomerPicker } from './CustomerControls';

export function RelationshipSheet({ customer, onClose }: { customer: PartyDetail; onClose: () => void }) {
  const [mode, setMode] = useState<'existing' | 'new'>('existing');
  const [selected, setSelected] = useState<{ id?: string; text?: string } | null>(null);
  const [banner, setBanner] = useState<string>();
  const [discard, setDiscard] = useState(false);
  const form = useForm({ shouldUnregister: true, defaultValues: { relation: customer.type === 'PERSON' ? 'SPOUSE' : 'SPOC', firstName: '', lastName: '', legalName: '', email: '' } });
  const relation = form.watch('relation');
  const otherType = ['SPOC_FOR', 'DIRECTOR_OF', 'EMPLOYER', 'SUBSIDIARY', 'HOLDING_COMPANY'].includes(relation) ? 'ORGANISATION' : 'PERSON';
  useEffect(() => { setSelected(null); }, [otherType]);
  const family = ['PARENT', 'CHILD', 'SPOUSE', 'SIBLING'].includes(relation);
  const options = (customer.type === 'PERSON' ? ['PARENT', 'CHILD', 'SPOUSE', 'SIBLING', 'SPOC_FOR', 'DIRECTOR_OF', 'EMPLOYER'] : ['SPOC', 'DIRECTOR', 'EMPLOYEE', 'SUBSIDIARY', 'HOLDING_COMPANY']).map(value => ({ value, label: RELATIONS[value] }));
  const mutation = useCustomerMutation((body: unknown) => api(`/parties/${customer.id}/relationships`, { method: 'POST', body }));
  const toast = useToast();
  const close = () => { if (mutation.isPending) return; if (form.formState.isDirty || selected) setDiscard(true); else onClose(); };
  const submit = form.handleSubmit(async values => {
    if (mutation.isPending) return;
    setBanner(undefined);
    if (mode === 'existing' && !selected?.id) { setBanner('Choose the customer to link.'); return; }
    try {
      await mutation.mutateAsync({ relation: values.relation, ...(mode === 'existing' ? { partyId: selected?.id } : { party: { type: otherType, ...(otherType === 'PERSON' ? { firstName: values.firstName.trim(), lastName: values.lastName.trim() || undefined } : { legalName: values.legalName.trim() }), email: values.email.trim() || undefined } }) });
      toast('Relationship added'); onClose();
    } catch (error) { setBanner(problemMessage(error)); }
  });
  return <>
    <FormSheet title={`Link customer to ${customer.displayName}`} submitLabel="Add relationship" onClose={close} onSubmit={submit} submitting={mutation.isPending} banner={banner}>
      <p className="text-sm text-muted">Choose what the other customer is to {customer.displayName}. The relationship appears on both profiles.</p>
      <SelectField control={form.control} name="relation" label="The other customer is their" options={options} rules={{ required: 'Choose a relationship' }} />
      <fieldset className="flex flex-wrap gap-4"><legend className="mb-2 text-sm font-medium">Customer</legend>{(['existing', 'new'] as const).map(value => <label key={value} className="flex cursor-pointer items-center gap-2 text-sm"><input type="radio" name="relationship-mode" value={value} checked={mode === value} onChange={() => { setMode(value); setSelected(null); }} />{value === 'existing' ? 'Existing customer' : 'New customer'}</label>)}</fieldset>
      {mode === 'existing' ? <CustomerPicker key={otherType} id="relationship-customer" label="Customer to link" type={otherType} exclude={customer.id} customersOnly value={selected} onChange={setSelected} /> : <>
        {otherType === 'PERSON' ? <><Field label="First name" htmlFor="relative-first" required error={form.formState.errors.firstName?.message}><TextInput id="relative-first" {...form.register('firstName', { required: 'Enter the first name', maxLength: 100 })} /></Field><Field label="Last name" htmlFor="relative-last"><TextInput id="relative-last" {...form.register('lastName', { maxLength: 100 })} /></Field></> : <Field label="Company name" htmlFor="relative-company" required error={form.formState.errors.legalName?.message}><TextInput id="relative-company" {...form.register('legalName', { required: 'Enter the company name', maxLength: 200 })} /></Field>}
        <Field label="Email" htmlFor="relative-email" required={!family} hint={family ? 'Family members can be added without contact details.' : undefined} error={form.formState.errors.email?.message}><TextInput id="relative-email" type="email" {...form.register('email', { required: !family ? 'Enter an email' : false, pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email' } })} /></Field>
      </>}
    </FormSheet>
    <ConfirmDialog open={discard} title="Discard relationship changes?" onClose={() => setDiscard(false)} actions={<><Button variant="secondary" onClick={() => setDiscard(false)}>Keep editing</Button><Button variant="danger" onClick={onClose}>Discard changes</Button></>}>The relationship has not been saved.</ConfirmDialog>
  </>;
}
