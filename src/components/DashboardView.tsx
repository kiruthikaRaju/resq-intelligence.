import { ArrowRight, FilePlus2, MapPin, Workflow } from 'lucide-react';
import { CORRIDOR_SECTORS } from '../data/adyarCorridor';
import type { MultiAgentRunRecord } from '../types/agents';
import type { CorridorSector, IncidentReport, NavSection } from '../types/incident';
import { CorridorMap } from './CorridorMap';

interface DashboardViewProps {
  incidents: IncidentReport[];
  agentRuns: MultiAgentRunRecord[];
  onNavigate: (section: NavSection) => void;
  onLogAtSector: (sector: CorridorSector) => void;
  onInspectIncident: (incident: IncidentReport) => void;
}

export function DashboardView({
  incidents,
  agentRuns,
  onNavigate,
  onLogAtSector,
  onInspectIncident,
}: DashboardViewProps) {
  const assessedCount = incidents.filter((item) => item.assessmentStatus === 'assessed').length;
  const criticalOrSevereCount = incidents.filter(
    (item) =>
      item.assessment?.severityLevel === 'Critical' ||
      item.assessment?.severityLevel === 'Severe'
  ).length;
  const pendingApprovalRuns = agentRuns.filter(
    (r) => r.status === 'completed' && r.approval.status === 'pending_approval'
  ).length;
  const highOrCriticalRiskRuns = agentRuns.filter(
    (r) =>
      r.riskResult?.riskLevel === 'High' || r.riskResult?.riskLevel === 'Critical'
  ).length;
  const latestAgentRun = agentRuns[0] ?? null;

  return (
    <div className="space-y-6">
      {/* 4-column summary strip using real session metrics + fixed geographic reference constants */}
      <section
        aria-label="Corridor summary metrics"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#1E2E4A] rounded-xl border border-[#1E2E4A] bg-[#0F1A2E]"
      >
        <div className="p-5">
          <p className="text-xs text-slate-400">Logged Corridor Incidents</p>
          <p className="font-mono text-2xl font-semibold text-slate-100 mt-1.5 tabular-nums">
            {incidents.length}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            Submitted in active workspace
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-400">AI-Assessed Photographs</p>
          <p className="font-mono text-2xl font-semibold text-slate-100 mt-1.5 tabular-nums">
            {assessedCount}
          </p>
          <p className="text-xs text-slate-400 mt-1 tabular-nums">
            {criticalOrSevereCount} Critical or Severe flagged
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-400">Adyar Study Corridor Span</p>
          <p className="font-mono text-2xl font-semibold text-slate-100 mt-1.5 tabular-nums">
            42.0 km
          </p>
          <p className="text-xs text-slate-400 mt-1">
            Chembarambakkam to Adyar Estuary
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-400">Reference Sectors</p>
          <p className="font-mono text-2xl font-semibold text-slate-100 mt-1.5 tabular-nums">
            {CORRIDOR_SECTORS.length} Zones
          </p>
          <p className="text-xs text-slate-400 mt-1">
            Fixed Chennai corridor geometry
          </p>
        </div>
      </section>

      {/* Primary split: Fixed Study-Area Map (7 cols) + Recent Field Submissions (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7">
          <CorridorMap
            incidents={incidents}
            onSelectSector={onLogAtSector}
            onSelectIncident={onInspectIncident}
            heightClassName="h-[430px]"
          />
        </div>

        <section className="lg:col-span-5 rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] flex flex-col">
          <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#1E2E4A]">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-100">
                Recent Incident Intake
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Operator-submitted flood records and assessments
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analysis')}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 hover:bg-blue-500 px-3 py-1.5 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0"
            >
              <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Log Incident</span>
            </button>
          </div>

          {incidents.length === 0 ? (
            <div className="p-6 text-center space-y-3 my-auto">
              <p className="text-sm font-medium text-slate-200">
                No incidents logged in this session
              </p>
              <p className="text-xs text-slate-400 leading-relaxed max-w-sm mx-auto">
                Click any reference sector on the Adyar River map or open Image Analysis to upload a flood photograph and record incident details.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('analysis')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300"
                >
                  <span>Go to Image Analysis</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[#1E2E4A] max-h-[380px] overflow-y-auto">
              {incidents.slice(0, 6).map((incident) => (
                <button
                  key={incident.id}
                  type="button"
                  onClick={() => onInspectIncident(incident)}
                  className="w-full text-left px-5 py-3.5 hover:bg-[#16233B] transition-colors flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono text-slate-200">{incident.id}</span>
                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>
                      <span className="text-slate-400 truncate">{incident.sectorName}</span>
                    </div>
                    <p className="text-sm font-medium text-slate-100 truncate mt-1">
                      {incident.locationDetail}
                    </p>
                    <p className="font-mono text-xs text-slate-400 mt-1 tabular-nums">
                      {incident.incidentDate} {incident.incidentTime} IST
                    </p>
                  </div>
                  <span className="text-xs font-medium text-blue-300 whitespace-nowrap shrink-0 mt-0.5">
                    {incident.assessment
                      ? incident.assessment.severityLevel
                      : 'Pending AI'}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div className="px-5 py-3 border-t border-[#1E2E4A] bg-[#0B1324] rounded-b-xl flex items-center justify-between text-xs text-slate-400">
            <span>Data Source: Operator Intake Only</span>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-blue-400 hover:text-blue-300 font-medium whitespace-nowrap"
            >
              All Reports
            </button>
          </div>
        </section>
      </div>

      {/* Multi-Agent Emergency Response & Approval Status Strip */}
      <section className="rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-[240px]">
          <div className="flex items-center gap-2">
            <Workflow className="h-4 w-4 text-blue-400 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-slate-100">
              Multi-Agent Emergency Response Pipeline
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            {latestAgentRun
              ? `Latest run ${latestAgentRun.runId} (${latestAgentRun.sectorName}) · Risk: ${
                  latestAgentRun.riskResult?.riskLevel ?? 'Pending'
                } · ${
                  latestAgentRun.approval.status === 'approved'
                    ? 'Approved'
                    : latestAgentRun.approval.status === 'rejected'
                      ? 'Rejected'
                      : 'Awaiting Human Approval'
                }`
              : 'Coordinated Vision, Geospatial, Damage Assessment, Risk Prioritization, and Human-Gated Response Agents.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs">
          <div>
            <span className="text-slate-400 block">Pipeline Runs</span>
            <span className="font-mono text-base font-semibold text-slate-100 tabular-nums">
              {agentRuns.length}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block">High / Critical Risk</span>
            <span className="font-mono text-base font-semibold text-slate-100 tabular-nums">
              {highOrCriticalRiskRuns}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block">Awaiting Approval</span>
            <span className="font-mono text-base font-semibold text-amber-300 tabular-nums">
              {pendingApprovalRuns}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('agents')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 px-3.5 py-2 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Workflow className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Open Multi-Agent Pipeline</span>
          </button>
        </div>
      </section>

      {/* Reference Geography Table for the 8 Adyar River Corridor Sectors */}
      <section className="rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#1E2E4A] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Adyar River Corridor Reference Sectors
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Fixed geographic zones from Chembarambakkam Surplus Outfall to Adyar Estuary. Select a sector to log a field incident.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('map')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap"
          >
            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open Full Corridor Map</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#1E2E4A] bg-[#0B1324] text-xs font-medium text-slate-400">
                <th className="py-3 px-5">Sector</th>
                <th className="py-3 px-4">Reach</th>
                <th className="py-3 px-4">Chainage</th>
                <th className="py-3 px-4">Reference Coordinates</th>
                <th className="py-3 px-4 text-right">Logged</th>
                <th className="py-3 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2E4A]">
              {CORRIDOR_SECTORS.map((sector) => {
                const count = incidents.filter((item) => item.sectorId === sector.id).length;
                return (
                  <tr
                    key={sector.id}
                    className="hover:bg-[#131F36] transition-colors"
                  >
                    <td className="py-3 px-5 font-medium text-slate-100">
                      <div>{sector.name}</div>
                      <div className="text-xs font-normal text-slate-400 mt-0.5">
                        {sector.landmarkNotes}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-300 whitespace-nowrap">
                      {sector.reach}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-300 whitespace-nowrap tabular-nums">
                      {sector.corridorSegment}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-400 whitespace-nowrap tabular-nums">
                      {sector.coordinates.lat.toFixed(4)}°N, {sector.coordinates.lng.toFixed(4)}°E
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-200 text-right tabular-nums">
                      {count}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onLogAtSector(sector)}
                        className="rounded-md border border-[#243656] bg-[#16233B] hover:bg-blue-600 hover:border-blue-500 px-3 py-1.5 text-xs font-medium text-slate-200 hover:text-white transition-colors"
                      >
                        Log Incident
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
