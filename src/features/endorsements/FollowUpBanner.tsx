import { CircleCheck, CircleX } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { problemMessage } from '../../lib/api';
import { Button } from '../../ui/Button';
import { useToast } from '../../ui/Toast';
import { useApplyProfileFollowUp, useDismissFollowUps, useFollowUps, useSiblingDrafts } from './api';
import { actionable, changeText, draftResults, FOLLOW_UP_CAP, lineLabel, profileGroups, profileResults, toggled, withSequence, type FollowUpResult } from './followUps';
import type { FollowUps } from './types';

/**
 * After an approval (D2): the change applied to this policy only. Offers to update the customer's profile and to draft the
 * same change on the customer's other active policies that still hold the old value. Results stay on screen after a write.
 */
export function FollowUpBanner({ endorsementId, label }: { endorsementId: string; /** Names the endorsement when several are listed. */ label?: string }) {
  const q = useFollowUps(endorsementId);
  const [results, setResults] = useState<FollowUpResult[]>([]);
  const seq = useRef(0);
  // One write at a time across both cards: a second would be answered from a list the first is changing.
  const [busy, setBusy] = useState(false);
  const add = (r: FollowUpResult[]) => setResults((x) => [...x, ...withSequence(r, ++seq.current)]);
  const pending = actionable(q.data);
  if (!q.data || (!pending.profile.length && !pending.siblings.length && !results.length)) return null;
  return (
    <section aria-labelledby={`follow-ups-${endorsementId}`} className="flex flex-col gap-4 rounded-xl bg-brand-soft px-4 py-4 text-brand-strong">
      <div>
        <h3 id={`follow-ups-${endorsementId}`} className="font-semibold">What to do next{label ? ` · ${label}` : ''}</h3>
        <p className="text-sm">The insurer's change was recorded on this policy only. Choose what else should follow.</p>
      </div>
      {pending.profile.length > 0 && <ProfileFollowUp endorsementId={endorsementId} data={q.data} onResults={add} busy={busy} setBusy={setBusy} />}
      {pending.siblings.length > 0 && <SiblingFollowUp endorsementId={endorsementId} data={q.data} onResults={add} busy={busy} setBusy={setBusy} />}
      {results.length > 0 && <Results results={results} onClear={() => setResults([])} />}
    </section>
  );
}

