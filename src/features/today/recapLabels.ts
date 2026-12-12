import type { RecapMetricKey } from './types';

export const SECTION_TITLES: Record<string, string> = {
  activity: 'Activity',
  leads: 'Leads',
  proposals: 'Proposals',
  money: 'Money',
  renewals: 'Renewals',
  servicing: 'Cancellations & servicing',
};

export const LABELS: Record<RecapMetricKey, string> = {
  CALLS: 'Calls',
  MEETINGS: 'Meetings',
  FOLLOW_UPS_DUE: 'Follow-ups',
  FOLLOW_UPS_DONE: 'Follow-ups done',
  LEADS_NEW: 'New leads',
  LEADS_WON: 'Won',
  LEADS_LOST: 'Lost',
  SUBMITTED: 'Submitted',
  ISSUED: 'Issued',
  REJECTED: 'Rejected',
  COLLECTED: 'Collected',
  RENEWED: 'Renewed with us',
  RENEWAL_LOST: 'Renewals lost',
  SERVICING_RECEIVED: 'Requests received',
  SERVICING_DECIDED: 'Requests decided',
};

/** The average of the previous 6 days to one decimal, as "3" or "2.5". */
export const avgText = (n: number) => String(Math.round(n * 10) / 10);
