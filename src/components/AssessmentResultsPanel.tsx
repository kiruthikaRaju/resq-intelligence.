import {
  AlertOctagon,
  AlertTriangle,
  Building2,
  Car,
  CheckCircle2,
  ClipboardList,
  Download,
  FileWarning,
  Info,
  Loader2,
  Route,
  Users,
  Waves,
  Workflow,
} from 'lucide-react';
import type {
  CategoryAnalysis,
  DamageAssessmentResult,
  DamageSeverity,
  DetectionCategory,
  IncidentReport,
} from '../types/incident';
import { CATEGORY_COLOR_MAP } from './AnnotatedImageViewer';

interface AssessmentResultsPanelProps {
  activeIncident: IncidentReport | null;
  standaloneAssessment: DamageAssessmentResult | null;
  isLoading: boolean;
  errorMessage: string | null;
  onRetryAssessment?: () => void;
  onViewReports: () => void;
  onLaunchMultiAgent?: () => void;
}

const SEVERITY_STYLES: Record<
  DamageSeverity,
  { text: string; bg: string; border: string; icon: typeof AlertOctagon }
> = {
  Critical: {
    text: 'text-red-300',
    bg: 'bg-red-950/50',
    border: 'border-red-700/60',
    icon: AlertOctagon,
  },
  Severe: {
    text: 'text-amber-300',
    bg: 'bg-amber-950/50',
    border: 'border-amber-700/60',
    icon: AlertTriangle,
  },
  Moderate: {
    text: 'text-sky-300',
    bg: 'bg-sky-950/50',
    border: 'border-sky-700/60',
    icon: FileWarning,
  },
  Minor: {
    text: 'text-emerald-300',
    bg: 'bg-emerald-950/50',
    border: 'border-emerald-700/60',
    icon: CheckCircle2,
  },
  Undetermined: {
    text: 'text-slate-300',
    bg: 'bg-slate-800/60',
    border: 'border-slate-600/60',
    icon: Info,
  },
};

const CATEGORY_CONFIG: Array<{
  key: keyof DamageAssessmentResult['categories'];
  label: DetectionCategory;
  subtitle: string;
  icon: typeof Users;
}> = [
  {
    key: 'people',
    label: 'People',
    subtitle: 'Individuals & potentially stranded groups',
    icon: Users,
  },
  {
    key: 'vehicles',
    label: 'Vehicles',
    subtitle: 'Cars, buses, motorcycles & submerged transport',
    icon: Car,
  },
  {
    key: 'buildings',
    label: 'Buildings',
    subtitle: 'Structures & visible flood/structural damage',
    icon: Building2,
  },
  {
    key: 'flooding',
    label: 'Flooding',
    subtitle: 'Floodwater extent, depth cues & water-covered areas',
    icon: Waves,
  },
  {
    key: 'roads',
    label: 'Roads',
    subtitle: 'Flooded, eroded, or debris-blocked roadways',
    icon: Route,
  },
];