function Card({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-canvas px-4 py-3 text-ink">
      <div>
        <h4 className="font-semibold">{title}</h4>
        {hint && <p className="text-sm text-muted">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

type Run = { busy: boolean; setBusy: (b: boolean) => void };

function ProfileFollowUp({ endorsementId, data, onResults, busy, setBusy }: { endorsementId: string; data: FollowUps; onResults: (r: FollowUpResult[]) => void } & Run) {
  const apply = useApplyProfileFollowUp(endorsementId);
  const dismiss = useDismissFollowUps(endorsementId);
  const toast = useToast();
  const lines = data.profile;
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(lines.map((l) => l.lineId)));
  const [all, setAll] = useState(false);
  const ids = [...chosen].filter((id) => lines.some((l) => l.lineId === id));
  const shown = all ? lines : lines.slice(0, FOLLOW_UP_CAP);
  const groups = profileGroups(shown);
  return (
    <Card title="Update customer profile" hint="The profile still holds the old value. Applying changes the customer's record, never their login.">
      <div className="flex flex-col gap-3">
        {groups.map((g) => (
          <div key={g.partyId}>
            <p className="text-sm font-medium">{g.partyName ?? 'Customer'}</p>
            <ul className="divide-y divide-line">
              {g.lines.map((l) => (
                <li key={l.lineId}>
                  <label className="flex min-h-11 items-start gap-3 py-2">
                    <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-(--brand)" checked={chosen.has(l.lineId)} onChange={() => setChosen((c) => toggled(c, l.lineId))} />
                    <span className="min-w-0 text-sm">
                      <span className="block text-muted">{lineLabel(l)}</span>
                      <span className="break-words">{changeText(l)}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {lines.length > FOLLOW_UP_CAP && (
          <Button variant="ghost" className="self-start" onClick={() => setAll((v) => !v)} aria-expanded={all}>{all ? 'Show fewer' : `Show all ${lines.length}`}</Button>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          loading={apply.isPending}
          disabled={!ids.length || busy}
          onClick={() => { setBusy(true); apply.mutate({ lineIds: ids }, { onSuccess: (d) => { onResults(profileResults(d, lines)); if (d.applied.length > 0) toast('Profile updated'); }, onError: (e) => toast(problemMessage(e), 'error'), onSettled: () => setBusy(false) }); }}
        >
          Apply chosen ({ids.length})
        </Button>
        <Button variant="secondary" loading={dismiss.isPending} disabled={busy} onClick={() => { setBusy(true); dismiss.mutate({ lineIds: lines.map((l) => l.lineId) }, { onError: (e) => toast(problemMessage(e), 'error'), onSettled: () => setBusy(false) }); }}>Dismiss</Button>
      </div>
    </Card>
  );
}

function SiblingFollowUp({ endorsementId, data, onResults, busy, setBusy }: { endorsementId: string; data: FollowUps; onResults: (r: FollowUpResult[]) => void } & Run) {
  const drafts = useSiblingDrafts(endorsementId);
  const dismiss = useDismissFollowUps(endorsementId);
  const toast = useToast();
  const siblings = data.siblings;
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(siblings.map((s) => s.policyId)));
  const [all, setAll] = useState(false);
  const ids = [...chosen].filter((id) => siblings.some((s) => s.policyId === id));
  const shown = all ? siblings : siblings.slice(0, FOLLOW_UP_CAP);
  return (
    <Card title={siblings.length === 1 ? '1 other active policy has the old value' : `${siblings.length}${data.siblingsCapped ? '+' : ''} other active policies have the old value`} hint="Choose the policies to draft the same change on. Each draft follows the usual rules and is checked against the letter before it is sent.">
      <ul className="divide-y divide-line">
        {shown.map((s) => (
          <li key={s.policyId}>
            <label className="flex min-h-11 items-start gap-3 py-2">
              <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-(--brand)" checked={chosen.has(s.policyId)} onChange={() => setChosen((c) => toggled(c, s.policyId))} />
              <span className="min-w-0 text-sm">
                <span className="block font-medium">{s.policyNumber ?? 'Policy'} <span className="font-normal text-muted">· {[s.lobLabel ?? s.lob, s.insurerName].filter(Boolean).join(' · ')}</span></span>
                {s.lines.map((l) => <span key={l.lineId} className="block break-words text-muted">{lineLabel(l)}: {changeText(l)}</span>)}
              </span>
            </label>
          </li>
        ))}
      </ul>
      {siblings.length > FOLLOW_UP_CAP && (
        <Button variant="ghost" className="self-start" onClick={() => setAll((v) => !v)} aria-expanded={all}>{all ? 'Show fewer' : `Show all ${siblings.length}`}</Button>
      )}
      {data.siblingsCapped && <p className="text-[13px] text-muted">More policies may match. The rest are offered after these are done.</p>}
      <div className="flex flex-wrap gap-2">
        <Button
          loading={drafts.isPending}
          disabled={!ids.length || busy}
          onClick={() => { setBusy(true); drafts.mutate({ policyIds: ids }, { onSuccess: (d) => onResults(draftResults(d, siblings)), onError: (e) => toast(problemMessage(e), 'error'), onSettled: () => setBusy(false) }); }}
        >
          Create drafts ({ids.length})
        </Button>
        <Button variant="secondary" loading={dismiss.isPending} disabled={busy} onClick={() => { setBusy(true); dismiss.mutate({ policyIds: siblings.map((s) => s.policyId) }, { onError: (e) => toast(problemMessage(e), 'error'), onSettled: () => setBusy(false) }); }}>Dismiss</Button>
      </div>
    </Card>
  );
}

function Results({ results, onClear }: { results: FollowUpResult[]; onClear: () => void }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-canvas px-4 py-3 text-ink" role="status">
      <h4 className="font-semibold">Results</h4>
      <ul className="flex flex-col gap-1.5">
        {results.map((r) => (
          <li key={r.key} className="flex items-start gap-2 text-sm">
            {r.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-stage-done" aria-label="Done" /> : <CircleX className="mt-0.5 size-4 shrink-0 text-danger" aria-label="Refused" />}
            <span className="min-w-0 break-words">
              <span className="font-medium">{r.subject}</span>: {r.text}
              {r.endorsementId && <> · <Link to={`/endorsements/${r.endorsementId}`} className="font-semibold text-brand underline">Open the draft</Link></>}
            </span>
          </li>
        ))}
      </ul>
      <Button variant="ghost" className="self-start" onClick={onClear}>Clear</Button>
    </div>
  );
}
