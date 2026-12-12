import { useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { compact } from '../../../lib/format';
import { applyProblem } from '../../../lib/problem';
import { Alert } from '../../../ui/Alert';
import { Button } from '../../../ui/Button';
import { ComboField } from '../../../ui/ComboField';
import { PageHeader } from '../../../ui/PageHeader';
import { useToast } from '../../../ui/Toast';
import { searchParties, useCaptureEnquiry, type CaptureInput } from '../api';
import { SourceFields } from '../SourceFields';
import type { OpportunityInput, PartyInput } from '../types';
import { toAddressInput, type AddressInput } from '../../../lib/geo';
import { defaultAddressKind } from '../party/PartyAddressList';
import { CustomerFields } from './CustomerFields';
import { OpportunityList } from './OpportunityList';
import { Section } from '../../../ui/Section';
import { ArrowLeft } from 'lucide-react';

type CapturePartyInput = Omit<PartyInput, 'pan' | 'dateOfBirth'>;

export interface CaptureValues {
  /** Set when the agent picks an existing customer instead of creating one. */
  existing?: { id: string; name: string };
  party: CapturePartyInput;
  /** Optional address of a new customer (home for a person, registered office for a company). */
  withAddress?: boolean;
  address?: AddressInput;
  opportunities: OpportunityInput[];
  leadSourceId?: string;
  campaignId?: string;
  referredByPartyId?: string;
}

const EMPTY: CaptureValues = {
  party: { type: 'PERSON', mobile: '' },
  opportunities: [{ lob: '', priority: 'MEDIUM' } as unknown as OpportunityInput],
};

export function CaptureLeadPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const capture = useCaptureEnquiry(idempotencyKey);
  const [banner, setBanner] = useState<string>();
  const form = useForm<CaptureValues>({ defaultValues: EMPTY, shouldFocusError: true });

  const submit = form.handleSubmit(async (v) => {
    setBanner(undefined);
    const body: CaptureInput = compact({
      partyId: v.existing?.id,
      party: v.existing ? undefined : partyPayload(v.party, v.withAddress ? v.address : undefined),
      opportunities: v.opportunities.map((o) => compact({ ...o, leadSourceId: v.leadSourceId, campaignId: v.campaignId })),
      referredByPartyId: v.referredByPartyId,
    });
    try {
      const res = await capture.mutateAsync(body);
      toast(res.leads.length > 1 ? `${res.leads.length} leads created` : 'Lead created');
      navigate(`/leads/${res.leads[0].id}`, { replace: true });
    } catch (e) {
      // The customer's single address is sent as addresses[0].
      setBanner(applyProblem(e, form.setError, (f) => f.replace(/^(party\.)?addresses\[0\]\./, 'address.')));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });

  return (
    <>
      <Link
        to="/leads"
        className="mb-4 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-brand hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back to leads
      </Link>
      <PageHeader title="New lead" subtitle="Capture an enquiry. Only mobile, name and product are needed to start." />
      <FormProvider {...form}>
        <form onSubmit={submit} noValidate className="flex flex-col">
          {banner && (
            <div className="mb-4">
              <Alert>{banner}</Alert>
            </div>
          )}
          <Section title="Customer" description="Who is the enquiry from?">
            <CustomerFields />
          </Section>
          <Section title="Requirement" description="Add each product they’re asking about.">
            <OpportunityList />
          </Section>
          <Section title="Source" description="Where the enquiry came from.">
            <SourceFields />
            <ComboField
              control={form.control}
              name="referredByPartyId"
              label="Referred by"
              queryKey="referrer"
              search={(q) => (q.trim().length < 2 ? Promise.resolve([]) : searchParties(q).then((ps) => ps.map((p) => ({ value: p.id, label: `${p.displayName}${p.mobile ? `, ${p.mobile}` : ''}` }))))}
              placeholder="Search an existing customer"
              hint="Optional"
            />
          </Section>

          <div className="sticky bottom-16 z-10 -mx-4 border-t border-line bg-canvas/95 px-4 py-3 backdrop-blur md:static md:mx-0 md:border-0 md:bg-transparent md:px-0">
            <div className="flex gap-3 md:justify-end">
              <Button variant="secondary" size="lg" onClick={() => navigate(-1)} className="flex-1 md:flex-none">
                Cancel
              </Button>
              <Button type="submit" size="lg" loading={capture.isPending} className="flex-[2] md:flex-none">
                Create lead
              </Button>
            </div>
          </div>
        </form>
      </FormProvider>
    </>
  );
}

/** Sends only the fields that apply to the chosen customer type. */
function partyPayload(p: CapturePartyInput, address?: AddressInput): CapturePartyInput {
  const shared = {
    type: p.type,
    mobile: p.mobile,
    email: p.email?.trim(),
    addresses: address ? [{ ...toAddressInput(address), kind: defaultAddressKind(p.type), primary: true }] : undefined,
  };
  return p.type === 'PERSON'
    ? compact({ ...shared, firstName: p.firstName?.trim(), lastName: p.lastName?.trim(), gender: p.gender })
    : compact({ ...shared, legalName: p.legalName?.trim(), gstin: p.gstin?.toUpperCase(), cin: p.cin?.trim().toUpperCase() });
}
