/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { DashboardView } from './components/DashboardView';
import { ImageAnalysisView } from './components/ImageAnalysisView';
import { MapView } from './components/MapView';
import { MultiAgentView } from './components/MultiAgentView';
import { ReportsView } from './components/ReportsView';
import { SatelliteMonitoringView } from './components/SatelliteMonitoringView';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { CORRIDOR_SECTORS } from './data/adyarCorridor';
import type { MultiAgentRunRecord } from './types/agents';
import type { SatelliteAnalysisResponse } from './types/geospatial';
import type {
  CorridorSector,
  DamageAssessmentResult,
  IncidentDraft,
  IncidentReport,
  NavSection,
} from './types/incident';

function createInitialDraft(): IncidentDraft {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const timeStr = now.toTimeString().slice(0, 5);
  return {
    sectorId: CORRIDOR_SECTORS[5].id, // Saidapet Bridge default reference
    locationDetail: '',
    coordinates: null,
    incidentDate: dateStr,
    incidentTime: timeStr,
    description: '',
    imageDataUrl: null,
    imageName: null,
    imageMimeType: null,
  };
}

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [incidents, setIncidents] = useState<IncidentReport[]>([]);
  const [draft, setDraft] = useState<IncidentDraft>(createInitialDraft);
  const [activeIncident, setActiveIncident] = useState<IncidentReport | null>(null);
  const [standaloneAssessment, setStandaloneAssessment] =
    useState<DamageAssessmentResult | null>(null);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);

  const [satelliteData, setSatelliteData] = useState<SatelliteAnalysisResponse | null>(
    null
  );
  const [agentRuns, setAgentRuns] = useState<MultiAgentRunRecord[]>([]);
  const [agentSourceId, setAgentSourceId] = useState<'draft' | string>('draft');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [assessmentError, setAssessmentError] = useState<string | null>(null);

  const loadIncidents = useCallback(async () => {
    try {
      const response = await fetch('/api/incidents');
      if (!response.ok) return;
      const data = (await response.json()) as { incidents?: IncidentReport[] };
      if (Array.isArray(data.incidents)) {
        setIncidents(data.incidents);
      }
    } catch {
      // Keep current state if server is restarting
    }
  }, []);

  const loadAgentRuns = useCallback(async () => {
    try {
      const response = await fetch('/api/agents/runs');
      if (!response.ok) return;
      const data = (await response.json()) as { runs?: MultiAgentRunRecord[] };
      if (Array.isArray(data.runs)) {
        setAgentRuns(data.runs);
      }
    } catch {
      // Keep current state if server is restarting
    }
  }, []);

  useEffect(() => {
    void loadIncidents();
    void loadAgentRuns();
  }, [loadIncidents, loadAgentRuns]);

  const handleDraftChange = (updated: Partial<IncidentDraft>) => {
    setValidationError(null);
    if ('imageDataUrl' in updated && updated.imageDataUrl !== draft.imageDataUrl) {
      setStandaloneAssessment(null);
      setAssessmentError(null);
      if (activeIncident && updated.imageDataUrl !== activeIncident.imageDataUrl) {
        setActiveIncident(null);
      }
    }
    setDraft((prev) => ({ ...prev, ...updated }));
  };

  const validateDraft = (): CorridorSector | null => {
    const sector = CORRIDOR_SECTORS.find((s) => s.id === draft.sectorId);
    if (!sector) {
      setValidationError('Select a valid Adyar River corridor sector.');
      return null;
    }
    if (!draft.locationDetail.trim()) {
      setValidationError('Enter a street, bridge, or landmark location.');
      return null;
    }
    if (!draft.incidentDate) {
      setValidationError('Select the incident observation date.');
      return null;
    }
    if (!draft.description.trim()) {
      setValidationError('Provide an incident description and observed field conditions.');
      return null;
    }
    return sector;
  };

  const handleAnalyzeImage = async () => {
    setValidationError(null);
    setAssessmentError(null);

    if (!draft.imageDataUrl) {
      setAssessmentError('Upload a JPG, JPEG, PNG, or WEBP flood photograph before analyzing.');
      return;
    }

    const sector = CORRIDOR_SECTORS.find((s) => s.id === draft.sectorId);

    setIsSubmitting(true);
    try {
      const response = await fetch('/api/analyze-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageDataUrl: draft.imageDataUrl,
          imageMimeType: draft.imageMimeType,
          sectorName: sector?.name,
          locationDetail: draft.locationDetail.trim() || undefined,
          coordinates: draft.coordinates,
          incidentDate: draft.incidentDate,
          incidentTime: draft.incidentTime,
          description: draft.description.trim() || undefined,
        }),
      });

      const payload = (await response.json()) as {
        assessment?: DamageAssessmentResult;
        error?: string;
      };

      if (!response.ok || !payload.assessment) {
        setAssessmentError(
          payload.error || 'Gemini image analysis failed. Please verify the image and retry.'
        );
        return;
      }

      setActiveIncident(null);
      setStandaloneAssessment(payload.assessment);
    } catch (err: unknown) {
      setAssessmentError(
        err instanceof Error
          ? err.message
          : 'Network error communicating with the image analysis server.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRunAssessment = async () => {
    setValidationError(null);
    setAssessmentError(null);

    const sector = validateDraft();
    if (!sector) return;

    if (!draft.imageDataUrl) {
      setValidationError('Upload a flood-related photograph before running AI assessment.');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch('/api/assess', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          incidentId: activeIncident?.id ?? '',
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
        }),
      });

      const payload = (await response.json()) as {
        incident?: IncidentReport;
        error?: string;
      };

      if (!response.ok || !payload.incident) {
        setAssessmentError(
          payload.error || 'AI damage assessment failed. Please check server status and retry.'
        );
        return;
      }

      const saved = payload.incident;
      setIncidents((prev) => [saved, ...prev.filter((item) => item.id !== saved.id)]);
      setActiveIncident(saved);
      setStandaloneAssessment(null);
      setSelectedReportId(saved.id);
    } catch (err: unknown) {
      setAssessmentError(
        err instanceof Error
          ? err.message
          : 'Network error communicating with the assessment server.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSavePending = async () => {
    setValidationError(null);
    setAssessmentError(null);

    const sector = validateDraft();
    if (!sector) return;

    setIsSubmitting(true);
    try {
      const response = await fetch('/api/incidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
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
          assessment: standaloneAssessment,
        }),
      });

      const payload = (await response.json()) as {
        incident?: IncidentReport;
        error?: string;
      };

      if (!response.ok || !payload.incident) {
        setValidationError(payload.error || 'Failed to save incident record.');
        return;
      }

      const saved = payload.incident;
      setIncidents((prev) => [saved, ...prev]);
      setActiveIncident(saved);
      setStandaloneAssessment(null);
      setSelectedReportId(saved.id);
    } catch (err: unknown) {
      setValidationError(
        err instanceof Error ? err.message : 'Network error saving incident record.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteIncident = async (incidentId: string) => {
    try {
      const response = await fetch(`/api/incidents/${encodeURIComponent(incidentId)}`, {
        method: 'DELETE',
      });
      if (!response.ok) return;
      setIncidents((prev) => prev.filter((item) => item.id !== incidentId));
      if (selectedReportId === incidentId) {
        setSelectedReportId(null);
      }
      if (activeIncident?.id === incidentId) {
        setActiveIncident(null);
      }
    } catch {
      // Ignore network hiccup on delete
    }
  };

  const handleStartNewIncident = () => {
    setValidationError(null);
    setAssessmentError(null);
    setActiveIncident(null);
    setStandaloneAssessment(null);
    setDraft(createInitialDraft());
    setActiveSection('analysis');
  };

  const handleLogAtSector = (sector: CorridorSector) => {
    setValidationError(null);
    setAssessmentError(null);
    setActiveIncident(null);
    setStandaloneAssessment(null);
    setDraft((prev) => ({
      ...prev,
      sectorId: sector.id,
      coordinates: sector.coordinates,
    }));
    setActiveSection('analysis');
  };

  const handleLogAtCoordinates = (
    coords: { lat: number; lng: number },
    sector: CorridorSector
  ) => {
    setValidationError(null);
    setAssessmentError(null);
    setActiveIncident(null);
    setStandaloneAssessment(null);
    setDraft((prev) => ({
      ...prev,
      sectorId: sector.id,
      coordinates: coords,
    }));
    setActiveSection('analysis');
  };

  const handleInspectIncident = (incident: IncidentReport) => {
    setSelectedReportId(incident.id);
    setActiveSection('reports');
  };

  const handleAnalyzeExisting = (incident: IncidentReport) => {
    setValidationError(null);
    setAssessmentError(null);
    setActiveIncident(incident);
    setStandaloneAssessment(null);
    setDraft({
      sectorId: incident.sectorId,
      locationDetail: incident.locationDetail,
      coordinates: incident.coordinates,
      incidentDate: incident.incidentDate,
      incidentTime: incident.incidentTime,
      description: incident.description,
      imageDataUrl: incident.imageDataUrl,
      imageName: incident.imageName,
      imageMimeType: incident.imageMimeType,
    });
    setActiveSection('analysis');
  };

  const handleUpsertAgentRun = useCallback((run: MultiAgentRunRecord) => {
    setAgentRuns((prev) => {
      const exists = prev.some((item) => item.runId === run.runId);
      if (exists) {
        return prev.map((item) => (item.runId === run.runId ? run : item));
      }
      return [run, ...prev];
    });
    if (run.incidentId && run.status === 'completed') {
      void loadIncidents();
    }
  }, [loadIncidents]);

  const handleSyncLinkedIncident = useCallback((updated: IncidentReport) => {
    setIncidents((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
  }, []);

  const handleLaunchMultiAgentFromAnalysis = () => {
    if (activeIncident) {
      setAgentSourceId(activeIncident.id);
    } else {
      setAgentSourceId('draft');
    }
    setActiveSection('agents');
  };

  const handleLaunchMultiAgentForIncident = (incident: IncidentReport) => {
    setAgentSourceId(incident.id);
    setActiveSection('agents');
  };

  const pendingApprovalCount = agentRuns.filter(
    (r) => r.status === 'completed' && r.approval.status === 'pending_approval'
  ).length;

  return (
    <div className="min-h-screen flex bg-[#070D19] text-[#F1F5F9]">
      <Sidebar
        activeSection={activeSection}
        onNavigate={setActiveSection}
        incidentCount={incidents.length}
        pendingApprovalCount={pendingApprovalCount}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activeSection={activeSection}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onStartNewIncident={handleStartNewIncident}
        />

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeSection === 'dashboard' && (
            <DashboardView
              incidents={incidents}
              agentRuns={agentRuns}
              onNavigate={setActiveSection}
              onLogAtSector={handleLogAtSector}
              onInspectIncident={handleInspectIncident}
            />
          )}

          {activeSection === 'analysis' && (
            <ImageAnalysisView
              draft={draft}
              incidents={incidents}
              activeIncident={activeIncident}
              standaloneAssessment={standaloneAssessment}
              isSubmitting={isSubmitting}
              validationError={validationError}
              assessmentError={assessmentError}
              onDraftChange={handleDraftChange}
              onAnalyzeImage={() => void handleAnalyzeImage()}
              onRunAssessment={() => void handleRunAssessment()}
              onSavePending={() => void handleSavePending()}
              onNavigate={setActiveSection}
              onLaunchMultiAgent={handleLaunchMultiAgentFromAnalysis}
            />
          )}

          {activeSection === 'map' && (
            <MapView
              incidents={incidents}
              onLogAtCoordinates={handleLogAtCoordinates}
              onLogAtSector={handleLogAtSector}
              onInspectIncident={handleInspectIncident}
            />
          )}

          {activeSection === 'satellite' && (
            <SatelliteMonitoringView
              incidents={incidents}
              satelliteData={satelliteData}
              onSatelliteDataChange={setSatelliteData}
              onInspectIncident={handleInspectIncident}
            />
          )}

          {activeSection === 'agents' && (
            <MultiAgentView
              draft={draft}
              incidents={incidents}
              activeIncident={activeIncident}
              standaloneAssessment={standaloneAssessment}
              satelliteData={satelliteData}
              agentRuns={agentRuns}
              selectedSourceId={agentSourceId}
              onSelectSourceId={setAgentSourceId}
              onDraftChange={handleDraftChange}
              onUpsertRun={handleUpsertAgentRun}
              onSyncLinkedIncident={handleSyncLinkedIncident}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === 'reports' && (
            <ReportsView
              incidents={incidents}
              selectedIncidentId={selectedReportId}
              onSelectIncident={setSelectedReportId}
              onDeleteIncident={(id) => void handleDeleteIncident(id)}
              onAnalyzeExisting={handleAnalyzeExisting}
              onLaunchMultiAgentForIncident={handleLaunchMultiAgentForIncident}
              onNavigate={setActiveSection}
            />
          )}
        </main>
      </div>
    </div>
  );
}
