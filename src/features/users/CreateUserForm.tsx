import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { ApiProblem } from '../../lib/api';
import { compact } from '../../lib/format';
import { ComboField } from '../../ui/ComboField';
import { Field } from '../../ui/Field';
import { TextInput } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { accessFailed } from '../access/api';
import { RoleChecklist } from '../access/RoleChecklist';
import { FormSheet } from '../../ui/FormSheet';
import { searchUsers, useCreateUser, type NewUser } from './api';

/** Adds an agent; with an email on file they are emailed a sign-in link. */
export function CreateUserForm({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const create = useCreateUser();
  const [banner, setBanner] = useState<string>();
  const { control, register, handleSubmit, setError, setFocus, formState } = useForm<NewUser>({ defaultValues: { roleCodes: [] } });
  const { errors, isSubmitting } = formState;

  const focusContact = (field: 'mobile' | 'email') => {
    setFocus(field);
    requestAnimationFrame(() => document.getElementById(field)?.scrollIntoView({ block: 'center', behavior: 'auto' }));
  };

  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      const user = await create.mutateAsync(compact({ ...v, fullName: v.fullName.trim(), email: v.email?.trim() }));
      toast(
        user.invitationSent
          ? `${user.fullName} added. Invite emailed to ${user.email}`
          : user.email
            ? `${user.fullName} added, but the invite couldn’t be sent. Resend it from the team list.`
            : `${user.fullName} added. No email on file, so no invite was sent.`,
        user.invitationSent || !user.email ? 'success' : 'error',
      );
      onClose();
    } catch (e) {
      const problem = e instanceof ApiProblem ? e : undefined;
      const duplicateField = problem?.code === 'MOBILE_TAKEN' ? 'mobile' : problem?.code === 'EMAIL_TAKEN' ? 'email' : undefined;
      if (duplicateField && !problem?.errors.length) {
        const label = duplicateField === 'mobile' ? 'mobile number' : 'email';
        setError(duplicateField, { type: 'server', message: `This ${label} is already registered.` });
        focusContact(duplicateField);
        return;
      }

      const message = accessFailed(e, setError);
      const contactField = problem?.errors.find(({ field }) => field === 'mobile' || field === 'email')?.field;
      if (contactField === 'mobile' || contactField === 'email') focusContact(contactField);
      if (!duplicateField || !contactField) setBanner(message);
    }
  });

  return (
    <FormSheet title="Add a team member" submitLabel="Add and send invite" onClose={onClose} onSubmit={submit} submitting={isSubmitting} banner={banner}>
      <Field label="Full name" htmlFor="fullName" required error={errors.fullName?.message}>
        <TextInput id="fullName" autoCapitalize="words" maxLength={60} invalid={!!errors.fullName} {...register('fullName', {
          required: 'Please enter the full name.',
          setValueAs: (value: string) => value.trim(),
          minLength: { value: 3, message: "Enter a valid name (3–60 characters; letters, spaces, ., ' and - only)." },
          maxLength: { value: 60, message: "Enter a valid name (3–60 characters; letters, spaces, ., ' and - only)." },
          pattern: { value: /^(?=.*[A-Za-z])[A-Za-z .'-]+$/, message: "Enter a valid name (3–60 characters; letters, spaces, ., ' and - only)." },
        })} />
      </Field>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Mobile" htmlFor="mobile" error={errors.mobile?.message} feedbackId="mobile-error">
          <TextInput id="mobile" type="tel" inputMode="numeric" maxLength={10} readOnly={isSubmitting} invalid={!!errors.mobile} aria-describedby={errors.mobile ? 'mobile-error' : undefined} {...register('mobile', { pattern: { value: /^[6-9]\d{9}$/, message: 'Enter a valid 10-digit mobile' } })} />
        </Field>
        <Field label="Email" htmlFor="email" error={errors.email?.message} hint="The invitation goes here" feedbackId="email-error">
          <TextInput
            id="email"
            type="email"
            readOnly={isSubmitting}
            invalid={!!errors.email}
            aria-describedby={errors.email ? 'email-error' : undefined}
            {...register('email', {
              pattern: { value: /^\S+@\S+\.\S+$/, message: 'Enter a valid email' },
              validate: (v, all) => !!v || !!all.mobile || 'Add an email or a mobile number',
            })}
          />
        </Field>
        <Field label="Employee code" htmlFor="employeeCode" error={errors.employeeCode?.message}>
          <TextInput id="employeeCode" autoCapitalize="characters" {...register('employeeCode', { maxLength: 50 })} />
        </Field>
      </div>
      <ComboField control={control} name="managerId" label="Reports to" queryKey="managers" search={searchUsers} placeholder="Search by name" hint="Optional" />

      <RoleChecklist control={control} name="roleCodes" />
    </FormSheet>
  );
}
