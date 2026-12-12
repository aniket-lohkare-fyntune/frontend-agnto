import {
  appointmentCodeLabel,
  appointmentLine,
  useAppointmentNames,
} from "../entities/appointment";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useController, useWatch, type Control, type UseFormSetValue } from "react-hook-form";
import { problemMessage } from "../../lib/api";
import { PERMS, useAuth } from "../../lib/auth";
import {
  businessTypesFor,
  businessTypesWithPlans,
  ENTITY_TYPE,
  LOB,
  LOB_INFO,
  planTypesFor,
  type BusinessType,
  type Lob,
} from "../../lib/enums";
import { Alert } from "../../ui/Alert";
import { Field } from "../../ui/Field";
import { TextInput } from "../../ui/TextInput";
import { UIN_RULE } from "../policies/uin";
import { ProductCombo } from "./ProductCombo";
import { SearchSelectField, type SearchOption } from "../../ui/SearchSelect";
import { SelectField } from "../../ui/SelectField";
import { PageSpinner } from "../../ui/Spinner";
import type { BusinessEntity } from "../entities/api";
import {
  appointmentWith,
  useLobInsurers,
  useOfferedProducts,
  useSellingEntities,
} from "./api";
import type { OfferedProduct } from "./types";

/** The chooser's values: what a case is sold as (start, and changing a draft's product). */
export interface ProductChoiceValues {
  insurerId: string;
  productId: string;
  /** A product the catalogue lacks, as typed or printed; sent only while no catalogue product is chosen. */
  productName: string;
  /** The UIN as plain data (optional). */
  productUin: string;
  variantId: string;
  planTypeCode: string;
  businessType: string;
  businessEntityId: string;
}

/** Problem codes that belong to one choice; anything else goes in the banner. */
export const CHOICE_FIELD_OF: Record<string, keyof ProductChoiceValues> = {
  INSURER_NOT_AVAILABLE: "insurerId",
  PRODUCT_MISMATCH: "productId",
  PRODUCT_NOT_AVAILABLE: "productId",
  VARIANT_NOT_AVAILABLE: "variantId",
  VARIANT_REQUIRED: "variantId",
  PLAN_TYPE_REQUIRED: "planTypeCode",
  PLAN_TYPE_NOT_OFFERED: "planTypeCode",
  BUSINESS_TYPE_NOT_ALLOWED: "businessType",
  BUSINESS_TYPE_NOT_FOR_PLAN: "businessType",
  APPOINTMENT_MISMATCH: "businessEntityId",
};

/** The lists the chooser offers for a LOB: insurers (appointed first), products on sale and selling entities. */
export function useChoiceData(lob: Lob, booking = false) {
  const { can } = useAuth();
  const entities = useSellingEntities(can(PERMS.entityRead));
  const insurers = useLobInsurers(lob, entities.data);
  const offered = useOfferedProducts(lob, undefined, booking);
  const showEntities =
    can(PERMS.entityRead) && (entities.data?.length ?? 0) > 0;
  const loading = insurers.isLoading || offered.isLoading;
  const loadError = insurers.error ?? offered.error;
  return {
    entities: entities.data,
    insurers: insurers.data,
    offered: offered.data,
    showEntities,
    loading,
    loadError,
  };
}

export type ChoiceData = ReturnType<typeof useChoiceData>;

/** "Selling through": the entity, and its active appointment with the chosen insurer when it has one. */
export function sellingThrough(
  entities: BusinessEntity[] | undefined,
  entityId: string,
  insurerId: string,
) {
  const entity = entities?.find((e) => e.id === entityId);
  const appt = entity ? appointmentWith(entity, insurerId) : undefined;
  return {
    ...(entity ? { businessEntityId: entity.id } : {}),
    ...(appt ? { entityAppointmentId: appt.id } : {}),
  };
}

/**
 * The insurer's products that offer the chosen plan type (all of them before a plan is chosen, or when the LOB has
 * none), and the one the chooser points at. The product is optional.
 */
export function useChosenProduct(
  offered: OfferedProduct[] | undefined,
  insurerId: string,
  productId: string,
  planTypeCode = "",
) {
  return useMemo(() => {
    const products = (offered ?? []).filter(
      (p) =>
        p.insurerId === insurerId &&
        (!planTypeCode || p.planTypes.some((t) => t.code === planTypeCode)),
    );
    const product = products.find((p) => p.id === productId);
    return { products, product };
  }, [offered, insurerId, productId, planTypeCode]);
}

