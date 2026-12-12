import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { session } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { applyProblem } from '../../lib/problem';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { PasswordInput } from '../../ui/PasswordInput';
import { changePassword, passwordRules } from './api';

interface Values {
  currentPassword: string;
  newPassword: string;
  confirm: string;
}

/** Used both for the forced first-login change and from the profile page. */
export function ChangePasswordForm({ onDone, submitLabel = 'Change password', requireCurrent = true }: { onDone: () => void; submitLabel?: string; requireCurrent?: boolean }) {
  const { reload } = useAuth();
  const [banner, setBanner] = useState<string>();
  const { register, handleSubmit, setError, reset, formState } = useForm<Values>();
  const { errors, isSubmitting } = formState;

  const onSubmit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      session.set(await changePassword(requireCurrent ? v.currentPassword : '', v.newPassword));
      await reload();
      reset();
      onDone();
    } catch (e) {
      setBanner(applyProblem(e, setError));
    }
  });

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      {banner && <Alert>{banner}</Alert>}
      {requireCurrent && (
        <Field label="Current password" htmlFor="currentPassword" error={errors.currentPassword?.message}>
          <PasswordInput id="currentPassword" autoComplete="current-password" invalid={!!errors.currentPassword} {...register('currentPassword', { required: 'Enter your current password' })} />
        </Field>
      )}
      <Field label="New password" htmlFor="newPassword" error={errors.newPassword?.message} hint="At least 8 characters with letters and numbers">
        <PasswordInput
          id="newPassword"
          autoComplete="new-password"
          invalid={!!errors.newPassword}
          {...register('newPassword', { ...passwordRules, validate: (v, all) => (requireCurrent && v === all.currentPassword ? 'Choose a password you haven’t used here' : passwordRules.validate(v)) })}
        />
      </Field>
      <Field label="Confirm new password" htmlFor="confirm" error={errors.confirm?.message}>
        <PasswordInput id="confirm" noClipboard autoComplete="new-password" invalid={!!errors.confirm} {...register('confirm', { validate: (c, all) => c === all.newPassword || 'Passwords don’t match' })} />
      </Field>
      <Button type="submit" size="lg" loading={isSubmitting} className="mt-2">
        {submitLabel}
      </Button>
    </form>
  );
}
