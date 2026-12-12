import { cleanUin } from './uin';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FileScan, PenLine } from 'lucide-react';
import { usePlanCoverDates } from '../forms/planDates';
import { useForm, useWatch, type Control, type Path } from 'react-hook-form';
import { ApiProblem, problemMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { DocumentReader } from '../forms/DocumentReader';
import { ExtractionEvidence } from '../forms/ExtractionEvidence';
import { ExtractionReview, type ReviewTarget } from '../forms/ExtractionReview';
import { cleanProductName, useExtractionPrefill } from './useExtractionPrefill';
import type { RenewalPrefill } from '../renewals/types';
import { extractionReady, fallbackWarnings, hasExtractionSuggestions, warningsFor, type ExtractionView } from '../forms/extraction';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BUSINESS_TYPE, LOB, LOB_GROUP, LOB_INFO, lobsByGroup, oneTimePaymentOnly, organisationProposerOnly, type BusinessType, type Lob, type PartyType } from '../../lib/enums';
import { Alert } from '../../ui/Alert';
import { ComboField } from '../../ui/ComboField';
import { Field } from '../../ui/Field';
import { FormSheet } from '../../ui/FormSheet';
import { RadioCards } from '../../ui/RadioCards';
import { SearchSelectField } from '../../ui/SearchSelect';
import { SelectField } from '../../ui/SelectField';
import { PageSpinner } from '../../ui/Spinner';
import { Switch } from '../../ui/Switch';
import { TextInput } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { useIsDesktop } from '../../ui/useIsDesktop';
import { newIdempotencyKey, openDocument } from '../cases/api';
import { DuplicateWarning, duplicateOverride, possibleDuplicate, type PossibleDuplicate } from '../cases/DuplicateCandidates';
import { CHOICE_FIELD_OF, ProductChoiceFields, sellingThrough, useChoiceData, useChosenProduct, type ChoiceData, type ProductChoiceValues } from '../cases/ProductChoiceFields';
import { businessTypesFor, planContext } from '../../lib/enums';
import { MobilePdfLink, PdfPane } from '../cases/sheet/IssueSheet';
import { applyFormProblem, useFormDefinition } from '../forms/api';
import { RegistryForm } from '../forms/RegistryForm';
import type { FileValue, FormContext, FormDefinition, FormValues } from '../forms/types';
import { emptyValues, fieldPath, toFormPayload } from '../forms/values';
import { searchParties } from '../leads/api';
import type { PartySummary } from '../leads/types';
import { useBookPolicy } from './api';
import type { BookPolicyInput } from './types';
import { PremiumPaymentSection, applyPaymentProblem, frequencyOf, frequencySection, paymentDefaults, termOf, paymentInput, scheduleInput, withScheduleFrequency, withoutFrequencyField, type PaymentFormValues } from '../payments/PaymentDetailsFields';

/** The header of a booking: who the policy is for and what was sold. */
export interface Header extends ProductChoiceValues {
  unresolvedVariantReason:string;
  correctedVariantName:string;
  correctedVariantCode:string;
  lob: string;
  proposerMode: 'existing' | 'new';
  partyId: string;
  partyType: PartyType;
  firstName: string;
  lastName: string;
  legalName: string;
  mobile: string;
  email: string;
}

const HEADER_DEFAULTS: Header = {
  productUin:'',productName:'',unresolvedVariantReason:'',
  correctedVariantName:'',correctedVariantCode:'',
  lob: '',
  proposerMode: 'existing',
  partyId: '',
  partyType: 'PERSON',
  firstName: '',
  lastName: '',
  legalName: '',
  mobile: '',
  email: '',
  insurerId: '',
  productId: '',
  variantId: '',
  planTypeCode: '',
  businessType: '',
  businessEntityId: '',
};

/** The booking header of a renewal: existing customer, same LOB and product, derived business type. */
function renewalHeader(r: RenewalPrefill): Header {
  return { ...HEADER_DEFAULTS, lob: r.lob, proposerMode: 'existing', partyId: r.proposerPartyId, insurerId: r.insurerId ?? '', productId: r.productId ?? '', variantId: r.variantId ?? '', planTypeCode: r.planTypeCode ?? '', businessType: r.businessType, productName: r.productName ?? '', productUin: r.productUin ?? '' };
}

/** The carried values as form values (new items, keeping the insured people's parties). */
function renewalValues(r: RenewalPrefill): FormValues {
  const values: FormValues = {};
  for (const [code, section] of Object.entries(r.sections)) {
    values[code] = { values: section.values ?? {}, ...(section.items ? { items: section.items.map((i) => ({ partyId: i.partyId, values: i.values ?? {} })) } : {}) } as FormValues[string];
  }
  return values;
}

const ACKNOWLEDGE = 'Review the policy copy and acknowledge the booking details before booking.';

/** Problem codes about the proposer; anything not on a choice or a form field goes in the banner. */
const PROPOSER_CODES = new Set(['PROPOSER_REQUIRED', 'PARTY_NOT_FOUND', 'PROPOSER_TYPE_NOT_ALLOWED']);

/**
 * S7.1 Book a policy the insurer already issued, with no lead: find or add the customer, choose the product (and
 * variant), fill the quick-booking fields — or the full form — with the policy PDF, and it is issued in one step. On
 * demand, the original document opens in a separate tab. One Idempotency-Key per opening, renewed only when the server
 * answered and the request changed, so a retry never books twice.
 */
interface BookPolicySheetProps {
  onClose: () => void;
  onOpenPolicy: (policyId: string) => void;
  renewal?: RenewalPrefill;
}

