import { MapPin, Save, Sparkles, X } from 'lucide-react';
import { CORRIDOR_SECTORS } from '../data/adyarCorridor';
import type { IncidentDraft } from '../types/incident';

interface IncidentFormProps {
  draft: IncidentDraft;
  isSubmitting: boolean;
  hasStandaloneAssessment?: boolean;
  validationError: string | null;
  onChange: (updated: Partial<IncidentDraft>) => void;
  onOpenMapPicker: () => void;
  onRunAssessment: () => void;
  onSavePending: () => void;
}

export function IncidentForm({
  draft,
  isSubmitting,
  hasStandaloneAssessment = false,
  validationError,
  onChange,
  onOpenMapPicker,
  onRunAssessment,
  onSavePending,
}: IncidentFormProps) {
  const selectedSector = CORRIDOR_SECTORS.find((s) => s.id === draft.sectorId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (draft.imageDataUrl) {
      onRunAssessment();
    } else {
      onSavePending();
    }
  };

  return (
    <section className="rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] p-5">
      <div className="mb-4">
        <h2 className="font-display text-base font-semibold text-slate-100">
          Incident Details
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Specify location within the Adyar River flood corridor, observation date, and field notes.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="sector-select"
            className="block text-xs font-medium text-slate-300 mb-1.5"
          >
            Adyar Corridor Sector
          </label>
          <select
            id="sector-select"
            value={draft.sectorId}
            onChange={(e) => onChange({ sectorId: e.target.value })}
            className="w-full rounded-lg border border-[#243656] bg-[#0B1324] px-3 py-2.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          >
            {CORRIDOR_SECTORS.map((sector) => (
              <option key={sector.id} value={sector.id}>
                {sector.name} ({sector.corridorSegment})
              </option>
            ))}
          </select>
          {selectedSector && (
            <p className="text-xs text-slate-400 mt-1.5">
              {selectedSector.reach} · {selectedSector.landmarkNotes}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="location-detail"
            className="block text-xs font-medium text-slate-300 mb-1.5"
          >
            Street, Bridge, or Landmark Location
          </label>
          <input
            id="location-detail"
            type="text"
            value={draft.locationDetail}
            onChange={(e) => onChange({ locationDetail: e.target.value })}
            placeholder="e.g., Maraimalai Adigalar Bridge north approach, Saidapet"
            className="w-full rounded-lg border border-[#243656] bg-[#0B1324] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            required
          />
        </div>

        <div className="rounded-lg border border-[#1E2E4A] bg-[#0B1324] p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-300">
              Corridor Map Coordinates (Optional Manual Pin)
            </p>
            <p className="font-mono text-xs text-slate-400 mt-0.5 tabular-nums">
              {draft.coordinates
                ? `${draft.coordinates.lat.toFixed(5)}°N, ${draft.coordinates.lng.toFixed(5)}°E`
                : 'Not pinned — defaults to selected sector reference'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {draft.coordinates && (
              <button
                type="button"
                onClick={() => onChange({ coordinates: null })}
                className="inline-flex items-center gap-1 rounded-md border border-[#1E2E4A] bg-[#0F1A2E] hover:bg-[#16233B] px-2.5 py-1.5 text-xs text-slate-300 transition-colors whitespace-nowrap"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenMapPicker}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#243656] bg-[#16233B] hover:bg-[#1E2E4A] px-3 py-1.5 text-xs font-medium text-blue-300 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Pick on Corridor Map</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="incident-date"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Observation Date
            </label>
            <input
              id="incident-date"
              type="date"
              value={draft.incidentDate}
              onChange={(e) => onChange({ incidentDate: e.target.value })}
              className="w-full rounded-lg border border-[#243656] bg-[#0B1324] px-3 py-2.5 text-sm font-mono text-slate-100 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              required
            />
          </div>
          <div>
            <label
              htmlFor="incident-time"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Observation Time (IST)
            </label>
            <input
              id="incident-time"
              type="time"
              value={draft.incidentTime}
              onChange={(e) => onChange({ incidentTime: e.target.value })}
              className="w-full rounded-lg border border-[#243656] bg-[#0B1324] px-3 py-2.5 text-sm font-mono text-slate-100 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="incident-description"
            className="block text-xs font-medium text-slate-300 mb-1.5"
          >
            Incident Description &amp; Field Conditions
          </label>
          <textarea
            id="incident-description"
            rows={4}
            value={draft.description}
            onChange={(e) => onChange({ description: e.target.value })}
            placeholder="Describe water extent, road/bridge accessibility, affected structures, or immediate hazards observed..."
            className="w-full rounded-lg border border-[#243656] bg-[#0B1324] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 resize-y"
            required
          />
        </div>

        {validationError && (
          <p className="text-xs text-red-300 bg-red-950/40 border border-red-800/50 rounded-md px-3 py-2">
            {validationError}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            disabled={isSubmitting || !draft.imageDataUrl}
            onClick={onRunAssessment}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:bg-blue-900/40 disabled:text-slate-400 disabled:cursor-not-allowed px-4 py-2.5 text-sm font-medium text-white transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {isSubmitting
                ? 'Analyzing Photograph...'
                : hasStandaloneAssessment
                  ? 'Re-Analyze & Log Incident'
                  : 'Analyze & Log Incident'}
            </span>
          </button>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={onSavePending}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#243656] bg-[#16233B] hover:bg-[#1E2E4A] disabled:opacity-50 px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Save className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {hasStandaloneAssessment ? 'Save Incident Log (with AI)' : 'Save Without AI'}
            </span>
          </button>
        </div>

        {!draft.imageDataUrl && (
          <p className="text-xs text-slate-400">
            Upload a flood photograph above to enable AI image analysis, or save the incident record for later review.
          </p>
        )}
      </form>
    </section>
  );
}
