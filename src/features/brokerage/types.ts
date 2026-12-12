/** What a brokerage line's rate applies to: motor policies use OD, TP and NET; every other line of business BASE and ADD_ON. */
export type BrokerageBasis = 'OD' | 'TP' | 'NET' | 'BASE' | 'ADD_ON';

export const BASIS_LABEL: Record<BrokerageBasis, string> = {
  OD: 'Own damage',
  TP: 'Third party',
  NET: 'Net premium',
  BASE: 'Base premium',
  ADD_ON: 'Add-on premium',
};

export interface BrokerageLine {
  basis: BrokerageBasis;
  premiumBase?: number;
  ratePercent?: number;
  brokerageAmount: number;
  /** Typed by hand; false when worked out from the base and rate. */
  amountEntered: boolean;
}

/** `GET /policies/{id}/brokerage`: amounts are JSON numbers (rupees). */
export interface Brokerage {
  policyId: string;
  recorded: boolean;
  allowedBases: BrokerageBasis[];
  lines: BrokerageLine[];
  linesTotal: number;
  gstRatePercent?: number;
  gstAmount: number;
  /** Typed by hand; false when worked out from the lines and the GST rate. */
  gstAmountEntered: boolean;
  expectedTotal: number;
  /** Typed by hand; false when it is the lines plus GST. */
  expectedTotalEntered: boolean;
  receivedAmount: number;
  receivedOn?: string;
  /** Expected less received; negative when more came in than was expected. */
  outstanding: number;
  remarks?: string;
  /** Sent back on save once `recorded`. */
  version: number;
  editable: boolean;
}

/** `PUT /policies/{id}/brokerage`: decimal strings; what is left out is worked out by the server. */
export interface BrokerageInput {
  version?: number;
  lines: { basis: BrokerageBasis; premiumBase?: string; ratePercent?: string; brokerageAmount?: string }[];
  gstRatePercent?: string;
  gstAmount?: string;
  expectedTotal?: string;
  receivedAmount?: string;
  receivedOn?: string;
  remarks?: string;
}
