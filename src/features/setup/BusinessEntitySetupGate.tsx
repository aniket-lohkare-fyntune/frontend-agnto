import { useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { problemMessage } from '../../lib/api';
import { useAuth, useMe } from '../../lib/auth';
import { Alert } from '../../ui/Alert';
import { Button, ButtonLink } from '../../ui/Button';
import { PageHeader } from '../../ui/PageHeader';
import { setupAccess } from './access';

/** Inside AppShell so account and sign-out navigation stay reachable. */
export function BusinessEntitySetupGate({ children }: { children: ReactNode }) {
  const me = useMe();
  const { pathname } = useLocation();
  const access = setupAccess(me, pathname);
  if (access === 'create') return <Navigate to="/setup/entities/new" replace />;
  if (access === 'waiting') return <SetupRequired />;
  return children;
}

export function SetupRequired() {
  const { reload, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const retry = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const next = await reload();
      if (next.businessEntitySetupRequired) setError('Setup is still pending. Ask your administrator to add the first business entity.');
    } catch (e) {
      setError(problemMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <PageHeader title="Your organisation needs setup" subtitle="An administrator needs to record the first business entity before you can start work." />
      <div className="flex max-w-xl flex-col items-start gap-4 py-4">
        <p className="text-muted">You don’t have the permissions needed to create a business entity. Once your administrator finishes, check again to continue.</p>
        {error && <Alert tone="info">{error}</Alert>}
        <div className="flex flex-wrap gap-3">
          <Button loading={busy} onClick={retry}>Check again</Button>
          <ButtonLink to="/me" variant="secondary">My account</ButtonLink>
          <Button variant="ghost" onClick={signOut}>Sign out</Button>
        </div>
      </div>
    </>
  );
}
