import { CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useSearchParams } from 'react-router';
import { problemMessage } from '../../lib/api';
import { applyProblem } from '../../lib/problem';
import { tenantSignInUrl } from '../../lib/tenant';
import { Alert } from '../../ui/Alert';
import { Button, ButtonLink } from '../../ui/Button';
import { ChipGroup } from '../../ui/ChipGroup';
import { Field } from '../../ui/Field';
import { PageSpinner } from '../../ui/Spinner';
import { TextInput } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { AuthLayout } from './AuthLayout';
import { activateTenant, passwordRules, sendActivationCode, useActivationPreview, type ActivateInput } from './api';

type Values = ActivateInput & { confirm: string };

/** Opened from the invitation email: the organisation's first admin sets up their account. */
export function ActivatePage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const toast = useToast();
  const preview = useActivationPreview(token);
  const [codeSent, setCodeSent] = useState(false);
  const [expiresAt, setExpiresAt] = useState<number>();
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [sending, setSending] = useState(false);
  const [banner, setBanner] = useState<string>();
  const [done, setDone] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const { register, handleSubmit, setError, watch, setValue, getValues, formState } = useForm<Values>({ defaultValues: { otpChannel: 'EMAIL' }, mode: 'onBlur' });
  const { errors, isSubmitting } = formState;
  const channel = watch('otpChannel');

  useEffect(() => {
    if (expiresAt === undefined) return;
    const id = setInterval(() => setSecondsLeft(Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000))), 1000);
    return () => clearInterval(id);
  }, [expiresAt]);

  if (!token) {
    return (
      <AuthLayout title="Activation link incomplete">
        <Alert>This link is missing its token. Open the link from your invitation email again.</Alert>
      </AuthLayout>
    );
  }
  if (preview.isLoading) return <PageSpinner />;
  if (preview.error || !preview.data) {
    return (
      <AuthLayout title="This link can’t be used">
        <Alert>{problemMessage(preview.error)} Ask your brocore contact to resend the invitation.</Alert>
      </AuthLayout>
    );
  }
  if (done) {
    return (
      <AuthLayout title="Your organisation is active" tenantName={preview.data.legalName}>
        <div className="flex flex-col items-center gap-4 py-6 text-center">
          <CheckCircle2 className="size-12 text-stage-done" />
          <p>Sign in with the details you just set, then record your first business entity to start using {preview.data.legalName}.</p>
          {/* Sign-in needs the tenant's own host: the plain domain where activation opens has no tenant. */}
          <ButtonLink to={tenantSignInUrl(preview.data.tenantCode, new URL(window.location.href), import.meta.env.VITE_BASE_DOMAIN ?? 'localhost')} reloadDocument size="lg" className="w-full">
            Go to sign in
          </ButtonLink>
        </div>
      </AuthLayout>
    );
  }

  const p = preview.data;

  const sendCode = async () => {
    setBanner(undefined);
    setSending(true);
    try {
      const { expiresInSeconds } = await sendActivationCode(token, getValues('otpChannel'));
      // Set the countdown in the same render as codeSent so "Code expired" never flashes.
      setSecondsLeft(expiresInSeconds);
      setExpiresAt(Date.now() + expiresInSeconds * 1000);
      setCodeSent(true);
      toast('Code sent');
    } catch (e) {
      setBanner(problemMessage(e));
    } finally {
      setSending(false);
    }
  };

  const onSubmit = handleSubmit(async ({ confirm: _confirm, ...body }) => {
    setBanner(undefined);
    try {
      await activateTenant(token, body);
      setDone(true);
    } catch (e) {
      setBanner(applyProblem(e, setError));
    }
  });

  return (
    <AuthLayout title={`Activate ${p.legalName}`} subtitle="Set up the admin account for your organisation" tenantName={p.legalName}>
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        {banner && <Alert>{banner}</Alert>}
        <Field label="Your full name" htmlFor="fullName" error={errors.fullName?.message}>
          <TextInput id="fullName" autoComplete="name" defaultValue={p.contactName} invalid={!!errors.fullName} {...register('fullName', { required: 'Enter your name' })} />
        </Field>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Password" htmlFor="password" error={errors.password?.message} hint="8+ characters, letters and numbers">
            <div className="relative">
              <TextInput id="password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" className="pr-11" invalid={!!errors.password} {...register('password', passwordRules)} />
              <button type="button" onClick={() => setShowPassword((show) => !show)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted">
                {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </Field>
          <Field label="Confirm password" htmlFor="confirm" error={errors.confirm?.message}>
            <div className="relative">
              <TextInput id="confirm" type={showConfirm ? 'text' : 'password'} autoComplete="new-password" className="pr-11" invalid={!!errors.confirm} {...register('confirm', { validate: (c, all) => c === all.password || 'Passwords don’t match' })} onCopy={(event) => event.preventDefault()} onCut={(event) => event.preventDefault()} onPaste={(event) => event.preventDefault()} />
              <button type="button" onClick={() => setShowConfirm((show) => !show)}  aria-label={showConfirm ? 'Hide password' : 'Show password'} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted">
                {showConfirm ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </Field>
        </div>

        <div className="flex flex-col gap-2 rounded-xl bg-rail p-4">
          <p className="text-sm font-medium">Verify it’s you</p>
          <ChipGroup
            label="Send the code by"
            value={channel}
            onChange={(v) => setValue('otpChannel', v)}
            options={[
              { value: 'EMAIL', label: `Email${p.maskedEmail ? ` ${p.maskedEmail}` : ''}` },
              { value: 'SMS', label: `SMS${p.maskedMobile ? ` ${p.maskedMobile}` : ''}` },
            ]}
          />
          <div className="mt-2 flex items-end gap-2">
            <Field label="Code" htmlFor="otp" error={errors.otp?.message} className="flex-1">
              <TextInput id="otp" inputMode="numeric" autoComplete="one-time-code" invalid={!!errors.otp} {...register('otp', { required: 'Enter the code', pattern: { value: /^\d{4,8}$/, message: '4–8 digits' } })} />
            </Field>
            <Button variant="secondary" size="lg" onClick={sendCode} loading={sending} className={errors.otp ? 'mb-6' : ''}>
              {codeSent ? 'Resend' : 'Send code'}
            </Button>
          </div>
          {codeSent && (
            <p className={secondsLeft === 0 ? 'text-sm text-danger' : 'text-sm text-muted'}>
              {secondsLeft === 0
                ? 'Code expired. Resend to get a new one.'
                : `Code expires in ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`}
            </p>
          )}
        </div>

        <Button type="submit" size="lg" loading={isSubmitting} className="mt-2">
          Activate organisation
        </Button>
      </form>
    </AuthLayout>
  );
}
