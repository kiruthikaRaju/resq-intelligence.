import { useMemo, useState } from 'react';
import {
  Download,
  FilePlus2,
  Printer,
  Search,
  Trash2,
  Workflow,
  X,
} from 'lucide-react';
import type { DamageSeverity, IncidentReport, NavSection } from '../types/incident';
import { AnnotatedImageViewer } from './AnnotatedImageViewer';

interface ReportsViewProps {
  incidents: IncidentReport[];
  selectedIncidentId: string | null;
  onSelectIncident: (incidentId: string | null) => void;
  onDeleteIncident: (incidentId: string) => void;
  onAnalyzeExisting: (incident: IncidentReport) => void;
  onLaunchMultiAgentForIncident: (incident: IncidentReport) => void;
  onNavigate: (section: NavSection) => void;
}

type StatusFilter = 'all' | 'assessed' | 'pending';

function escapeCsvField(value: string): string {
  const safe = value.replaceAll('"', '""');
  return `"${safe}"`;
}

export function ReportsView({
  incidents,
  selectedIncidentId,
  onSelectIncident,
  onDeleteIncident,
  onAnalyzeExisting,
  onLaunchMultiAgentForIncident,
  onNavigate,
}: ReportsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | DamageSeverity>('all');

  const filteredIncidents = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return incidents.filter((item) => {
      if (statusFilter === 'assessed' && item.assessmentStatus !== 'assessed') {
        return false;
      }
      if (statusFilter === 'pending' && item.assessmentStatus === 'assessed') {
        return false;
      }
      if (severityFilter !== 'all') {
        if (item.assessment?.severityLevel !== severityFilter) return false;
      }
      if (query) {
        const haystack = [
          item.id,
          item.sectorName,
          item.locationDetail,
          item.description,
          item.assessment?.severityLevel ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }, [incidents, searchQuery, statusFilter, severityFilter]);

  const selectedIncident =
    incidents.find((item) => item.id === selectedIncidentId) ?? null;

  const handleExportCsv = () => {
    const headers = [
      'Incident ID',
      'Sector',
      'Location Detail',
      'Latitude',
      'Longitude',
      'Date',
      'Time (IST)',
      'Assessment Status',
      'Severity Level',
      'Inundation Estimate',
      'Access Status',
      'Description',
    ];

    const rows = filteredIncidents.map((item) => [
      item.id,
      item.sectorName,
      item.locationDetail,
      item.coordinates ? String(item.coordinates.lat) : '',
      item.coordinates ? String(item.coordinates.lng) : '',
      item.incidentDate,
      item.incidentTime,
      item.assessmentStatus,
      item.assessment?.severityLevel ?? 'Pending',
      item.assessment?.inundationDepthEstimate ?? '',
      item.assessment?.accessStatus ?? '',
      item.description,
    ]);

    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => escapeCsvField(cell)).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'resq-adyar-corridor-reports.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] p-4 no-print">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search
              className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ID, sector, street, or notes..."
              aria-label="Search incident reports"
              className="w-full rounded-lg border border-[#243656] bg-[#0B1324] pl-9 pr-3 py-2 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B1324] border border-[#1E2E4A]">
            {(['all', 'assessed', 'pending'] as StatusFilter[]).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                  statusFilter === status
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {status === 'all'
                  ? 'All'
                  : status === 'assessed'
                    ? 'AI Assessed'
                    : 'Pending AI'}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by severity"
            value={severityFilter}
            onChange={(e) =>
              setSeverityFilter(e.target.value as 'all' | DamageSeverity)
            }
            className="rounded-lg border border-[#243656] bg-[#0B1324] px-3 py-2 text-xs font-medium text-slate-200 focus:border-blue-500 focus:outline-none"
          >
            <option value="all">All Severities</option>
            <option value="Critical">Critical</option>
            <option value="Severe">Severe</option>
            <option value="Moderate">Moderate</option>
            <option value="Minor">Minor</option>
            <option value="Undetermined">Undetermined</option>
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={filteredIncidents.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#243656] bg-[#16233B] hover:bg-[#1E2E4A] disabled:opacity-40 disabled:cursor-not-allowed px-3 py-2 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            disabled={filteredIncidents.length === 0}
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#243656] bg-[#16233B] hover:bg-[#1E2E4A] disabled:opacity-40 disabled:cursor-not-allowed px-3 py-2 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {incidents.length === 0 ? (
        <section className="rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] p-12 text-center space-y-3">
          <h2 className="font-display text-base font-semibold text-slate-100">
            No Incident Reports Recorded
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto leading-relaxed">
            Incident logs and AI-assisted flood damage assessments for the Adyar River corridor will appear here after submission.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => onNavigate('analysis')}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-500 px-4 py-2 text-sm font-medium text-white transition-colors"
            >
              <FilePlus2 className="h-4 w-4" aria-hidden="true" />
              <span>Log First Incident</span>
            </button>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <section className="xl:col-span-7 rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#1E2E4A] bg-[#0B1324] text-xs font-medium text-slate-400">
                    <th className="py-3 px-4">ID</th>
                    <th className="py-3 px-4">Location &amp; Sector</th>
                    <th className="py-3 px-4">Observed</th>
                    <th className="py-3 px-4">Severity</th>
                    <th className="py-3 px-4 text-right no-print">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E2E4A]">
                  {filteredIncidents.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 px-4 text-center text-xs text-slate-400">
                        No reports match the active search or filter criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredIncidents.map((item) => {
                      const isSelected = selectedIncident?.id === item.id;
                      return (
                        <tr
                          key={item.id}
                          onClick={() => onSelectIncident(item.id)}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-blue-600/15' : 'hover:bg-[#131F36]'
                          }`}
                        >
                          <td className="py-3 px-4 font-mono text-xs text-slate-200 whitespace-nowrap tabular-nums">
                            {item.id}
                          </td>
                          <td className="py-3 px-4">
                            <p className="text-sm font-medium text-slate-100">
                              {item.locationDetail}
                            </p>
                            <p className="text-xs text-slate-400">{item.sectorName}</p>
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-slate-300 whitespace-nowrap tabular-nums">
                            {item.incidentDate}
                            <span className="block text-slate-500">{item.incidentTime} IST</span>
                          </td>
                          <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                            {item.assessment ? (
                              <span
                                className={
                                  item.assessment.severityLevel === 'Critical'
                                    ? 'text-red-300'
                                    : item.assessment.severityLevel === 'Severe'
                                      ? 'text-amber-300'
                                      : item.assessment.severityLevel === 'Moderate'
                                        ? 'text-sky-300'
                                        : 'text-emerald-300'
                                }
                              >
                                {item.assessment.severityLevel}
                              </span>
                            ) : (
                              <span className="text-slate-400">Pending AI</span>
                            )}
                          </td>
                          <td
                            className="py-3 px-4 text-right whitespace-nowrap no-print"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => onDeleteIncident(item.id)}
                              className="rounded p-1.5 text-slate-400 hover:bg-red-950/60 hover:text-red-300 transition-colors"
                              aria-label={`Delete report ${item.id}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="xl:col-span-5 rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] p-5 space-y-4">
            {!selectedIncident ? (
              <div className="py-12 text-center text-xs text-slate-400">
                Select a report row to inspect its submitted photograph, field notes, and damage assessment.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3 border-b border-[#1E2E4A] pb-3">
                  <div>
                    <p className="font-mono text-xs text-slate-400">{selectedIncident.id}</p>
                    <h2 className="font-display text-base font-semibold text-slate-100 mt-0.5">
                      {selectedIncident.locationDetail}
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {selectedIncident.sectorName}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectIncident(null)}
                    className="rounded p-1 text-slate-400 hover:bg-[#16233B] hover:text-white no-print"
                    aria-label="Close report detail"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {selectedIncident.imageDataUrl && (
                  <AnnotatedImageViewer
                    imageDataUrl={selectedIncident.imageDataUrl}
                    imageName={selectedIncident.imageName}
                    detections={selectedIncident.assessment?.detections ?? []}
                    compact={true}
                  />
                )}

                <dl className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border border-[#1E2E4A] bg-[#0B1324] p-3">
                    <dt className="text-slate-400">Observation Time</dt>
                    <dd className="font-mono text-slate-200 mt-1 tabular-nums">
                      {selectedIncident.incidentDate} {selectedIncident.incidentTime}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-[#1E2E4A] bg-[#0B1324] p-3">
                    <dt className="text-slate-400">Coordinates</dt>
                    <dd className="font-mono text-slate-200 mt-1 tabular-nums">
                      {selectedIncident.coordinates
                        ? `${selectedIncident.coordinates.lat.toFixed(4)}, ${selectedIncident.coordinates.lng.toFixed(4)}`
                        : 'Sector reference'}
                    </dd>
                  </div>
                </dl>

                <div className="space-y-1">
                  <p className="text-xs font-medium text-slate-300">Field Description</p>
                  <p className="text-xs text-slate-300 leading-relaxed bg-[#0B1324] border border-[#1E2E4A] rounded-lg p-3">
                    {selectedIncident.description}
                  </p>
                </div>

                {selectedIncident.assessment ? (
                  <div className="space-y-3 border-t border-[#1E2E4A] pt-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">AI Assessed Severity</span>
                      <span className="font-semibold text-slate-100">
                        {selectedIncident.assessment.severityLevel}
                      </span>
                    </div>
                    <div className="text-xs space-y-1">
                      <p className="text-slate-400">Inundation &amp; Access</p>
                      <p className="text-slate-200">
                        {selectedIncident.assessment.inundationDepthEstimate} ·{' '}
                        {selectedIncident.assessment.accessStatus}
                      </p>
                    </div>
                    <div className="text-xs space-y-1">
                      <p className="text-slate-400">Visual Observations</p>
                      <p className="text-slate-300 leading-relaxed">
                        {selectedIncident.assessment.visualObservations}
                      </p>
                    </div>
                    {selectedIncident.assessment.categories && (
                      <div className="space-y-1.5">
                        <p className="text-xs text-slate-400">Category Summary</p>
                        <div className="divide-y divide-[#1E2E4A] rounded-lg border border-[#1E2E4A] bg-[#0B1324] text-xs">
                          {(
                            [
                              ['People', selectedIncident.assessment.categories.people],
                              ['Vehicles', selectedIncident.assessment.categories.vehicles],
                              ['Buildings', selectedIncident.assessment.categories.buildings],
                              ['Flooding', selectedIncident.assessment.categories.flooding],
                              ['Roads', selectedIncident.assessment.categories.roads],
                            ] as const
                          ).map(([label, cat]) => (
                            <div
                              key={label}
                              className="px-3 py-2 flex items-center justify-between gap-3"
                            >
                              <span className="font-medium text-slate-200">{label}</span>
                              <span className="font-mono text-slate-300 tabular-nums">
                                {cat.approximateCount} · {cat.confidence}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {selectedIncident.assessment.recommendedResponse.length > 0 && (
                      <div className="text-xs space-y-1">
                        <p className="text-slate-400">Recommended Actions</p>
                        <ul className="space-y-1 text-slate-200 list-disc pl-4">
                          {selectedIncident.assessment.recommendedResponse.map((action, idx) => (
                            <li key={`${action}-${idx}`}>{action}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="border-t border-[#1E2E4A] pt-3 flex items-center justify-between gap-3 no-print">
                    <span className="text-xs text-slate-400">
                      AI assessment not yet generated.
                    </span>
                    <button
                      type="button"
                      onClick={() => onAnalyzeExisting(selectedIncident)}
                      className="rounded-md bg-blue-600 hover:bg-blue-500 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
                    >
                      Open in Image Analysis
                    </button>
                  </div>
                )}

                <div className="border-t border-[#1E2E4A] pt-3 space-y-2.5 no-print">
                  {selectedIncident.agentSummary && (
                    <div className="flex items-center justify-between gap-2 text-xs rounded-lg border border-[#1E2E4A] bg-[#0B1324] px-3 py-2">
                      <span className="text-slate-400">
                        Multi-Agent ({selectedIncident.agentSummary.runId})
                      </span>
                      <span className="font-mono text-slate-200">
                        {selectedIncident.agentSummary.riskLevel} ·{' '}
                        {selectedIncident.agentSummary.approvalStatus === 'approved'
                          ? 'Approved'
                          : selectedIncident.agentSummary.approvalStatus === 'rejected'
                            ? 'Rejected'
                            : 'Awaiting Approval'}
                      </span>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => onLaunchMultiAgentForIncident(selectedIncident)}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[#243656] bg-[#16233B] hover:bg-blue-600 hover:border-blue-500 px-3.5 py-2 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap"
                  >
                    <Workflow className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Run Multi-Agent Emergency Response</span>
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
