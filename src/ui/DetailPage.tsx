import { Tab, TabGroup, TabList, TabPanel, TabPanels } from '@headlessui/react';
import { ArrowLeft } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { PageHeader } from './PageHeader';

export interface DetailTab {
  /** Value kept in the URL, e.g. `policies`. */
  id: string;
  label: string;
  content: ReactNode;
  hidden?: boolean;
}

interface DetailPageProps {
  backTo: string;
  backLabel: string;
  title: string;
  titleAccessory?: ReactNode;
  subtitle?: ReactNode;
  /** Badges under the title. */
  badges?: ReactNode;
  actions?: ReactNode;
  /** Optional leading visual (e.g. an Avatar) shown beside the title. */
  avatar?: ReactNode;
  tabs: DetailTab[];
  /** Search parameter holding the selected tab id. */
  tabParam?: string;
  /** Old or alternative `?tab=` values and the tab each now means; the URL is rewritten to the real id. */
  tabAliases?: Record<string, string>;
}

/** Full-page detail: back link, header, badges and tabs whose selection lives in the URL (the first visible tab is the default). */
export function DetailPage({ backTo, backLabel, title, titleAccessory, subtitle, badges, actions, avatar, tabs, tabParam = 'tab', tabAliases }: DetailPageProps) {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const visible = tabs.filter((t) => !t.hidden);
  const raw = params.get(tabParam);
  const alias = raw !== null && tabAliases && Object.hasOwn(tabAliases, raw) ? tabAliases[raw] : undefined;
  const selected = Math.max(0, visible.findIndex((t) => t.id === (alias ?? raw)));
  // An unknown ?tab= is dropped (the first tab shows under a clean URL). A tab that exists but is hidden for now, for
  // example while permissions load, is left alone: it appears once it is visible.
  const requested = alias ?? raw;
  const unknown = requested !== null && !tabs.some((t) => t.id === requested);
  useEffect(() => {
    if (!unknown && alias === undefined) return;
    const next = new URLSearchParams(params);
    if (unknown) next.delete(tabParam);
    else next.set(tabParam, alias!);
    setParams(next, { replace: true, state });
  }, [unknown, alias, params, setParams, tabParam, state]);
  const select = (index: number) => {
    const next = new URLSearchParams(params);
    if (index === 0) next.delete(tabParam);
    else next.set(tabParam, visible[index].id);
    setParams(next, { replace: true, state });
  };
  return (
    <>
      <Link to={backTo} className="mb-4 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-brand hover:underline">
        <ArrowLeft className="size-4" /> {backLabel}
      </Link>
      <PageHeader title={title} titleAccessory={titleAccessory} subtitle={subtitle} actions={actions} avatar={avatar} />
      {badges && <div className="mb-4 flex flex-wrap gap-2">{badges}</div>}
      <TabGroup selectedIndex={selected} onChange={select}>
        <TabList className="flex overflow-x-auto overflow-y-hidden border-b border-line">
          {visible.map((t) => (
            <Tab
              key={t.id}
              className="-mb-px min-h-11 shrink-0 whitespace-nowrap border-b-2 border-transparent px-3 py-3 text-[15px] font-medium text-muted outline-none data-focus:bg-rail data-selected:border-brand data-selected:text-brand md:grow md:basis-0"
            >
              {t.label}
            </Tab>
          ))}
        </TabList>
        <TabPanels className="pt-4">
          {visible.map((t) => (
            <TabPanel key={t.id}>{t.content}</TabPanel>
          ))}
        </TabPanels>
      </TabGroup>
    </>
  );
}