export function BookPolicySheet(props: BookPolicySheetProps) {
  const { me, can } = useAuth();
  const canRead = !!me?.features?.POLICY_EXTRACTION && can('document:extract');
  const [method, setMethod] = useState<'ocr' | 'manual'>();
  const chooseMethod = canRead && !props.renewal;

  if (chooseMethod && !method) {
    return (
      <ConfirmDialog open title="How would you like to book this policy?" onClose={props.onClose}
        actions={<Button variant="secondary" onClick={props.onClose}>Cancel</Button>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <button type="button" onClick={() => setMethod('ocr')} className="flex flex-col items-start gap-2 rounded-xl border border-line p-4 text-left hover:border-brand hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-brand">
            <FileScan className="size-5 text-brand" aria-hidden />
            <span className="font-semibold text-ink">Upload OCR</span>
            <span className="text-sm">Upload a policy document and review the extracted details.</span>
          </button>
          <button type="button" onClick={() => setMethod('manual')} className="flex flex-col items-start gap-2 rounded-xl border border-line p-4 text-left hover:border-brand hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-brand">
            <PenLine className="size-5 text-brand" aria-hidden />
            <span className="font-semibold text-ink">Continue manually</span>
            <span className="text-sm">Enter the customer and policy details yourself.</span>
          </button>
        </div>
      </ConfirmDialog>
    );
  }

  return <BookPolicyForm {...props}
    readingEnabled={canRead && (!!props.renewal || method === 'ocr')} autoRead={chooseMethod && method === 'ocr'} />;
}

function BookPolicyForm({ onClose, onOpenPolicy, renewal, readingEnabled, autoRead }: BookPolicySheetProps & { readingEnabled: boolean; autoRead: boolean }) {
  const [policyCopy,setPolicyCopy]=useState<FileValue>();
  const [reading, setReading] = useState(false);
  const [extraction,setExtraction]=useState<ExtractionView>();
  const [acknowledged,setAcknowledged]=useState(false);
  const extractionItemKeys=useRef(new Set<string>());
  const toast = useToast();
  const book = useBookPolicy();
  const payment = useForm<PaymentFormValues>({ defaultValues: paymentDefaults(), mode: 'onTouched' });
  // A renewal starts from the expiring policy: its customer, product and carried values.
  const header = useForm<Header>({ defaultValues: renewal ? renewalHeader(renewal) : HEADER_DEFAULTS, mode: 'onTouched' });
  const defaultValues = renewal ? renewalValues(renewal) : {};
  const registry = useForm<FormValues>({ defaultValues, mode: 'onTouched' });
  const [full, setFull] = useState(false);
  const [grossPremium, coverStart, coverEnd] = useWatch({ control: registry.control, name: ['PREMIUM.values.gross_premium', 'POLICY.values.cover_starts_on', 'POLICY.values.cover_ends_on'] as never }) as unknown as [unknown, unknown, unknown];
  const [banner, setBannerText] = useState<string>();
  // A possible duplicate: the server's candidates, and the reason that lets the same booking go through.
  const [duplicate, setDuplicate] = useState<PossibleDuplicate>();
  const [duplicateReason, setDuplicateReason] = useState('');
  const [duplicateError, setDuplicateError] = useState<string>();
  // A reason only goes with the candidates on screen: any edit after the 409 clears them.
  useEffect(() => {
    const clear = () => { setDuplicate(undefined); setDuplicateReason(''); setDuplicateError(undefined); };
    const subs = [header.watch(clear), registry.watch(clear), payment.watch(clear)];
    return () => subs.forEach((x) => x.unsubscribe());
  }, [header, registry, payment]);
  const root = useRef<HTMLDivElement>(null);
  const acknowledgement = useRef<HTMLInputElement>(null);
  /**
   * The footer button is far from most problems: show the banner, then bring the first marked field into view
   * (focusing it), else the banner itself, so a refused Book never looks like it did nothing.
   */
  const setBanner = (message?: string, focus?: HTMLElement | null) => {
    setBannerText(message);
    if (!message) return;
    requestAnimationFrame(() => {
      const target = focus ?? root.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      if (target) { target.scrollIntoView({ block: 'center' }); target.focus({ preventScroll: true }); }
      else root.current?.querySelector('[role="alert"]')?.scrollIntoView({ block: 'center' });
    });
  };
  const picked = useRef<Map<string, PartySummary>>(new Map(renewal ? [[renewal.proposerPartyId, { id: renewal.proposerPartyId, type: renewal.proposerType ?? 'PERSON', displayName: renewal.proposerName ?? 'Customer', mobile: renewal.proposerMobile, email: renewal.proposerEmail }]] : []));
  const attempt = useRef<{ key: string; body?: string; answered: boolean }>({ key: newIdempotencyKey(), answered: false });
  // The chooser's data and product live in the body (keyed on the LOB); submit reads them through these.
  const choiceDataRef = useRef<ChoiceData | undefined>(undefined);
  const chosenProductRef = useRef<{ certificateUnderMaster: boolean } | undefined>(undefined);

  const [lob, mode, partyId, partyType, firstName, lastName, legalName, mobile, email, businessType, insurerId, productId, planTypeCode] = useWatch({
    control: header.control,
    name: ['lob', 'proposerMode', 'partyId', 'partyType', 'firstName', 'lastName', 'legalName', 'mobile', 'email', 'businessType', 'insurerId', 'productId', 'planTypeCode'],
  });
  const chosenLob = (lob || undefined) as Lob | undefined;
  useEffect(()=>setAcknowledged(false),[lob,productId,insurerId,extraction?.id,policyCopy?.id]);
  // A group policy is held by the employer: a new customer starts as an organisation.
  useEffect(()=>{if(organisationProposerOnly(chosenLob)&&mode==='new')header.setValue('partyType','ORGANISATION');},[chosenLob,mode,header]);
  const rawForm = useFormDefinition(chosenLob, full ? 'ISSUE' : 'QUICK_BOOKING');
  const raw = { ...rawForm, data: useMemo(() => rawForm.data && withoutFrequencyField(rawForm.data), [rawForm.data]) };

  const lobOptions = useMemo(
    () => lobsByGroup((l) => !!LOB_INFO[l]?.casesEnabled).flatMap(([group, lobs]) => lobs.map((l) => ({ value: l, label: LOB[l], group: LOB_GROUP[group] }))),
    [],
  );
  const businessTypes = businessTypesFor(chosenLob, planTypeCode);

  // The proposer as the form shows it (names are read from the party, so they are filled in here).
  const existing = partyId ? picked.current.get(partyId) : undefined;
  const proposerType: PartyType = mode === 'existing' ? (existing?.type ?? 'PERSON') : partyType;
  function received(result:ExtractionView|undefined){
    if(result&&policyCopy?.id!==result.documentId)return;
    setExtraction(result);setAcknowledged(false);
    if(result){
      for(const a of result.annotations)if(a.itemKey)extractionItemKeys.current.add(a.itemKey);
      if(!header.getValues('lob')&&result.lob)header.setValue('lob',result.lob);
    }
  }

  return (
    <FormSheet
      title={renewal ? 'Book renewed policy' : 'Book a policy'}
      submitLabel={duplicate ? 'Book anyway' : 'Book policy'}
      wide="xl"
      onClose={onClose}
      onSubmit={() => void submit()}
      submitting={book.isPending}
      submitDisabled={!raw.data || reading || !!extraction && !extractionReady(extraction.status)}
      footerNote={<span className="hidden md:inline">Issued straight away — no lead or proposal.</span>}
    >
      <div ref={root} className="mx-auto w-full min-w-0 max-w-6xl">
      {duplicate && <div className="mb-5"><DuplicateWarning duplicate={duplicate} reason={duplicateReason} onReason={(v) => { setDuplicateReason(v); setDuplicateError(undefined); }} error={duplicateError} anyway="Book anyway" /></div>}
      {readingEnabled&&<DocumentReader value={policyCopy} lob={chosenLob} autoRead={autoRead} onReadingChange={setReading} onChange={file=>{setPolicyCopy(file);setAcknowledged(false);setDuplicate(undefined);setDuplicateReason('');}}
        onResult={received} onOpen={file=>void openDocument(file.id).catch(e=>toast(problemMessage(e),'error'))}/>}
      {chosenLob ? (
        <BookBody
          key={chosenLob}
          lob={chosenLob}
          header={header}
          full={full}
          setFull={setFull}
          raw={raw}
          registry={registry}
          banner={banner}
          proposerType={proposerType}
          proposerPrefill={
            mode === 'existing'
              ? { first: existing?.displayName, mobile: existing?.mobile, email: existing?.email }
              : { first: partyType === 'PERSON' ? firstName : undefined, last: lastName, company: partyType === 'ORGANISATION' ? legalName : undefined, mobile, email }
          }
          context={{ lob: chosenLob, business_type: businessType || undefined, plan_type: planTypeCode || undefined, ...planContext(chosenLob, planTypeCode), proposer_type: proposerType, insurer_id: insurerId || undefined, product_id: productId || undefined }}
          lobPicker={<LobPicker control={header.control} options={lobOptions} />}
          proposer={<><CustomerSuggestions extraction={extraction} header={header} picked={picked.current}/><ProposerFields header={header} picked={picked.current}/></>}
          businessTypes={businessTypes}
          onOpenFile={(f) => openDocument(f.id).catch((e) => toast(problemMessage(e), 'error'))}
          choiceDataRef={choiceDataRef}
          chosenProductRef={chosenProductRef}
          policyCopy={readingEnabled?policyCopy:undefined}
          extraction={extraction}
          readingEnabled={readingEnabled}
          paymentSection={
            <PremiumPaymentSection form={payment} modeOptional recurringAllowed={LOB_INFO[chosenLob]?.group !== 'MOTOR' && !oneTimePaymentOnly(chosenLob)} oneTimeOnly={oneTimePaymentOnly(chosenLob)} lob={chosenLob}
              frequency={extraction?.lob === chosenLob ? frequencyOf(extraction.result.sections?.PREMIUM?.values) : undefined}
              term={extraction?.lob === chosenLob ? termOf(extraction.result.sections?.PREMIUM?.values) : undefined}
              coverStart={coverStart ? String(coverStart) : undefined} coverEnd={coverEnd ? String(coverEnd) : undefined}
              grossPremium={grossPremium == null || grossPremium === '' ? undefined : String(grossPremium)}
              notes={extraction?.lob === chosenLob && hasExtractionSuggestions(extraction) ? warningsFor(extraction, 'premium').map(w => w.message) : undefined} />
          }
        />
      ) : (
        <div className="flex flex-col gap-5">
          {banner && <Alert>{banner}</Alert>}
          <ProposerFields header={header} picked={picked.current} />
          <section aria-labelledby="book-product" className="flex flex-col gap-4 rounded-xl border border-line p-4 sm:p-6">
            <h3 id="book-product" className="font-semibold">Product</h3>
            <LobPicker control={header.control} options={lobOptions} />
          </section>
        </div>
      )}
      {chosenLob&&<label className="mt-5 flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-line p-4 text-sm">
        <input ref={acknowledgement} type="checkbox" className="mt-1 size-4" checked={acknowledged} onChange={e=>setAcknowledged(e.target.checked)}
          aria-invalid={banner===ACKNOWLEDGE&&!acknowledged||undefined}/>
        <span>{extraction
          ? 'I reviewed the original policy copy, the variant and all booking details. Estimated reading confidence does not replace this review.'
          : 'I checked the variant and booking details against the issued policy.'}</span>
      </label>}
      </div>
    </FormSheet>
  );

  async function submit() {
    setBanner(undefined);
    setDuplicateError(undefined);
    if (duplicate && !duplicateReason.trim()) {
      setDuplicateError('Say why this is not a duplicate');
      requestAnimationFrame(() => document.getElementById('duplicate-reason')?.focus());
      return;
    }
    const def = raw.data;
    if (!def || !chosenLob) return;
    if(reading || extraction&&!extractionReady(extraction.status)){setBanner('Additional policy checks are still running. Wait for them to finish, or continue manually.');return;}
    if(!acknowledged){setBanner(ACKNOWLEDGE,acknowledgement.current);return;}
    if(readingEnabled&&!policyCopy){setBanner('Upload the required policy copy before booking.');return;}
    if(organisationProposerOnly(chosenLob)&&proposerType!=='ORGANISATION'){setBanner(`${LOB[chosenLob]} is held by an organisation: choose or add the organisation as the customer.`);return;}
    // A server error on a field no input registers would never be re-validated away and block every later submit.
    header.clearErrors(); registry.clearErrors(); payment.clearErrors();
    let headerOk = false;
    await header.handleSubmit(() => {
      headerOk = true;
    })();
    let values: FormValues | undefined;
    await registry.handleSubmit((v) => {
      values = v;
    })();
    const paymentOk = await payment.trigger();
    if (!headerOk || !values || !paymentOk) {
      setBanner('Some details need attention — they are marked below.');
      return;
    }
    const h = header.getValues();
    const context = currentContext(h, chosenLob, proposerType, !!chosenProductRef.current?.certificateUnderMaster);
    const schedule = scheduleInput(payment.getValues());
    const sections = withScheduleFrequency(toFormPayload(def, values, context), rawForm.data && frequencySection(rawForm.data), schedule, rawForm.data);
    if(readingEnabled&&policyCopy)sections.DOCUMENTS={...(sections.DOCUMENTS??{values:{}}),values:{...sections.DOCUMENTS?.values,policy_document:[policyCopy]}};
    const itemMapping:Record<string,number>={};
    for(const section of Object.values(sections))section.items?.forEach((item,index)=>{
      if(item.id&&extractionItemKeys.current.has(item.id)){itemMapping[item.id]=index;delete item.id;}
    });
    const body: BookPolicyInput = {
      ...(h.proposerMode === 'existing'
        ? { proposerPartyId: h.partyId }
        : {
            proposer:
              h.partyType === 'PERSON'
                ? { type: 'PERSON', firstName: h.firstName.trim(), lastName: h.lastName.trim() || undefined, mobile: h.mobile.trim() || undefined, email: h.email.trim() || undefined }
                : { type: 'ORGANISATION', legalName: h.legalName.trim(), mobile: h.mobile.trim() || undefined, email: h.email.trim() || undefined },
          }),
      lob: chosenLob,
      insurerId: h.insurerId,
      ...(h.productId ? { productId: h.productId } : h.productName.trim() ? { productName: h.productName.trim() } : {}),
      ...(h.productUin.trim()?{productUin:h.productUin.trim()}:{}),
      ...(extraction?{extractionId:extraction.id,extractionItems:itemMapping}:{}),
      bookingReview:{acknowledged,
        unresolvedVariantReason:h.unresolvedVariantReason||undefined,
        headerCorrections:Object.fromEntries([['variant_name',h.correctedVariantName],['variant_code',h.correctedVariantCode]].filter(([,v])=>!!v))},
      businessType: h.businessType as BusinessType,
      ...(h.variantId ? { variantId: h.variantId } : {}),
      ...(h.planTypeCode ? { planTypeCode: h.planTypeCode } : {}),
      ...sellingThroughOf(h),
      ...(renewal ? { renewalItemId: renewal.renewalItemId } : {}),
      // A renewal's own damage stays linked to our policy holding the active TP while the plan is OD only.
      ...(renewal?.activeTpRecordId && planContext(chosenLob, h.planTypeCode).cover_kind === 'OD_ONLY'
        ? { activeTpRecordId: renewal.activeTpRecordId } : {}),
      sections,
      premiumSchedule: schedule,
      initialPayment: paymentInput(payment.getValues()),
      ...duplicateOverride(duplicate, duplicateReason),
    };
    const json = JSON.stringify(body);
    if (attempt.current.body && attempt.current.body !== json && attempt.current.answered) attempt.current = { key: newIdempotencyKey(), answered: false };
    attempt.current.body = json;
    try {
      const booked = await book.mutateAsync({ body, key: attempt.current.key });
      toast(`Policy ${booked.policy?.policyNumber ?? booked.caseReference} booked`);
      booked.warnings?.forEach((w) => toast(w));
      onClose();
      onOpenPolicy(booked.id);
    } catch (e) {
      attempt.current.answered = e instanceof ApiProblem;
      if (!(e instanceof ApiProblem)) {
        setBanner(problemMessage(e));
        return;
      }
      const dup = possibleDuplicate(e);
      if (dup) {
        setDuplicate({ ...dup, changed: !!duplicate });
        requestAnimationFrame(() => root.current?.scrollIntoView({ block: 'start' }));
        return;
      }
      const choice = e.code ? CHOICE_FIELD_OF[e.code] : undefined;
      if (e.code === 'DUPLICATE_POLICY_NUMBER') {
        const certificate = !!chosenProductRef.current?.certificateUnderMaster;
        const key = certificate ? 'certificate_number' : 'policy_number';
        const section = def.sections.find((s) => !s.repeatable && s.fields.some((f) => f.key === key))?.code ?? 'POLICY';
        registry.setError(fieldPath(section, key) as Path<FormValues>, { type: 'server', message: problemMessage(e) });
        setBanner(problemMessage(e));
      } else if (e.code === 'IDEMPOTENCY_KEY_REUSED') {
        setBanner('This policy was already booked from this screen. Close it and find the policy in the list.');
      } else if (e.code && PROPOSER_CODES.has(e.code)) {
        header.setError(h.proposerMode === 'existing' ? 'partyId' : h.partyType === 'ORGANISATION' ? 'legalName' : 'firstName', { type: 'server', message: problemMessage(e) });
        setBanner(problemMessage(e));
      } else if (choice) {
        header.setError(choice, { type: 'server', message: problemMessage(e) });
        setBanner(problemMessage(e));
      } else if (applyPaymentProblem(e, payment)) {
        setBanner(problemMessage(e));
      } else if (e.status === 422 && e.errors.length) {
        setBanner(applyFormProblem(e, registry.setError));
      } else setBanner(problemMessage(e));
    }
  }

  function sellingThroughOf(h: Header) {
    return sellingThrough(choiceDataRef.current?.entities, h.businessEntityId, h.insurerId);
  }
}

function currentContext(h: Header, lob: Lob, proposerType: PartyType, certificate: boolean): FormContext {
  return {
    lob,
    business_type: h.businessType || undefined,
    plan_type: h.planTypeCode || undefined,
    ...planContext(lob, h.planTypeCode),
    proposer_type: proposerType,
    insurer_id: h.insurerId || undefined,
    product_id: h.productId || undefined,
    certificate_under_master: certificate ? 'true' : 'false',
  };
}

function CustomerSuggestions({extraction,header,picked}:{extraction?:ExtractionView;header:ReturnType<typeof useForm<Header>>;picked:Map<string,PartySummary>}){
  const values=extraction?.result.sections?.PROPOSER?.values;
  const query=String(values?.proposer_mobile??values?.proposer_email??values?.proposer_first_name??'');
  const matches=useQuery({queryKey:['extraction-customer-matches',extraction?.id,query],queryFn:()=>searchParties(query),enabled:!!extraction&&query.length>=2});
  if(!matches.data?.length)return null;
  return <section className="rounded-xl border border-line p-4"><h3 className="font-semibold">Possible existing customers</h3><p className="text-sm text-muted">Choose a match explicitly, or continue with the new-customer details.</p>
    {matches.data.slice(0,5).map(p=><Button key={p.id} variant="ghost" onClick={()=>{picked.set(p.id,p);header.setValue('partyId',p.id);header.setValue('proposerMode','existing');}}>Use {p.displayName}{p.mobile?` · ${p.mobile}`:''}</Button>)}</section>;
}

function LobPicker({ control, options }: { control: Control<Header>; options: { value: string; label: string; group?: string }[] }) {
  return <SearchSelectField control={control} name="lob" label="Line of business" options={options} placeholder="Type to search" rules={{ required: 'Choose the line of business' }} />;
}

/** Find the customer, or add a new person or organisation (created with the booking, so a refused one leaves nothing). */
/** A customer as the picker lists them: name · mobile. */
const partyLabel = (p?: PartySummary) => (p ? [p.displayName, p.mobile].filter(Boolean).join(' · ') : undefined);

function ProposerFields({ header, picked }: { header: ReturnType<typeof useForm<Header>>; picked: Map<string, PartySummary> }) {
  const { control, register, formState } = header;
  const [mode, partyType] = useWatch({ control, name: ['proposerMode', 'partyType'] });
  const errors = formState.errors;
  return (
    <section aria-labelledby="book-proposer" className="flex flex-col gap-4 rounded-xl border border-line p-4 sm:p-6">
      <h3 id="book-proposer" className="font-semibold">
        Customer
      </h3>
      <RadioCards
        control={control}
        name="proposerMode"
        label="Customer"
        options={[
          { value: 'existing', label: 'Existing customer' },
          { value: 'new', label: 'New customer' },
        ]}
      />
      {mode === 'existing' ? (
        <ComboField
          control={control}
          name="partyId"
          label="Find the customer"
          queryKey="book-proposer"
          search={(q) =>
            q.trim().length < 2
              ? Promise.resolve([])
              : searchParties(q).then((parties) =>
                  parties.map((p) => {
                    picked.set(p.id, p);
                    return { value: p.id, label: partyLabel(p) ?? p.displayName };
                  }),
                )
          }
          placeholder="Name or mobile"
          initialLabel={partyLabel(picked.get(header.getValues('partyId')))}
          hint="Customers of your leads and policies."
          rules={{ validate: (v: string) => mode !== 'existing' || !!v || 'Choose the customer, or add a new one' }}
        />
      ) : (
        <>
          <RadioCards
            control={control}
            name="partyType"
            label="Customer type"
            options={[
              { value: 'PERSON', label: 'Individual' },
              { value: 'ORGANISATION', label: 'Organisation' },
            ]}
          />
          {partyType === 'PERSON' ? (
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="First name" htmlFor="book-first" required error={errors.firstName?.message}>
                <TextInput id="book-first" placeholder="Enter first name" autoComplete="off" invalid={!!errors.firstName} {...register('firstName', { validate: (v) => mode !== 'new' || partyType !== 'PERSON' || !!v.trim() || 'Enter the first name' })} />
              </Field>
              <Field label="Last name" htmlFor="book-last">
                <TextInput id="book-last" placeholder="Enter last name" autoComplete="off" {...register('lastName')} />
              </Field>
            </div>
          ) : (
            <Field label="Legal name" htmlFor="book-legal" required error={errors.legalName?.message}>
              <TextInput id="book-legal" placeholder="Enter legal name" autoComplete="off" invalid={!!errors.legalName} {...register('legalName', { validate: (v) => mode !== 'new' || partyType !== 'ORGANISATION' || !!v.trim() || 'Enter the legal name' })} />
            </Field>
          )}
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Mobile" htmlFor="book-mobile" required error={errors.mobile?.message}>
              <TextInput
                id="book-mobile"
                placeholder="e.g. 9876543210"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                invalid={!!errors.mobile}
                {...register('mobile', {
                  validate: (v) => mode !== 'new' || !!v.trim() || 'Enter mobile number',
                  pattern: { value: /^\+?[0-9\s-]{10,16}$/, message: 'Enter a valid mobile number' },
                })}
              />
            </Field>
            <Field label="Email" htmlFor="book-email" error={errors.email?.message}>
              <TextInput id="book-email" placeholder="e.g. name@example.com" type="email" inputMode="email" autoComplete="off" invalid={!!errors.email} {...register('email', { pattern: { value: /^\S+@\S+\.\S+$/, message: 'Enter a valid email' } })} />
            </Field>
          </div>
        </>
      )}
    </section>
  );
}

interface BodyProps {
  /** The premium schedule and current payment, shown at the end of the PREMIUM section. */
  paymentSection: ReactNode;
  policyCopy?:FileValue;
  extraction?:ExtractionView;
  readingEnabled:boolean;
  lob: Lob;
  header: ReturnType<typeof useForm<Header>>;
  full: boolean;
  setFull: (on: boolean) => void;
  raw: Pick<ReturnType<typeof useFormDefinition>, 'data' | 'isLoading' | 'error'>;
  registry: ReturnType<typeof useForm<FormValues>>;
  banner?: string;
  proposerType: PartyType;
  proposerPrefill: { first?: string; last?: string; company?: string; mobile?: string; email?: string };
  context: FormContext;
  lobPicker: ReactNode;
  proposer: ReactNode;
  businessTypes: BusinessType[];
  onOpenFile: (f: FileValue) => void;
  choiceDataRef: { current: ChoiceData | undefined };
  chosenProductRef: { current: { certificateUnderMaster: boolean } | undefined };
}

function BookBody({ lob, header, full, setFull, raw, registry, banner, proposerPrefill, context, lobPicker, proposer, businessTypes, onOpenFile, choiceDataRef, chosenProductRef,policyCopy,extraction,readingEnabled,paymentSection }: BodyProps) {
  const toast=useToast();
  const queryClient=useQueryClient();
  const data = useChoiceData(lob,true);
  const [refreshing,setRefreshing]=useState(false);
  /** Products and insurers added since the sheet opened, without a reload (which would lose the reading). */
  async function recheckCatalogue(){
    setRefreshing(true);
    try{await Promise.all([queryClient.refetchQueries({queryKey:['insurance-products',lob]}),queryClient.refetchQueries({queryKey:['insurers']})]);}
    finally{setRefreshing(false);}
  }
  const [replaceOpen,setReplaceOpen]=useState(false);
  const headerPrefills=useRef(new Map<string,unknown>());
  choiceDataRef.current = data;
  const choice = header.control as unknown as Control<ProductChoiceValues>;
  const [insurerId, productId, planTypeCode] = useWatch({ control: header.control, name: ['insurerId', 'productId', 'planTypeCode'] });
  const [variantId,unresolvedReason]=useWatch({control:header.control,name:['variantId','unresolvedVariantReason']});
  useWatch({control:header.control,name:['productUin','productName','correctedVariantName','correctedVariantCode']});
  usePlanCoverDates(registry, lob, planTypeCode);
  useEffect(()=>{if(unresolvedReason)header.setValue('variantId','');},[unresolvedReason,header]);
  useEffect(()=>{if(variantId)header.setValue('unresolvedVariantReason','');},[variantId,header]);
  const { product } = useChosenProduct(data.offered, insurerId, productId, planTypeCode);
  chosenProductRef.current = product ? { certificateUnderMaster: product.certificateUnderMaster } : undefined;
  const certificate = !!product?.certificateUnderMaster;

  // The certificate number only (and then required) for a product sold under a master, as the server rules.
  const def = useMemo<FormDefinition | undefined>(
    () =>
      raw.data && {
        ...raw.data,
        sections: raw.data.sections.map((s) => ({
          ...s,
          fields: s.fields.filter((f) => (f.key !== 'certificate_number' || certificate)&&(!readingEnabled||f.key!=='policy_document')).map((f) => (f.key === 'certificate_number' ? { ...f, requiredOn: ['ISSUE' as const] } : f)),
        })),
      },
    [raw.data, certificate,readingEnabled],
  );

  // A new definition (quick ↔ full) keeps what was typed and adds the other fields blank.
  useEffect(() => {
    if (def) {
      const previous=registry.getValues();
      const filled=emptyValues(def,previous,'ISSUE');
      const kept={...previous};
      for(const [code,section]of Object.entries(filled))kept[code]={...section,
        values:{...previous[code]?.values,...section.values},
        ...(section.items?{items:section.items.map((item,index)=>({...item,values:{...previous[code]?.items?.[index]?.values,...item.values}}))}:{})};
      registry.reset(kept,{keepErrors:false,keepDirty:true});
    }
  }, [def, registry]);

  // The proposer's name, mobile and email come from the customer chosen above.
  useEffect(() => {
    if (!def?.sections.some((s) => s.code === 'PROPOSER')) return;
    const set = (key: string, v?: string) => {
      const section = def.sections.find((s) => s.code === 'PROPOSER');
      const path=fieldPath('PROPOSER',key) as Path<FormValues>;
      if(registry.getFieldState(path).isDirty&&registry.getValues(path)!==headerPrefills.current.get(key))return;
      const headerKeys:Record<string,Path<Header>>={proposer_first_name:'firstName',proposer_last_name:'lastName',proposer_company_name:'legalName',proposer_mobile:'mobile',proposer_email:'email'};
      const edited=!!headerKeys[key]&&header.getFieldState(headerKeys[key]).isDirty;
      if(!edited&&extraction?.annotations.some(a=>a.section==='PROPOSER'&&a.key===key&&a.normalizedValue!=null))return;
      if (section?.fields.some((f) => f.key === key)) {
        const value=(v??'')||null;
        registry.setValue(path,value as never,{shouldDirty:edited});headerPrefills.current.set(key,value);
      }
    };
    set('proposer_first_name', proposerPrefill.first);
    set('proposer_last_name', proposerPrefill.last);
    set('proposer_company_name', proposerPrefill.company);
    set('proposer_mobile', proposerPrefill.mobile);
    set('proposer_email', proposerPrefill.email);
  }, [def, registry, proposerPrefill.first, proposerPrefill.last, proposerPrefill.company, proposerPrefill.mobile, proposerPrefill.email,extraction]);

  // An auto-filled (not typed) UIN follows the choice: the printed one belongs to the document and always wins;
  // otherwise the product's one known UIN, and none when the product is blank. A typed UIN stays.
  useEffect(()=>{
    if(header.getFieldState('productUin').isDirty)return;
    const printed=cleanUin(extraction?.header.uin?.value);
    if(printed){header.setValue('productUin',printed);return;}
    const known=[...new Set((product?(product.versions??(product.currentVersion?[product.currentVersion]:[])):[]).map(v=>v.uin))];
    header.setValue('productUin',known.length===1?known[0]:(header.formState.defaultValues?.productUin??''));
  },[product,insurerId,lob,header,extraction]);
  // The same for the name of a product the catalogue lacks: the printed one until typed over. It stays (hidden, not sent) while a product is chosen, so un-picking brings it back.
  useEffect(()=>{
    if(header.getFieldState('productName').isDirty)return;
    header.setValue('productName',extraction&&extraction.lob===lob?cleanProductName(extraction.result.catalogue?.productName??extraction.header.product_name?.value):(header.formState.defaultValues?.productName??''));
  },[insurerId,lob,header,extraction]);

  const {conflicts,replaceEdited}=useExtractionPrefill({extraction,def,lob,data,businessTypes,header,registry,full,setFull});
  const suggestions=extraction&&hasExtractionSuggestions(extraction)?extraction:undefined;
  const suggestedBusiness=suggestions&&suggestions.lob===lob?(suggestions.result.businessType?.code??(suggestions.result.warnings?.some(w=>w.code==='BUSINESS_TYPE_NOT_ALLOWED')?undefined:suggestions.header.business_type?.value)):undefined;
  const matched=suggestions&&suggestions.lob===lob?suggestions:undefined;
  const businessCheck=(matched?.result.warnings??[]).filter(w=>w.code==='BUSINESS_TYPE_CHECK'||w.code==='BUSINESS_TYPE_NOT_ALLOWED').map(w=>w.message).join(' ')||undefined;
  const businessHint=[suggestedBusiness && header.watch('businessType') === suggestedBusiness && !header.getFieldState('businessType').isDirty ? 'Suggested from the policy copy — review' : undefined, businessCheck].filter(Boolean).join(' ')||undefined;

  // The policy copy (or the form's policy PDF) sits beside the form on desktop; phones open it in a new tab.
  const isDesktop = useIsDesktop();
  const [sourcePage, setSourcePage] = useState(1);
  const pdfPath = useMemo(() => {
    for (const s of def?.sections ?? []) {
      if (s.repeatable) continue;
      const f = s.fields.find((x) => x.valueType === 'FILE' && x.uiConfig?.documentType === 'POLICY_DOCUMENT');
      if (f) return fieldPath(s.code, f.key);
    }
    return undefined;
  }, [def]);
  const pdfFiles = useWatch({ control: registry.control, name: (pdfPath ?? '__none') as Path<FormValues> }) as unknown as FileValue[] | undefined;
  const pdf = policyCopy ?? (Array.isArray(pdfFiles) ? pdfFiles[0] : undefined);
  useEffect(() => setSourcePage(1), [pdf?.id]);
  const besideForm = isDesktop && !!pdf;
  function viewEvidence(page: number) {
    if (besideForm) setSourcePage(page);
    else if (pdf) void openDocument(pdf.id, page).catch((error) => toast(problemMessage(error), 'error'));
  }
  function labelOf(section:string,key:string){
    return def?.sections.find(s=>s.code===section)?.fields.find(f=>f.key===key)?.label??key.replaceAll('_',' ');
  }
  /** Focus the field behind a review entry, finding repeated items by their stable key. */
  function jumpTo(target:ReviewTarget){
    let index:number|undefined;
    if(target.itemKey){
      const items=registry.getValues()[target.section]?.items??[];
      const found=items.findIndex(item=>item.id===target.itemKey);
      if(found<0)return;
      index=found;
    }
    // Registry inputs use their form path as id.
    const input=document.getElementById(fieldPath(target.section,target.key,index));
    input?.scrollIntoView({block:'center'});
    input?.focus();
    if(target.page&&besideForm)setSourcePage(target.page);
  }

  return (
    <div className={besideForm ? 'grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-8' : undefined}>
      <div className="flex min-w-0 flex-col gap-5">
        {banner && <Alert>{banner}</Alert>}
        {extraction?.lob&&extraction.lob!==lob&&<Alert>
          This copy was identified as {LOB[extraction.lob]??extraction.lob}, so its suggestions use that line of business.{' '}
          <Button variant="secondary" onClick={()=>header.setValue('lob',extraction.lob!,{shouldDirty:true})}>Switch to {LOB[extraction.lob]??extraction.lob}</Button>
        </Alert>}
        {extraction?.lob&&extraction.lob!==lob&&suggestions&&fallbackWarnings(suggestions).map(w=><p key={w.code+w.message} className="text-sm text-muted">{w.message}</p>)}
        {conflicts&&<Alert tone="info">Your edited fields were preserved. <Button variant="ghost" onClick={()=>setReplaceOpen(true)}>Replace edited fields with suggestions</Button></Alert>}
        {suggestions&&suggestions.lob===lob&&<ExtractionReview extraction={suggestions} labelOf={labelOf} onJump={jumpTo}/>}
        {proposer}
        <section aria-labelledby="book-product" className="flex flex-col gap-4 rounded-xl border border-line p-4 sm:p-6">
          <h3 id="book-product" className="font-semibold">
            Product
          </h3>
          {suggestions&&<div className="text-sm" aria-label="Details read from policy">
            <dl className="grid gap-1">
              <div><dt className="inline text-muted">Printed insurer: </dt><dd className="inline">{String(suggestions.header.insurer?.value??'Not read')}</dd></div>
              <div><dt className="inline text-muted">Printed product: </dt><dd className="inline">{String(suggestions.header.product_name?.value??'Not read')}</dd></div>
              {lob&&LOB_INFO[lob as Lob]?.group!=='MOTOR'&&<div><dt className="inline text-muted">Insured members read: </dt><dd className="inline">{suggestions.result.memberCount??suggestions.result.sections?.INSURED_MEMBER?.items?.length??0}</dd></div>}
            </dl>
            {matched?.result.catalogue?.uinStatus==='UNMATCHED'&&<p className="mt-2 text-warn">{matched.result.catalogue.matches.some(m=>m.matchedBy==='NAME')
                ?'The printed UIN is not in the catalogue; the product was matched by name — review it. Booking can continue. '
                :'The printed UIN is not in the product catalogue. Booking can continue: choose the product, or leave it blank. If an administrator adds it, check again — no need to reload. '}
              <Button variant="ghost" loading={refreshing} onClick={()=>void recheckCatalogue()}>Check the catalogue again</Button></p>}
            {warningsFor(matched,'product').map(w=><p key={w.code+w.message} className="mt-2 text-warn">{w.message}</p>)}
            {matched?.result.planType?.reviewRequired&&<p className="mt-2 text-warn">{matched.result.planType.source==='MEMBER_ALLOCATIONS'
              ?'The suggested plan is based on separate member sums insured. Confirm the plan type and each member’s cover against the copy.'
              :'The plan type is not printed as such on the copy; it was worked out from the cover details. Confirm it against the copy.'}</p>}
          </div>}
          {lobPicker}
          {!LOB_INFO[lob]?.casesEnabled ? (
            <Alert tone="info">{LOB[lob]} is not enabled for bookings yet.</Alert>
          ) : (
            <ProductChoiceFields
              booking
              lob={lob}
              control={choice}
              setValue={header.setValue as unknown as Parameters<typeof ProductChoiceFields>[0]['setValue']}
              data={data}
              between={
                <SelectField
                  control={header.control}
                  name="businessType"
                  label="Business type"
                  placeholder="Choose the business type"
                  options={businessTypes.map((b) => ({ value: b, label: BUSINESS_TYPE[b] }))}
                  rules={{ required: 'Choose the business type' }}
                  hint={businessHint}
                />
              }
            />
          )}
          {product&&product.variants.length>0&&<SelectField control={header.control} name="unresolvedVariantReason" label="If the variant cannot be selected" placeholder="A variant is selected"
            options={[{value:'NOT_SPECIFIED_ON_POLICY',label:'Variant not specified on policy'},{value:'UNREADABLE_AFTER_REVIEW',label:'Variant unreadable after review'},{value:'NOT_IN_CATALOGUE',label:'Variant not in the catalogue'}]}/>}
          {extraction&&<details className="text-sm"><summary className="min-h-9 cursor-pointer py-2">Correct a misread variant</summary>
            <p className="mb-3 text-muted">Enter only what you can read on the original policy. The UIN above is already editable.</p>
            <div className="grid gap-3">
              <Field label="Corrected printed variant name" htmlFor="corrected-variant-name"><TextInput id="corrected-variant-name" {...header.register('correctedVariantName')}/></Field>
              <Field label="Corrected printed variant code" htmlFor="corrected-variant-code"><TextInput id="corrected-variant-code" {...header.register('correctedVariantCode')}/></Field></div>
          </details>}
          {extraction?.annotations.filter(a=>a.section==='HEADER'&&a.reading).map(a=>{
            const headerField:Record<string,Path<Header>>={uin:'productUin',product_name:'productId',insurer:'insurerId',variant_code:'variantId',variant_name:'variantId',plan_type:'planTypeCode',business_type:'businessType',lob:'lob'};
            return <div key={a.key} className="text-sm"><span>{a.key.replaceAll('_',' ')}</span><ExtractionEvidence annotation={a} value={a.normalizedValue}
              edited={(headerField[a.key]?header.getFieldState(headerField[a.key]).isDirty:false)
                ||(a.key==='variant_name'&&header.getFieldState('correctedVariantName').isDirty)
                ||(a.key==='variant_code'&&header.getFieldState('correctedVariantCode').isDirty)} onPage={viewEvidence}/></div>;
          })}
          {product && product.variants.length > 0 && <p className="text-[13px] text-muted">Choose the variant printed on the policy — a booking needs it.</p>}
        </section>

        <div className="rounded-xl bg-rail px-4">
          <Switch checked={full} onChange={setFull} label="Full form" hint={full ? 'Every field of the policy, as on a proposal.' : 'Only what a booking needs. Switch on to record everything.'} />
        </div>

        {raw.isLoading ? (
          <PageSpinner />
        ) : !def ? (
          <Alert>{problemMessage(raw.error)}</Alert>
        ) : (
          <RegistryForm definition={def} form={registry} proposerPartyId={header.getValues('partyId') || undefined} action="ISSUE" context={{ ...context, certificate_under_master: certificate ? 'true' : 'false' }} mode="long" sectionNav={!besideForm} onOpenFile={onOpenFile} annotations={extraction?.annotations} onEvidencePage={pdf ? viewEvidence : undefined} afterSection={{ PREMIUM: paymentSection }}/>
        )}
        {def && !def.sections.some((s) => s.code === 'PREMIUM') && paymentSection}
      </div>
      {besideForm ? (
        <aside aria-label="Policy document">
          <div className="sticky top-0"><PdfPane file={pdf} page={sourcePage} onPageChange={setSourcePage} pageCount={extraction?.result.pageCount}/></div>
        </aside>
      ) : !isDesktop && pdf && <div className="mt-6"><MobilePdfLink file={pdf} /></div>}
      <ConfirmDialog open={replaceOpen} onClose={()=>setReplaceOpen(false)} title="Replace edited values with readings?"
        actions={<><Button variant="secondary" onClick={()=>setReplaceOpen(false)}>Keep my edits</Button><Button onClick={()=>{replaceEdited();setReplaceOpen(false);}}>Replace with suggestions</Button></>}>
        This replaces edited suggested fields with the original extracted values. Review them again before booking.
      </ConfirmDialog>
    </div>
  );
}
