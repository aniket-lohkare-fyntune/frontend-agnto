import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { applyProblem } from '../../lib/problem';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { TextInput } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { AuthLayout } from './AuthLayout';
import { confirmPasswordReset, passwordRules, requestPasswordReset } from './api';

interface Values {
  identifier: string;
  code: string;
  newPassword: string;
  confirm: string;
}

export function ForgotPasswordPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const [sentTo, setSentTo] = useState<string>();
  const [banner, setBanner] = useState<string>();
  // A team invite links here with the member's email filled in.
  const invitedEmail = params.get('identifier') ?? '';
  const { register, handleSubmit, setError, formState } = useForm<Values>({ defaultValues: { identifier: invitedEmail } });
  const { errors, isSubmitting } = formState;

  const onSubmit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      if (!sentTo) {
        await requestPasswordReset(v.identifier.trim());
        setSentTo(v.identifier.trim());
        return;
      }
      await confirmPasswordReset(sentTo, v.code.trim(), v.newPassword);
      toast('Password reset. Sign in with your new password.');
      navigate('/login', { replace: true });
    } catch (e) {
      setBanner(applyProblem(e, setError));
    }
  });

  return (
    <AuthLayout title="Reset your password" subtitle={sentTo ? 'Enter the code we sent and choose a new password' : 'We’ll send you a code to reset it'}>
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        {banner && <Alert>{banner}</Alert>}
        {sentTo && <Alert tone="info">If {sentTo} is registered, a reset code is on its way.</Alert>}
        <Field label="Email, mobile or employee code" htmlFor="identifier" error={errors.identifier?.message}>
          <TextInput
            id="identifier"
            autoCapitalize="none"
            readOnly={!!invitedEmail}
            className={invitedEmail ? 'read-only:bg-rail' : undefined}
            disabled={!!sentTo}
            invalid={!!errors.identifier}
            {...register('identifier', { required: 'Enter your email, mobile or employee code' })}
          />
        </Field>
        {sentTo && (
          <>
            <Field label="Code" htmlFor="code" error={errors.code?.message}>
              <TextInput id="code" inputMode="numeric" autoComplete="one-time-code" invalid={!!errors.code} {...register('code', { required: 'Enter the code' })} />
            </Field>
            <Field label="New password" htmlFor="newPassword" error={errors.newPassword?.message} hint="At least 8 characters with letters and numbers">
              <TextInput id="newPassword" type="password" autoComplete="new-password" invalid={!!errors.newPassword} {...register('newPassword', passwordRules)} />
            </Field>
            <Field label="Confirm new password" htmlFor="confirm" error={errors.confirm?.message}>
              <TextInput
                id="confirm"
                type="password"
                autoComplete="new-password"
                invalid={!!errors.confirm}
                {...register('confirm', { validate: (c, all) => c === all.newPassword || 'Passwords don’t match' })}
              />
            </Field>
          </>
        )}
        <Button type="submit" size="lg" loading={isSubmitting} className="mt-2">
          {sentTo ? 'Reset password' : 'Send reset code'}
        </Button>
        <Link to="/login" className="text-center text-sm text-brand hover:underline">
          Back to sign in
        </Link>
      </form>
    </AuthLayout>
  );
}
