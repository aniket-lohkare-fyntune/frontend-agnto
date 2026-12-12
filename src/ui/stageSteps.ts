import type { Stage } from '../lib/enums';
import type { StepStatus } from './Stepper';

export interface LeadStageStep {
  stage: Stage;
  status: StepStatus;
}

/**
 * The lead's chevrons: stages up to the current one that really happened are done, the ones it went past without
 * reaching (a new lead taken straight to a proposal skips Contacted and Quoted) are skipped, later ones are to do.
 * A lost lead ends at the stage it reached, then a "Lost" cap. Without `reached` (older API), every stage up to the
 * current one counts as done.
 */
export function leadStageSteps(path: Stage[], stage: Stage, stageBeforeClose?: Stage | null, reached?: Stage[]) {
  const lost = stage === 'LOST';
  const at = path.indexOf(lost ? (stageBeforeClose ?? 'OPEN') : stage);
  const happened = reached && new Set(reached);
  const stages: Stage[] = lost ? [...path.slice(0, at + 1), 'LOST'] : path;
  const steps: LeadStageStep[] = stages.map((s, i) => ({
    stage: s,
    status: s === 'LOST' ? 'failed' : i > at ? 'todo' : i === at || !happened || happened.has(s) ? 'done' : 'skipped',
  }));
  return { steps, current: lost ? steps.length - 1 : at };
}
