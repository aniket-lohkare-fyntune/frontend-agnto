import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useWatch, type Control, type FieldErrors, type FieldValues, type Path, type UseFormRegister } from 'react-hook-form';
import { PINCODE_PATTERN, pincodeQuery, type AddressInput } from '../lib/geo';
import { Field } from './Field';
import { TextInput } from './TextInput';

interface Props<T extends FieldValues> {
  control: Control<T>;
  register: UseFormRegister<T>;
  /** Where the address sits in the form, e.g. `address` (default), `party.address` or `addresses.0`. */
  name?: string;
  /** The form's errors under `name`. */
  errors?: FieldErrors<AddressInput>;
}

/**
 * Address lines and a pincode, registered under `name` of the form. City and state are filled in from the
 * pincode and can't be typed; an unknown pincode fails validation.
 */
export function AddressFields<T extends FieldValues>({ control, register, name = 'address', errors }: Props<T>) {
  const queryClient = useQueryClient();
  const path = (field: keyof AddressInput) => `${name}.${field}` as Path<T>;
  const id = (field: string) => `${name}.${field}`;
  const pincode = (useWatch({ control, name: path('pincode') }) as string | undefined)?.trim() ?? '';
  const lookup = useQuery(pincodeQuery(pincode));
  const place = PINCODE_PATTERN.test(pincode) ? lookup.data : undefined;

  return (
    <div className="flex flex-col gap-4">
      <Field label="Address line 1" htmlFor={id('line1')} required error={errors?.line1?.message}>
        <TextInput
          id={id('line1')}
          autoComplete="address-line1"
          invalid={!!errors?.line1}
          {...register(path('line1'), { required: 'Enter the address', maxLength: { value: 200, message: 'At most 200 characters' } })}
        />
      </Field>
      <Field label="Address line 2" htmlFor={id('line2')} error={errors?.line2?.message}>
        <TextInput
          id={id('line2')}
          autoComplete="address-line2"
          invalid={!!errors?.line2}
          {...register(path('line2'), { maxLength: { value: 200, message: 'At most 200 characters' } })}
        />
      </Field>
      <Field label="Address line 3" htmlFor={id('line3')} error={errors?.line3?.message}>
        <TextInput
          id={id('line3')}
          autoComplete="address-line3"
          invalid={!!errors?.line3}
          {...register(path('line3'), { maxLength: { value: 200, message: 'At most 200 characters' } })}
        />
      </Field>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        <Field
          label="Pincode"
          htmlFor={id('pincode')}
          required
          error={errors?.pincode?.message}
          hint={lookup.isFetching ? 'Looking up…' : undefined}
          className="col-span-2 md:col-span-1"
        >
          <TextInput
            id={id('pincode')}
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={6}
            invalid={!!errors?.pincode}
            {...register(path('pincode'), {
              required: 'Enter the pincode',
              pattern: { value: PINCODE_PATTERN, message: 'Enter a 6-digit pincode' },
              // Cached by the lookup above, so this rarely calls the server again.
              validate: async (v: string) => ((await queryClient.fetchQuery(pincodeQuery(v.trim()))) ? true : 'Please enter a valid Pincode.'),
            })}
          />
        </Field>
        <Field label="City" htmlFor={id('city')}>
          <TextInput id={id('city')} value={place?.city ?? ''} placeholder="From pincode" disabled readOnly />
        </Field>
        <Field label="State" htmlFor={id('state')}>
          <TextInput id={id('state')} value={place?.state ?? ''} placeholder="From pincode" disabled readOnly />
        </Field>
      </div>
    </div>
  );
}
