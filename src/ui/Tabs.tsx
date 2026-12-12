import { Tab, TabGroup, TabList, TabPanel, TabPanels } from '@headlessui/react';
import type { ReactNode } from 'react';

export function Tabs({ tabs }: { tabs: { label: string; content: ReactNode }[] }) {
  return (
    <TabGroup>
      <TabList className="flex overflow-x-auto overflow-y-hidden border-b border-line">
        {tabs.map((t, i) => (
          <Tab
            key={i}
            className="-mb-px shrink-0 grow basis-0 whitespace-nowrap border-b-2 border-transparent px-3 py-3 text-[15px] font-medium text-muted outline-none data-focus:bg-rail data-selected:border-brand data-selected:text-brand"
          >
            {t.label}
          </Tab>
        ))}
      </TabList>
      <TabPanels className="pt-4">
        {tabs.map((t, i) => (
          <TabPanel key={i}>{t.content}</TabPanel>
        ))}
      </TabPanels>
    </TabGroup>
  );
}
