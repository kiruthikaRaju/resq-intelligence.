import {
  FileText,
  ImagePlus,
  LayoutDashboard,
  Map as MapIcon,
  Radar,
  ShieldAlert,
  Workflow,
  X,
} from 'lucide-react';
import type { NavSection } from '../types/incident';

interface SidebarProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  incidentCount: number;
  pendingApprovalCount?: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'analysis', label: 'Image Analysis', icon: ImagePlus },
  { id: 'map', label: 'Map', icon: MapIcon },
  { id: 'satellite', label: 'Satellite Monitoring', icon: Radar },
  { id: 'agents', label: 'Multi-Agent Response', icon: Workflow },
  { id: 'reports', label: 'Reports', icon: FileText },
];

export function Sidebar({
  activeSection,
  onNavigate,
  incidentCount,
  pendingApprovalCount = 0,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const handleSelect = (section: NavSection) => {
    onNavigate(section);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex h-full flex-col justify-between bg-[#0B1324] border-r border-[#1E2E4A] text-slate-200">
      <div>
        <div className="flex h-16 items-center justify-between px-5 border-b border-[#1E2E4A]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-blue-600/20 border border-blue-500/30 text-blue-400">
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="font-display text-base font-bold tracking-tight text-slate-100 whitespace-nowrap truncate">
              ResQ Intelligence
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden rounded-md p-1.5 text-slate-400 hover:bg-[#16233B] hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="px-3 py-5 space-y-1" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  isActive
                    ? 'bg-blue-600/15 text-blue-300 border border-blue-500/30'
                    : 'text-slate-300 hover:bg-[#131F36] hover:text-white border border-transparent'
                }`}
                aria-current={isActive ? 'page' : undefined}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-blue-400' : 'text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'reports' && (
                  <span className="font-mono text-xs tabular-nums text-slate-400">
                    {incidentCount}
                  </span>
                )}
                {item.id === 'agents' && pendingApprovalCount > 0 && (
                  <span
                    className="font-mono text-xs tabular-nums text-amber-300"
                    title="Runs awaiting human approval"
                  >
                    {pendingApprovalCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-[#1E2E4A] space-y-2 text-xs text-slate-400">
        <p className="font-medium text-slate-300">Study Area Scope</p>
        <p className="leading-relaxed">
          Adyar River Flood Corridor
          <br />
          Chennai, Tamil Nadu, India
        </p>
        <p className="font-mono text-[11px] text-slate-400 pt-1">
          12.968°N–13.052°N · 80.065°E–80.295°E
        </p>
        <p className="text-[11px] text-slate-500 pt-1 leading-snug">
          No GPS or NavIC telemetry. Satellite detections activate only with verified Earth Engine data.
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[248px] shrink-0 h-screen sticky top-0 no-print">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-[264px] max-w-[82vw] h-full">
            {navContent}
          </div>
        </div>
      )}
    </>
  );
}
