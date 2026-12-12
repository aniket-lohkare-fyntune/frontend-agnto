import { Radio, RadioGroup } from '@headlessui/react';
import { useMemo, type ReactNode } from 'react';
import { useController, useFormContext, useWatch, type Path } from 'react-hook-form';
import { DateInput } from '../../ui/DateField';
import { Field } from '../../ui/Field';
import { FileDrop, type UploadFn } from '../../ui/FileDrop';
import { MultiOptionSelect } from '../../ui/MultiOptionSelect';
import { MoneyInput, NumberInput, PercentInput } from '../../ui/NumberField';
import { OptionSelect } from '../../ui/OptionSelect';
import { SearchSelect } from '../../ui/SearchSelect';
import { Switch } from '../../ui/Switch';
import { TextArea, TextInput } from '../../ui/TextInput';
import { useRegistry } from './context';
import type { FieldValue, FileValue, FormContext, FormField, FormSection, FormValues, ItemValues, ReferenceValue, ValidationKind } from './types';
import { uppercaseChassisNumber } from './chassisNumber';
import { fieldProblem, isFieldRequired, premiumTotalProblem, UPPERCASE_KINDS } from './validation';
import { COMPUTED_PREMIUM_KEYS, fieldPath, fieldVisible, formContextFor, isMultiReference, itemTitle, LOCAL_SOURCE_SECTIONS, premiumAmounts, premiumTotalsMatch } from './values';

interface Props {
  section: FormSection;
  field: FormField;
  /** Item index in a repeatable section. */
  index?: number;
  /** Shown read-only although editable (e.g. an insured member who is the proposer). */
  locked?: boolean;
}

/** Whether a field takes the full row on desktop. */
export function isFullWidth(f: FormField): boolean {
  if (f.uiConfig?.span) return f.uiConfig.span === 'full';
  return (f.valueType === 'TEXT' && f.uiConfig?.widget === 'textarea') || (f.valueType === 'BOOLEAN' && f.uiConfig?.widget !== 'radio');
}

/** Fields whose options hang off `key`, directly or through a chain (make → model → variant). */
function dependentsOf(section: FormSection, key: string): string[] {
  const out: string[] = [];
  const walk = (k: string) => {
    for (const f of section.fields) {
      if (f.options?.parentKey === k && !out.includes(f.key)) {
        out.push(f.key);
        walk(f.key);
      }
    }
  };
  walk(key);
  return out;
}

const TEXT_INPUT_MODE: Partial<Record<string, { inputMode: 'tel' | 'email' | 'numeric'; maxLength?: number; autoComplete?: string }>> = {
  MOBILE: { inputMode: 'tel', maxLength: 10, autoComplete: 'tel-national' },
  EMAIL: { inputMode: 'email', autoComplete: 'email' },
  PINCODE: { inputMode: 'numeric', maxLength: 6, autoComplete: 'postal-code' },
  AADHAAR: { inputMode: 'numeric', maxLength: 14 },
};

const TEXT_EXAMPLES: Record<ValidationKind, string> = {
  PAN: 'e.g. ABCDE1234F',
  MOBILE: 'e.g. 9876543210',
  EMAIL: 'e.g. name@example.com',
  PINCODE: 'e.g. 400001',
  GSTIN: 'e.g. 27ABCDE1234F1Z5',
  REGISTRATION_NUMBER: 'e.g. MH01AB1234',
  AADHAAR: 'e.g. 1234 5678 9012',
};

const POLICY_NUMBER_EXAMPLE = 'e.g. POL/2026/001234';

