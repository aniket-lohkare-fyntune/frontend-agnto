import type { Priority, Stage } from '../../../lib/enums';

/** The bits of a lead every action form needs; satisfied by both list items and full details. */
export interface LeadRef {
  id: string;
  version: number;
  stage: Stage;
  priority: Priority;
  party: { displayName: string };
}

export interface ActionFormProps {
  lead: LeadRef;
  onClose: () => void;
}
