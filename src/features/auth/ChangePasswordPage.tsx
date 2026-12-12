import { Navigate, useNavigate } from 'react-router';
import { useAuth } from '../../lib/auth';
import { Button } from '../../ui/Button';
import { useToast } from '../../ui/Toast';
import { AuthLayout } from './AuthLayout';
import { ChangePasswordForm } from './ChangePasswordForm';

/** First sign-in with a temporary password: nothing else works until it's changed. */
export function ChangePasswordPage() {
  const { status, me, signOut } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  if (status === 'signed-out') return <Navigate to="/login" replace />;

  const first = me?.user.hasPassword === false;
  const subtitle = first
    ? 'You’ll use this to sign in. You can still sign in with a code or reset it any time.'
    : `${me ? `Signed in as ${me.user.fullName} with` : 'You signed in with'} a temporary password. Choose your own to continue.`;

  return (
    <AuthLayout title="Set your password" subtitle={subtitle}>
      <ChangePasswordForm
        requireCurrent={!first}
        submitLabel={first ? 'Set password' : 'Save and continue'}
        onDone={() => {
          toast('Password saved');
          navigate('/', { replace: true });
        }}
      />
      <Button variant="ghost" className="mt-2 w-full" onClick={signOut}>
        Sign out
      </Button>
    </AuthLayout>
  );
}
