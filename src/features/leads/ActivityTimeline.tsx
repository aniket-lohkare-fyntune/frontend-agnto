import { Bot, CalendarDays, ChevronRight, Mail, MessageCircle, NotebookPen, Phone, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { PERMS, useAuth } from '../../lib/auth';
import { ACTIVITY, type ActivityType } from '../../lib/enums';
import { dateTime } from '../../lib/format';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { PageSpinner } from '../../ui/Spinner';
import { useActivities } from './api';

const ICON: Record<ActivityType, LucideIcon> = {
  CALL: Phone,
  WHATSAPP: MessageCircle,
  MEETING: CalendarDays,
  EMAIL: Mail,
  NOTE: NotebookPen,
  SYSTEM: Bot,
};

/** Reference data offers only the types a user can log, so a SYSTEM entry is labelled here. */
const SYSTEM_LABEL = 'System';

/** `onLog` opens the log form (the action bar's Log); absent when the user cannot log on this lead. */
export function ActivityTimeline({ leadId, onLog }: { leadId: string; onLog?: () => void }) {
  const { data, isLoading } = useActivities(leadId);
  const { can } = useAuth();
  const canOpenCase = can(PERMS.caseRead);
  if (isLoading) return <PageSpinner />;
  if (!data?.length)
    return (
      <EmptyState icon={NotebookPen} title="No activity yet">
        {onLog ? (
          <>
            <p>Calls, meetings and notes you log on this lead show up here.</p>
            <Button variant="secondary" className="mt-3" onClick={onLog}>
              <NotebookPen className="size-4" aria-hidden /> Log activity
            </Button>
          </>
        ) : (
          'Calls, meetings and notes logged on this lead show up here.'
        )}
      </EmptyState>
    );

  return (
    <>
      {onLog && (
        <div className="flex justify-end">
          <Button variant="ghost" onClick={onLog}>
            <NotebookPen className="size-4" aria-hidden /> Log activity
          </Button>
        </div>
      )}
      <ol className="relative">
        {data.map((a) => {
          const Icon = ICON[a.type] ?? NotebookPen;
          const bySystem = !a.recordedBy;
          return (
            <li key={a.id} className="flex gap-3 border-b border-line py-3.5 last:border-0">
              <span
                className={`grid size-10 shrink-0 place-items-center rounded-full ${bySystem ? 'bg-canvas text-muted' : 'bg-brand-soft text-brand'}`}
              >
                <Icon className="size-[18px]" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {ACTIVITY[a.type] ?? SYSTEM_LABEL}
                  {a.outcomeLabel && <span className="font-normal text-muted">: {a.outcomeLabel}{a.subDispositionLabel && `, ${a.subDispositionLabel}`}</span>}
                </p>
                <p className="text-[13px] text-muted">
                  {dateTime(a.occurredAt)}
                  {bySystem && ` · ${SYSTEM_LABEL}`}
                </p>
                {a.notes && <p className="mt-1.5 whitespace-pre-line text-[15px]">{a.notes}</p>}
                {a.insuranceRecordId && canOpenCase && (
                  <Link to={`/cases/${a.insuranceRecordId}`} className="-ml-1 mt-1 inline-flex min-h-11 items-center gap-1 rounded px-1 text-sm font-semibold text-brand hover:underline">
                    Open proposal <ChevronRight className="size-4" aria-hidden />
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );
}
