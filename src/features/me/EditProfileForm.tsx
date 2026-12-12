import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { applyProblem } from '../../lib/problem';
import { Field } from '../../ui/Field';
import { FormSheet } from '../../ui/FormSheet';
import { TextInput } from '../../ui/TextInput';
import { useUpdateUser, type UserProfileUpdate } from '../users/api';

/** Updates the signed-in user's editable profile fields. */
export function EditProfileForm({
  userId,
  user,
  onClose,
  onSaved,
}: {
  userId: string;
  user: UserProfileUpdate;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const update = useUpdateUser();
  const [banner, setBanner] = useState<string>();
  const { register, handleSubmit, setError, formState } = useForm<UserProfileUpdate>({ defaultValues: user });
  const { errors } = formState;

  const submit = handleSubmit(async (values) => {
    setBanner(undefined);
    try {
      await update.mutateAsync({
        id: userId,
        employeeCode: values.employeeCode?.trim(),
        fullName: values.fullName.trim(),
        email: values.email?.trim(),
        mobile: values.mobile?.trim(),
      });
      await onSaved();
    } catch (e) {
      setBanner(applyProblem(e, setError));
    }
  });

  return (
    <FormSheet title="Edit profile" submitLabel="Save changes" onClose={onClose} onSubmit={submit} submitting={update.isPending || formState.isSubmitting} banner={banner}>
      <Field label="Full name" htmlFor="fullName" required error={errors.fullName?.message}>
        <TextInput id="fullName" autoCapitalize="words" maxLength={150} invalid={!!errors.fullName} {...register('fullName', { required: 'Enter your name', maxLength: 150 })} />
      </Field>
      <Field label="Email" htmlFor="email" error={errors.email?.message}>
        <TextInput
          id="email"
          type="email"
          maxLength={254}
          invalid={!!errors.email}
          {...register('email', {
            maxLength: 254,
            pattern: { value: /^\S+@\S+\.\S+$/, message: 'Enter a valid email' },
            validate: (value, all) => !!value || !!all.mobile || 'Add an email or a mobile number',
          })}
        />
      </Field>
      <Field label="Mobile" htmlFor="mobile" error={errors.mobile?.message} hint="Enter 10–14 digits, optionally prefixed with +">
        <TextInput
          id="mobile"
          type="tel"
          inputMode="tel"
          maxLength={20}
          invalid={!!errors.mobile}
          {...register('mobile', { maxLength: 20, pattern: { value: /^\+?\d{10,14}$/, message: 'Enter a valid mobile number' } })}
        />
      </Field>
      <Field label="Employee code" htmlFor="employeeCode" error={errors.employeeCode?.message}>
        <TextInput id="employeeCode" autoCapitalize="characters" maxLength={50} invalid={!!errors.employeeCode} {...register('employeeCode', { maxLength: 50 })} />
      </Field>
    </FormSheet>
  );
}
