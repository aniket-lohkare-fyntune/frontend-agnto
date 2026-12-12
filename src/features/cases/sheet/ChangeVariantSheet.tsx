import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { ApiProblem, problemMessage } from '../../../lib/api';
import { FormSheet } from '../../../ui/FormSheet';
import { SelectField } from '../../../ui/SelectField';
import { useToast } from '../../../ui/Toast';
import { isStale, useChangeProduct } from '../api';
import type { CaseDetail } from '../types';
import { ProductName } from '../ProductName';

/**
 * Operations, while the insurer has the case (submitted, under review): another variant or plan type of the same
 * product, e.g. when the insurer's counter-offer moves the customer to another variant. A different insurer or product
 * means returning the case, or withdrawing it and starting a new one. The choices come from the case itself, so they
 * work even when the product is no longer on sale.
 */
export function ChangeVariantSheet({ detail, onClose }: { detail: CaseDetail; onClose: () => void }) {
  const toast = useToast();
  const change = useChangeProduct(detail.id);
  const variants = detail.variantOptions ?? [];
  const planTypes = detail.planTypeOptions ?? [];
  const [banner, setBanner] = useState<string>();
  const { control, handleSubmit, setError } = useForm<{ variantId: string; planTypeCode: string }>({
    defaultValues: { variantId: detail.variantId ?? '', planTypeCode: detail.planTypeCode ?? '' },
  });

  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      const next = await change.mutateAsync({
        insurerId: detail.insurerId,
        ...(detail.productId ? { productId: detail.productId } : {}),
        ...(v.variantId ? { variantId: v.variantId } : {}),
        ...(v.planTypeCode ? { planTypeCode: v.planTypeCode } : {}),
        ...(detail.businessEntityId ? { businessEntityId: detail.businessEntityId } : {}),
        ...(detail.entityAppointmentId ? { entityAppointmentId: detail.entityAppointmentId } : {}),
        version: detail.version,
      });
      toast(`${detail.caseReference} is now ${[next.planTypeLabel, next.productName, next.variantName].filter(Boolean).join(' · ')}`);
      onClose();
    } catch (e) {
      if (isStale(e)) setBanner('This proposal changed while you were here. The latest version is loaded — check and save again.');
      else if (e instanceof ApiProblem && (e.code === 'VARIANT_NOT_AVAILABLE' || e.code === 'VARIANT_REQUIRED')) setError('variantId', { type: 'server', message: problemMessage(e) });
      else if (e instanceof ApiProblem && (e.code === 'PLAN_TYPE_NOT_OFFERED' || e.code === 'BUSINESS_TYPE_NOT_FOR_PLAN')) setError('planTypeCode', { type: 'server', message: problemMessage(e) });
      else setBanner(problemMessage(e));
    }
  });

  return (
    <FormSheet title="Change variant" submitLabel="Save" onClose={onClose} onSubmit={submit} submitting={change.isPending} banner={banner}>
      <div className="rounded-xl bg-rail px-4 py-3">
        <p className="text-[13px] text-muted">Product</p>
        <p className="font-semibold"><ProductName name={detail.productName} inCatalogue={detail.productNameInCatalogue} /></p>
        <p className="mt-0.5 text-[13px] text-muted">
          {detail.insurerName}. To change the insurer or product, return the proposal to its agent, or withdraw it and start a new one.
        </p>
      </div>
      {variants.length > 0 ? (
        <SelectField
          control={control}
          name="variantId"
          label="Variant"
          placeholder="Choose the variant"
          options={variants.map((x) => ({ value: x.id, label: x.active ? x.name : `${x.name} (withdrawn)` }))}
          rules={{ required: 'Choose the variant' }}
        />
      ) : detail.productId ? (
        <p className="text-sm text-muted">This product has no variants.</p>
      ) : null}
      {planTypes.length > 0 && (
        <SelectField
          control={control}
          name="planTypeCode"
          label="Plan type"
          placeholder="Choose the plan type"
          options={planTypes.map((p) => ({ value: p.code, label: p.label }))}
          rules={{ required: 'Choose the plan type' }}
          hint="Other plan types may need more details before issue."
        />
      )}
    </FormSheet>
  );
}
