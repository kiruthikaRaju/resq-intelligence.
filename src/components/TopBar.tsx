import { Menu, Plus } from 'lucide-react';
import type { NavSection } from '../types/incident';

interface TopBarProps {
  activeSection: NavSection;
  onOpenMobileNav: () => void;
  onStartNewIncident: () => void;
}

const SECTION_META: Record<NavSection, { title: string; context: string }> = {
  dashboard: {
    title: 'Corridor Operations Dashboard',
    context: 'Adyar River Flood Corridor · Chennai',
  },
  analysis: {
    title: 'Incident Upload & AI Damage Assessment',
    context: 'Photographic Intake & Visual Assessment',
  },
  map: {
    title: 'Adyar River Study-Area Map',
    context: 'OpenStreetMap · Corridor-Bounded View',
  },
  satellite: {
    title: 'Geospatial & Sentinel-1 Satellite Monitoring',
    context: 'SAR Change Detection & Flood Impact Layers · Adyar Corridor',
  },
  agents: {
    title: 'Multi-Agent Emergency Response',
    context: '5-Agent Assessment, Risk Prioritization & Human Approval Gate · Adyar Corridor',
  },
  reports: {
    title: 'Incident & Assessment Reports',
    context: 'Logged Corridor Records',
  },
};

export function TopBar({
  activeSection,
  onOpenMobileNav,
  onStartNewIncident,
}: TopBarProps) {
  const meta = SECTION_META[activeSection];

  return (
    <header className="h-16 shrink-0 bg-[#0B1324] border-b border-[#1E2E4A] px-4 sm:px-6 flex items-center justify-between gap-6 no-print">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          className="lg:hidden rounded-md p-2 text-slate-300 hover:bg-[#16233B] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <h1 className="font-display text-base sm:text-lg font-semibold text-slate-100 truncate">
            {meta.title}
          </h1>
          <p className="text-xs text-slate-400 truncate hidden sm:block">
            {meta.context}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={onStartNewIncident}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-500 px-4 py-2 text-xs sm:text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1324]"
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>New Assessment</span>
        </button>
      </div>
    </header>
  );
}
