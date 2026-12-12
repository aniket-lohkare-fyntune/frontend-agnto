import { KeyRound, Mail, Smartphone, UserRound } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router';
import { useAuth } from '../../lib/auth';
import { Alert } from '../../ui/Alert';
import { PageSpinner } from '../../ui/Spinner';
import { AuthLayout } from './AuthLayout';
import { useLoginOptions } from './api';
import { OtpLoginForm } from './OtpLoginForm';
import { PasswordLoginForm } from './PasswordLoginForm';

type Method = 'password' | 'otp';

export function LoginPage() {
  const { status } = useAuth();
  const location = useLocation();
  const { data: options, isLoading, error } = useLoginOptions();
  // A team invite links to ?method=otp&identifier=<email>.
  const [params] = useSearchParams();
  const invitedAs = params.get('identifier') ?? undefined;
  const [method, setMethod] = useState<Method | null>(params.get('method') === 'otp' ? 'otp' : null);

  if (status === 'signed-in') return <Navigate to={(location.state as { from?: string })?.from ?? '/'} replace />;
  if (isLoading) return <PageSpinner />;

  const otpAvailable = !!(options?.otpLoginEmail || options?.otpLoginSms);
  const otpVia = options?.otpLoginSms && options?.otpLoginEmail ? 'email or SMS' : options?.otpLoginSms ? 'SMS' : 'email';

  if (method === 'password' || (!otpAvailable && options)) {
    return (
      <AuthLayout title="Sign in" subtitle="Use your email, mobile number or employee code">
        <PasswordLoginForm onBack={otpAvailable ? () => setMethod(null) : undefined} />
        <Link to="/forgot-password" className="mt-6 flex items-center justify-center gap-1.5 text-sm text-brand hover:underline">
          <KeyRound className="size-4" /> Forgot your password?
        </Link>
      </AuthLayout>
    );
  }
  if (method === 'otp') {
    return (
      <AuthLayout title="Sign in with a code" subtitle={`We’ll send a one-time code by ${otpVia}`}>
        <OtpLoginForm onBack={() => setMethod(null)} defaultIdentifier={invitedAs} />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Choose how to sign in">
      {error && <Alert>We couldn’t find your organisation. Open the sign-in link your admin shared, or ask them for it.</Alert>}
      <div className="flex flex-col gap-3">
        <MethodCard icon={UserRound} title="Password" text="Email, mobile or employee code" onClick={() => setMethod('password')} />
        {otpAvailable && (
          <MethodCard
            icon={options?.otpLoginSms ? Smartphone : Mail}
            title="One-time code"
            text={`Get a code by ${otpVia}`}
            onClick={() => setMethod('otp')}
            danger
          />
        )}
      </div>
      <Link to="/forgot-password" className="mt-8 flex items-center justify-center gap-1.5 text-sm text-brand hover:underline">
        <KeyRound className="size-4" /> Forgot your password?
      </Link>
    </AuthLayout>
  );
}

function MethodCard({ icon: Icon, title, text, onClick, danger }: { icon: typeof Mail; title: string; text: string; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} className="flex items-center gap-4 rounded-xl border border-line p-4 text-left transition-colors hover:border-brand hover:bg-brand-soft/40">
      <span className={`grid size-12 shrink-0 place-items-center rounded-full ${danger ? 'bg-danger-soft text-danger' : 'bg-brand-soft text-brand'}`}>
        <Icon className="size-5" />
      </span>
      <span>
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-muted">{text}</span>
      </span>
    </button>
  );
}
