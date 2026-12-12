import { useForm } from 'react-hook-form';
import { Link, useLocation } from 'react-router';
import { Alert } from '../../../ui/Alert';
import { Button } from '../../../ui/Button';
import { Facts } from '../../../ui/Facts';
import { PageSpinner } from '../../../ui/Spinner';
import { problemMessage } from '../../../lib/api';
import { plainDate } from '../../../lib/format';
import { emptyValues } from '../../forms/values';
import { RegistryForm } from '../../forms/RegistryForm';
import type { FormDefinition, FormValues } from '../../forms/types';
import { useClaimDuplicates, useClaimForm } from '../api';
import { ClaimBadges } from '../ClaimBits';
import { CHANNEL, COVER_CONCERN, dueState, istDateTime, LINK_KIND, statusLabel, subjectLabel, URGENCY } from '../labels';
import { LOB_INFO } from '../../../lib/enums';
import type { OpenSheet } from '../ClaimPage';
import type { Claim } from '../types';
import { openQueriesOf } from '../insurerModel';
import { InsurerSummary } from './InsurerSummary';
import { QueryCard } from './QueriesTab';
import { SuggestedActions } from './SuggestedActions';


/** The claim at a glance: next action, what was reported, why cover may be in doubt, related claims and numbers. */
export function OverviewTab({ claim, open }: { claim: Claim; open: (s: OpenSheet) => void }) {
  const can = (a: Claim['allowedActions'][number]) => claim.allowedActions.includes(a);
  const { pathname, search } = useLocation();
  const from = { from: pathname + search };
  const state = dueState(claim.nextActionDueAt);
  const draft = claim.intakeState === 'DRAFT';
  return (
    <div className="flex flex-col gap-6">
      {draft && (
        <Alert tone="info">
          This report is still a draft. <Link className="font-semibold underline" to={`/claims/${claim.id}/intake`}>Complete the intake</Link> to create the case.
        </Alert>
      )}
      {!draft && <SuggestedActions claim={claim} />}
      {!draft && <InsurerSummary claim={claim} />}
      {!draft && <OpenQueries claim={claim} />}
      {!draft && (
        <section aria-labelledby="claim-next-h" className="rounded-xl border border-line p-4">
          <h2 id="claim-next-h" className="font-semibold">Next action</h2>
          <div className="mt-3">
            <Facts
              cols={2}
              rows={[
                ['What', claim.nextAction],
                ['Due', claim.nextActionDueAt && <span className={state === 'overdue' ? 'text-danger' : ''}>{istDateTime(claim.nextActionDueAt)}{state === 'overdue' && ' · overdue'}</span>],
                ['Handler', claim.handlerName ?? 'Unassigned'],
              ]}
            />
          </div>
        </section>
      )}

      {!!claim.coverConcerns?.length && (
        <section aria-labelledby="claim-concerns" className="rounded-xl bg-warn-soft p-4 text-warn">
          <h2 id="claim-concerns" className="font-semibold">Check the cover</h2>
          <ul className="mt-2 flex flex-col gap-2 text-sm">
            {claim.coverConcerns.map((k) => (
              <li key={k}><span className="font-medium">{COVER_CONCERN[k].label}.</span> {COVER_CONCERN[k].explain}</li>
            ))}
          </ul>
          <p className="mt-2 text-sm">These are flags to verify with the insurer; they do not stop the claim.</p>
        </section>
      )}

      {claim.duplicateSuggestions > 0 && <DuplicatesPanel claim={claim} open={open} canAct={can('LINK_CLAIM')} />}

      <section aria-labelledby="claim-intake" className="flex flex-col gap-3">
        <h2 id="claim-intake" className="text-lg font-medium">What was reported</h2>
        <Facts
          rows={[
            ['Status', <ClaimBadges key="b" c={claim} />],
            ['Event date', claim.eventDateUnknown ? 'Date unknown' : claim.eventOn && plainDate(claim.eventOn)],
            ['Event time', claim.eventAt && istDateTime(claim.eventAt)],
            ['Reported to us', istDateTime(claim.reportedAt)],
            ['How it was reported', claim.channel && CHANNEL[claim.channel]],
            ['Urgency', claim.urgency && URGENCY[claim.urgency]],
            [subjectLabel(claim.lob ? LOB_INFO[claim.lob]?.group : undefined, 'fact', claim.lob ?? undefined), claim.insuredItemName],
            ['Reported by', [claim.reporterName, claim.reporterRelation && `(${claim.reporterRelation})`].filter(Boolean).join(' ') || undefined],
            ['Reporter mobile', claim.reporterMobile && <a href={`tel:${claim.reporterMobile}`} className="text-brand hover:underline">{claim.reporterMobile}</a>],
            ['Policy', claim.policySnapshot?.policyNumber ?? claim.policyHint],
          ]}
        />
        {claim.description && (
          <div>
            <p className="text-[13px] text-muted">What happened</p>
            <p className="mt-0.5 whitespace-pre-wrap break-words">{claim.description}</p>
          </div>
        )}
      </section>

      <BenefitDetails claim={claim} />

      <section aria-labelledby="claim-links" className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <h2 id="claim-links" className="text-lg font-medium">Linked claims</h2>
          {can('LINK_CLAIM') && <Button variant="ghost" onClick={() => open({ name: 'link' })}>Link claim</Button>}
        </div>
        {claim.links.length === 0 ? (
          <p className="text-sm text-muted">No linked claims.</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {claim.links.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div className="min-w-0">
                  {l.visible ? <Link to={`/claims/${l.claimId}`} state={from} className="font-semibold text-brand hover:underline">{l.reference}</Link> : <span className="font-medium text-muted">A claim you can’t see</span>}
                  <p className="text-sm text-muted">{LINK_KIND[l.kind]}{l.reason ? ` · ${l.reason}` : ''}</p>
                </div>
                <span className="flex items-center gap-2">
                  {l.visible && l.status && <span className="text-sm">{statusLabel({ intakeState: 'COMPLETE', status: l.status })}</span>}
                  {can('UNLINK_CLAIM') && <Button variant="ghost" onClick={() => open({ name: 'unlink', link: l })}>Unlink</Button>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** The open queries at a glance (all of them are in the Queries tab); longest open first. */
function OpenQueries({ claim }: { claim: Claim }) {
  const { pathname, search } = useLocation();
  const open = openQueriesOf(claim.queries ?? []).sort((a, b) => (b.daysOpen ?? 0) - (a.daysOpen ?? 0));
  if (!open.length) return null;
  const to = (() => {
    const p = new URLSearchParams(search);
    p.set('tab', 'queries');
    return `${pathname}?${p}`;
  })();
  return (
    <section aria-labelledby="claim-open-q" className="flex flex-col gap-2 rounded-xl border border-warn p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="claim-open-q" className="font-semibold">{open.length === 1 ? 'Open insurer query' : `${open.length} open insurer queries`}</h2>
        <Link to={to} className="text-sm font-medium text-brand hover:underline">Open Queries</Link>
      </div>
      <ul className="-mx-4">{open.slice(0, 2).map((q) => <QueryCard key={q.id} q={q} />)}</ul>
    </section>
  );
}

/** Claims that may be the same episode: link them, or say it is a different event. */
function DuplicatesPanel({ claim, open, canAct }: { claim: Claim; open: (s: OpenSheet) => void; canAct: boolean }) {
  const { pathname, search } = useLocation();
  const dupes = useClaimDuplicates(claim.id, true);
  return (
    <section aria-labelledby="claim-dupes" className="rounded-xl border border-warn p-4">
      <h2 id="claim-dupes" className="font-semibold">May be the same episode</h2>
      <p className="text-sm text-muted">Same policy, insured and benefit, with an event within three days. Brocore only suggests; you decide.</p>
      {dupes.isLoading && <PageSpinner />}
      {dupes.error && <div className="mt-2"><Alert>{problemMessage(dupes.error)}</Alert></div>}
      <ul className="mt-2 divide-y divide-line">
        {(dupes.data ?? []).map((d) => (
          <li key={d.claimId} className="flex flex-col gap-2 py-3">
            <div>
              <Link to={`/claims/${d.claimId}`} state={{ from: pathname + search }} className="font-semibold text-brand hover:underline">{d.reference}</Link>
              <p className="text-sm text-muted">
                {d.status ? statusLabel({ intakeState: 'COMPLETE', status: d.status }) : 'Draft'}
                {d.eventOn ? ` · event ${plainDate(d.eventOn)}` : ''} · {d.daysApart === 0 ? 'same day' : `${d.daysApart} ${d.daysApart === 1 ? 'day' : 'days'} apart`}
              </p>
            </div>
            {canAct && (
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => open({ name: 'link', initial: { id: d.claimId, text: d.reference, kind: 'DUPLICATE_OF' } })}>Duplicate → link</Button>
                <Button variant="secondary" onClick={() => open({ name: 'link', initial: { id: d.claimId, text: d.reference, kind: 'SAME_INCIDENT' } })}>Same incident → link</Button>
                <Button variant="secondary" onClick={() => open({ name: 'dismiss', other: d })}>Different event → dismiss</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The benefit's own fields, read only, in the registry form that took them. */
function BenefitDetails({ claim }: { claim: Claim }) {
  const form = useClaimForm(claim.benefitCode, claim.lob);
  if (form.isLoading) return <section aria-label="Benefit details" aria-busy="true"><PageSpinner /></section>;
  if (!form.data || !form.data.sections.length) return null;
  return (
    <section aria-labelledby="claim-details" className="flex flex-col gap-3">
      <h2 id="claim-details" className="text-lg font-medium">{claim.benefitLabel ?? 'Claim'} details</h2>
      <ReadOnlyDetails def={form.data} claim={claim} />
    </section>
  );
}

function ReadOnlyDetails({ def, claim }: { def: FormDefinition; claim: Claim }) {
  const form = useForm<FormValues>({ defaultValues: emptyValues(def, claim.details as Partial<FormValues>, 'SAVE') });
  return <RegistryForm definition={def} form={form} readOnly mode="long" sectionNav={false} action="SAVE" uploadFile={null} context={{ lob: claim.lob, route: claim.route }} />;
}
