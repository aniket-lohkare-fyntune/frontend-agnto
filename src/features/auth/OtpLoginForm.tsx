import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { useAuth } from '../../lib/auth';
import { applyProblem } from '../../lib/problem';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { TextInput } from '../../ui/TextInput';
import { requestLoginOtp, verifyLoginOtp } from './api';

interface Values {
  identifier: string;
  code: string;
}

export function OtpLoginForm({ onBack, defaultIdentifier }: { onBack: () => void; defaultIdentifier?: string }) {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [sentTo, setSentTo] = useState<string>();
  const [banner, setBanner] = useState<string>();
  const { register, handleSubmit, setError, formState } = useForm<Values>({ defaultValues: { identifier: defaultIdentifier ?? '' } });
  const { errors, isSubmitting } = formState;
  const backToRequestLabel = defaultIdentifier ? 'Back to send code' : 'Use a different email or number';

  const onSubmit = handleSubmit(async ({ identifier, code }) => {
    setBanner(undefined);
    try {
      if (!sentTo) {
        await requestLoginOtp(identifier.trim());
        setSentTo(identifier.trim());
        return;
      }
      const token = await verifyLoginOtp(sentTo, code.trim());
      await signIn(token);
      navigate(token.passwordChangeRequired ? '/change-password' : '/', { replace: true });
    } catch (e) {
      setBanner(applyProblem(e, setError));
    }
  });

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      {banner && <Alert>{banner}</Alert>}
      {sentTo && <Alert tone="info">If {sentTo} is registered, a code is on its way. It expires in a few minutes.</Alert>}
      <Field label="Email or mobile number" htmlFor="identifier" error={errors.identifier?.message}>
        <TextInput
          id="identifier"
          autoComplete="username"
          autoCapitalize="none"
          autoFocus
          readOnly={!!defaultIdentifier}
          className={defaultIdentifier ? 'read-only:bg-rail' : undefined}
          disabled={!!sentTo}
          invalid={!!errors.identifier}
          {...register('identifier', { required: 'Enter your email or mobile number' })}
        />
      </Field>
      {sentTo && (
        <Field label="Code" htmlFor="code" error={errors.code?.message}>
          <TextInput
            id="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={8}
            autoFocus
            className="tracking-[0.4em]"
            invalid={!!errors.code}
            {...register('code', { required: 'Enter the code', pattern: { value: /^\d{4,8}$/, message: 'The code is 4–8 digits' } })}
          />
        </Field>
      )}
      <Button type="submit" size="lg" loading={isSubmitting} className="mt-2">
        {sentTo ? 'Verify and sign in' : 'Send code'}
      </Button>
      <Button variant="ghost" onClick={sentTo ? () => setSentTo(undefined) : onBack}>
        {sentTo ? backToRequestLabel : 'Use a different method'}
      </Button>
    </form>
  );
}
