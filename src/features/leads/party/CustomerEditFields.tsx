import { useFormContext } from 'react-hook-form';
import { GENDER, optionsOf } from '../../../lib/enums';
import { compact } from '../../../lib/format';
import { Field } from '../../../ui/Field';
import { Section } from '../../../ui/Section';
import { SelectField } from '../../../ui/SelectField';
import { TextInput } from '../../../ui/TextInput';
import type { PartyAddressInput, PartyDetail } from '../types';
import { CKYC_PATTERN, panProblem } from './identifiers';
import { PartyAddressList, toPartyAddresses } from './PartyAddressList';
import type { UpdatePartyInput } from '../api';

export interface CustomerEditValues {
  firstName?: string;
  middleName?: string;
  lastName?: string;
  gender?: PartyDetail['gender'];
  dateOfBirth?: string;
  legalName?: string;
  gstin?: string;
  cin?: string;
  mobile?: string;
  email?: string;
  /** Blank keeps the PAN on file. */
  pan?: string;
  ckycNumber?: string;
  addresses: PartyAddressInput[];
}

export function customerEditDefaults(party: PartyDetail): CustomerEditValues {
  return {
    firstName: party.firstName ?? '',
    middleName: party.middleName ?? '',
    lastName: party.lastName ?? '',
    gender: party.gender,
    dateOfBirth: party.dateOfBirth ?? '',
    legalName: party.legalName ?? '',
    gstin: party.gstin ?? '',
    cin: party.cin ?? '',
    mobile: party.mobile ?? '',
    email: party.email ?? '',
    pan: '',
    ckycNumber: party.ckycNumber ?? '',
    addresses: party.addresses.map(({ kind, line1, line2, line3, pincode, primary }) => ({ kind, line1, line2, line3, pincode, primary })),
  };
}

export function customerEditInput(party: PartyDetail, values: CustomerEditValues, version = party.version): UpdatePartyInput {
  const shared = { mobile: values.mobile?.trim(), email: values.email?.trim(), pan: values.pan?.trim().toUpperCase(), preferredLanguage: party.preferredLanguage };
  const fields = party.type === 'PERSON'
    ? {
        firstName: values.firstName?.trim(),
        middleName: values.middleName?.trim(),
        lastName: values.lastName?.trim(),
        gender: values.gender || undefined,
        dateOfBirth: values.dateOfBirth || undefined,
      }
    : { legalName: values.legalName?.trim(), gstin: values.gstin?.trim().toUpperCase(), cin: values.cin?.trim().toUpperCase() };

  return {
    ...compact({ ...shared, ...fields }),
    ckycNumber: values.ckycNumber?.trim() ?? '',
    addresses: toPartyAddresses(values.addresses),
    version,
  };
}

export function CustomerEditFields({ party, personLabel = 'Person' }: { party: PartyDetail; personLabel?: string }) {
  const form = useFormContext<CustomerEditValues>();
  const { register, formState } = form;
  const errors = formState.errors;
  const isPerson = party.type === 'PERSON';

  return (
    <>
      <Section title={isPerson ? personLabel : 'Company'}>
        {isPerson ? (
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="First name" htmlFor="firstName" required error={errors.firstName?.message}>
              <TextInput id="firstName" autoCapitalize="words" invalid={!!errors.firstName} {...register('firstName', { required: 'Enter the first name', maxLength: 100 })} />
            </Field>
            <Field label="Middle name" htmlFor="middleName">
              <TextInput id="middleName" autoCapitalize="words" {...register('middleName', { maxLength: 100 })} />
            </Field>
            <Field label="Last name" htmlFor="lastName">
              <TextInput id="lastName" autoCapitalize="words" {...register('lastName', { maxLength: 100 })} />
            </Field>
            <SelectField control={form.control} name="gender" label="Gender" options={optionsOf(GENDER)} />
            <Field label="Date of birth" htmlFor="dateOfBirth">
              <TextInput id="dateOfBirth" type="date" max={new Date().toISOString().slice(0, 10)} {...register('dateOfBirth')} />
            </Field>
          </div>
        ) : (
          <div className="grid gap-4">
            <Field label="Company name" htmlFor="legalName" required error={errors.legalName?.message}>
              <TextInput id="legalName" invalid={!!errors.legalName} {...register('legalName', { required: 'Enter the company name', maxLength: 200 })} />
            </Field>
            <Field label="GSTIN" htmlFor="gstin" error={errors.gstin?.message}>
              <TextInput id="gstin" autoCapitalize="characters" maxLength={15} invalid={!!errors.gstin} {...register('gstin', { pattern: { value: /^[0-9]{2}[0-9A-Z]{13}$/i, message: 'GSTIN is 15 characters' } })} />
            </Field>
            <Field label="CIN" htmlFor="cin" error={errors.cin?.message}>
              <TextInput id="cin" autoCapitalize="characters" maxLength={21} invalid={!!errors.cin} {...register('cin', {
                validate: (v) =>
                  !v ||
                  (v.length === 21 &&
                    /^[LU][0-9]{5}[A-Z]{2}(19|20)[0-9]{2}[A-Z]{3}[0-9]{6}$/i.test(v)) ||
                  'Enter a valid CIN, e.g. U67190TN2014PTC096978',
              })} />
            </Field>
          </div>
        )}
      </Section>

      <Section title="Contact">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Mobile number" htmlFor="mobile" error={errors.mobile?.message}>
            <TextInput id="mobile" type="tel" inputMode="numeric" maxLength={10} invalid={!!errors.mobile} {...register('mobile', { pattern: { value: /^[6-9]\d{9}$/, message: 'Enter a valid 10-digit mobile number' } })} />
          </Field>
          <Field label="Email" htmlFor="email" error={errors.email?.message}>
            <TextInput id="email" type="email" inputMode="email" invalid={!!errors.email} {...register('email', { pattern: { value: /^\S+@\S+\.\S+$/, message: 'Enter a valid email' } })} />
          </Field>
        </div>
      </Section>

      <Section title="Identifiers" description="The PAN is stored encrypted and shown masked.">
        <div className="grid gap-4 md:grid-cols-2">
          <Field
            label={party.panOnFile ? 'New PAN' : 'PAN'}
            htmlFor="pan"
            error={errors.pan?.message}
            hint={party.panOnFile ? `On file: ${party.maskedPan ?? 'yes'}. Leave blank to keep it.` : undefined}
          >
            <TextInput id="pan" autoCapitalize="characters" autoComplete="off" maxLength={10} invalid={!!errors.pan} {...register('pan', { validate: (v) => panProblem(v, party.type) })} />
          </Field>
          <Field label="CKYC number" htmlFor="ckycNumber" error={errors.ckycNumber?.message}>
            <TextInput id="ckycNumber" inputMode="numeric" autoComplete="off" maxLength={14} invalid={!!errors.ckycNumber} {...register('ckycNumber', { pattern: { value: CKYC_PATTERN, message: 'The CKYC number has 14 digits' } })} />
          </Field>
        </div>
      </Section>

      <Section title="Addresses" description="City and state come from the pincode.">
        <PartyAddressList partyType={party.type} />
      </Section>
    </>
  );
}
