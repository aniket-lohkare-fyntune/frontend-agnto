import { Link, useParams } from 'react-router';
import { ApiProblem, problemMessage } from '../../lib/api';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { PageSpinner } from '../../ui/Spinner';
import { useEndorsement } from './api';
import { EndorsementDetail } from './EndorsementDetail';
import { EndorsementForm } from './EndorsementForm';

/** `/endorsements/:endorsementId`: the form while the caller can edit it, the read-only view otherwise (and once it is closed). */
export function EndorsementPage() {
  const { endorsementId = '' } = useParams();
  return <Workspace key={endorsementId} id={endorsementId} />;
}

function Workspace({ id }: { id: string }) {
  const q = useEndorsement(id);
  if (q.isLoading) return <PageSpinner />;
  if (!q.data) {
    const missing = q.error instanceof ApiProblem && q.error.status === 404;
    return (
      <div className="flex flex-col items-start gap-3">
        <Alert>{missing ? 'This endorsement doesn’t exist or isn’t one you can see.' : problemMessage(q.error)}</Alert>
        {!missing && <Button variant="secondary" onClick={() => void q.refetch()}>Try again</Button>}
        <Link to="/endorsements" className="text-sm font-medium text-brand hover:underline">Back to endorsements</Link>
      </div>
    );
  }
  return q.data.actions.edit ? <EndorsementForm view={q.data} /> : <EndorsementDetail view={q.data} />;
}
