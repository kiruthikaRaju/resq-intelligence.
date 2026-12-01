import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FileWarning,
  Globe2,
  Loader2,
  Play,
  ShieldCheck,
  ShieldX,
  Siren,
  SlidersHorizontal,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { CORRIDOR_SECTORS } from '../data/adyarCorridor';
import type {
  AgentDataTag,
  AgentId,
  AgentStatus,
  AgentStreamEvent,
  HumanApprovalStatus,
  MultiAgentRunRecord,
  RiskLevel,
} from '../types/agents';
import type { SatelliteAnalysisResponse } from '../types/geospatial';
import type {
  DamageAssessmentResult,
  IncidentDraft,
  IncidentReport,
  NavSection,
} from '../types/incident';
import { AnnotatedImageViewer } from './AnnotatedImageViewer';

interface MultiAgentViewProps {
  draft: IncidentDraft;
  incidents: IncidentReport[];
  activeIncident: IncidentReport | null;
  standaloneAssessment: DamageAssessmentResult | null;
  satelliteData: SatelliteAnalysisResponse | null;
  agentRuns: MultiAgentRunRecord[];
  selectedSourceId: 'draft' | string;
  onSelectSourceId: (sourceId: 'draft' | string) => void;
  onDraftChange: (updated: Partial<IncidentDraft>) => void;
  onUpsertRun: (run: MultiAgentRunRecord) => void;
  onSyncLinkedIncident: (incident: IncidentReport) => void;
  onNavigate: (section: NavSection) => void;
}

const AGENT_ORDER: AgentId[] = ['vision', 'geospatial', 'damage', 'risk', 'response'];

const AGENT_ICON_MAP: Record<AgentId, typeof Eye> = {
  vision: Eye,
  geospatial: Globe2,
  damage: FileWarning,
  risk: SlidersHorizontal,
  response: Siren,
};

const STATUS_META: Record<
  AgentStatus,
  { text: string; border: string; bg: string; icon: typeof Clock }
> = {
  Pending: {
    text: 'text-slate-400',
    border: 'border-[#1E2E4A]',
    bg: 'bg-[#0B1324]',
    icon: Clock,
  },
  Processing: {
    text: 'text-blue-300',
    border: 'border-blue-500/50',
    bg: 'bg-blue-950/30',
    icon: Loader2,
  },
  Completed: {
    text: 'text-emerald-300',
    border: 'border-emerald-700/50',
    bg: 'bg-emerald-950/20',
    icon: CheckCircle2,
  },
  Failed: {
    text: 'text-red-300',
    border: 'border-red-700/50',
    bg: 'bg-red-950/25',
    icon: XCircle,
  },
};

const DATA_TAG_STYLE: Record<AgentDataTag, string> = {
  'Verified Data': 'text-emerald-300',
  'AI Estimate': 'text-sky-300',
  'Unavailable Data': 'text-amber-300',
};

const RISK_STYLE: Record<
  RiskLevel,
  { text: string; border: string; bg: string; description: string }
> = {
  Low: {
    text: 'text-emerald-300',
    border: 'border-emerald-700/60',
    bg: 'bg-emerald-950/35',
    description: 'Routine monitoring; no immediate stranded-person or severe access alert.',
  },
  Medium: {
    text: 'text-sky-300',
    border: 'border-sky-700/60',
    bg: 'bg-sky-950/35',
    description: 'Localized inundation or passability disruption requiring field verification.',
  },
  High: {
    text: 'text-amber-300',
    border: 'border-amber-700/60',
    bg: 'bg-amber-950/35',
    description: 'Significant flood hazard or access blockage; prepare rescue & shelter staging.',
  },
  Critical: {
    text: 'text-red-300',
    border: 'border-red-700/60',
    bg: 'bg-red-950/40',
    description: 'Immediate life-safety, stranded-people, or severe corridor disruption risk.',
  },
};

const APPROVAL_LABELS: Record<HumanApprovalStatus, { label: string; color: string }> = {
  pending_approval: {
    label: 'Awaiting Human Approval',
    color: 'text-amber-300',
  },
  approved: {
    label: 'Approved by Operator',
    color: 'text-emerald-300',
  },
  rejected: {
    label: 'Rejected / Revision Requested',
    color: 'text-red-300',
  },
};

