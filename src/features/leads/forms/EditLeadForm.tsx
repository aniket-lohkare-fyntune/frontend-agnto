import { useEffect, useRef, useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { ApiProblem, problemMessage } from '../../../lib/api';
import { PERMS, useAuth } from '../../../lib/auth';
import { compact } from '../../../lib/format';
import { applyProblem } from '../../../lib/problem';
import { Alert } from '../../../ui/Alert';
import { FormSheet } from '../../../ui/FormSheet';
import { PageSpinner } from '../../../ui/Spinner';
import { Section } from '../../../ui/Section';
import { useToast } from '../../../ui/Toast';
import { useParty, useUpdateOpportunity, useUpdateParty } from '../api';
import { OpportunityFields } from '../OpportunityFields';
import { SourceFields } from '../SourceFields';
import type { LeadDetail, OpportunityInput } from '../types';
import { CustomerEditFields, customerEditDefaults, customerEditInput, type CustomerEditValues } from '../party/CustomerEditFields';

type Values = CustomerEditValues & OpportunityInput;

const CUSTOMER_FIELDS: (keyof CustomerEditValues)[] = [
  'firstName',
  'middleName',
  'lastName',
  'gender',
  'dateOfBirth',
  'legalName',
  'gstin',
  'cin',
  'mobile',
  'email',
  'pan',
  'ckycNumber',
  'addresses',
];

const OPPORTUNITY_FIELDS: (keyof OpportunityInput)[] = ['priority', 'purchaseTimeline', 'expectedPurchaseBy', 'leadSourceId', 'campaignId'];

export function EditLeadForm({ lead, onClose }: { lead: LeadDetail; onClose: () => void }) {
  const partyQuery = useParty(lead.party.id);
  const { can } = useAuth();
  const canEditCustomer = can(PERMS.partyUpdate);
  const toast = useToast();
  const updateLead = useUpdateOpportunity(lead.id);
  const updateParty = useUpdateParty(lead.party.id);
  const [banner, setBanner] = useState<string>();
  const leadVersion = useRef(lead.version);
  const partyVersion = useRef<number | undefined>(undefined);
  const form = useForm<Values>({
    defaultValues: {
      addresses: [],
      lob: lead.lob,
      priority: lead.priority,
      purchaseTimeline: lead.purchaseTimeline,
      expectedPurchaseBy: lead.expectedPurchaseBy,
      leadSourceId: lead.leadSourceId,
      campaignId: lead.campaignId,
    },
  });

  useEffect(() => {
    if (!partyQuery.data || partyVersion.current !== undefined) return;
    partyVersion.current = partyQuery.data.version;
    form.reset({
      ...customerEditDefaults(partyQuery.data),
      lob: lead.lob,
      priority: lead.priority,
      purchaseTimeline: lead.purchaseTimeline,
      expectedPurchaseBy: lead.expectedPurchaseBy,
      leadSourceId: lead.leadSourceId,
      campaignId: lead.campaignId,
    });
  }, [form, lead, partyQuery.data]);

  const submit = form.handleSubmit(async (values) => {
    const party = partyQuery.data;
    if (!party) return;
    setBanner(undefined);
    const customerDirty = canEditCustomer && CUSTOMER_FIELDS.some((field) => form.getFieldState(field).isDirty);
    const opportunityDirty = OPPORTUNITY_FIELDS.some((field) => form.getFieldState(field).isDirty);
    let customerSaved = false;

    try {
      if (customerDirty) {
        const updatedParty = await updateParty.mutateAsync({
          ...customerEditInput(party, values, partyVersion.current),
        });
        partyVersion.current = updatedParty.version;
        customerSaved = true;
      }

      if (opportunityDirty) {
        const { lob: _lob, expectedPurchaseBy, ...opportunity } = values;
        const hasPurchaseDate = opportunity.purchaseTimeline && opportunity.purchaseTimeline !== 'EXPLORING';
        const updatedPurchaseDate =
          hasPurchaseDate && expectedPurchaseBy && expectedPurchaseBy !== lead.expectedPurchaseBy ? expectedPurchaseBy : undefined;
        const updatedLead = await updateLead.mutateAsync({
          ...compact({ ...opportunity, expectedPurchaseBy: updatedPurchaseDate }),
          version: leadVersion.current,
        });
        leadVersion.current = updatedLead.version;
      }

      toast('Lead details saved');
      onClose();
    } catch (e) {
      if (e instanceof ApiProblem && e.code === 'CONCURRENT_MODIFICATION') {
        setBanner(
          customerSaved
            ? 'Customer details were saved, but the lead changed while you were editing. Close and reopen the form to load the latest lead details.'
            : 'Someone else changed the lead or customer while you were editing. Close and reopen the form to load the latest details.',
        );
        return;
      }
      const message = applyProblem(e, form.setError);
      setBanner(customerSaved ? `Customer details were saved, but the lead details could not be saved. ${message}` : message);
    }
  });

  const party = partyQuery.data;
  return (
    <FormSheet
      title="Edit lead"
      submitLabel="Save changes"
      onClose={onClose}
      onSubmit={submit}
      submitting={updateLead.isPending || updateParty.isPending}
      submitDisabled={partyQuery.isLoading || !party}
      banner={banner}
      wide="xl"
    >
      {partyQuery.isLoading ? (
        <PageSpinner />
      ) : partyQuery.error || !party ? (
        <Alert>{partyQuery.error ? problemMessage(partyQuery.error) : 'Customer details are needed to edit this lead.'}</Alert>
      ) : (
        <FormProvider {...form}>
          {canEditCustomer && <CustomerEditFields party={party} />}
          <Section title="Policy / opportunity details">
            <OpportunityFields fixedLob={lead.lob} purchaseDate />
            <SourceFields />
          </Section>
        </FormProvider>
      )}
    </FormSheet>
  );
}
