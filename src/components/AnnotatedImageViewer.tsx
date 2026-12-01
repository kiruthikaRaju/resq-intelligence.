import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import type { DetectionBoundingBox, DetectionCategory } from '../types/incident';

interface AnnotatedImageViewerProps {
  imageDataUrl: string;
  imageName: string | null;
  detections?: DetectionBoundingBox[];
  activeCategoryFilter?: 'All' | DetectionCategory;
  onCategoryFilterChange?: (category: 'All' | DetectionCategory) => void;
  compact?: boolean;
}

export const CATEGORY_COLOR_MAP: Record<
  DetectionCategory,
  { border: string; bg: string; labelBg: string; text: string; swatch: string }
> = {
  People: {
    border: '#fb7185',
    bg: 'rgba(251, 113, 133, 0.12)',
    labelBg: '#be123c',
    text: '#ffe4e6',
    swatch: 'bg-rose-400',
  },
  Vehicles: {
    border: '#fbbf24',
    bg: 'rgba(251, 191, 36, 0.12)',
    labelBg: '#b45309',
    text: '#fef3c7',
    swatch: 'bg-amber-400',
  },
  Buildings: {
    border: '#a78bfa',
    bg: 'rgba(167, 139, 250, 0.12)',
    labelBg: '#6d28d9',
    text: '#ede9fe',
    swatch: 'bg-violet-400',
  },
  Flooding: {
    border: '#38bdf8',
    bg: 'rgba(56, 189, 248, 0.12)',
    labelBg: '#0369a1',
    text: '#e0f2fe',
    swatch: 'bg-sky-400',
  },
  Roads: {
    border: '#34d399',
    bg: 'rgba(52, 211, 153, 0.12)',
    labelBg: '#047857',
    text: '#d1fae5',
    swatch: 'bg-emerald-400',
  },
};

const ALL_CATEGORIES: Array<'All' | DetectionCategory> = [
  'All',
  'People',
  'Vehicles',
  'Buildings',
  'Flooding',
  'Roads',
];

export function AnnotatedImageViewer({
  imageDataUrl,
  imageName,
  detections = [],
  activeCategoryFilter,
  onCategoryFilterChange,
  compact = false,
}: AnnotatedImageViewerProps) {
  const [showBoxes, setShowBoxes] = useState(true);
  const [internalFilter, setInternalFilter] = useState<'All' | DetectionCategory>('All');
  const [selectedDetectionId, setSelectedDetectionId] = useState<string | null>(null);

  const categoryFilter = activeCategoryFilter ?? internalFilter;
  const setCategoryFilter = onCategoryFilterChange ?? setInternalFilter;

  const visibleDetections =
    categoryFilter === 'All'
      ? detections
      : detections.filter((d) => d.category === categoryFilter);

  const activeDetection =
    visibleDetections.find((d) => d.id === selectedDetectionId) ?? null;

  return (
    <div className="space-y-3">
      {detections.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            {ALL_CATEGORIES.map((cat) => {
              const count =
                cat === 'All'
                  ? detections.length
                  : detections.filter((d) => d.category === cat).length;
              const isSelected = categoryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    isSelected
                      ? 'bg-blue-600 text-white'
                      : 'bg-[#0B1324] border border-[#1E2E4A] text-slate-300 hover:text-white hover:bg-[#16233B]'
                  }`}
                >
                  {cat} <span className="font-mono text-[11px] opacity-80">({count})</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowBoxes((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#1E2E4A] bg-[#0B1324] hover:bg-[#16233B] px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
          >
            {showBoxes ? (
              <>
                <EyeOff className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>Hide Boxes</span>
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>Show Boxes</span>
              </>
            )}
          </button>
        </div>
      )}

      <div className="rounded-lg border border-[#1E2E4A] bg-[#070D19] p-2 flex items-center justify-center overflow-hidden">
        <div className="relative inline-block max-w-full">
          <img
            src={imageDataUrl}
            alt={imageName ? `Flood incident photograph: ${imageName}` : 'Flood incident photograph'}
            className={`block w-auto max-w-full h-auto rounded ${
              compact ? 'max-h-[260px]' : 'max-h-[400px]'
            }`}
            referrerPolicy="no-referrer"
          />

          {showBoxes && visibleDetections.length > 0 && (
            <div className="absolute inset-0">
              {visibleDetections.map((det) => {
                const [ymin, xmin, ymax, xmax] = det.box2d;
                const colors = CATEGORY_COLOR_MAP[det.category];
                const isFocused = selectedDetectionId === det.id;

                return (
                  <button
                    key={det.id}
                    type="button"
                    onClick={() =>
                      setSelectedDetectionId((prev) => (prev === det.id ? null : det.id))
                    }
                    title={`${det.category}: ${det.label} (${det.confidence})`}
                    style={{
                      top: `${ymin / 10}%`,
                      left: `${xmin / 10}%`,
                      height: `${(ymax - ymin) / 10}%`,
                      width: `${(xmax - xmin) / 10}%`,
                      borderColor: colors.border,
                      backgroundColor: isFocused
                        ? colors.bg.replace('0.12', '0.24')
                        : colors.bg,
                      borderStyle: det.uncertain ? 'dashed' : 'solid',
                    }}
                    className={`absolute border-2 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                      isFocused ? 'z-20 ring-1 ring-white' : 'z-10 hover:z-20'
                    }`}
                  >
                    <span
                      style={{
                        backgroundColor: colors.labelBg,
                        color: colors.text,
                      }}
                      className="absolute -top-5 left-0 px-1.5 py-0.5 text-[10px] font-medium leading-none rounded-t whitespace-nowrap max-w-[190px] truncate pointer-events-none"
                    >
                      {det.label}
                      {det.uncertain ? ' (uncertain)' : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {activeDetection && (
        <div className="rounded-lg border border-[#1E2E4A] bg-[#0B1324] px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`inline-block h-2.5 w-2.5 rounded-sm shrink-0 ${
                CATEGORY_COLOR_MAP[activeDetection.category].swatch
              }`}
              aria-hidden="true"
            />
            <span className="font-medium text-slate-100 truncate">
              {activeDetection.category}: {activeDetection.label}
            </span>
          </div>
          <div className="font-mono text-[11px] text-slate-400 shrink-0 tabular-nums">
            Confidence: {activeDetection.confidence}
            {activeDetection.uncertain ? ' · Uncertain/Occluded' : ''}
          </div>
        </div>
      )}
    </div>
  );
}
