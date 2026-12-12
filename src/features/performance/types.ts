import type { PeriodInfo, RankBy } from './grain';

/** Null fields are omitted by the API, so anything nullable on the server is optional here. */

export type SplitLevel = 'GROUP' | 'LOB' | 'BUSINESS_TYPE';

export interface Booked {
  policies: number;
  policiesNew: number;
  policiesRenewal: number;
  gross: number;
  grossNew: number;
  grossRenewal: number;
  /** Net approved endorsement premium inside `gross` (extra minus refunds), approved in the period. */
  endorsements?: number;
}

export interface Retention {
  renewed: number;
  lost: number;
  /** renewed / (renewed + lost), 0–1; absent when none closed. */
  rate?: number;
}

export interface Segment {
  key: string;
  policies: number;
  gross: number;
}

export interface TrendBucket {
  from: string;
  to: string;
  booked?: Booked;
  retention?: Retention;
  split?: Segment[];
}

export interface SegmentDetail {
  key: string;
  policies: number;
  previousPolicies: number;
  gross: number;
  previousGross: number;
}

/** GET /performance/trend: policy parts need policy:read, retention needs renewal:work. */
export interface PerformanceTrend {
  period: PeriodInfo;
  splitLevel: SplitLevel;
  current?: Booked;
  previous?: Booked;
  currentRetention?: Retention;
  previousRetention?: Retention;
  series: TrendBucket[];
  splitDetail?: SegmentDetail[];
}

export interface Cohort {
  created: number;
  proposalStarted: number;
  submitted: number;
  issued: number;
  lost: number;
  open: number;
  medianDaysToPolicy?: number;
}

/** GET /performance/funnel. */
export interface PerformanceFunnel {
  period: PeriodInfo;
  current: Cohort;
  previous: Cohort;
  series: { from: string; to: string; created: number; issued: number }[];
}

/** GET /performance/portfolio: the in-force book today. */
export interface Portfolio {
  policies: number;
  grossPremium: number;
  policyholders: number;
  splitLevel: SplitLevel;
  mix: Segment[];
  insurers: { id: string; name: string; policies: number; gross: number }[];
  expiring: { month: string; policies: number; gross: number }[];
}

export interface LeaderRow {
  userId: string;
  name: string;
  /** Absent when not eligible (too few leads or renewals); ties share a rank. */
  rank?: number;
  previousRank?: number;
  /** Rupees, a count, or a 0–1 rate, by rankBy. */
  value?: number;
  eligible: boolean;
  premium?: number;
  policies?: number;
  cohortLeads?: number;
  cohortIssued?: number;
  renewed?: number;
  renewalLost?: number;
}

/** GET /performance/leaderboard: one page, ranked on the server. */
export interface Leaderboard {
  period: PeriodInfo;
  rankBy: RankBy;
  total: number;
  matched: number;
  leaderValue?: number;
  minCohort: number;
  minRenewals: number;
  rows: LeaderRow[];
  me?: LeaderRow;
}
