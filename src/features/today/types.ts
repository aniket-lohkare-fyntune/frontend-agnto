export type RecapMetricKey =
  | 'CALLS' | 'MEETINGS' | 'FOLLOW_UPS_DUE' | 'FOLLOW_UPS_DONE'
  | 'LEADS_NEW' | 'LEADS_WON' | 'LEADS_LOST'
  | 'SUBMITTED' | 'ISSUED' | 'REJECTED'
  | 'COLLECTED' | 'RENEWED' | 'RENEWAL_LOST'
  | 'SERVICING_RECEIVED' | 'SERVICING_DECIDED';

export interface RecapMetric {
  key: RecapMetricKey;
  total: number;
  mine: number;
  /** Only ISSUED and COLLECTED carry amounts. */
  totalAmount?: number | null;
  mineAmount?: number | null;
  /** ISSUED only: net approved endorsement premium already inside the amounts ("incl. endorsements"). */
  endorsementAmount?: number | null;
  mineEndorsementAmount?: number | null;
  /** Average of the previous 6 days. */
  average: number;
}

export interface RecapSection {
  key: string;
  metrics: RecapMetric[];
}

export interface DashboardRecap {
  date: string;
  teamScope: boolean;
  sections: RecapSection[];
}
