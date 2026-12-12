import { Eye, EyeOff, MapPin, Pencil } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { problemMessage } from '../../../lib/api';
import { PERMS, useAuth } from '../../../lib/auth';
import { ADDRESS_KIND, GENDER } from '../../../lib/enums';
import { date } from '../../../lib/format';
import { formatAddress } from '../../../lib/geo';
import { Alert } from '../../../ui/Alert';
import { Badge } from '../../../ui/Badge';
import { Button } from '../../../ui/Button';
import { Facts } from '../../../ui/Facts';
import { Spinner } from '../../../ui/Spinner';
import { revealPan, useParty } from '../api';
import type { PartyDetail } from '../types';
import { EditCustomerForm } from './EditCustomerForm';

/**
 * The lead's customer: identity, identifiers and addresses. The PAN shows masked; users who may edit the
 * customer can reveal it (each reveal is audited) and edit the details.
 */
export function CustomerDetails({ partyId }: { partyId: string }) {
  const { can } = useAuth();
  const canEdit = can(PERMS.partyUpdate);
  const { data: party, isLoading, error } = useParty(partyId);
  const [editing, setEditing] = useState(false);

  if (isLoading) return <Spinner />;
  if (error || !party) return <Alert>{problemMessage(error)}</Alert>;
  const isPerson = party.type === 'PERSON';

  const identity: [string, ReactNode][] = isPerson
    ? [
        ['Name', party.displayName],
        ['Mobile', party.mobile ? <a key="mobile" href={`tel:${party.mobile}`} className="text-brand hover:underline">{party.mobile}</a> : undefined],
        ['Gender', party.gender && GENDER[party.gender]],
        ['Date of birth', party.dateOfBirth && date(party.dateOfBirth)],
      ]
    : [
        ['Company name', party.legalName],
        ['Mobile', party.mobile ? <a key="mobile" href={`tel:${party.mobile}`} className="text-brand hover:underline">{party.mobile}</a> : undefined],
        ['GSTIN', party.gstin],
        ['CIN', party.cin],
      ];
  const contact: [string, ReactNode][] = [
    ['Email', party.email],
    ['PAN', party.panOnFile ? <Pan key="pan" party={party} canReveal={canEdit} /> : undefined],
    ['CKYC number', party.ckycNumber],
  ];

  return (
    <div className="flex flex-col gap-5">
      <section className="rounded-lg bg-rail/50 p-4">
        <h3 className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-muted">Identity</h3>
        <Facts rows={identity} cols={2} />
      </section>
      <section className="rounded-lg bg-rail/50 p-4">
        <h3 className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-muted">Contact & identifiers</h3>
        <Facts rows={contact} cols={2} />
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold">Addresses</h3>
        {party.addresses.length === 0 ? (
          <p className="text-sm text-muted">No address yet{canEdit ? '. Add one with Edit customer.' : '.'}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {party.addresses.map((a) => (
              <li key={a.id} className="flex gap-3 rounded-xl border border-line p-3">
                <MapPin className="mt-0.5 size-4 shrink-0 text-muted" />
                <div className="min-w-0 text-sm">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {ADDRESS_KIND[a.kind] ?? a.kind}
                    {a.primary && <Badge tone="brand">Primary</Badge>}
                  </p>
                  <p className="break-words text-muted">{formatAddress(a)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {canEdit && (
        <div className="flex justify-end border-t border-line pt-4">
          <Button variant="secondary" onClick={() => setEditing(true)}>
            <Pencil className="size-4" /> Edit customer
          </Button>
        </div>
      )}
      {editing && <EditCustomerForm party={party} onClose={() => setEditing(false)} />}
    </div>
  );
}

/** The masked PAN, with a toggle to show the full one for users who may edit the customer. */
function Pan({ party, canReveal }: { party: PartyDetail; canReveal: boolean }) {
  const [full, setFull] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState<string>();
  if (!party.panOnFile) return null;
  if (!party.maskedPan) return <span>On file</span>;

  const toggle = async () => {
    if (full) return setFull(undefined);
    setLoading(true);
    setFailed(undefined);
    try {
      setFull(await revealPan(party.id));
    } catch (e) {
      setFailed(problemMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <span className="flex flex-wrap items-center gap-1">
      <span className="font-mono tabular-nums tracking-wide">{full ?? party.maskedPan}</span>
      {canReveal && (
        <Button variant="ghost" className="-my-2 h-11" onClick={toggle} loading={loading} aria-label={full ? 'Hide PAN' : 'Show full PAN'}>
          {full ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </Button>
      )}
      {failed && <span className="block w-full text-[13px] text-danger">{failed}</span>}
    </span>
  );
}
