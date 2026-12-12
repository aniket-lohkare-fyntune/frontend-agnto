import { PERMS, useAuth } from '../../lib/auth';
import { PARTY_TYPE } from '../../lib/enums';
import { dateTime } from '../../lib/format';
import { Facts } from '../../ui/Facts';
import { Tabs } from '../../ui/Tabs';
import { RecordDocuments } from '../documents/RecordDocuments';
import { ActivityTimeline } from './ActivityTimeline';
import { useActivities, useReferralHistory } from './api';
import { CustomerDetails } from './party/CustomerDetails';
import type { LeadDetail } from './types';

export function LeadInfoTabs({ lead, onLog }: { lead: LeadDetail; onLog?: () => void }) {
  const activities = useActivities(lead.id);
  const { can } = useAuth();
  return (
    <Tabs
      tabs={[
        { label: `Activity${activities.data ? ` (${activities.data.length})` : ''}`, content: <ActivityTimeline leadId={lead.id} onLog={onLog} /> },
        { label: 'Customer', content: <CustomerDetails partyId={lead.party.id} /> },
        { label: 'Documents', content: <RecordDocuments path={`/leads/${lead.id}`} canEdit={can(PERMS.leadUpdate)} /> },
        { label: 'Sourcing', content: <Sourcing lead={lead} /> },
      ]}
    />
  );
}

function Sourcing({ lead }: { lead: LeadDetail }) {
  const history = useReferralHistory(lead.id);
  return (
    <div className="flex flex-col gap-6">
      <Facts
        rows={[
          ['Customer type', PARTY_TYPE[lead.party.type]],
          ['Lead source', lead.leadSourceName],
          ['Campaign', lead.campaignName],
          ['Referred by', lead.referredBy ? `${lead.referredBy.displayName}${lead.referredBy.mobile ? `, ${lead.referredBy.mobile}` : ''}` : undefined],
          ['Created', dateTime(lead.createdAt)],
          ['Stage changed', dateTime(lead.stageChangedAt)],
        ]}
      />
      {!!history.data?.length && (
        <section>
          <h3 className="mb-2 text-sm font-semibold">Referral history</h3>
          <ul className="space-y-2 text-sm">
            {history.data.map((h, i) => (
              <li key={i}>
                {h.description}
                <span className="block text-[13px] text-muted">
                  {dateTime(h.occurredAt)}
                  {h.actorName && ` by ${h.actorName}`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
