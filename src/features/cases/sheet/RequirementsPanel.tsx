import { Check, ClipboardList, FileText, Pencil, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { problemMessage } from '../../../lib/api';
import { date, moneyText } from '../../../lib/format';
import { Badge } from '../../../ui/Badge';
import { Button } from '../../../ui/Button';
import { ConfirmDialog } from '../../../ui/ConfirmDialog';
import { EmptyState } from '../../../ui/EmptyState';
import { Field } from '../../../ui/Field';
import { FileDrop, type UploadedFile } from '../../../ui/FileDrop';
import { TextArea } from '../../../ui/TextInput';
import { useToast } from '../../../ui/Toast';
import { useFormDefinition } from '../../forms/api';
import { isStale, openDocument, useCaseCommand } from '../api';
import { COUNTER_OFFER, isOutstanding, REQUIREMENT_STATUS } from '../outcome';
import { DueText, PendingChip } from '../queue/QueueBits';
import type { CaseDetail, Requirement } from '../types';
import { acceptFor, insuredItemOptions, uploadRequirementDocument } from './requirementForm';

type Pending = { action: 'close' | 'waive' | 'accept' | 'decline'; requirement: Requirement };

interface Props {
  detail: CaseDetail;
  onAdd: () => void;
  onEdit: (r: Requirement) => void;
}

/** The case's NSTP requirements: outstanding first (with what to do next), then the closed and waived ones. */
export function RequirementsPanel({ detail, onAdd, onEdit }: Props) {
  const manage = detail.allowedActions.includes('MANAGE_REQUIREMENTS');
  const def = useFormDefinition(detail.lob, 'PROPOSAL');
  const members = new Map(insuredItemOptions(def.data, detail).map((m) => [m.value, m.label]));
  const [pending, setPending] = useState<Pending | null>(null);
  const requirements = detail.requirements ?? [];
  const open = requirements.filter(isOutstanding).sort((a, b) => (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999'));
  const done = requirements.filter((r) => !isOutstanding(r));

  if (!requirements.length)
    return (
      <EmptyState icon={ClipboardList} title="No requirements">
        {detail.stage === 'PROPOSAL_SUBMITTED' && detail.allowedActions.includes('MARK_NSTP')
          ? 'If the insurer asks for medicals, documents, an inspection or a counter-offer, use Mark NSTP below.'
          : 'The insurer hasn’t asked for anything on this proposal.'}
      </EmptyState>
    );

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="req-open">
        <div className="mb-2 flex items-center justify-between gap-3">
          <h3 id="req-open" className="font-semibold">
            Outstanding <span className="font-normal text-muted">{open.length}</span>
          </h3>
          {manage && (
            <Button variant="ghost" className="-mr-2 h-11" onClick={onAdd}>
              <Plus className="size-4" /> Add requirement
            </Button>
          )}
        </div>
        {open.length ? (
          <ul className="flex flex-col gap-3">
            {open.map((r) => (
              <RequirementRow key={r.id} r={r} detail={detail} member={r.insuredItemId ? members.get(r.insuredItemId) : undefined} manage={manage} onEdit={() => onEdit(r)} onAct={(action) => setPending({ action, requirement: r })} />
            ))}
          </ul>
        ) : (
          <p className="rounded-xl bg-stage-done-soft px-4 py-3 text-sm text-stage-done">Everything the insurer asked for is answered.{detail.allowedActions.includes('ISSUE') ? ' The policy can be issued.' : ''}</p>
        )}
      </section>

      {done.length > 0 && (
        <section aria-labelledby="req-done">
          <h3 id="req-done" className="mb-2 font-semibold">
            Closed and waived <span className="font-normal text-muted">{done.length}</span>
          </h3>
          <ul className="flex flex-col gap-3">
            {done.map((r) => (
              <RequirementRow key={r.id} r={r} detail={detail} member={r.insuredItemId ? members.get(r.insuredItemId) : undefined} manage={false} />
            ))}
          </ul>
        </section>
      )}

      {pending && <RequirementActionDialog detail={detail} pending={pending} onClose={() => setPending(null)} />}
    </div>
  );
}

function RequirementRow({ r, detail, member, manage, onEdit, onAct }: { r: Requirement; detail: CaseDetail; member?: string; manage: boolean; onEdit?: () => void; onAct?: (a: Pending['action']) => void }) {
  const toast = useToast();
  const outstanding = isOutstanding(r);
  const offer = r.kind === COUNTER_OFFER;
  const docs = detail.documents.filter((d) => d.underwritingRequirementId === r.id || r.documentIds.includes(d.documentId));
  const d = r.details ?? {};
  const exclusions = Array.isArray(d.exclusions) ? (d.exclusions as unknown[]).map(String) : d.exclusions ? [String(d.exclusions)] : [];
  const statusLabel = r.resolution === 'ACCEPTED' ? 'Accepted' : r.resolution === 'DECLINED' ? 'Declined' : REQUIREMENT_STATUS[r.status];

  return (
    <li className={`rounded-xl border p-4 ${outstanding ? 'border-line' : 'border-line bg-rail/40'}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">{r.kindLabel ?? r.kind}</p>
          <p className="text-[13px] text-muted">
            Raised {date(r.raisedOn)}
            {member ? ` · for ${member}` : ''}
            {r.closedAt ? ` · ${statusLabel.toLowerCase()} ${date(r.closedAt)}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {outstanding && <PendingChip who={r.pendingWith} />}
          <Badge tone={outstanding ? (r.status === 'SUBMITTED' ? 'brand' : 'warn') : r.resolution === 'DECLINED' ? 'danger' : 'success'}>{statusLabel}</Badge>
        </div>
      </div>
      {outstanding && r.dueOn && (
        <p className="mt-1 text-sm">
          <DueText on={r.dueOn} /> <span className="text-muted">· {date(r.dueOn)}</span>
        </p>
      )}
      {r.description && <p className="mt-2 whitespace-pre-line text-[15px]">{r.description}</p>}

      {offer && (
        <dl className="mt-3 grid grid-cols-2 gap-3 rounded-lg bg-rail p-3 text-sm md:grid-cols-3">
          <div>
            <dt className="text-muted">Net premium</dt>
            <dd className="font-medium tabular-nums">{moneyText(d.net_premium as string)}</dd>
          </div>
          <div>
            <dt className="text-muted">Tax</dt>
            <dd className="font-medium tabular-nums">{moneyText(d.tax_amount as string)}</dd>
          </div>
          <div>
            <dt className="text-muted">Gross premium</dt>
            <dd className="font-semibold tabular-nums">{moneyText(d.gross_premium as string)}</dd>
          </div>
          {d.loading_percent != null && (
            <div>
              <dt className="text-muted">Loading</dt>
              <dd className="font-medium">{String(d.loading_percent)}%</dd>
            </div>
          )}
          {d.loading_amount != null && (
            <div>
              <dt className="text-muted">Loading amount</dt>
              <dd className="font-medium tabular-nums">{moneyText(d.loading_amount as string)}</dd>
            </div>
          )}
          {exclusions.length > 0 && (
            <div className="col-span-2 md:col-span-3">
              <dt className="text-muted">Exclusions</dt>
              <dd>
                <ul className="list-disc pl-5">
                  {exclusions.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </dd>
            </div>
          )}
        </dl>
      )}

      {docs.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Documents">
          {docs.map((doc) => (
            <li key={doc.id}>
              <button
                type="button"
                onClick={() => openDocument(doc.documentId).catch((e) => toast(problemMessage(e), 'error'))}
                className="inline-flex min-h-11 max-w-64 items-center gap-1.5 rounded-lg border border-line px-3 text-sm font-medium text-brand hover:bg-brand-soft"
              >
                <FileText className="size-4 shrink-0" aria-hidden /> <span className="truncate">{doc.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {manage && outstanding && onAct && (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
          {offer ? (
            <>
              <Button onClick={() => onAct('accept')} className="h-11">
                <Check className="size-4" /> Customer accepts
              </Button>
              <Button variant="secondary" onClick={() => onAct('decline')} className="h-11 text-danger">
                <X className="size-4" /> Customer declines
              </Button>
            </>
          ) : (
            <Button onClick={() => onAct('close')} className="h-11">
              <Check className="size-4" /> Close
            </Button>
          )}
          <Button variant="ghost" onClick={onEdit} className="h-11">
            <Pencil className="size-4" /> Edit
          </Button>
          <Button variant="ghost" onClick={() => onAct('waive')} className="h-11 text-muted">
            Waive
          </Button>
        </div>
      )}
    </li>
  );
}

const COPY: Record<Pending['action'], { title: string; confirm: string; done: string }> = {
  close: { title: 'Close this requirement?', confirm: 'Close requirement', done: 'Requirement closed' },
  waive: { title: 'Waive this requirement?', confirm: 'Waive', done: 'Requirement waived' },
  accept: { title: 'Customer accepts the counter-offer?', confirm: 'Accept and apply premium', done: 'Counter-offer accepted · premium updated' },
  decline: { title: 'Customer declines the counter-offer?', confirm: 'Decline and reject case', done: 'Counter-offer declined · proposal rejected' },
};

/** Confirms close (with any answering documents), waive, accept or decline. */
function RequirementActionDialog({ detail, pending, onClose }: { detail: CaseDetail; pending: Pending; onClose: () => void }) {
  const toast = useToast();
  const command = useCaseCommand(detail.id);
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string>();
  const { action, requirement: r } = pending;
  const copy = COPY[action];
  const d = r.details ?? {};

  const confirm = async () => {
    setError(undefined);
    try {
      await command.mutateAsync({
        path: `requirements/${r.id}/${action}`,
        body: { documentIds: action === 'close' ? files.map((f) => f.id) : undefined, note: action === 'decline' ? note.trim() || undefined : undefined },
      });
      toast(copy.done);
      onClose();
    } catch (e) {
      setError(isStale(e) ? 'This proposal changed. The latest version is loaded — check it and try again.' : problemMessage(e));
    }
  };

  return (
    <ConfirmDialog
      open
      onClose={onClose}
      title={copy.title}
      actions={
        <>
          <Button variant="secondary" size="lg" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={action === 'decline' ? 'danger' : 'primary'} size="lg" loading={command.isPending} onClick={confirm}>
            {copy.confirm}
          </Button>
        </>
      }
    >
      <p>
        <span className="font-semibold text-ink">{r.kindLabel ?? r.kind}</span>
        {action === 'close' && ' — answered. Attach what the insurer was sent, if anything.'}
        {action === 'waive' && ' — the insurer no longer needs it. This can’t be undone.'}
        {action === 'accept' && <> — the proposal’s premium becomes {moneyText(d.gross_premium as string)} gross (net {moneyText(d.net_premium as string)} + tax {moneyText(d.tax_amount as string)}). Check other premium lines before issuing.</>}
        {action === 'decline' && <> — <span className="font-semibold text-danger">proposal {detail.caseReference} will be rejected</span> (counter-offer declined). This can’t be undone.</>}
      </p>
      {action === 'close' && (
        <div className="mt-3">
          <FileDrop value={files} onChange={setFiles} upload={uploadRequirementDocument(r.kind)} accept={acceptFor(r.kind)} maxBytes={20 * 1024 * 1024} />
        </div>
      )}
      {action === 'decline' && (
        <Field label="Note (optional)" htmlFor="decline-note" className="mt-3">
          <TextArea id="decline-note" placeholder="Explain why the requirement was declined" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
        </Field>
      )}
      {error && (
        <p className="mt-3 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </ConfirmDialog>
  );
}
