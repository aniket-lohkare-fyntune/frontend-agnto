import { cleanUin } from './uin';
import { useEffect, useRef, useState } from 'react';
import type { Path, UseFormReturn } from 'react-hook-form';
import { LOB_INFO, type BusinessType, type Lob } from '../../lib/enums';
import type { ChoiceData } from '../cases/ProductChoiceFields';
import { extractionRevision, hasExtractionSuggestions, type ExtractionView } from '../forms/extraction';
import type { FormDefinition, FormValues } from '../forms/types';
import { fieldPath, inferredBaseFor } from '../forms/values';
import type { Header } from './BookPolicySheet';

/** A printed product name as a field value: trimmed, at most 200 characters. */
export function cleanProductName(printed: unknown): string {
  return typeof printed === 'string' ? printed.trim().slice(0, 200).trim() : '';
}

/** Proposer header fields and the PROPOSER readings that fill them. */
const PROPOSER_FIELDS: { key: Path<Header>; source: string }[] = [
  { key: 'firstName', source: 'proposer_first_name' },
  { key: 'lastName', source: 'proposer_last_name' },
  { key: 'legalName', source: 'proposer_company_name' },
  { key: 'mobile', source: 'proposer_mobile' },
  { key: 'email', source: 'proposer_email' },
];

/**
 * Applies a reading's suggestions to the booking header and form once per suggestion revision. Fields the user
 * edited are kept (and reported as conflicts) unless they explicitly replace them; values a later revision no
 * longer suggests are cleared only if the user never touched them.
 */
