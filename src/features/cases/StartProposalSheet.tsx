import { useRef, useState, type BaseSyntheticEvent } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { ApiProblem, problemMessage } from '../../lib/api';
import { BUSINESS_TYPE, businessTypesWithPlans, LOB, organisationProposerOnly, planTypesFor, type BusinessType } from '../../lib/enums';
import { ComboField } from '../../ui/ComboField';
import { Field } from '../../ui/Field';
import { FormSheet } from '../../ui/FormSheet';
import { RadioCards } from '../../ui/RadioCards';
import { TextInput } from '../../ui/TextInput';
import { searchParties } from '../leads/api';
import { useToast } from '../../ui/Toast';
import type { LeadDetail } from '../leads/types';
import { newIdempotencyKey, useStartCase } from './api';
import { CHOICE_FIELD_OF, ProductChoiceFields, sellingThrough, useChoiceData, useChosenProduct, type ProductChoiceValues } from './ProductChoiceFields';
import type { StartCaseInput } from './types';
import { SearchSelectField } from '../../ui/SearchSelect';

/** The employer of a group policy started on a person's lead: an existing organisation or a new one. */
interface OrganisationValues {
  mode: 'existing' | 'new';
  partyId: string;
  legalName: string;
  mobile: string;
  email: string;
}

/**
 * Starts a proposal on a lead (stories S5.1, S5.2): the lead's LOB, then business type, plan type, insurer, product,
 * variant and optionally who we sell through, each offering only valid values. One Idempotency-Key per opening
 * of the sheet, reused when the same choices are sent again, so a retry after a dropped response never makes two
 * cases. A LOB held by organisations only (group health) on a person's lead also names the organisation (existing
 * or new); the lead's person becomes its SPOC.
 */
export function StartProposalSheet({ lead, onClose }: { lead: LeadDetail; onClose: () => void }) {
  const navigate = useNavigate();
  const toast = useToast();
  const lob = lead.lob;
  const start = useStartCase(lead.id);
  const data = useChoiceData(lob);
  const [banner, setBanner] = useState<string>();
  const attempt = useRef<{ key: string; body?: string; answered: boolean }>({ key: newIdempotencyKey(), answered: false });

  const lobBusinessTypes = businessTypesWithPlans(lob);
  const { control, handleSubmit, setValue, setError, clearErrors } = useForm<ProductChoiceValues>({
    defaultValues: { insurerId: '', productId: '', productName: '', productUin: '', variantId: '', planTypeCode: '', businessType: lobBusinessTypes.length === 1 ? lobBusinessTypes[0] : '', businessEntityId: '' },
  });
  const [insurerId, productId, planTypeCode] = useWatch({ control, name: ['insurerId', 'productId', 'planTypeCode'] });
  const { product } = useChosenProduct(data.offered, insurerId, productId, planTypeCode);
  const businessTypes = lobBusinessTypes;
  const needsOrganisation = organisationProposerOnly(lob) && lead.party.type === 'PERSON';
  const organisation = useForm<OrganisationValues>({ defaultValues: { mode: 'existing', partyId: '', legalName: '', mobile: '', email: '' } });
  const organisationMode = useWatch({ control: organisation.control, name: 'mode' });

  // Both forms are checked on the same press, so every problem shows at once.
  const submit = async (e?: BaseSyntheticEvent) => {
    const organisationOk = needsOrganisation ? await organisation.trigger() : true;
    await handleSubmit((v) => (organisationOk ? send(v) : undefined))(e);
  };
  const send = async (v: ProductChoiceValues) => {
    setBanner(undefined);
    clearErrors();
    const o = organisation.getValues();
    const body: StartCaseInput = {
      insurerId: v.insurerId,
      ...(v.productId ? { productId: v.productId } : v.productName.trim() ? { productName: v.productName.trim() } : {}),
      ...(v.productUin.trim() ? { productUin: v.productUin.trim() } : {}),
      businessType: v.businessType as BusinessType,
      ...(v.variantId ? { variantId: v.variantId } : {}),
      ...(v.planTypeCode ? { planTypeCode: v.planTypeCode } : {}),
      ...sellingThrough(data.entities, v.businessEntityId, v.insurerId),
      ...(!needsOrganisation
        ? {}
        : o.mode === 'existing'
          ? { proposerPartyId: o.partyId }
          : { proposer: { type: 'ORGANISATION' as const, legalName: o.legalName.trim(), mobile: o.mobile.trim() || undefined, email: o.email.trim() || undefined } }),
    };
    // Same choices → same key (a retry). Changed choices after the server answered → nothing was created, new key.
    const json = JSON.stringify(body);
    if (attempt.current.body && attempt.current.body !== json && attempt.current.answered) attempt.current = { key: newIdempotencyKey(), answered: false };
    attempt.current.body = json;
    try {
      const created = await start.mutateAsync({ body, key: attempt.current.key });
      toast(`Proposal ${created.caseReference} started`);
      onClose();
      navigate(`/cases/${created.id}`, { state: { returnTo: `/leads/${lead.id}` } });
    } catch (e) {
      attempt.current.answered = e instanceof ApiProblem;
      if (e instanceof ApiProblem && e.code === 'IDEMPOTENCY_KEY_REUSED') {
        setBanner('A proposal was already started from this screen. Close it and open the proposal from the lead.');
        return;
      }
      const field = e instanceof ApiProblem && e.code ? CHOICE_FIELD_OF[e.code] : undefined;
      // An error is put on its choice only when that choice is on screen; otherwise it would go unseen.
      const shown =
        field === 'planTypeCode'
          ? planTypesFor(lob, v.businessType as BusinessType).length > 0
          : field === 'variantId'
            ? (product?.variants.length ?? 0) > 0
            : field === 'businessEntityId'
              ? data.showEntities
              : !!field;
      if (field && shown) setError(field, { type: 'server', message: problemMessage(e) });
      else setBanner(problemMessage(e));
    }
  };

  const noInsurers = !data.loading && !data.loadError && (data.insurers?.length ?? 0) === 0;

  return (
    <FormSheet
      title="Start proposal"
      submitLabel="Start proposal"
      onClose={onClose}
      onSubmit={submit}
      submitting={start.isPending}
      submitDisabled={data.loading || noInsurers}
      banner={banner}
    >
      <div className="rounded-xl bg-rail px-4 py-3">
        <p className="text-[13px] text-muted">Line of business</p>
        <p className="font-semibold">{LOB[lob]}</p>
        <p className="mt-0.5 text-[13px] text-muted">Same as the lead. For another line of business, capture a new lead.</p>
      </div>

      {needsOrganisation && <OrganisationFields form={organisation} mode={organisationMode} spoc={lead.party.displayName} />}

      <ProductChoiceFields
        lob={lob}
        control={control}
        setValue={setValue}
        data={data}
        businessTypeFirst
        between={
          <SearchSelectField
            control={control}
            name="businessType"
            label="Business type"
            options={businessTypes.map((b) => ({ value: b, label: BUSINESS_TYPE[b] }))}
            placeholder="Type to search business types"
            rules={{ required: 'Choose the business type' }}
            clearable
          />
        }
      />
    </FormSheet>
  );
}

