import { useState } from 'react';
import { FilterChips } from '../../../ui/FilterChips';
import { useExtractionSummary, useJobSummary, useMasters, useNotificationSummary } from './background/api';
import { ExtractionsView } from './background/ExtractionsView';
import { JobsView } from './background/JobsView';
import { MastersView } from './background/MastersView';
import { NotificationsView } from './background/NotificationsView';

type Area = 'NOTIFICATIONS' | 'OCR' | 'JOBS' | 'MASTERS';

/**
 * Background work across tenants: notification delivery, policy-copy readings, failed jobs and master freshness.
 * Each chip carries what needs attention (failures in the last 7 days, failed jobs, masters not fresh).
 */
export function BackgroundTab() {
  const [area, setArea] = useState<Area>('NOTIFICATIONS');
  const notifications = useNotificationSummary('WEEK').data;
  const extractions = useExtractionSummary('WEEK').data;
  const jobs = useJobSummary().data;
  const masters = useMasters().data;

  return (
    <div className="flex flex-col gap-4">
      <div className="border-b border-line">
        <FilterChips<Area> label="Background work" variant="underline" value={area} onChange={(v) => v && setArea(v)} options={[
          { value: 'NOTIFICATIONS', label: 'Notifications', count: notifications && notifications.totals.failed + notifications.stuck, tone: 'danger' },
          { value: 'OCR', label: 'OCR', count: extractions?.totals.failed, tone: 'danger' },
          { value: 'JOBS', label: 'Jobs', count: jobs?.failed, tone: 'danger' },
          { value: 'MASTERS', label: 'Masters', count: masters?.masters.filter((m) => m.freshness !== 'FRESH').length, tone: 'warn' },
        ]} />
      </div>
      {area === 'NOTIFICATIONS' && <NotificationsView />}
      {area === 'OCR' && <ExtractionsView />}
      {area === 'JOBS' && <JobsView />}
      {area === 'MASTERS' && <MastersView />}
    </div>
  );
}
