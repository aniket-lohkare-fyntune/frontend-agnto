import { createContext, useContext, type RefObject } from 'react';
import type { FileValue, FormAction, FormContext, FormDefinition, FormField } from './types';
import type { OptionPage } from '../../ui/OptionSelect';

export type FetchFieldOptions = (source: string, q: string, parent: string | null, lob?: string | null) => Promise<OptionPage>;
export type UploadFieldFile = (file: File, onProgress: (fraction: number) => void, signal: AbortSignal, field: FormField) => Promise<FileValue>;

export interface RegistryState {
  proposerPartyId?: string;
  annotations?: import('./extraction').ExtractionAnnotation[];
  onEvidencePage?: (page:number)=>void;
  def: FormDefinition;
  action: FormAction;
  /** Read by validators registered once at mount, so they always see the current action and context. */
  latest: RefObject<{ action: FormAction; context: FormContext }>;
  context: FormContext;
  fetchOptions: FetchFieldOptions;
  uploadFile?: UploadFieldFile;
  onOpenFile?: (file: FileValue) => void;
  readOnly: boolean;
  changeField?: (key: string, change: () => void) => void;
  /** The base premium last worked out from a typed net; while base still equals it, net stays editable. */
  inferredBase?: RefObject<string | null>;
}

export const RegistryContext = createContext<RegistryState | null>(null);

export function useRegistry(): RegistryState {
  const ctx = useContext(RegistryContext);
  if (!ctx) throw new Error('useRegistry outside RegistryForm');
  return ctx;
}
