import { STAGE, STAGE_PATH, type Stage } from '../lib/enums';
import { leadStageSteps } from './stageSteps';
import { Stepper } from './Stepper';

/**
 * The chevron track from brocore's lead view. Stages the lead really reached fill green, stages it went past without
 * reaching show as skipped; a lost lead shows the stage it reached, then a red "Lost" end cap.
 */
export function StageTrack({ stage, stageBeforeClose, reached }: { stage: Stage; stageBeforeClose?: Stage | null; reached?: Stage[] }) {
  const { steps, current } = leadStageSteps(STAGE_PATH, stage, stageBeforeClose, reached);
  return <Stepper steps={steps.map((s) => ({ key: s.stage, label: STAGE[s.stage], status: s.status }))} current={current} label="Lead stage" mobile="chevrons" />;
}