function CategorySectionCard({
  label,
  subtitle,
  icon: Icon,
  analysis,
  boxCount,
}: {
  label: DetectionCategory;
  subtitle: string;
  icon: typeof Users;
  analysis: CategoryAnalysis;
  boxCount: number;
}) {
  const palette = CATEGORY_COLOR_MAP[label];
  const hasUncertainty =
    analysis.confidence === 'Low' ||
    analysis.confidence === 'Uncertain' ||
    (analysis.uncertainOrOccluded &&
      analysis.uncertainOrOccluded.toLowerCase() !== 'none noted' &&
      analysis.uncertainOrOccluded.toLowerCase() !== 'none');

  return (
    <div className="rounded-lg border border-[#1E2E4A] bg-[#0B1324] p-4 space-y-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`inline-block h-2.5 w-2.5 rounded-sm shrink-0 ${palette.swatch}`}
            aria-hidden="true"
          />
          <Icon className="h-4 w-4 text-slate-300 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h4 className="font-display text-sm font-semibold text-slate-100">
              {label}
            </h4>
            <p className="text-[11px] text-slate-400">{subtitle}</p>
          </div>
        </div>

        <div className="text-right font-mono text-xs tabular-nums shrink-0">
          <span className="text-slate-100 font-medium">
            Count: {analysis.approximateCount}
          </span>
          <span className="block text-[11px] text-slate-400">
            Confidence: {analysis.confidence}
            {boxCount > 0 ? ` · ${boxCount} box${boxCount === 1 ? '' : 'es'}` : ''}
          </span>
        </div>
      </div>

      <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
        {analysis.observations}
      </p>

      {hasUncertainty && (
        <div className="rounded-md border border-amber-800/40 bg-amber-950/25 px-3 py-2 text-xs text-amber-200/90">
          <span className="font-medium">Uncertain / Partially Hidden:</span>{' '}
          {analysis.uncertainOrOccluded}
        </div>
      )}
    </div>
  );
}