function OrganisationFields({ form, mode, spoc }: { form: ReturnType<typeof useForm<OrganisationValues>>; mode: OrganisationValues['mode']; spoc: string }) {
  const { control, register, formState } = form;
  const errors = formState.errors;
  return (
    <section aria-labelledby="start-organisation" className="flex flex-col gap-4 rounded-xl border border-line p-4">
      <div>
        <h3 id="start-organisation" className="font-semibold">Organisation</h3>
        <p className="mt-0.5 text-[13px] text-muted">A group policy is held by the employer. {spoc} becomes its SPOC.</p>
      </div>
      <RadioCards
        control={control}
        name="mode"
        label="Organisation"
        options={[
          { value: 'existing', label: 'Existing organisation' },
          { value: 'new', label: 'New organisation' },
        ]}
      />
      {mode === 'existing' ? (
        <ComboField
          control={control}
          name="partyId"
          label="Find the organisation"
          queryKey="start-organisation"
          search={(q) =>
            q.trim().length < 2
              ? Promise.resolve([])
              : searchParties(q, 'ORGANISATION').then((parties) =>
                  parties.map((p) => ({ value: p.id, label: [p.displayName, p.mobile].filter(Boolean).join(' · ') })),
                )
          }
          placeholder="Company name or mobile"
          hint="Organisations of your leads and policies."
          rules={{ validate: (v: string) => mode !== 'existing' || !!v || 'Choose the organisation, or add a new one' }}
        />
      ) : (
        <>
          <Field label="Legal name" htmlFor="start-legal" required error={errors.legalName?.message}>
            <TextInput id="start-legal" autoComplete="off" invalid={!!errors.legalName} {...register('legalName', { validate: (v) => mode !== 'new' || !!v.trim() || 'Enter the legal name' })} />
          </Field>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Mobile" htmlFor="start-org-mobile" error={errors.mobile?.message}>
              <TextInput
                id="start-org-mobile"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                invalid={!!errors.mobile}
                {...register('mobile', {
                  validate: (v, all) => mode !== 'new' || !!v.trim() || !!all.email.trim() || 'Enter a mobile or an email',
                  pattern: { value: /^\+?[0-9\s-]{10,16}$/, message: 'Enter a valid mobile number' },
                })}
              />
            </Field>
            <Field label="Email" htmlFor="start-org-email" error={errors.email?.message}>
              <TextInput id="start-org-email" type="email" inputMode="email" autoComplete="off" invalid={!!errors.email} {...register('email', { pattern: { value: /^\S+@\S+\.\S+$/, message: 'Enter a valid email' } })} />
            </Field>
          </div>
        </>
      )}
    </section>
  );
}
