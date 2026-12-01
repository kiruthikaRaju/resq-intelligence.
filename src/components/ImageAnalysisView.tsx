import { X } from 'lucide-react';
import { useState } from 'react';
import type {
  CorridorSector,
  DamageAssessmentResult,
  IncidentDraft,
  IncidentReport,
  NavSection,
} from '../types/incident';
import { AssessmentResultsPanel } from './AssessmentResultsPanel';
import { CorridorMap } from './CorridorMap';
import { ImageUploadPanel } from './ImageUploadPanel';
import { IncidentForm } from './IncidentForm';

interface ImageAnalysisViewProps {
  draft: IncidentDraft;
  incidents: IncidentReport[];
  activeIncident: IncidentReport | null;
  standaloneAssessment: DamageAssessmentResult | null;
  isSubmitting: boolean;
  validationError: string | null;
  assessmentError: string | null;
  onDraftChange: (updated: Partial<IncidentDraft>) => void;
  onAnalyzeImage: () => void;
  onRunAssessment: () => void;
  onSavePending: () => void;
  onNavigate: (section: NavSection) => void;
  onLaunchMultiAgent?: () => void;
}

export function ImageAnalysisView({
  draft,
  incidents,
  activeIncident,
  standaloneAssessment,
  isSubmitting,
  validationError,
  assessmentError,
  onDraftChange,
  onAnalyzeImage,
  onRunAssessment,
  onSavePending,
  onNavigate,
  onLaunchMultiAgent,
}: ImageAnalysisViewProps) {
  const [mapPickerOpen, setMapPickerOpen] = useState(false);

  const activeDetections =
    activeIncident?.assessment?.detections ?? standaloneAssessment?.detections ?? [];

  const handlePickCoordinates = (
    coords: { lat: number; lng: number },
    nearestSector: CorridorSector
  ) => {
    onDraftChange({
      coordinates: coords,
      sectorId: nearestSector.id,
    });
    setMapPickerOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-6 space-y-6">
          <ImageUploadPanel
            imageDataUrl={draft.imageDataUrl}
            imageName={draft.imageName}
            detections={activeDetections}
            isAnalyzing={isSubmitting}
            onAnalyzeImage={onAnalyzeImage}
            onImageChange={({ dataUrl, name, mimeType }) =>
              onDraftChange({
                imageDataUrl: dataUrl,
                imageName: name,
                imageMimeType: mimeType,
              })
            }
          />

          <IncidentForm
            draft={draft}
            isSubmitting={isSubmitting}
            hasStandaloneAssessment={Boolean(standaloneAssessment)}
            validationError={validationError}
            onChange={onDraftChange}
            onOpenMapPicker={() => setMapPickerOpen(true)}
            onRunAssessment={onRunAssessment}
            onSavePending={onSavePending}
          />
        </div>

        <div className="xl:col-span-6 xl:sticky xl:top-6">
          <AssessmentResultsPanel
            activeIncident={activeIncident}
            standaloneAssessment={standaloneAssessment}
            isLoading={isSubmitting}
            errorMessage={assessmentError}
            onRetryAssessment={draft.imageDataUrl ? onAnalyzeImage : undefined}
            onViewReports={() => onNavigate('reports')}
            onLaunchMultiAgent={onLaunchMultiAgent}
          />
        </div>
      </div>

      {mapPickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Pin location on Adyar River flood corridor map"
        >
          <div className="w-full max-w-4xl rounded-xl border border-[#243656] bg-[#0B1324] overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-[#1E2E4A]">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-100">
                  Select Corridor Location on Map
                </h3>
                <p className="text-xs text-slate-400">
                  Click inside the Adyar River study boundary to set incident coordinates and nearest sector.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMapPickerOpen(false)}
                className="rounded-md p-1.5 text-slate-400 hover:bg-[#16233B] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                aria-label="Close map picker"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-4">
              <CorridorMap
                incidents={incidents}
                selectedSectorId={draft.sectorId}
                selectedCoordinates={draft.coordinates}
                pickMode={true}
                onPickCoordinates={handlePickCoordinates}
                heightClassName="h-[460px]"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
