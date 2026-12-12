import { createContext } from 'react';

export type SidebarInset = 'collapsed' | 'expanded' | null;

export const SidebarInsetContext = createContext<SidebarInset>(null);
