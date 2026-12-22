import type { ReactNode } from 'react';
import { publicMetadata } from '../public-metadata';

export const generateMetadata = () => publicMetadata('/pricing');

export default function PricingLayout({ children }: { children: ReactNode }) {
  return children;
}