/** One registry field: the control its value type calls for, its label, required marker and error. */
export function RegistryField({ section, field, index, locked }: Props) {
  const reg = useRegistry();
  const { control, getValues, setValue } = useFormContext<FormValues>();
  const name = fieldPath(section.code, field.key, index) as Path<FormValues>;
  const { def, latest } = reg;
  const currentContext = (values: FormValues, context: FormContext) =>
    formContextFor(def, values, section.code, index, context);
  const { field: f, fieldState } = useController({
    control,
    name,
    rules: {
      validate: (value, all) => {
        const problem = fieldProblem(
          field,
          value as FieldValue,
          latest.current.action,
          fieldVisible(def, all, section, field, index, currentContext(all, latest.current.context)),
          isFieldRequired(
            field,
            latest.current.action,
            section.code,
            index === undefined ? all[section.code]?.values : all[section.code]?.items?.[index]?.values,
            currentContext(all, latest.current.context),
          ),
        );
        if (problem) return problem;
        if (section.code === 'PREMIUM' && field.key === 'gross_premium') {
          return premiumTotalProblem(all.PREMIUM?.values, latest.current.action) ?? true;
        }
        return true;
      },
    },
  });
  const nomineeDob = useWatch({
    control,
    name: (section.code === 'NOMINEE' && index !== undefined ? fieldPath(section.code, 'nominee_dob', index) : '__none') as Path<FormValues>,
  });
  const parentKey = field.options?.parentKey;
  const parentValue = useWatch({ control, name: (parentKey ? fieldPath(section.code, parentKey, index) : '__none') as Path<FormValues> }) as ReferenceValue | null | undefined;
  const dependents = useMemo(() => (field.valueType === 'REFERENCE' ? dependentsOf(section, field.key) : []), [section, field]);
  // Form-local source (options.local): the options are the saved items of another section of this form.
  const localSection = field.options?.local ? def.sections.find((s) => s.code === LOCAL_SOURCE_SECTIONS[field.options!.source]) : undefined;
  const localItems = useWatch({ control, name: (localSection ? `${localSection.code}.items` : '__none') as Path<FormValues> }) as unknown as ItemValues[] | undefined;

  const values = getValues();
  const required = isFieldRequired(
    field,
    reg.action,
    section.code,
    index === undefined ? undefined : { nominee_dob: nomineeDob },
    currentContext(values, reg.context),
  );
  const premiumTotal = !!reg.changeField && section.code === 'PREMIUM' && COMPUTED_PREMIUM_KEYS.has(field.key);
  useWatch({ control, name: 'PREMIUM.values' as Path<FormValues>, disabled: !premiumTotal });
  // Net stays editable while the base is only the one inferred from it (it would otherwise lock mid-typing).
  const baseInferred = field.key === 'net_premium' && reg.inferredBase?.current != null
    && values.PREMIUM?.values.base_premium === reg.inferredBase.current;
  const calculated = premiumTotal && !baseInferred && premiumTotalsMatch(premiumAmounts(def, section, values, reg.context), values, field.key as 'net_premium' | 'gross_premium');
  const disabled = reg.readOnly || !field.editable || calculated || !!locked;
  const invalid = !!fieldState.error;
  const error = fieldState.error?.message;
  const span = isFullWidth(field) ? 'md:col-span-2' : '';
  const ui = field.uiConfig ?? {};
  // Paths are plain strings here, so react-hook-form can't infer the value type; it is the field's FieldValue.
  const value = f.value as unknown as FieldValue;
  const set = (v: FieldValue) => {
    if (reg.changeField) reg.changeField(field.key, () => f.onChange(v));
    else f.onChange(v);
  };
  const text = typeof value === 'string' ? value : '';
  const placeholder = field.placeholder?.trim() ? field.placeholder : undefined;
  const label = field.label.replace(/^[A-Z](?=[a-z])/, (initial) => initial.toLowerCase());
  const common = { id: name, name: f.name, onBlur: f.onBlur, disabled, invalid, placeholder };
  const entryProps = { ...common, placeholder: placeholder ?? (disabled ? undefined : `Enter ${label}`) };

  const wrap = (control: ReactNode) => (
    <Field label={field.label} htmlFor={name} required={required} error={error} hint={field.hint} className={span}>
      {control}
    </Field>
  );

  switch (field.valueType) {
    case 'TEXT': {
      const kind = field.validation?.kind;
      const upper = kind && UPPERCASE_KINDS.includes(kind);
      const chassisNumber = section.code === 'VEHICLE' && field.key === 'chassis_number';
      const policyNumber = field.key === 'policy_number' || field.key.endsWith('_policy_number');
      const example = kind ? TEXT_EXAMPLES[kind] : policyNumber ? POLICY_NUMBER_EXAMPLE : undefined;
      const onChange = (v: string) => set(chassisNumber ? uppercaseChassisNumber(v) : upper ? v.toUpperCase() : v);
      if (ui.widget === 'textarea')
        return wrap(<TextArea {...entryProps} ref={f.ref} value={text} maxLength={field.validation?.maxLength} onChange={(e) => onChange(e.target.value)} />);
      const mode = kind ? TEXT_INPUT_MODE[kind] : undefined;
      return wrap(
        <TextInput
          {...entryProps}
          placeholder={placeholder ?? (disabled ? undefined : example ?? entryProps.placeholder)}
          ref={f.ref}
          value={text}
          onChange={(e) => onChange(e.target.value)}
          inputMode={mode?.inputMode}
          maxLength={chassisNumber ? 17 : mode?.maxLength ?? field.validation?.maxLength}
          autoComplete={mode?.autoComplete ?? 'off'}
          autoCapitalize={upper || chassisNumber ? 'characters' : undefined}
          className={upper || chassisNumber ? 'uppercase placeholder:normal-case' : ''}
        />,
      );
    }
    case 'INTEGER':
    case 'DECIMAL': {
      if (field.options?.inline) {
        // A fixed choice of numbers (e.g. compulsory PA term 1 or 3 years): the value is the option value.
        return wrap(
          <SearchSelect
            id={name}
            value={text || null}
            onChange={(v) => set(v ?? '')}
            onBlur={f.onBlur}
            options={field.options.inline}
            maxOptions={reg.action === 'SUBMIT' ? 6 : undefined}
            placeholder={placeholder ?? `Choose ${label}`}
            invalid={invalid}
            disabled={disabled}
            clearable={!required}
          />,
        );
      }
      const moneyExample = field.valueType === 'INTEGER' ? 'e.g. 12,500' : 'e.g. 12,500.50';
      const props = {
        ...entryProps,
        placeholder: !disabled && ui.format === 'money' ? placeholder ?? moneyExample : entryProps.placeholder,
        ref: f.ref,
        value: text,
        onChange: set,
      };
      // Whole rupees (e.g. sum insured as INTEGER) keep the ₹ and grouping but take no paise.
      if (ui.format === 'money' && field.valueType === 'INTEGER') return wrap(<NumberInput {...props} decimals={0} prefix="₹" grouped />);
      if (ui.format === 'money') return wrap(<MoneyInput {...props} />);
      return wrap(<NumberInput {...props} decimals={field.valueType === 'INTEGER' ? 0 : (ui.decimals ?? 2)} suffix={ui.suffix} />);
    }
    case 'PERCENT':
      return wrap(<PercentInput {...entryProps} ref={f.ref} value={text} onChange={set} decimals={ui.decimals ?? 2} />);
    case 'DATE':
      return wrap(<DateInput {...common} ref={f.ref} value={text} onChange={set} min={field.validation?.minDate} max={field.validation?.maxDate} />);
    case 'BOOLEAN':
      if (ui.widget === 'radio') {
        return (
          <div className={`flex flex-col gap-1.5 ${span}`}>
            <span id={`${name}-label`} className="text-sm font-medium text-ink">
              {field.label}
              {required && <span className="text-danger"> *</span>}
            </span>
            <RadioGroup
              value={value === true ? 'yes' : value === false ? 'no' : ''}
              onChange={(v: string) => set(v === 'yes')}
              aria-labelledby={`${name}-label`}
              aria-invalid={invalid || undefined}
              disabled={disabled}
              className="grid grid-cols-2 gap-3"
            >
              {(['yes', 'no'] as const).map((v) => (
                <Radio
                  key={v}
                  value={v}
                  aria-label={v === 'yes' ? 'Yes' : 'No'}
                  className={`group flex h-12 cursor-pointer items-center justify-center gap-2.5 rounded-lg border text-[15px] data-checked:border-brand data-checked:bg-brand-soft data-checked:text-brand-strong data-disabled:cursor-not-allowed data-disabled:opacity-60 data-focus:ring-2 data-focus:ring-brand ${invalid ? 'border-danger' : 'border-line'}`}
                >
                  <span className="grid size-4 place-items-center rounded-full border border-muted group-data-checked:border-brand">
                    <span className="invisible size-2 rounded-full bg-brand group-data-checked:visible" />
                  </span>
                  {v === 'yes' ? 'Yes' : 'No'}
                </Radio>
              ))}
            </RadioGroup>
            <FieldFoot error={error} hint={field.hint} />
          </div>
        );
      }
      return (
        <div className={span}>
          <Switch checked={value === true} onChange={(on) => set(on)} label={field.label} hint={error ? undefined : field.hint} disabled={disabled} />
          <FieldFoot error={error} />
        </div>
      );
    case 'REFERENCE': {
      const opts = field.options;
      if (isMultiReference(field)) {
        const list = (Array.isArray(value) ? value : []) as ReferenceValue[];
        return wrap(
          <MultiOptionSelect
            id={name}
            value={list}
            onChange={(v) => set(v)}
            onBlur={f.onBlur}
            options={opts?.inline?.map((o) => ({ value: o.value, label: o.label }))}
            fetchOptions={opts && !opts.inline ? (q) => reg.fetchOptions(opts.source, q, null) : undefined}
            source={opts?.source}
            placeholder={field.placeholder}
            invalid={invalid}
            disabled={disabled}
          />,
        );
      }
      const onPick = (v: ReferenceValue | null) => {
        set(v);
        // A new make invalidates the model and variant picked under the old one.
        for (const k of dependents) setValue(fieldPath(section.code, k, index) as Path<FormValues>, null as never, { shouldDirty: true });
      };
      if (opts?.inline) {
        const byValue = new Map(opts.inline.map((o) => [o.value, o.label]));
        const current = (value as ReferenceValue | null)?.id ?? null;
        return wrap(
          <SearchSelect
            id={name}
            value={current}
            onChange={(id) => onPick(id ? { id, text: byValue.get(id) } : null)}
            onBlur={f.onBlur}
            options={opts.inline}
            maxOptions={reg.action === 'SUBMIT' ? 6 : undefined}
            placeholder={placeholder ?? `Choose ${label}`}
            invalid={invalid}
            disabled={disabled}
            clearable={!required}
          />,
        );
      }
      if (opts?.local) {
        // Only saved items have an id the server accepts; unsaved ones are not offered.
        const options = localSection
          ? (localItems ?? []).flatMap((item, i) => (item?.id ? [{ value: item.id, label: itemTitle(localSection, item, i) }] : []))
          : [];
        const byValue = new Map(options.map((o) => [o.value, o.label]));
        const current = (value as ReferenceValue | null)?.id ?? null;
        return wrap(
          <SearchSelect
            id={name}
            value={current}
            onChange={(id) => onPick(id ? { id, text: byValue.get(id) } : null)}
            onBlur={f.onBlur}
            options={options}
            maxOptions={reg.action === 'SUBMIT' ? 6 : undefined}
            placeholder={placeholder ?? (options.length ? `Choose ${label}` : 'Save the members first')}
            invalid={invalid}
            disabled={disabled || !options.length}
            clearable={!required}
          />,
        );
      }
      if (!opts) return wrap(<TextInput {...common} value="" readOnly aria-readonly />);
      return wrap(
        <OptionSelect
          id={name}
          value={value as ReferenceValue | null}
          onChange={onPick}
          onBlur={f.onBlur}
          source={opts.source}
          parent={parentKey ? (parentValue?.id ?? (typeof parentValue === 'string' ? parentValue : null)) : null}
          fetchOptions={(q, parent) => reg.fetchOptions(opts.source, q, parent)}
          placeholder={placeholder ?? `Search for ${label}`}
          invalid={invalid}
          disabled={disabled}
          clearable={!required}
          maxOptions={reg.action === 'SUBMIT' ? 6 : opts.source === 'VEHICLE_MAKE' ? 7 : undefined}
          deduplicateLabels={opts.source === 'VEHICLE_MAKE'}
          restrictFreeTextToEmptyMaster={reg.action === 'SUBMIT' && opts.freeTextAllowed}
        />,
      );
    }
    case 'FILE': {
      const upload: UploadFn | undefined = reg.uploadFile ? (file, onProgress, signal) => reg.uploadFile!(file, onProgress, signal, field) : undefined;
      return wrap(
        <FileDrop
          id={name}
          value={value as FileValue[] | null}
          onChange={set}
          upload={upload ?? (() => Promise.reject(new Error('Uploads are not available here')))}
          accept={ui.accept}
          capture={ui.capture}
          multiple={ui.multiple ?? false}
          maxBytes={ui.maxBytes}
          disabled={disabled || !upload}
          invalid={invalid}
          onOpen={reg.onOpenFile}
          buttonStyle
          showDisabledUpload={disabled && !!upload}
        />,
      );
    }
  }
}

function FieldFoot({ error, hint }: { error?: string; hint?: string }) {
  if (error)
    return (
      <p className="text-[13px] text-danger" role="alert">
        {error}
      </p>
    );
  return hint ? <p className="text-[13px] text-muted">{hint}</p> : null;
}
