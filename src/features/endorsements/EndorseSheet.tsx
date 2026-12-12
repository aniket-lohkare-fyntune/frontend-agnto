import { ArrowRight } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ApiProblem, problemMessage } from '../../lib/api';
import { LOB, type Lob } from '../../lib/enums';
import { date } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { FormSheet } from '../../ui/FormSheet';
import { Sheet } from '../../ui/Sheet';
import { PageSpinner } from '../../ui/Spinner';
import { useEndorsementReasons, usePolicyEndorsements, useRaiseEndorsement } from './api';
import { DetailsFields, emptyDetails, type DetailsValues } from './DetailsFields';
import { StatusBadge } from './EndorsementBits';
import { cardProblem, detailsCard, detailsProblems, isOpen, reasonsText } from './model';
import { scrollToFirstError } from './form/CardShell';

/** The policy the popup is for. */
export interface EndorsePolicy {
  id: string;
  lob: Lob;
  policyNumber?: string;
}

/**
 * Endorse: the policy's open endorsements first (Continue when the change is the same), then "Start new" with the reasons.
 * Starting one saves the Details card, which creates a DRAFT, and opens its form. Opening a document to fill the form by
 * reading it is not offered yet.
 */
export function EndorseSheet({ policy, onClose }: { policy: EndorsePolicy; onClose: () => void }) {
  const mine = useEndorsementsForPolicy(policy.id);
  const [starting, setStarting] = useState(false);
  const navigate = useNavigate();
  const title = `Endorse${policy.policyNumber ? ` · ${policy.policyNumber}` : ''}`;
  const open = mine.rows.filter((r) => isOpen(r.status));
  const go = (id: string) => {
    onClose();
    navigate(`/endorsements/${id}`);
  };

  if (starting || (mine.loaded && !open.length)) return <NewEndorsement policy={policy} title={title} onClose={onClose} onRaised={go} />;
  return (
    <Sheet open onClose={onClose} title={title}>
      {mine.loading ? (
        <PageSpinner />
      ) : mine.error ? (
        <div className="flex flex-col items-start gap-3">
          <Alert>{problemMessage(mine.error)}</Alert>
          <Button variant="secondary" onClick={() => void mine.refetch()}>Try again</Button>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <div>
            <h3 className="font-semibold">Already open on this policy</h3>
            <p className="text-sm text-muted">Continue if it is the same change.</p>
          </div>
          <ul className="flex flex-col gap-3">
            {open.map((r) => {
              const work = r.editable;
              return (
                <li key={r.id} className="flex flex-col gap-2 rounded-xl border border-line p-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 font-medium">{reasonsText(r.reasons)}</p>
                    <span className="flex shrink-0 flex-wrap items-center justify-end gap-1.5"><StatusBadge status={r.status} entryMode={r.entryMode} /></span>
                  </div>
                  <p className="text-sm text-muted">Started {date(r.raisedAt)}{r.raisedByName && ` by ${r.raisedByName}`} · {r.assigneeName ? `with ${r.assigneeName}` : 'Unassigned'}</p>
                  <Button variant={work ? 'primary' : 'secondary'} className="self-start" onClick={() => go(r.id)}>
                    {work ? 'Continue' : 'View'} <ArrowRight className="size-4" aria-hidden />
                  </Button>
                </li>
              );
            })}
          </ul>
          <Button variant="secondary" size="lg" onClick={() => setStarting(true)}>Start new</Button>
        </div>
      )}
    </Sheet>
  );
}

/** The policy's endorsements, once loaded. */
function useEndorsementsForPolicy(policyId: string) {
  const q = usePolicyEndorsements(policyId);
  return { rows: q.data ?? [], loaded: q.isSuccess, loading: q.isLoading, error: q.error, refetch: q.refetch };
}

/** The reasons step: reasons (several, "Other" with text), a remark and the premium change; saving raises the DRAFT. */
function NewEndorsement({ policy, title, onClose, onRaised }: { policy: EndorsePolicy; title: string; onClose: () => void; onRaised: (id: string) => void }) {
  const reasons = useEndorsementReasons(policy.lob);
  const raise = useRaiseEndorsement(policy.id);
  const [value, setValue] = useState<DetailsValues>(emptyDetails);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string>();
  const fields = useRef<HTMLDivElement>(null);
  // A message can sit below the fold of the sheet: bring the first one into view once it has rendered.
  const showErrors = (found: Record<string, string>) => {
    setErrors(found);
    if (Object.keys(found).length) setTimeout(() => scrollToFirstError(fields.current ?? document), 0);
  };
  const otherMax = useMemo(() => reasons.data?.find((r) => r.other)?.textMaxLength ?? 100, [reasons.data]);
  const unavailable = reasons.error instanceof ApiProblem && reasons.error.code === 'ENDORSEMENTS_DISABLED_FOR_LOB';

  const submit = async () => {
    setBanner(undefined);
    const found = detailsProblems(value, otherMax);
    showErrors(found);
    if (Object.keys(found).length) return;
    try {
      const view = await raise.mutateAsync(detailsCard(undefined, value));
      onRaised(view.id);
    } catch (e) {
      if (e instanceof ApiProblem) {
        const p = cardProblem(e);
        showErrors(p.fields);
        setBanner(Object.keys(p.fields).length ? 'Fix the highlighted fields and try again.' : p.summary);
      } else setBanner(problemMessage(e));
    }
  };

  return (
    <FormSheet title={title} submitLabel="Start endorsement" onClose={onClose} onSubmit={submit} submitting={raise.isPending} submitDisabled={!reasons.data} banner={banner}>
      <p className="text-sm text-muted">
        What did the customer ask the insurer to change on this {LOB[policy.lob]?.toLowerCase() ?? ''} policy? Nothing changes on the policy until the insurer approves it.
      </p>
      {reasons.isLoading && <PageSpinner />}
      {reasons.error && <Alert>{unavailable ? `Endorsements are switched off for ${LOB[policy.lob] ?? 'this line of business'}.` : problemMessage(reasons.error)}</Alert>}
      {reasons.data && <div ref={fields}><DetailsFields reasons={reasons.data} value={value} onChange={setValue} errors={errors} idPrefix="endorse" /></div>}
    </FormSheet>
  );
}
