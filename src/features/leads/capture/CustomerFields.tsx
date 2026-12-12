import { UserRoundCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useFormContext } from 'react-hook-form';
import { GENDER, PARTY_TYPE, optionsOf } from '../../../lib/enums';
import { Avatar } from '../../../ui/Avatar';
import { Button } from '../../../ui/Button';
import { Field } from '../../../ui/Field';
import { RadioCards } from '../../../ui/RadioCards';
import { SelectField } from '../../../ui/SelectField';
import { TextInput } from '../../../ui/TextInput';
import { AddressFields } from '../../../ui/AddressFields';
import { Switch } from '../../../ui/Switch';
import { findPartyMatches } from '../api';
import type { PartyMatch } from '../types';
import type { CaptureValues } from './CaptureLeadPage';

const MOBILE = /^[6-9]\d{9}$/;

/**
 * Mobile first: it's what the agent has, and it lets us spot an existing customer
 * before they type the rest.
 */
export function CustomerFields() {
  const { control, register, watch, setValue, formState } = useFormContext<CaptureValues>();
  const errors = formState.errors.party ?? {};
  const type = watch('party.type');
  const mobile = watch('party.mobile');
  const existing = watch('existing');
  const withAddress = watch('withAddress');
  const [matches, setMatches] = useState<PartyMatch[]>([]);

  function capitalizeFirst(value: string) {
    if (!value) return value;
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  function registerCapitalized(
    register: ReturnType<typeof useFormContext<CaptureValues>>['register'],
    name: Parameters<typeof register>[0],
    options?: Parameters<typeof register>[1],
  ) {
    const { onChange, ...rest } = register(name, options);

    return {
      ...rest,
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
        e.target.value = capitalizeFirst(e.target.value);
        return onChange(e);
      },
    };
  }

  useEffect(() => {
    if (!MOBILE.test(mobile ?? '')) return setMatches([]);
    const t = setTimeout(() => findPartyMatches(mobile!).then(setMatches).catch(() => setMatches([])), 300);
    return () => clearTimeout(t);
  }, [mobile]);

  if (existing) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-brand bg-brand-soft/50 p-4">
        <Avatar name={existing.name} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{existing.name}</p>
          <p className="text-sm text-muted">Existing customer, new leads will be added to their profile</p>
        </div>
        <Button variant="ghost" onClick={() => setValue('existing', undefined)}>
          Change
        </Button>
      </div>
    );
  }

  const isPerson = type === 'PERSON';
  return (
    <>
      <RadioCards control={control} name="party.type" label="Customer type" options={optionsOf(PARTY_TYPE)} />

      <Field label="Mobile number" htmlFor="party.mobile" required error={errors.mobile?.message}>
        <TextInput
          id="party.mobile"
          type="tel"
          inputMode="numeric"
          autoComplete="off"
          maxLength={10}
          placeholder="10-digit mobile"
          invalid={!!errors.mobile}
          {...register('party.mobile', { required: 'Enter the mobile number', pattern: { value: MOBILE, message: 'Enter a valid 10-digit mobile number' } })}
        />
      </Field>

      {matches.length > 0 && (
        <div className="rounded-xl border border-warn/40 bg-warn-soft p-3">
          <p className="mb-2 flex items-center gap-2 text-sm font-medium text-warn">
            <UserRoundCheck className="size-4" /> This number already belongs to a customer
          </p>
          <ul className="flex flex-col gap-2">
            {matches.map((m) => {
              const name = m.party.displayName ?? m.party.legalName ?? [m.party.firstName, m.party.lastName].filter(Boolean).join(' ');
              return (
                <li key={m.party.id} className="flex items-center justify-between gap-3 rounded-lg bg-canvas px-3 py-2">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{name}</span>
                    <span className="block text-[13px] text-muted">{[m.maskedMobile, m.maskedEmail].filter(Boolean).join(', ')}</span>
                  </span>
                  <Button variant="secondary" onClick={() => setValue('existing', { id: m.party.id, name })}>
                    Use this customer
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {isPerson ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="First name" htmlFor="party.firstName" required error={errors.firstName?.message}>
            <TextInput 
              id="party.firstName" 
              autoComplete="off" 
              autoCapitalize="words" 
              invalid={!!errors.firstName} 
              {...registerCapitalized(register, 'party.firstName', {
                required: 'Enter the first name',
                maxLength: 100,
              })}
            />
          </Field>
          <Field label="Last name" htmlFor="party.lastName" error={errors.lastName?.message}>
            <TextInput 
              id="party.lastName" 
              autoComplete="off" 
              autoCapitalize="words" 
              invalid={!!errors.lastName} 
              {...registerCapitalized(register, 'party.lastName', { maxLength: 100 })} 
            />
          </Field>
          <SelectField control={control} name="party.gender" label="Gender" options={optionsOf(GENDER)} />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Field label="Company name" htmlFor="party.legalName" required error={errors.legalName?.message} className="lg:col-span-2">
            <TextInput id="party.legalName" autoComplete="off" invalid={!!errors.legalName} {...register('party.legalName', { required: 'Enter the company name', maxLength: 200 })} />
          </Field>
          <Field label="GSTIN" htmlFor="party.gstin" error={errors.gstin?.message}>
            <TextInput id="party.gstin" autoCapitalize="characters" maxLength={15} {...register('party.gstin', { pattern: { value: /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/, message: 'Invalid GSTIN format' } })} />
          </Field>
          <Field label="CIN" htmlFor="party.cin" error={errors.cin?.message}>
            <TextInput
              id="party.cin"
              autoCapitalize="characters"
              maxLength={21}
              {...register('party.cin', {
                validate: (v) =>
                  !v ||
                  (v.length === 21 &&
                    /^[LU][0-9]{5}[A-Z]{2}(19|20)[0-9]{2}[A-Z]{3}[0-9]{6}$/i.test(v)) ||
                  'Enter a valid CIN, e.g. U67190TN2014PTC096978',
              })}
            />
          </Field>
        </div>
      )}

      <Field label="Email" htmlFor="party.email" error={errors.email?.message}>
        <TextInput id="party.email" type="email" inputMode="email" autoComplete="off" invalid={!!errors.email} {...register('party.email', { pattern: { value: /^\S+@\S+\.\S+$/, message: 'Enter a valid email' } })} />
      </Field>

      <Switch
        checked={!!withAddress}
        onChange={(on) => setValue('withAddress', on)}
        label={isPerson ? 'Add home address' : 'Add registered office'}
        hint="Optional. Needed later for the proposal."
      />
      {withAddress && <AddressFields control={control} register={register} errors={formState.errors.address} />}
    </>
  );
}
