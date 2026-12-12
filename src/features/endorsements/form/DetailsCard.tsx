import { useState } from 'react';
import { DetailsFields, type DetailsValues } from '../DetailsFields';
import { detailsCard, detailsProblems } from '../model';
import type { EndorsementReason, EndorsementView } from '../types';
import { Card, CardFooter, scrollToFirstError, useCardContext, useCardHandle, useCardSaver } from './CardShell';

/** The Details card as saved on the endorsement. */
export function detailsOf(e: EndorsementView, reasons: EndorsementReason[]): DetailsValues {
  const ids = new Set(e.reasons.map((r) => r.reasonId).filter(Boolean));
  const other = e.reasons.find((r) => !r.reasonId);
  return {
    reasonIds: reasons.filter((r) => r.id && ids.has(r.id)).map((r) => r.id as string),
    otherSelected: !!other,
    otherText: other?.otherText ?? '',
    remark: e.remark ?? '',
    premiumChange: e.premiumChange ?? '',
  };
}

/** Card 1: reasons (and "Other"), the remark and the premium change. Saving it re-opens the cards the reasons point to. */
export function DetailsCard({ reasons, onValue }: { reasons: EndorsementReason[]; onValue: (v: DetailsValues) => void }) {
  const { endorsement } = useCardContext();
  const saver = useCardSaver();
  const saved = JSON.stringify(detailsOf(endorsement, reasons));
  const [value, setValue] = useState<DetailsValues>(() => detailsOf(endorsement, reasons));
  const [local, setLocal] = useState<Record<string, string>>({});
  const otherMax = reasons.find((r) => r.other)?.textMaxLength ?? 100;
  const dirty = () => JSON.stringify(value) !== saved;

  const save = async () => {
    const found = detailsProblems(value, otherMax);
    setLocal(found);
    if (Object.keys(found).length) {
      setTimeout(() => scrollToFirstError(document.getElementById('card-details') ?? document), 0);
      return false;
    }
    const ok = await saver.run((version) => detailsCard(version, value));
    if (ok) onValue(value);
    return ok;
  };
  useCardHandle('details', { dirty, save, showProblem: saver.setProblem });

  const errors = { ...saver.fields, ...local };
  const count = Object.keys(errors).length;
  return (
    <Card id="details" title="Details" hint="Why the endorsement is needed and what the insurer's letter says about premium." saved={saver.saved && !dirty()}>
      <DetailsFields reasons={reasons} value={value} onChange={(v) => { setValue(v); setLocal({}); saver.setSaved(false); }} errors={errors} idPrefix="card-details" />
      <CardFooter onSave={() => void save()} saving={saver.saving} summary={count ? `${count} ${count === 1 ? 'field needs' : 'fields need'} fixing.` : saver.problem?.summary} />
    </Card>
  );
}
