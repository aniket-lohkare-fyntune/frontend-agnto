import { Navigate, Outlet, useLocation } from 'react-router';
import { problemMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { PageSpinner } from '../ui/Spinner';

/** Gate for signed-in pages; also enforces the first-login password change and optional permission. */
/** Signed in, and holding `permission` (or any of `anyOf`) when given. */
export function RequireAuth({ permission, anyOf }: { permission?: string; anyOf?: string[] }) {
  const { status, me, can, loadError, retry } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <PageSpinner />;
  if (status === 'unavailable') return <StartupError error={loadError} onRetry={retry} />;
  if (status === 'signed-out') return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (me && (me.user.mustChangePassword || me.user.hasPassword === false)) return <Navigate to="/change-password" replace />;
  if (permission && !can(permission)) return <Navigate to="/" replace />;
  if (anyOf && !anyOf.some((p) => can(p))) return <Navigate to="/" replace />;
  return <Outlet />;
}

/** The start-up load failed but the session is still valid: say so, with the reference to quote, and offer a retry. */
function StartupError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-4">
      <h1 className="text-xl font-semibold">Couldn’t load the app</h1>
      <Alert>{problemMessage(error)}</Alert>
      <Button onClick={onRetry}>Try again</Button>
    </div>
  );
}
