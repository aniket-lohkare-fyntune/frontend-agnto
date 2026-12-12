import type { CaseStage } from '../../lib/enums';
import { todayIso } from '../../ui/DateField';
import type { CaseDetail, CaseSummary, PendingWith, QueueView, Requirement, RequirementStatus } from './types';

/*
 * Client-only copy for the insurer-outcome screens. Requirement kinds and case reasons come from /options; the
 * pending-with parties and requirement states are fixed workflow enums the reference data does not list yet.
 */

/** "Pending with" chip text. */
export const PENDING_WITH: Record<PendingWith, string> = { CUSTOMER: 'Customer', INSURER: 'Insurer', INTERNAL: 'Our team' };
export const PENDING_WITH_OPTIONS = (Object.keys(PENDING_WITH) as PendingWith[]).map((value) => ({ value, label: PENDING_WITH[value] }));

export const REQUIREMENT_STATUS: Record<RequirementStatus, string> = { OPEN: 'Open', SUBMITTED: 'Submitted', CLOSED: 'Closed', WAIVED: 'Waived' };

export const isOutstanding = (r: Pick<Requirement, 'status'>) => r.status === 'OPEN' || r.status === 'SUBMITTED';

export const COUNTER_OFFER = 'COUNTER_OFFER';

/**
 * Whether a requirement kind names an insured member (`underwriting_requirement_kind.insured_item_link`). The
 * options API does not carry it, so it mirrors the seed (R__20); unknown kinds are OPTIONAL and the server decides.
 */
export const KIND_ITEM_LINK: Record<string, 'REQUIRED' | 'OPTIONAL' | 'NONE'> = {
  MEDICAL_TEST: 'REQUIRED',
  TELE_MER: 'REQUIRED',
  INSPECTION: 'REQUIRED',
  KYC: 'NONE',
};
export const kindItemLink = (kind?: string) => (kind ? (KIND_ITEM_LINK[kind] ?? 'OPTIONAL') : 'NONE');

/** Queue tabs and the stages each asks for. */
export const QUEUE_VIEWS: { value: QueueView; label: string; stages: CaseStage[] }[] = [
  { value: 'open', label: 'All open', stages: ['PROPOSAL_IN_PROGRESS', 'PROPOSAL_SUBMITTED', 'UNDER_REVIEW'] },
  { value: 'submitted', label: 'Submitted', stages: ['PROPOSAL_SUBMITTED'] },
  { value: 'review', label: 'Under review', stages: ['UNDER_REVIEW'] },
  { value: 'agent', label: 'Draft / returned', stages: ['PROPOSAL_IN_PROGRESS'] },
  { value: 'issued', label: 'Issued', stages: ['ISSUED'] },
  { value: 'closed', label: 'Rejected / withdrawn', stages: ['REJECTED', 'WITHDRAWN'] },
];
export const stagesOf = (view: QueueView = 'open') => QUEUE_VIEWS.find((v) => v.value === view)?.stages ?? QUEUE_VIEWS[0].stages;

/** Days in stage: from 3 days a warning, from 7 overdue. Closed cases are never "ageing". */
export function ageTone(days: number, stage: CaseStage): 'neutral' | 'warn' | 'danger' {
  if (!['PROPOSAL_SUBMITTED', 'UNDER_REVIEW', 'PROPOSAL_IN_PROGRESS'].includes(stage)) return 'neutral';
  return days >= 7 ? 'danger' : days >= 3 ? 'warn' : 'neutral';
}

export const daysText = (days: number) => (days === 0 ? 'Today' : days === 1 ? '1 day' : `${days} days`);

/** Whole days from today (IST) to an ISO date; negative = overdue. */
export function daysUntil(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  const [ty, tm, td] = todayIso().split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86_400_000);
}

const shortDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** "Overdue 2 days", "Due today", "Due tomorrow", "Due 28 Oct", and how loud to say it. */
export function dueText(isoDate?: string): { text: string; tone: 'danger' | 'warn' | 'neutral' } | undefined {
  if (!isoDate) return undefined;
  const days = daysUntil(isoDate);
  if (days < 0) return { text: `Overdue ${-days} ${days === -1 ? 'day' : 'days'}`, tone: 'danger' };
  if (days === 0) return { text: 'Due today', tone: 'warn' };
  if (days === 1) return { text: 'Due tomorrow', tone: 'warn' };
  const [y, m, d] = isoDate.split('-').map(Number);
  return { text: `Due ${shortDate.format(new Date(Date.UTC(y, m - 1, d)))}`, tone: 'neutral' };
}

/**
 * What a case is waiting on, for the agent's card and the queue: "Returned: Documents missing",
 * "2 requirements pending with customer", …; undefined when there is nothing to add to the stage.
 */
export function caseStatusLine(c: Pick<CaseSummary, 'stage' | 'lastReturn' | 'openRequirements' | 'pendingWith'>): { text: string; tone: 'danger' | 'warn' | 'brand' } | undefined {
  if (c.stage === 'PROPOSAL_IN_PROGRESS' && c.lastReturn) return { text: `Returned: ${c.lastReturn.reasonLabel ?? c.lastReturn.reasonCode}`, tone: 'danger' };
  if (c.stage === 'UNDER_REVIEW') {
    const n = c.openRequirements ?? 0;
    if (!n) return { text: 'Requirements answered · ready to issue', tone: 'brand' };
    const who = (c.pendingWith ?? []).map((p) => PENDING_WITH[p].toLowerCase()).join(' and ');
    return { text: `${n} ${n === 1 ? 'requirement' : 'requirements'} pending${who ? ` with ${who}` : ''}`, tone: c.pendingWith?.includes('CUSTOMER') ? 'warn' : 'brand' };
  }
  return undefined;
}

/** The detail as a summary row (for the shared status line). */
export const detailSummary = (d: CaseDetail): Pick<CaseSummary, 'stage' | 'lastReturn' | 'openRequirements' | 'pendingWith'> => {
  const open = (d.requirements ?? []).filter(isOutstanding);
  return { stage: d.stage, lastReturn: d.lastReturn, openRequirements: open.length, pendingWith: [...new Set(open.map((r) => r.pendingWith))] };
};

/** Lifecycle phases shown in the case Stepper; REJECTED, WITHDRAWN and CANCELLED are exits shown as badges. */
export const PHASES: { key: string; label: string; stages: CaseStage[] }[] = [
  { key: 'draft', label: 'Draft', stages: ['PROPOSAL_IN_PROGRESS'] },
  { key: 'submitted', label: 'Submitted', stages: ['PROPOSAL_SUBMITTED'] },
  { key: 'review', label: 'Under review', stages: ['UNDER_REVIEW'] },
  { key: 'issued', label: 'Issued', stages: ['ISSUED', 'CANCELLED'] },
];

export const isExit = (stage: CaseStage) => stage === 'REJECTED' || stage === 'WITHDRAWN' || stage === 'CANCELLED';
