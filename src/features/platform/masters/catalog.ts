import { Car, Landmark, Layers, ListTree, MapPin, type LucideIcon } from 'lucide-react';

export type MasterKind = 'MAKE' | 'MODEL' | 'VARIANT' | 'RTO' | 'FINANCIER';
export interface MasterDefinition { kind: MasterKind; slug: string; title: string; description: string; icon: LucideIcon; vehicle: boolean }
export const MASTER_PAGES: MasterDefinition[] = [
  { kind: 'MAKE', slug: 'makes', title: 'Vehicle makes', description: 'Manufacturers for private cars, two-wheelers and commercial vehicles.', icon: Car, vehicle: true },
  { kind: 'MODEL', slug: 'models', title: 'Vehicle models', description: 'Find models and the manufacturers they belong to.', icon: ListTree, vehicle: true },
  { kind: 'VARIANT', slug: 'variants', title: 'Vehicle variants', description: 'Find vehicle versions, fuel types, engine sizes and seating capacity.', icon: Layers, vehicle: true },
  { kind: 'RTO', slug: 'rtos', title: 'RTOs', description: 'Registration offices, their codes and states across India.', icon: MapPin, vehicle: false },
  { kind: 'FINANCIER', slug: 'financiers', title: 'Financiers', description: 'Banks and lenders available for financed vehicles.', icon: Landmark, vehicle: false },
];
export const masterCount = (value: number) => value.toLocaleString('en-IN');
