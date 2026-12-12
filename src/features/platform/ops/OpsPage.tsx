import { PageHeader } from '../../../ui/PageHeader';
import { Tabs } from '../../../ui/Tabs';
import { BackgroundTab } from './BackgroundTab';
import { DataHealthTab } from './DataHealthTab';
import { ErrorsTab } from './ErrorsTab';

/** The platform operations console: read-only views for finding and fixing bugs across tenants. */
export function OpsPage() {
  return (
    <>
      <PageHeader title="Ops" subtitle="Errors, background work and tenant data health, across tenants." />
      <Tabs tabs={[
        { label: 'Errors', content: <ErrorsTab /> },
        { label: 'Background', content: <BackgroundTab /> },
        { label: 'Data health', content: <DataHealthTab /> },
      ]} />
    </>
  );
}
