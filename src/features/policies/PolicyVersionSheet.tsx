import { useMemo } from 'react';
import { Link } from 'react-router';
import { problemMessage } from '../../lib/api';
import { date, moneyText, plainDate } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Facts } from '../../ui/Facts';
import { Sheet } from '../../ui/Sheet';
import { PageSpinner } from '../../ui/Spinner';
import { useFormDefinition } from '../cases/api';
import { caseFormValues } from '../cases/progress';
import { usePolicyVersion } from '../endorsements/api';
import { usePolicy } from './api';
import { PolicySections } from './PolicySections';

interface Props {
  policyId: string;
  /** `original`, or the endorsement the version is named by. */
  which: 'original' | string;
  /** The policy just before that endorsement rather than as of it. */
  before?: boolean;
  onClose: () => void;
}

const rupees = (v?: number | null) => (v == null ? undefined : moneyText(String(v)));

/** A read-only past version of the policy (`versions/{id}`), rendered with the policy sheet's own section renderer. */
export function PolicyVersionSheet({ policyId, which, before, onClose }: Props) {
  const version = usePolicyVersion(policyId, which, before);
  const policy = usePolicy(policyId);
  const lob = policy.data?.lob;
  const def = useFormDefinition(lob, 'ISSUE');
  const values = useMemo(() => (def.data && version.data ? caseFormValues(def.data, version.data.sections) : undefined), [def.data, version.data]);
  const v = version.data;
  const error = version.error ?? policy.error ?? def.error;
  return (
    <Sheet open onClose={onClose} wide title={v?.versionLabel ?? 'Policy version'}>
      {error ? (
        <Alert>{problemMessage(error)}</Alert>
      ) : !v || !policy.data || !def.data || !values ? (
        <PageSpinner />
      ) : (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={v.isLatest ? 'success' : 'neutral'}>{v.isLatest ? 'Latest' : 'Not latest'}</Badge>
            <span className="text-sm text-muted">Read only</span>
          </div>
          {!v.isLatest && (
            <Alert tone="info">
              This is not the latest version of the policy. Later endorsements changed it since. <Link to={`/policies/${policyId}`} onClick={onClose} className="font-semibold underline">See the policy now</Link>
            </Alert>
          )}
          <Facts rows={[
            ['Customer', v.proposerName],
            ['Endorsement', v.number],
            ['Approved', v.approvedAt && date(v.approvedAt)],
            ['Effective from', v.effectiveOn && plainDate(v.effectiveOn)],
            ['Cover', v.coverStartsOn ? `${plainDate(v.coverStartsOn)}${v.coverEndsOn ? ` – ${plainDate(v.coverEndsOn)}` : ''}` : undefined],
            ['Gross premium', rupees(v.premium?.grossPremium)],
          ]} />
          <PolicySections def={def.data} values={values} context={policy.data.context} />
        </div>
      )}
    </Sheet>
  );
}
