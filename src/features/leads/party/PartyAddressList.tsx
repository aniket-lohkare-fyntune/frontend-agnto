import { useFormContext, useWatch, type FieldErrors } from 'react-hook-form';
import { ADDRESS_KIND, optionsOf, type AddressKind, type PartyType } from '../../../lib/enums';
import type { AddressInput } from '../../../lib/geo';
import { AddressFields } from '../../../ui/AddressFields';
import { RepeatableCards } from '../../../ui/RepeatableCards';
import { SelectField } from '../../../ui/SelectField';
import { Switch } from '../../../ui/Switch';
import type { PartyAddressInput } from '../types';

/** The form shape this list is used in: the party's addresses under `addresses`. */
interface WithAddresses {
  addresses: PartyAddressInput[];
}

/** The kind a new address starts as: where a person lives, or a company's registered office. */
export const defaultAddressKind = (type: PartyType): AddressKind => (type === 'PERSON' ? 'RESIDENTIAL' : 'REGISTERED');

/** Kinds the server accepts for the type: people have no registered office, companies no residence. */
const kindsFor = (type: PartyType): Record<string, string> =>
  Object.fromEntries(Object.entries(ADDRESS_KIND).filter(([k]) => (type === 'PERSON' ? k !== 'REGISTERED' : k !== 'RESIDENTIAL')));

/**
 * A party's postal addresses as cards: kind, lines and pincode (city and state come from it), and one primary
 * address. Turning one on as primary turns the others off.
 */
export function PartyAddressList({ partyType }: { partyType: PartyType }) {
  const { control, register, setValue, formState } = useFormContext<WithAddresses>();
  const items = useWatch({ control, name: 'addresses' }) ?? [];
  const errors = formState.errors.addresses as FieldErrors<PartyAddressInput>[] | undefined;

  const makePrimary = (index: number, on: boolean) =>
    items.forEach((_, i) => setValue(`addresses.${i}.primary`, i === index ? on : false, { shouldDirty: true }));

  return (
    <RepeatableCards
      control={control}
      name="addresses"
      itemNoun="address"
      max={10}
      newItem={() => ({ kind: defaultAddressKind(partyType), line1: '', pincode: '', primary: items.length === 0 })}
      isEmpty={(item) => !item || (!item.line1 && !item.line2 && !item.line3 && !item.pincode)}
      title={(item, i) => `${item?.kind ? ADDRESS_KIND[item.kind] : 'Address'}${item?.primary ? ' · Primary' : ''}` || `Address ${i + 1}`}
      renderItem={(i) => (
        <>
          <SelectField control={control} name={`addresses.${i}.kind`} label="Used for" options={optionsOf(kindsFor(partyType))} rules={{ required: 'Choose what it is used for' }} />
          <AddressFields control={control} register={register} name={`addresses.${i}`} errors={errors?.[i] as FieldErrors<AddressInput> | undefined} />
          <Switch checked={!!items[i]?.primary} onChange={(on) => makePrimary(i, on)} label="Primary address" hint="Used on proposals unless another is chosen" />
        </>
      )}
    />
  );
}

/** What to send: trimmed lines, and the first address primary when none is marked. */
export function toPartyAddresses(addresses: PartyAddressInput[]): PartyAddressInput[] {
  const anyPrimary = addresses.some((a) => a.primary);
  return addresses.map((a, i) => ({
    kind: a.kind,
    line1: a.line1.trim(),
    line2: a.line2?.trim() || undefined,
    line3: a.line3?.trim() || undefined,
    pincode: a.pincode.trim(),
    primary: anyPrimary ? !!a.primary : i === 0,
  }));
}