export function MultiAgentView({
  draft,
  incidents,
  activeIncident,
  standaloneAssessment,
  satelliteData,
  agentRuns,
  selectedSourceId,
  onSelectSourceId,
  onDraftChange,
  onUpsertRun,
  onSyncLinkedIncident,
  onNavigate,
}: MultiAgentViewProps) {
  const [selectedRunId, setSelectedRunId] = useState<string | null>(
    agentRuns[0]?.runId ?? null
  );
  const [isRunning, setIsRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [useExistingVisionCache, setUseExistingVisionCache] = useState(true);

  const [decidedBy, setDecidedBy] = useState('Duty Officer · Adyar EOC');
  const [decisionNotes, setDecisionNotes] = useState('');
  const [isSubmittingDecision, setIsSubmittingDecision] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);

  const [coordOverrideEnabled, setCoordOverrideEnabled] = useState(false);
  const [manualLat, setManualLat] = useState('');
  const [manualLng, setManualLng] = useState('');

  useEffect(() => {
    if (!selectedRunId && agentRuns.length > 0) {
      setSelectedRunId(agentRuns[0].runId);
    }
  }, [agentRuns, selectedRunId]);

  const selectedIncident = useMemo(() => {
    if (selectedSourceId === 'draft') return null;
    return incidents.find((item) => item.id === selectedSourceId) ?? null;
  }, [incidents, selectedSourceId]);

  const activeInputSummary = useMemo(() => {
    if (selectedIncident) {
      const sector =
        CORRIDOR_SECTORS.find((s) => s.id === selectedIncident.sectorId) ??
        CORRIDOR_SECTORS[5];
      return {
        incidentId: selectedIncident.id,
        sectorId: selectedIncident.sectorId,
        sectorName: selectedIncident.sectorName || sector.name,
        locationDetail: selectedIncident.locationDetail,
        coordinates: selectedIncident.coordinates,
        incidentDate: selectedIncident.incidentDate,
        incidentTime: selectedIncident.incidentTime,
        description: selectedIncident.description,
        imageDataUrl: selectedIncident.imageDataUrl,
        imageName: selectedIncident.imageName,
        imageMimeType: selectedIncident.imageMimeType,
        existingVision: selectedIncident.assessment,
      };
    }

    const sector =
      CORRIDOR_SECTORS.find((s) => s.id === draft.sectorId) ?? CORRIDOR_SECTORS[5];
    const cachedVision =
      activeIncident?.assessment ?? standaloneAssessment ?? null;

    return {
      incidentId: activeIncident?.id ?? null,
      sectorId: sector.id,
      sectorName: sector.name,
      locationDetail: draft.locationDetail.trim(),
      coordinates: draft.coordinates,
      incidentDate: draft.incidentDate,
      incidentTime: draft.incidentTime,
      description: draft.description.trim(),
      imageDataUrl: draft.imageDataUrl,
      imageName: draft.imageName,
      imageMimeType: draft.imageMimeType,
      existingVision: cachedVision,
    };
  }, [selectedIncident, draft, activeIncident, standaloneAssessment]);

  const activeRun = useMemo(() => {
    if (selectedRunId) {
      const found = agentRuns.find((r) => r.runId === selectedRunId);
      if (found) return found;
    }
    return agentRuns[0] ?? null;
  }, [agentRuns, selectedRunId]);

  const handleRunPipeline = async () => {
    setRunError(null);
    setDecisionError(null);

    let coordinatesToSend = activeInputSummary.coordinates;
    if (coordOverrideEnabled) {
      const parsedLat = Number(manualLat);
      const parsedLng = Number(manualLng);
      if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
        setRunError('Manual coordinate override requires valid numeric latitude and longitude.');
        return;
      }
      coordinatesToSend = { lat: parsedLat, lng: parsedLng };
    }

    const satelliteContext = satelliteData
      ? {
          beforeCount: satelliteData.beforeScenes.length,
          afterCount: satelliteData.afterScenes.length,
          geeStatus: satelliteData.earthEngine.status,
          newlyInundatedSqKm:
            satelliteData.earthEngine.metrics?.newlyInundatedSqKm ?? null,
        }
      : null;

    setIsRunning(true);
    try {
      const response = await fetch('/api/agents/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          incidentId: activeInputSummary.incidentId,
          sectorId: activeInputSummary.sectorId,
          sectorName: activeInputSummary.sectorName,
          locationDetail:
            activeInputSummary.locationDetail ||
            `${activeInputSummary.sectorName} (Unspecified street)`,
          coordinates: coordinatesToSend,
          incidentDate: activeInputSummary.incidentDate,
          incidentTime: activeInputSummary.incidentTime,
          description:
            activeInputSummary.description ||
            'Operator initiated multi-agent evaluation without narrative field notes.',
          imageDataUrl: activeInputSummary.imageDataUrl,
          imageMimeType: activeInputSummary.imageMimeType,
          existingVisionResult: useExistingVisionCache
            ? activeInputSummary.existingVision
            : null,
          satelliteContext,
        }),
      });

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
        setRunError(errPayload.error || 'Failed to start multi-agent workflow.');
        return;
      }

      if (!response.body) {
        setRunError('Streaming response unavailable from server.');
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          try {
            const event = JSON.parse(trimmed) as AgentStreamEvent;
            if (
              event.type === 'run_started' ||
              event.type === 'agent_update' ||
              event.type === 'run_completed'
            ) {
              onUpsertRun(event.run);
              setSelectedRunId(event.run.runId);
            } else if (event.type === 'run_error') {
              setRunError(event.error);
            }
          } catch {
            // Skip malformed partial JSON line
          }
        }
      }

      if (buffer.trim()) {
        try {
          const event = JSON.parse(buffer.trim()) as AgentStreamEvent;
          if (
            event.type === 'run_started' ||
            event.type === 'agent_update' ||
            event.type === 'run_completed'
          ) {
            onUpsertRun(event.run);
            setSelectedRunId(event.run.runId);
          } else if (event.type === 'run_error') {
            setRunError(event.error);
          }
        } catch {
          // Ignore trailing noise
        }
      }
    } catch (err: unknown) {
      setRunError(
        err instanceof Error ? err.message : 'Network error running multi-agent workflow.'
      );
    } finally {
      setIsRunning(false);
    }
  };

  const handleSubmitDecision = async (decision: 'approved' | 'rejected') => {
    if (!activeRun) return;
    setDecisionError(null);
    setIsSubmittingDecision(true);

    try {
      const response = await fetch(
        `/api/agents/runs/${encodeURIComponent(activeRun.runId)}/decision`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            decision,
            decidedBy: decidedBy.trim() || 'Corridor Operations Officer',
            notes: decisionNotes.trim() || null,
          }),
        }
      );

      const payload = (await response.json()) as {
        run?: MultiAgentRunRecord;
        incident?: IncidentReport | null;
        error?: string;
      };

      if (!response.ok || !payload.run) {
        setDecisionError(payload.error || 'Could not record human approval decision.');
        return;
      }

      onUpsertRun(payload.run);
      if (payload.incident) {
        onSyncLinkedIncident(payload.incident);
      }
      setDecisionNotes('');
    } catch (err: unknown) {
      setDecisionError(
        err instanceof Error ? err.message : 'Network error submitting decision.'
      );
    } finally {
      setIsSubmittingDecision(false);
    }
  };

  const sourceImageForRun = useMemo(() => {
    if (!activeRun) return null;
    if (activeRun.incidentId) {
      const matched = incidents.find((i) => i.id === activeRun.incidentId);
      if (matched?.imageDataUrl) {
        return { dataUrl: matched.imageDataUrl, name: matched.imageName };
      }
    }
    if (activeInputSummary.imageDataUrl && activeRun.hasImage) {
      return { dataUrl: activeInputSummary.imageDataUrl, name: activeInputSummary.imageName };
    }
    return null;
  }, [activeRun, incidents, activeInputSummary]);

  return (
    <div className="space-y-6">
      {/* 1. Shared Incident Input & Pipeline Launcher */}
      <section className="rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1E2E4A] pb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              5-Agent Emergency Response Orchestrator
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Connects Gemini Vision imagery analysis, Adyar corridor geospatial validation, damage synthesis, explainable risk prioritization, and human-gated emergency recommendations.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isRunning}
              onClick={() => void handleRunPipeline()}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:bg-blue-900/50 disabled:cursor-not-allowed px-4 py-2 text-xs sm:text-sm font-medium text-white transition-colors whitespace-nowrap"
            >
              {isRunning ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
                  <span>Running 5-Agent Pipeline...</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Run 5-Agent Pipeline</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-5 space-y-3">
            <div>
              <label
                htmlFor="agent-source-select"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Shared Incident Data Source
              </label>
              <select
                id="agent-source-select"
                value={selectedSourceId}
                onChange={(e) => onSelectSourceId(e.target.value)}
                disabled={isRunning}
                className="w-full rounded-lg border border-[#243656] bg-[#0B1324] px-3 py-2 text-xs sm:text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                <option value="draft">
                  Active Image Analysis Draft ({draft.imageName ? draft.imageName : 'No image yet'})
                </option>
                {incidents.map((inc) => (
                  <option key={inc.id} value={inc.id}>
                    {inc.id} · {inc.sectorName} — {inc.locationDetail}
                  </option>
                ))}
              </select>
            </div>

            {selectedSourceId === 'draft' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="agent-draft-sector"
                    className="block text-[11px] text-slate-400 mb-1"
                  >
                    Corridor Sector
                  </label>
                  <select
                    id="agent-draft-sector"
                    value={draft.sectorId}
                    onChange={(e) => onDraftChange({ sectorId: e.target.value })}
                    disabled={isRunning}
                    className="w-full rounded-lg border border-[#243656] bg-[#0B1324] px-2.5 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                  >
                    {CORRIDOR_SECTORS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="agent-draft-location"
                    className="block text-[11px] text-slate-400 mb-1"
                  >
                    Street / Landmark Detail
                  </label>
                  <input
                    id="agent-draft-location"
                    type="text"
                    value={draft.locationDetail}
                    onChange={(e) => onDraftChange({ locationDetail: e.target.value })}
                    placeholder="e.g., Maraimalai Adigalar Bridge"
                    disabled={isRunning}
                    className="w-full rounded-lg border border-[#243656] bg-[#0B1324] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="agent-draft-notes"
                    className="block text-[11px] text-slate-400 mb-1"
                  >
                    Field Observation Notes
                  </label>
                  <textarea
                    id="agent-draft-notes"
                    rows={2}
                    value={draft.description}
                    onChange={(e) => onDraftChange({ description: e.target.value })}
                    placeholder="Describe water depth, stranded vehicles/people, or road blockage..."
                    disabled={isRunning}
                    className="w-full rounded-lg border border-[#243656] bg-[#0B1324] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-300">
              {activeInputSummary.existingVision && (
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useExistingVisionCache}
                    onChange={(e) => setUseExistingVisionCache(e.target.checked)}
                    className="rounded border-slate-600 bg-[#0B1324] text-blue-600"
                  />
                  <span>Reuse completed Vision result</span>
                </label>
              )}

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={coordOverrideEnabled}
                  onChange={(e) => {
                    setCoordOverrideEnabled(e.target.checked);
                    if (e.target.checked && activeInputSummary.coordinates && !manualLat) {
                      setManualLat(String(activeInputSummary.coordinates.lat));
                      setManualLng(String(activeInputSummary.coordinates.lng));
                    }
                  }}
                  className="rounded border-slate-600 bg-[#0B1324] text-blue-600"
                />
                <span>Override / Verify Coordinates</span>
              </label>
            </div>

            {coordOverrideEnabled && (
              <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#1E2E4A] bg-[#0B1324] p-3">
                <div>
                  <label htmlFor="manual-lat" className="block text-[11px] text-slate-400 mb-1">
                    Latitude (°N)
                  </label>
                  <input
                    id="manual-lat"
                    type="number"
                    step="0.0001"
                    value={manualLat}
                    onChange={(e) => setManualLat(e.target.value)}
                    placeholder="13.0215"
                    className="w-full rounded border border-[#243656] bg-[#0F1A2E] px-2 py-1 text-xs font-mono text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="manual-lng" className="block text-[11px] text-slate-400 mb-1">
                    Longitude (°E)
                  </label>
                  <input
                    id="manual-lng"
                    type="number"
                    step="0.0001"
                    value={manualLng}
                    onChange={(e) => setManualLng(e.target.value)}
                    placeholder="80.2238"
                    className="w-full rounded border border-[#243656] bg-[#0F1A2E] px-2 py-1 text-xs font-mono text-slate-100"
                  />
                </div>
                <p className="col-span-2 text-[11px] text-slate-400">
                  Geospatial Agent validates coordinates strictly against Adyar bounds (12.968°N–13.052°N, 80.065°E–80.295°E).
                </p>
              </div>
            )}
          </div>

          {/* 4-cell Shared Data Readiness Readout */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border border-[#1E2E4A] bg-[#0B1324] p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">1. Flood Photograph</span>
                <button
                  type="button"
                  onClick={() => onNavigate('analysis')}
                  className="text-blue-400 hover:text-blue-300 font-medium whitespace-nowrap"
                >
                  Open Upload
                </button>
              </div>
              <p className="font-medium text-slate-100 truncate">
                {activeInputSummary.imageDataUrl
                  ? activeInputSummary.imageName || 'Flood photograph attached'
                  : 'No image attached (Vision Agent will report missing input)'}
              </p>
              <p className="text-[11px] text-slate-400">
                {activeInputSummary.existingVision && useExistingVisionCache
                  ? `Cached Gemini result ready (${activeInputSummary.existingVision.severityLevel})`
                  : activeInputSummary.imageDataUrl
                    ? 'Will execute live Gemini Vision detection'
                    : 'Zero fabricated counts'}
              </p>
            </div>

            <div className="rounded-lg border border-[#1E2E4A] bg-[#0B1324] p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">2. Corridor Location</span>
                <button
                  type="button"
                  onClick={() => onNavigate('map')}
                  className="text-blue-400 hover:text-blue-300 font-medium whitespace-nowrap"
                >
                  View Map
                </button>
              </div>
              <p className="font-medium text-slate-100 truncate">
                {activeInputSummary.sectorName}
              </p>
              <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                {activeInputSummary.coordinates
                  ? `${activeInputSummary.coordinates.lat.toFixed(4)}°N, ${activeInputSummary.coordinates.lng.toFixed(4)}°E`
                  : 'Sector reference only (no pinned coords)'}
              </p>
            </div>

            <div className="rounded-lg border border-[#1E2E4A] bg-[#0B1324] p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">3. Sentinel-1 &amp; GEE Context</span>
                <button
                  type="button"
                  onClick={() => onNavigate('satellite')}
                  className="text-blue-400 hover:text-blue-300 font-medium whitespace-nowrap"
                >
                  Satellite View
                </button>
              </div>
              <p className="font-medium text-slate-100">
                {satelliteData
                  ? `${satelliteData.beforeScenes.length} before / ${satelliteData.afterScenes.length} after SAR scenes`
                  : 'No Sentinel-1 query loaded'}
              </p>
              <p className="text-[11px] text-slate-400">
                {satelliteData
                  ? `GEE Status: ${satelliteData.earthEngine.status}`
                  : 'Geospatial Agent will inspect live GIS layers directly'}
              </p>
            </div>

            <div className="rounded-lg border border-[#1E2E4A] bg-[#0B1324] p-3.5 space-y-1">
              <span className="text-slate-400 block">4. Session Run History</span>
              {agentRuns.length > 0 ? (
                <select
                  aria-label="Select multi-agent run history"
                  value={activeRun?.runId ?? ''}
                  onChange={(e) => setSelectedRunId(e.target.value)}
                  className="w-full mt-1 rounded border border-[#243656] bg-[#0F1A2E] px-2 py-1 text-xs font-mono text-slate-100"
                >
                  {agentRuns.map((run) => (
                    <option key={run.runId} value={run.runId}>
                      {run.runId} · {run.sectorName} ({run.riskResult?.riskLevel ?? run.status})
                    </option>
                  ))}
                </select>
              ) : (
                <p className="font-medium text-slate-300">No multi-agent runs yet</p>
              )}
              <p className="text-[11px] text-slate-400">
                {agentRuns.length} run(s) recorded in workspace
              </p>
            </div>
          </div>
        </div>

        {runError && (
          <div className="rounded-lg border border-red-800/60 bg-red-950/40 px-4 py-2.5 text-xs text-red-200 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-red-400 shrink-0" aria-hidden="true" />
            <span>{runError}</span>
          </div>
        )}
      </section>

      {/* 2. Active Multi-Agent Pipeline & Outputs */}
      {!activeRun ? (
        <section className="rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] p-10 text-center space-y-3">
          <h3 className="font-display text-base font-semibold text-slate-100">
            Ready to Execute Multi-Agent Response Pipeline
          </h3>
          <p className="text-xs sm:text-sm text-slate-400 max-w-xl mx-auto leading-relaxed">
            Select either the active Image Analysis Draft or a logged Corridor Incident above, then click <strong className="text-slate-200">Run 5-Agent Pipeline</strong>. Each agent displays live execution status, reasoning, verified vs. AI-estimated classifications, and awaits human command approval.
          </p>
        </section>
      ) : (
        <div className="space-y-6">
          {/* 5-Step Status Rail */}
          <section
            aria-label="Agent pipeline execution status"
            className="rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] p-4 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E2E4A] pb-3">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-mono font-semibold text-slate-100">
                  {activeRun.runId}
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="text-slate-300">{activeRun.sectorName}</span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="text-slate-400">{activeRun.locationDetail}</span>
              </div>
              <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
                <span className={APPROVAL_LABELS[activeRun.approval.status].color}>
                  {APPROVAL_LABELS[activeRun.approval.status].label}
                </span>
                <span className="text-slate-400">
                  {new Date(activeRun.createdAt).toLocaleTimeString()}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
              {AGENT_ORDER.map((agentId, idx) => {
                const agent = activeRun.agents[agentId];
                const meta = STATUS_META[agent.status];
                const StatusIcon = meta.icon;
                const RoleIcon = AGENT_ICON_MAP[agentId];

                return (
                  <div
                    key={agentId}
                    className={`rounded-lg border ${meta.border} ${meta.bg} p-3.5 space-y-2`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                        Agent {idx + 1}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-medium ${meta.text}`}
                      >
                        <StatusIcon
                          className={`h-3.5 w-3.5 ${
                            agent.status === 'Processing' ? 'animate-spin' : ''
                          }`}
                          aria-hidden="true"
                        />
                        <span>{agent.status}</span>
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <RoleIcon className="h-4 w-4 text-slate-300 shrink-0" aria-hidden="true" />
                      <p className="font-display text-sm font-semibold text-slate-100 truncate">
                        {agent.name}
                      </p>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug">
                      {agent.role}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Explainable Risk Prioritization & Human Approval Gate */}
          {(activeRun.riskResult || activeRun.responseResult) && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              <section className="xl:col-span-5 rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] p-5 space-y-4">
                <div className="border-b border-[#1E2E4A] pb-3">
                  <h3 className="font-display text-sm font-semibold text-slate-100">
                    Explainable Risk Prioritization
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Transparent multi-factor evaluation without invented counts
                  </p>
                </div>

                {activeRun.riskResult ? (
                  <div className="space-y-4">
                    <div
                      className={`rounded-lg border ${
                        RISK_STYLE[activeRun.riskResult.riskLevel].border
                      } ${RISK_STYLE[activeRun.riskResult.riskLevel].bg} p-4`}
                    >
                      <p className="text-xs text-slate-400">Assigned Priority Level</p>
                      <p
                        className={`font-display text-2xl font-bold mt-0.5 ${
                          RISK_STYLE[activeRun.riskResult.riskLevel].text
                        }`}
                      >
                        {activeRun.riskResult.riskLevel}
                      </p>
                      <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                        {RISK_STYLE[activeRun.riskResult.riskLevel].description}
                      </p>
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed">
                      {activeRun.riskResult.justification}
                    </p>

                    <div className="divide-y divide-[#1E2E4A] rounded-lg border border-[#1E2E4A] bg-[#0B1324]">
                      {activeRun.riskResult.explainableFactors.map((factor, idx) => (
                        <div key={idx} className="p-3 space-y-1 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-slate-100">
                              {factor.factor}
                            </span>
                            <span className="font-mono text-[11px] text-slate-300 whitespace-nowrap">
                              {factor.weightImpact} ·{' '}
                              <span className={DATA_TAG_STYLE[factor.classification]}>
                                {factor.classification}
                              </span>
                            </span>
                          </div>
                          <p className="text-slate-400 leading-relaxed">
                            {factor.assessment}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">
                    Awaiting Risk Prioritization Agent output...
                  </p>
                )}
              </section>

              <section className="xl:col-span-7 rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1E2E4A] pb-3">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-slate-100">
                      Emergency Response Recommendations &amp; Human Approval Gate
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Recommendations remain unconfirmed AI proposals until approved by an operator.
                    </p>
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      APPROVAL_LABELS[activeRun.approval.status].color
                    }`}
                  >
                    {APPROVAL_LABELS[activeRun.approval.status].label}
                  </span>
                </div>

                {activeRun.responseResult ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="rounded-lg border border-[#1E2E4A] bg-[#0B1324] p-3.5 space-y-2">
                        <p className="font-semibold text-slate-100">Rescue Teams</p>
                        <ul className="space-y-1.5 text-slate-300 list-disc pl-4">
                          {activeRun.responseResult.rescueTeams.map((item, i) => (
                            <li key={i} className="leading-relaxed">
                              {item}
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="rounded-lg border border-[#1E2E4A] bg-[#0B1324] p-3.5 space-y-2">
                        <p className="font-semibold text-slate-100">Shelters &amp; Relief</p>
                        <ul className="space-y-1.5 text-slate-300 list-disc pl-4">
                          {activeRun.responseResult.shelters.map((item, i) => (
                            <li key={i} className="leading-relaxed">
                              {item}
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="rounded-lg border border-[#1E2E4A] bg-[#0B1324] p-3.5 space-y-2">
                        <p className="font-semibold text-slate-100">Medical Support</p>
                        <ul className="space-y-1.5 text-slate-300 list-disc pl-4">
                          {activeRun.responseResult.medicalSupport.map((item, i) => (
                            <li key={i} className="leading-relaxed">
                              {item}
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="rounded-lg border border-[#1E2E4A] bg-[#0B1324] p-3.5 space-y-2">
                        <p className="font-semibold text-slate-100">Evacuation Priorities</p>
                        <ul className="space-y-1.5 text-slate-300 list-disc pl-4">
                          {activeRun.responseResult.evacuationPriorities.map((item, i) => (
                            <li key={i} className="leading-relaxed">
                              {item}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="rounded-lg border border-amber-800/40 bg-amber-950/25 px-3.5 py-2.5 text-xs text-amber-200/90">
                      <span className="font-semibold">Unavailable Resource / Verification Note:</span>{' '}
                      {activeRun.responseResult.resourceLimitationsNote}
                    </div>

                    {/* Mandatory Human Command Sign-Off Panel */}
                    <div className="rounded-lg border border-[#243656] bg-[#0B1324] p-4 space-y-3">
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                        <UserCheck className="h-4 w-4 text-blue-400 shrink-0" aria-hidden="true" />
                        <span>Human Operator Confirmation Required</span>
                      </div>

                      {activeRun.approval.status !== 'pending_approval' && (
                        <div
                          className={`rounded-md border px-3 py-2 text-xs ${
                            activeRun.approval.status === 'approved'
                              ? 'border-emerald-700/50 bg-emerald-950/30 text-emerald-200'
                              : 'border-red-700/50 bg-red-950/30 text-red-200'
                          }`}
                        >
                          <p className="font-semibold">
                            {activeRun.approval.status === 'approved'
                              ? 'Confirmed Action Plan Approved'
                              : 'Recommendations Rejected / Held for Revision'}
                          </p>
                          <p className="mt-0.5 text-slate-300">
                            By {activeRun.approval.decidedBy || 'Operator'} on{' '}
                            {activeRun.approval.decidedAt
                              ? new Date(activeRun.approval.decidedAt).toLocaleString()
                              : ''}
                            {activeRun.approval.notes
                              ? ` — "${activeRun.approval.notes}"`
                              : ''}
                          </p>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="approval-operator"
                            className="block text-[11px] text-slate-400 mb-1"
                          >
                            Approving Officer / Role
                          </label>
                          <input
                            id="approval-operator"
                            type="text"
                            value={decidedBy}
                            onChange={(e) => setDecidedBy(e.target.value)}
                            className="w-full rounded-md border border-[#243656] bg-[#0F1A2E] px-3 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="approval-notes"
                            className="block text-[11px] text-slate-400 mb-1"
                          >
                            Command Verification Notes (Optional)
                          </label>
                          <input
                            id="approval-notes"
                            type="text"
                            value={decisionNotes}
                            onChange={(e) => setDecisionNotes(e.target.value)}
                            placeholder="e.g., Dispatched Ward 172 boat unit after call check"
                            className="w-full rounded-md border border-[#243656] bg-[#0F1A2E] px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                          />
                        </div>
                      </div>

                      {decisionError && (
                        <p className="text-xs text-red-300">{decisionError}</p>
                      )}

                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <button
                          type="button"
                          disabled={isSubmittingDecision}
                          onClick={() => void handleSubmitDecision('approved')}
                          className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-3.5 py-2 text-xs font-medium text-white transition-colors whitespace-nowrap"
                        >
                          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>Approve Recommendations</span>
                        </button>
                        <button
                          type="button"
                          disabled={isSubmittingDecision}
                          onClick={() => void handleSubmitDecision('rejected')}
                          className="inline-flex items-center gap-1.5 rounded-md border border-red-700/60 bg-red-950/40 hover:bg-red-900/50 disabled:opacity-50 px-3.5 py-2 text-xs font-medium text-red-200 transition-colors whitespace-nowrap"
                        >
                          <ShieldX className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>Reject / Request Revision</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">
                    Awaiting Emergency Response Agent output...
                  </p>
                )}
              </section>
            </div>
          )}

          {/* Detailed Agent Findings & Reasoning Cards */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Agent-by-Agent Reasoning &amp; Data Classification
              </h3>
              <div className="flex items-center gap-4 text-[11px] font-mono">
                <span className="text-emerald-300">Verified Data</span>
                <span className="text-sky-300">AI Estimate</span>
                <span className="text-amber-300">Unavailable Data</span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
              {AGENT_ORDER.map((agentId, idx) => {
                const agent = activeRun.agents[agentId];
                const meta = STATUS_META[agent.status];
                const StatusIcon = meta.icon;
                const RoleIcon = AGENT_ICON_MAP[agentId];

                return (
                  <article
                    key={agentId}
                    className={`rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] p-5 space-y-3.5 ${
                      agentId === 'response' ? 'lg:col-span-2' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3 border-b border-[#1E2E4A] pb-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <RoleIcon className="h-4 w-4 text-blue-400 shrink-0" aria-hidden="true" />
                        <div className="min-w-0">
                          <h4 className="font-display text-sm font-semibold text-slate-100">
                            {idx + 1}. {agent.name}
                          </h4>
                          <p className="text-[11px] text-slate-400 truncate">{agent.role}</p>
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-medium shrink-0 ${meta.text}`}
                      >
                        <StatusIcon
                          className={`h-3.5 w-3.5 ${
                            agent.status === 'Processing' ? 'animate-spin' : ''
                          }`}
                          aria-hidden="true"
                        />
                        <span>{agent.status}</span>
                      </span>
                    </div>

                    {agent.error && (
                      <div className="rounded-lg border border-red-800/50 bg-red-950/35 px-3 py-2 text-xs text-red-200">
                        {agent.error}
                      </div>
                    )}

                    {agent.reasoning ? (
                      <div className="space-y-1">
                        <p className="text-[11px] font-medium text-slate-400">
                          Agent Reasoning
                        </p>
                        <p className="text-xs text-slate-200 leading-relaxed bg-[#0B1324] border border-[#1E2E4A] rounded-lg p-3">
                          {agent.reasoning}
                        </p>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">
                        {agent.status === 'Processing'
                          ? 'Processing shared incident data...'
                          : 'Waiting for upstream agent completion.'}
                      </p>
                    )}

                    {agent.findings.length > 0 && (
                      <div className="divide-y divide-[#1E2E4A] rounded-lg border border-[#1E2E4A] bg-[#0B1324] text-xs">
                        {agent.findings.map((finding, fIdx) => (
                          <div
                            key={`${finding.label}-${fIdx}`}
                            className="px-3 py-2.5 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <span className="font-medium text-slate-200 block">
                                {finding.label}
                              </span>
                              <span className="text-slate-300 leading-relaxed block">
                                {finding.value}
                              </span>
                            </div>
                            <span
                              className={`font-mono text-[11px] whitespace-nowrap shrink-0 ${
                                DATA_TAG_STYLE[finding.classification]
                              }`}
                            >
                              {finding.classification}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {agentId === 'vision' &&
                      activeRun.visionResult &&
                      sourceImageForRun && (
                        <div className="pt-1">
                          <AnnotatedImageViewer
                            imageDataUrl={sourceImageForRun.dataUrl}
                            imageName={sourceImageForRun.name}
                            detections={activeRun.visionResult.detections}
                            compact={true}
                          />
                        </div>
                      )}
                  </article>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