interface Props {
  booking?: boolean;
  lob: Lob;
  control: Control<ProductChoiceValues>;
  setValue: UseFormSetValue<ProductChoiceValues>;
  data: ChoiceData;
  /**
   * The business type picker. Rendered between the variant and "selling through", or first when `businessTypeFirst`.
   */
  between?: ReactNode;
  /**
   * Business type first: `between` (the business type picker) renders before the plan type and the plan types offered
   * are the ones the chosen business type can be sold as, instead of the other way round.
   */
  businessTypeFirst?: boolean;
  /** Shown instead of the "selling through" picker (a case's entity the picker can't offer). */
  sellingThrough?: ReactNode;
}

/**
 * Plan type → insurer → product (optional) → variant → business type → selling through, each offering only valid
 * values: the plan type comes from the LOB catalogue, products are the insurer's that offer it and business types the
 * ones it allows. With `businessTypeFirst` the business type comes first instead (only those some plan type can be
 * sold as) and the plan types are the ones it allows. A choice that no longer fits the ones above it is cleared; one
 * that still fits is kept, so the chooser can open on a case's current values.
 */
export function ProductChoiceFields({
  lob,
  control,
  setValue,
  data,
  between,
  businessTypeFirst = false,
  sellingThrough,
  booking = false,
}: Props) {
  const names = useAppointmentNames();
  const [insurerId, productId, productName, variantId, planTypeCode, businessType, entityId] = useWatch({
    control,
    name: ['insurerId', 'productId', 'productName', 'variantId', 'planTypeCode', 'businessType', 'businessEntityId'],
  });
  const productField = useController({ control, name: 'productId' });
  const nameNow = useRef(productName ?? '');
  nameNow.current = productName ?? '';
  // Changing the insurer from one to another drops the product choice and the typed name with it.
  const lastInsurer = useRef(insurerId);
  useEffect(() => {
    if (lastInsurer.current && lastInsurer.current !== insurerId) setValue('productName', '');
    lastInsurer.current = insurerId;
  }, [insurerId, setValue]);
  const uinField = useController({ control, name: 'productUin', rules: UIN_RULE });
  const planTypes = useMemo(
    () =>
      businessTypeFirst
        ? planTypesFor(lob, businessType as BusinessType | undefined)
        : (LOB_INFO[lob]?.planTypes ?? []),
    [lob, businessType, businessTypeFirst],
  );
  const { products, product } = useChosenProduct(data.offered, insurerId, productId, planTypeCode);
  const variants = useMemo(() => product?.variants ?? [], [product]);
  // Business type first: the list doesn't depend on the plan, so a plan change doesn't rebuild it.
  const planForBusinessTypes = businessTypeFirst ? undefined : planTypeCode;
  const businessTypes = useMemo(
    () =>
      businessTypeFirst
        ? businessTypesWithPlans(lob)
        : businessTypesFor(lob, planForBusinessTypes),
    [lob, planForBusinessTypes, businessTypeFirst],
  );

  useEffect(() => {
    if (planTypeCode && !planTypes.some((p) => p.code === planTypeCode))
      setValue("planTypeCode", "");
  }, [planTypes, planTypeCode, setValue]);
  useEffect(() => {
    if (businessType && !businessTypes.includes(businessType as never))
      setValue(
        "businessType",
        businessTypes.length === 1 ? businessTypes[0] : "",
      );
  }, [businessTypes, businessType, setValue]);
  // Until the offered products are loaded nothing is known to be invalid: clearing then would wipe the values the
  // chooser opened with (a case's current product).
  const ready = !!data.offered;
  useEffect(() => {
    if (ready && productId && !products.some((p) => p.id === productId))
      setValue("productId", "");
  }, [ready, products, productId, setValue]);
  useEffect(() => {
    if (ready && !variants.some((v) => v.id === variantId))
      setValue(
        "variantId",
        !booking && variants.length === 1 ? variants[0].id : "",
      );
  }, [ready, variants, variantId, setValue, booking]);

  const insurerOptions: SearchOption[] = useMemo(() => {
    const list: { id: string; name: string; appointed: boolean }[] = [
      ...(data.insurers ?? []),
    ].sort((a, b) => Number(b.appointed) - Number(a.appointed));
    if (booking)
      for (const product of data.offered ?? []) {
        if (!list.some((i) => i.id === product.insurerId))
          list.push({
            id: product.insurerId,
            name: product.insurerName,
            appointed: false,
          });
      }
    const anyAppointed = list.some((i) => i.appointed);
    return list.map((i) => ({
      value: i.id,
      label: i.name,
      group: anyAppointed ? (i.appointed ? "Appointed" : "Others") : undefined,
    }));
  }, [data.insurers, data.offered, booking]);

  const productOptions: SearchOption[] = products.map((p) => ({
    value: p.id,
    label: `${p.name}${p.status === "WITHDRAWN" ? " · Withdrawn" : ""}`,
    description:
      [
        p.currentVersion?.uin ? `UIN ${p.currentVersion.uin}` : undefined,
        p.variants.length ? `${p.variants.length} variants` : undefined,
      ]
        .filter(Boolean)
        .join(" · ") || undefined,
  }));

  const entityOptions: SearchOption[] = useMemo(
    () =>
      (data.entities ?? [])
        .map((e) => ({
          e,
          appt: insurerId ? appointmentWith(e, insurerId) : undefined,
        }))
        .sort((a, b) => Number(!!b.appt) - Number(!!a.appt))
        .map(({ e, appt }) => ({
          value: e.id,
          label: `${e.name} · ${ENTITY_TYPE[e.type]}${e.licenceNumber ? ` · ${e.licenceNumber}` : ""}`,
          group: insurerId
            ? appt
              ? "Appointed with this insurer"
              : "Other entities"
            : undefined,
          description: `${appointmentLine(e, names)} · ${appointmentCodeLabel(e.type)}: ${appt?.appointmentCode || e.appointmentCode || "Code pending"}`,
        })),
    [data.entities, insurerId, names],
  );

  if (data.loading) return <PageSpinner />;
  if (data.loadError) return <Alert>{problemMessage(data.loadError)}</Alert>;
  if (insurerOptions.length === 0)
    return (
      <Alert tone="info">
        No insurers can sell {LOB[lob]} yet. Ask your admin to check the insurer
        list for this line of business.
      </Alert>
    );

  return (
    <>
      {businessTypeFirst && between}

      {planTypes.length > 0 && (
        <SearchSelectField
          control={control}
          name="planTypeCode"
          label="Plan type"
          options={planTypes.map((p) => ({ value: p.code, label: p.label }))}
          placeholder="Type to search plan types"
          rules={{ required: "Choose the plan type" }}
          clearable
        />
      )}

      <SearchSelectField
        control={control}
        name="insurerId"
        label="Insurer"
        options={insurerOptions}
        placeholder="Type to search insurers"
        rules={{ required: "Choose the insurer" }}
        clearable
      />

      {insurerId && (
        <Field
          label="Product (optional)"
          htmlFor="product-name"
          error={productField.fieldState.error?.message}
          hint={booking ? 'Pick it from the catalogue, or type the name as printed on the policy.' : 'Pick it from the catalogue, or type the name. Leave empty if you don’t know it yet.'}
        >
          <ProductCombo
            id="product-name"
            productId={productId}
            productName={productName ?? ''}
            options={productOptions}
            invalid={!!productField.fieldState.error}
            onChange={(next) => {
              setValue('productId', next.productId, { shouldDirty: true });
              if (next.productName !== nameNow.current) setValue('productName', next.productName, { shouldDirty: true });
            }}
          />
        </Field>
      )}
      {insurerId && (
        <Field label="UIN (optional)" htmlFor="product-uin" error={uinField.fieldState.error?.message} hint="As printed on the policy. It never has to match the catalogue.">
          <TextInput
            id="product-uin"
            autoCapitalize="characters"
            maxLength={40}
            invalid={!!uinField.fieldState.error}
            value={uinField.field.value ?? ''}
            onChange={uinField.field.onChange}
            onBlur={uinField.field.onBlur}
          />
        </Field>
      )}

      {product && variants.length > 0 && (
        <SelectField
          control={control}
          name="variantId"
          label="Variant"
          placeholder="Not chosen yet"
          options={variants.map((v) => ({
            value: v.id,
            label: `${v.name}${v.status === "WITHDRAWN" ? " · Withdrawn" : ""}`,
          }))}
          hint="You can leave it for now, but it’s needed before you submit."
        />
      )}

      {!businessTypeFirst && between}

      {sellingThrough ??
        (data.showEntities && (
          <SearchSelectField
            control={control}
            name="businessEntityId"
            label="Selling through (optional)"
            options={entityOptions}
            placeholder="Agency, POS or partner"
            clearable
            hint={
              entityId &&
              insurerId &&
              !entityOptions
                .find((o) => o.value === entityId)
                ?.group?.startsWith("Appointed")
                ? "This entity has no active appointment with the insurer; the case records the entity only."
                : "Leave empty when you sell directly."
            }
          />
        ))}
    </>
  );
}
