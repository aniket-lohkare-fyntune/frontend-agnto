import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toAddressInput, type AddressInput } from '../../lib/geo';
import { applyProblem } from '../../lib/problem';
import { AddressFields } from '../../ui/AddressFields';
import { FormSheet } from '../leads/forms/FormSheet';
import { useChangeTenantAddress, type Tenant } from './api';

/** Replaces a tenant's registered address; city and state follow the pincode. */
export function TenantAddressForm({ tenant, onSaved, onClose }: { tenant: Tenant; onSaved: (t: Tenant) => void; onClose: () => void }) {
  const change = useChangeTenantAddress();
  const [banner, setBanner] = useState<string>();
  const a = tenant.address;
  const { control, register, handleSubmit, setError, formState } = useForm<{ address: AddressInput }>({
    defaultValues: { address: { line1: a?.line1 ?? '', line2: a?.line2 ?? '', line3: a?.line3 ?? '', pincode: a?.pincode ?? '' } },
  });

  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      onSaved(await change.mutateAsync({ id: tenant.id, address: toAddressInput(v.address) }));
    } catch (e) {
      // The API reports fields as line1, pincode, ... for this endpoint.
      setBanner(applyProblem(e, setError, (f) => (f.startsWith('address.') ? f : `address.${f}`)));
    }
  });

  return (
    <FormSheet title={a ? 'Change address' : 'Add address'} submitLabel="Save address" onClose={onClose} onSubmit={submit} submitting={change.isPending} banner={banner}>
      <AddressFields control={control} register={register} errors={formState.errors.address} />
    </FormSheet>
  );
}