export function useExtractionPrefill({ extraction, def, lob, data, businessTypes, header, registry, full, setFull }: {
  extraction?: ExtractionView;
  def?: FormDefinition;
  lob: Lob;
  data: ChoiceData;
  businessTypes: BusinessType[];
  header: UseFormReturn<Header>;
  registry: UseFormReturn<FormValues>;
  full: boolean;
  setFull: (on: boolean) => void;
}) {
  const [conflicts, setConflicts] = useState(false);
  const applied = useRef<string | undefined>(undefined);
  const suggestedFields = useRef(new Set<string>());
  const suggestedProposer = useRef(new Set<Path<Header>>());
  const suggestionSource = useRef<string | undefined>(undefined);
  useEffect(() => { if (!extraction) setConflicts(false); }, [extraction]);

  function apply(replace = false) {
    if (!extraction || !hasExtractionSuggestions(extraction) || !def || extraction.lob !== lob || !data.offered) return;
    const result = extraction.result;
    if (suggestionSource.current !== extraction.id) {
      suggestedFields.current.clear();
      suggestedProposer.current.clear();
      suggestionSource.current = extraction.id;
    }
    let skipped = false;
    const setHeader = (key: Path<Header>, value: string) => {
      if (!replace && header.getFieldState(key).isDirty) { skipped = true; return; }
      header.setValue(key, value, { shouldDirty: false });
    };
    const samePlan = (code: string, label: string, printed?: unknown) =>
      typeof printed === 'string' && (code.toLowerCase() === printed.toLowerCase() || label.toLowerCase() === printed.toLowerCase());

    // Catalogue: insurer, product/version/variant and plan only from unambiguous matches.
    const matches = result.catalogue?.matches ?? [];
    const sameLob = matches.filter(m => m.lob === lob);
    const match = sameLob.length === 1 ? sameLob[0] : undefined;
    const insurer = result.catalogue?.insurer;
    if (insurer?.status === 'MATCHED' && insurer.id) setHeader('insurerId', insurer.id);
    // The UIN is plain data: whatever was printed, editable, never checked against the catalogue.
    const printedUin = extraction.header.uin?.value;
    const cleanedUin = cleanUin(printedUin);
    if (cleanedUin) setHeader('productUin', cleanedUin);
    const suggestedPlan = result.planType?.code ?? extraction.header.plan_type?.value;
    const lobPlans = LOB_INFO[lob]?.planTypes.filter(p => samePlan(p.code, p.label, suggestedPlan));
    if (lobPlans?.length === 1) setHeader('planTypeCode', lobPlans[0].code);
    const productFound = !!match && data.offered.some(p => p.id === match.productId);
    // The name of a product the catalogue lacks is derived in BookPolicySheet (one place), not here.
    if (match && productFound) {
      setHeader('insurerId', match.insurerId);
      setHeader('productId', match.productId);
      if (match.variants.length === 1) setHeader('variantId', match.variants[0].id);
      const plans = data.offered.find(p => p.id === match.productId)?.planTypes
        .filter(p => samePlan(p.code, p.label, extraction.header.plan_type?.value));
      if (plans?.length === 1) setHeader('planTypeCode', plans[0].code);
    }
    const business = result.businessType?.code ?? (result.warnings?.some(w => w.code === 'BUSINESS_TYPE_NOT_ALLOWED') ? undefined : extraction.header.business_type?.value);
    if (typeof business === 'string' && businessTypes.includes(business as BusinessType)) setHeader('businessType', business);

    // A later revision that dropped a suggestion clears it, unless the user typed there.
    for (const a of extraction.annotations) {
      const path = fieldPath(a.section, a.key) as Path<FormValues>;
      if (!a.itemKey && a.section !== 'HEADER' && a.normalizedValue == null && suggestedFields.current.has(path)
        && !registry.getFieldState(path).isDirty) registry.setValue(path, '' as never);
    }

    // Proposer: suggest a new customer only when none is chosen.
    const sections = result.sections ?? {};
    const proposed = sections.PROPOSER?.values;
    if (!header.getValues('partyId')) for (const f of PROPOSER_FIELDS)
      if (proposed?.[f.source] == null && suggestedProposer.current.has(f.key)) setHeader(f.key, '');
    if (!header.getValues('partyId') && PROPOSER_FIELDS.some(f => proposed?.[f.source])) {
      setHeader('proposerMode', 'new');
      if (proposed?.proposer_company_name) setHeader('partyType', 'ORGANISATION');
      for (const f of PROPOSER_FIELDS) {
        const value = proposed?.[f.source];
        if (typeof value === 'string') { setHeader(f.key, value); suggestedProposer.current.add(f.key); }
      }
    }

    // Sections: scalar fields one by one; repeated items as a whole, never partially.
    const repeated: FormValues = {};
    for (const [code, section] of Object.entries(sections)) {
      const defined = def.sections.find(s => s.code === code);
      if (!defined) continue;
      if (section.items?.length) {
        if (!replace && registry.formState.dirtyFields[code]) { skipped = true; continue; }
        repeated[code] = { ...registry.getValues()[code], items: section.items };
      } else for (const [key, value] of Object.entries(section.values ?? {})) {
        if (value == null || !defined.fields.some(f => f.key === key)) continue;
        const path = fieldPath(code, key) as Path<FormValues>;
        if (!replace && registry.getFieldState(path).isDirty) { skipped = true; continue; }
        registry.setValue(path, value as never);
        suggestedFields.current.add(path);
      }
    }
    // A printed net without a base (and no OD/TP split) gives the base; one that was read or typed stays.
    const basePath = fieldPath('PREMIUM', 'base_premium') as Path<FormValues>;
    const base = inferredBaseFor(def, registry.getValues(), {});
    if (base && (replace || !registry.getFieldState(basePath).isDirty)) {
      registry.setValue(basePath, base as never);
      suggestedFields.current.add(basePath);
    }
    if (Object.keys(repeated).length) registry.reset({ ...registry.getValues(), ...repeated }, { keepErrors: true, keepDirty: true });
    setConflicts(skipped);
    applied.current = extractionRevision(extraction);
  }

  useEffect(() => {
    if (!extraction || !hasExtractionSuggestions(extraction) || !def || !data.offered || applied.current === extractionRevision(extraction)) return;
    // Readings outside the quick form need the full form first.
    const keys = new Set(def.sections.flatMap(s => s.fields.map(f => f.key)));
    const sections = Object.values(extraction.result.sections ?? {});
    if (!full && (sections.some(s => (s.items?.length ?? 0) > 0)
      || extraction.annotations.some(a => a.section !== 'HEADER' && a.normalizedValue != null && !keys.has(a.key)))) {
      setFull(true);
      return;
    }
    apply();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extraction, def, data.offered, full, lob]);

  return { conflicts, replaceEdited: () => apply(true) };
}