export function AssessmentResultsPanel({
  activeIncident,
  standaloneAssessment,
  isLoading,
  errorMessage,
  onRetryAssessment,
  onViewReports,
  onLaunchMultiAgent,
}: AssessmentResultsPanelProps) {
  const assessment = activeIncident?.assessment ?? standaloneAssessment ?? null;

  const handleDownloadJson = () => {
    if (!assessment) return;
    const exportPayload = activeIncident
      ? {
          ...activeIncident,
          imageDataUrl: activeIncident.imageDataUrl ? '[embedded-image-omitted]' : null,
        }
      : assessment;
    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = activeIncident
      ? `${activeIncident.id.toLowerCase()}-assessment.json`
      : 'flood-image-analysis.json';
    link.click();
    URL.revokeObjectURL(url);
  };

  if (isLoading) {
    return (
      <section
        className="rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] p-6 space-y-5"
        aria-live="polite"
      >
        <div className="flex items-center gap-3 border-b border-[#1E2E4A] pb-4">
          <Loader2 className="h-5 w-5 text-blue-400 animate-spin shrink-0" aria-hidden="true" />
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              AI Flood Image Analysis in Progress
            </h2>
            <p className="text-xs text-blue-300 mt-0.5">
              Detecting People, Vehicles, Buildings, Flooding, and Roads via server-side Gemini vision...
            </p>
          </div>
        </div>
        <div className="space-y-3 animate-pulse">
          <div className="h-16 rounded-lg bg-[#16233B]" />
          <div className="h-24 rounded-lg bg-[#16233B]" />
          <div className="h-24 rounded-lg bg-[#16233B]" />
          <div className="h-24 rounded-lg bg-[#16233B]" />
        </div>
      </section>
    );
  }

  if (errorMessage) {
    return (
      <section className="rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] p-6 space-y-4">
        <h2 className="font-display text-base font-semibold text-slate-100">
          AI Flood Image Analysis
        </h2>
        <div className="rounded-lg border border-red-800/60 bg-red-950/40 p-4 space-y-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-red-200">
                Image analysis could not be completed
              </p>
              <p className="text-xs text-red-300/90 leading-relaxed">{errorMessage}</p>
            </div>
          </div>
          {onRetryAssessment && (
            <button
              type="button"
              onClick={onRetryAssessment}
              className="rounded-md border border-red-700/60 bg-red-900/40 hover:bg-red-900/70 px-3 py-1.5 text-xs font-medium text-red-100 transition-colors"
            >
              Retry Analysis
            </button>
          )}
        </div>
      </section>
    );
  }

  if (!assessment && !activeIncident) {
    return (
      <section className="rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] p-6 space-y-6">
        <div className="border-b border-[#1E2E4A] pb-4">
          <h2 className="font-display text-base font-semibold text-slate-100">
            AI Flood Image Analysis Results
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Structured 5-category detection and visual bounding-box output.
          </p>
        </div>

        <div className="rounded-lg border border-dashed border-[#243656] bg-[#0B1324] p-6 text-center space-y-2.5">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg bg-[#16233B] border border-[#243656] text-slate-300">
            <ClipboardList className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="text-sm font-medium text-slate-200">
            Upload an Image and Click Analyze Image
          </p>
          <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
            Gemini vision analyzes the submitted photograph server-side and returns counts, confidence, uncertainty notes, and bounding-box annotations.
          </p>
        </div>

        <div className="space-y-3">
          <p className="text-xs font-medium text-slate-300">
            Detection Categories Evaluated
          </p>
          <dl className="divide-y divide-[#1E2E4A] border-t border-b border-[#1E2E4A] text-xs">
            {CATEGORY_CONFIG.map((cat) => (
              <div key={cat.key} className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-200 font-medium">{cat.label}</dt>
                <dd className="text-slate-400 text-right">{cat.subtitle}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    );
  }

  if (activeIncident && !assessment) {
    return (
      <section className="rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-[#1E2E4A] pb-4">
          <div>
            <p className="font-mono text-xs text-slate-400">{activeIncident.id}</p>
            <h2 className="font-display text-base font-semibold text-slate-100 mt-0.5">
              Incident Saved — Awaiting AI Analysis
            </h2>
          </div>
          <button
            type="button"
            onClick={onViewReports}
            className="rounded-md border border-[#243656] bg-[#16233B] hover:bg-[#1E2E4A] px-3 py-1.5 text-xs font-medium text-slate-200 whitespace-nowrap"
          >
            View in Reports
          </button>
        </div>

        <div className="space-y-2 text-sm text-slate-300">
          <p>
            <span className="text-slate-400">Sector:</span> {activeIncident.sectorName}
          </p>
          <p>
            <span className="text-slate-400">Location:</span> {activeIncident.locationDetail}
          </p>
          <p className="font-mono text-xs text-slate-400">
            Observed: {activeIncident.incidentDate} {activeIncident.incidentTime} IST
          </p>
          <p className="text-xs text-slate-300 pt-2 leading-relaxed">
            {activeIncident.description}
          </p>
        </div>
      </section>
    );
  }

  if (!assessment) return null;

  const severityMeta = SEVERITY_STYLES[assessment.severityLevel];
  const SeverityIcon = severityMeta.icon;

  return (
    <section className="rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1E2E4A] pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="font-mono text-slate-200">
              {activeIncident ? activeIncident.id : 'Image Analysis'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {activeIncident
                ? activeIncident.sectorName
                : `${assessment.detections.length} visual bounding box${
                    assessment.detections.length === 1 ? '' : 'es'
                  }`}
            </span>
          </div>
          <h2 className="font-display text-base font-semibold text-slate-100 mt-1">
            AI Flood Damage &amp; Object Assessment
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onLaunchMultiAgent && (
            <button
              type="button"
              onClick={onLaunchMultiAgent}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 hover:bg-blue-500 px-3 py-1.5 text-xs font-medium text-white transition-colors whitespace-nowrap"
            >
              <Workflow className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Multi-Agent Response</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#243656] bg-[#16233B] hover:bg-[#1E2E4A] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export JSON</span>
          </button>
          {activeIncident && (
            <button
              type="button"
              onClick={onViewReports}
              className="rounded-md bg-blue-600/20 border border-blue-500/40 hover:bg-blue-600/30 px-3 py-1.5 text-xs font-medium text-blue-200 transition-colors whitespace-nowrap"
            >
              Open Reports
            </button>
          )}
        </div>
      </div>

      {!activeIncident && (
        <div className="rounded-lg border border-blue-800/50 bg-blue-950/25 px-4 py-2.5 text-xs text-blue-200">
          Image analysis complete. To archive this assessment in Reports and pin it on the Adyar corridor map, complete Incident Details on the left and click Save Incident Log.
        </div>
      )}

      <div
        className={`rounded-lg border ${severityMeta.border} ${severityMeta.bg} p-4 flex items-center justify-between gap-4`}
      >
        <div className="flex items-center gap-3">
          <SeverityIcon className={`h-5 w-5 shrink-0 ${severityMeta.text}`} aria-hidden="true" />
          <div>
            <p className="text-xs text-slate-400">Overall Flood Impact</p>
            <p className={`font-display text-lg font-bold ${severityMeta.text}`}>
              {assessment.severityLevel}
            </p>
          </div>
        </div>
        <div className="text-right text-xs text-slate-400 font-mono tabular-nums">
          {activeIncident ? (
            <>
              <p>{activeIncident.incidentDate}</p>
              <p>{activeIncident.incidentTime} IST</p>
            </>
          ) : (
            <p>{new Date(assessment.analyzedAt).toLocaleTimeString()}</p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-lg border border-[#1E2E4A] bg-[#0B1324] p-3.5">
          <p className="text-xs text-slate-400">Estimated Inundation Depth</p>
          <p className="text-sm font-medium text-slate-100 mt-1">
            {assessment.inundationDepthEstimate}
          </p>
        </div>
        <div className="rounded-lg border border-[#1E2E4A] bg-[#0B1324] p-3.5">
          <p className="text-xs text-slate-400">Access &amp; Passability</p>
          <p className="text-sm font-medium text-slate-100 mt-1">
            {assessment.accessStatus}
          </p>
        </div>
      </div>

      <div className="space-y-1.5">
        <h3 className="text-xs font-medium text-slate-300">Scene Summary</h3>
        <p className="text-sm text-slate-200 leading-relaxed bg-[#0B1324] border border-[#1E2E4A] rounded-lg p-3.5">
          {assessment.visualObservations}
        </p>
      </div>

      {/* 5 Separate Category Sections: People, Vehicles, Buildings, Flooding, Roads */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-slate-100">
            Category Detections &amp; Observations
          </h3>
          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
            {assessment.detections.length} bounding box
            {assessment.detections.length === 1 ? '' : 'es'} annotated
          </span>
        </div>

        <div className="space-y-3">
          {CATEGORY_CONFIG.map((cfg) => {
            const boxCount = assessment.detections.filter(
              (d) => d.category === cfg.label
            ).length;
            return (
              <CategorySectionCard
                key={cfg.key}
                label={cfg.label}
                subtitle={cfg.subtitle}
                icon={cfg.icon}
                analysis={assessment.categories[cfg.key]}
                boxCount={boxCount}
              />
            );
          })}
        </div>
      </div>

      <div className="space-y-2">
        <h3 className="text-xs font-medium text-slate-300">Recommended Response Actions</h3>
        {assessment.recommendedResponse.length > 0 ? (
          <ul className="space-y-2">
            {assessment.recommendedResponse.map((step, idx) => (
              <li
                key={`${step}-${idx}`}
                className="flex items-start gap-2.5 rounded-lg border border-[#1E2E4A] bg-[#0B1324] px-3.5 py-2.5 text-xs sm:text-sm text-slate-200"
              >
                <span className="font-mono text-xs text-blue-400 mt-0.5 tabular-nums">
                  {String(idx + 1).padStart(2, '0')}.
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-slate-400">No response actions specified.</p>
        )}
      </div>

      <div className="border-t border-[#1E2E4A] pt-3.5 text-xs text-slate-400 space-y-1">
        <p className="text-slate-300">Visibility &amp; Uncertainty Note</p>
        <p className="leading-relaxed">{assessment.confidenceNote}</p>
        <p className="font-mono text-[11px] text-slate-500 pt-1">
          Analyzed {new Date(assessment.analyzedAt).toLocaleString()} · Model: {assessment.model}
        </p>
      </div>
    </section>
  );
}
