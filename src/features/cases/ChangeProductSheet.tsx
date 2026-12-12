import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { ApiProblem, problemMessage } from '../../lib/api';
import { LOB } from '../../lib/enums';
import { FormSheet } from '../../ui/FormSheet';
import { useToast } from '../../ui/Toast';
import { isStale, useChangeProduct } from './api';
import type { CaseAutosave } from './autosave';
import { CHOICE_FIELD_OF, ProductChoiceFields, sellingThrough, useChoiceData, type ProductChoiceValues } from './ProductChoiceFields';
import type { CaseDetail } from './types';

/**
 * Changes a draft's insurer, product, variant and plan type (and restates who we sell through), with the same chooser
 * as Start proposal, opened on the case's current values. The LOB stays; what was filled in stays. Pending autosaves
 * are flushed first so the version sent is current; `onChanged` then reloads the form with the new header.
 */
export function ChangeProductSheet({ detail, engine, onClose, onChanged }: { detail: CaseDetail; engine: CaseAutosave | null; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const change = useChangeProduct(detail.id);
  const data = useChoiceData(detail.lob);
  const [banner, setBanner] = useState<string>();
  const { control, handleSubmit, setValue, setError, clearErrors } = useForm<ProductChoiceValues>({
    defaultValues: {
      insurerId: detail.insurerId,
      productId: detail.productId ?? '',
      // The case's own name only when it is text (a catalogue product's name is not typed text).
      productName: detail.printedProductName ?? (detail.productId || detail.productNameInCatalogue ? '' : (detail.productName ?? '')),
      productUin: detail.productUin ?? '',
      variantId: detail.variantId ?? '',
      planTypeCode: detail.planTypeCode ?? '',
      businessType: detail.businessType,
      businessEntityId: detail.businessEntityId ?? '',
    },
  });
  const [insurerId] = useWatch({ control, name: ['insurerId'] });
  // The case's entity when the picker can't offer it (no entity:read, or no longer active): kept as it is, with its
  // appointment only while the insurer stays the same (the appointment is with that insurer).
  const fixedEntity = !!detail.businessEntityId && !(data.showEntities && data.entities?.some((e) => e.id === detail.businessEntityId));
  const fixedSelling = fixedEntity
    ? {
        businessEntityId: detail.businessEntityId,
        ...(detail.entityAppointmentId && insurerId === detail.insurerId ? { entityAppointmentId: detail.entityAppointmentId } : {}),
      }
    : undefined;

  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    clearErrors();
    // Let any save in flight land first, so the version sent is the current one.
    const saved = (await engine?.flush()) ?? true;
    if (!saved) {
      setBanner('Some changes aren’t saved yet. Check your connection, then try again.');
      return;
    }
    try {
      const next = await change.mutateAsync({
        insurerId: v.insurerId,
        // A blank name clears what the case had (the server keeps an omitted one).
        ...(v.productId ? { productId: v.productId } : v.productName.trim() || detail.printedProductName || (!detail.productId && detail.productName) ? { productName: v.productName.trim() } : {}),
        ...(v.productUin.trim() ? { productUin: v.productUin.trim() } : {}),
        ...(v.variantId ? { variantId: v.variantId } : {}),
        ...(v.planTypeCode ? { planTypeCode: v.planTypeCode } : {}),
        ...(fixedSelling ?? sellingThrough(data.entities, v.businessEntityId, v.insurerId)),
        version: engine?.currentVersion() ?? detail.version,
      });
      toast(`Now ${[next.planTypeLabel, next.productName, next.variantName].filter(Boolean).join(' · ')} with ${next.insurerName ?? 'the insurer'}`);
      onClose();
      onChanged();
    } catch (e) {
      if (isStale(e)) {
        setBanner('Someone else changed this proposal. We’ve loaded the latest copy; check the choices and try again.');
        await engine?.refresh();
        return;
      }
      const field = e instanceof ApiProblem && e.code ? CHOICE_FIELD_OF[e.code] : undefined;
      // A read-only entity has no field on screen to carry the error, so it goes to the banner.
      const hidden = field === 'businessType'
        || (fixedEntity && field === 'businessEntityId');
      if (field && !hidden) setError(field, { type: 'server', message: problemMessage(e) });
      else setBanner(problemMessage(e));
    }
  });

  return (
    <FormSheet
      title="Change product"
      submitLabel="Change product"
      onClose={onClose}
      onSubmit={submit}
      submitting={change.isPending}
      submitDisabled={data.loading || !insurerId}
      banner={banner}
    >
      <div className="rounded-xl bg-rail px-4 py-3">
        <p className="text-[13px] text-muted">Line of business</p>
        <p className="font-semibold">{LOB[detail.lob]}</p>
        <p className="mt-0.5 text-[13px] text-muted">Stays the same. Everything filled in so far is kept.</p>
      </div>
      <ProductChoiceFields
        lob={detail.lob}
        control={control}
        setValue={setValue}
        data={data}
        sellingThrough={
          fixedEntity && !data.loading ? (
            <div className="rounded-xl bg-rail px-4 py-3">
              <p className="text-[13px] text-muted">Selling through</p>
              <p className="font-semibold">The entity recorded on this proposal</p>
              <p className="mt-0.5 text-[13px] text-muted">
                {detail.entityAppointmentId && insurerId !== detail.insurerId
                  ? 'Kept. Its appointment is with the previous insurer, so the proposal records the entity only.'
                  : 'Kept as it is.'}
              </p>
            </div>
          ) : undefined
        }
      />
    </FormSheet>
  );
}
