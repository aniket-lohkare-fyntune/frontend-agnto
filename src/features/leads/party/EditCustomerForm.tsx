import { useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { ApiProblem } from '../../../lib/api';
import { applyProblem } from '../../../lib/problem';
import { FormSheet } from '../../../ui/FormSheet';
import { useToast } from '../../../ui/Toast';
import { useUpdateParty } from '../api';
import type { PartyDetail } from '../types';
import { CustomerEditFields, customerEditDefaults, customerEditInput, type CustomerEditValues } from './CustomerEditFields';

/**
 * Edits a customer's details, identifiers and addresses. The saved PAN is never shown here: a new one replaces
 * it, blank keeps it. Every other field is sent, as the server replaces what is omitted.
 */
export function EditCustomerForm({ party, onClose }: { party: PartyDetail; onClose: () => void }) {
  const toast = useToast();
  const update = useUpdateParty(party.id);
  const [banner, setBanner] = useState<string>();
  const form = useForm<CustomerEditValues>({ defaultValues: customerEditDefaults(party) });

  const submit = form.handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await update.mutateAsync(customerEditInput(party, v));
      toast('Customer details saved');
      onClose();
    } catch (e) {
      if (e instanceof ApiProblem && e.code === 'CONCURRENT_MODIFICATION') {
        setBanner('Someone else changed this customer while you were editing. Close and open it again to see their changes.');
        return;
      }
      setBanner(applyProblem(e, form.setError));
    }
  });

  return (
    <FormSheet title="Edit customer" submitLabel="Save customer" onClose={onClose} onSubmit={submit} submitting={update.isPending} banner={banner}>
      <FormProvider {...form}>
        <CustomerEditFields party={party} personLabel="Individual" />
      </FormProvider>
    </FormSheet>
  );
}
