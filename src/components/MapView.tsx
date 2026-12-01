import { useState } from 'react';
import { Crosshair, FilePlus2 } from 'lucide-react';
import { CORRIDOR_SECTORS } from '../data/adyarCorridor';
import type { CorridorSector, IncidentReport } from '../types/incident';
import { CorridorMap } from './CorridorMap';

interface MapViewProps {
  incidents: IncidentReport[];
  onLogAtCoordinates: (
    coords: { lat: number; lng: number },
    sector: CorridorSector
  ) => void;
  onLogAtSector: (sector: CorridorSector) => void;
  onInspectIncident: (incident: IncidentReport) => void;
}

export function MapView({
  incidents,
  onLogAtCoordinates,
  onLogAtSector,
  onInspectIncident,
}: MapViewProps) {
  const [selectedSector, setSelectedSector] = useState<CorridorSector>(CORRIDOR_SECTORS[5]);
  const [pickMode, setPickMode] = useState(false);
  const [pickedPoint, setPickedPoint] = useState<{
    coords: { lat: number; lng: number };
    nearestSector: CorridorSector;
  } | null>(null);

  const handlePickCoordinates = (
    coords: { lat: number; lng: number },
    nearestSector: CorridorSector
  ) => {
    setPickedPoint({ coords, nearestSector });
    setSelectedSector(nearestSector);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] px-4 py-3">
            <div className="text-xs text-slate-300">
              <span className="font-medium text-slate-100">Study Area Restriction:</span>{' '}
              Pan and zoom are locked to the Adyar River flood corridor (Chennai, Tamil Nadu).
            </div>
            <button
              type="button"
              onClick={() => setPickMode((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                pickMode
                  ? 'bg-amber-500/20 border border-amber-400/60 text-amber-200'
                  : 'border border-[#243656] bg-[#16233B] hover:bg-[#1E2E4A] text-slate-200'
              }`}
            >
              <Crosshair className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{pickMode ? 'Cancel Pin Mode' : 'Pin Incident on Map'}</span>
            </button>
          </div>

          <CorridorMap
            incidents={incidents}
            selectedSectorId={selectedSector.id}
            selectedCoordinates={pickedPoint?.coords ?? null}
            pickMode={pickMode}
            onSelectSector={(sector) => setSelectedSector(sector)}
            onPickCoordinates={handlePickCoordinates}
            onSelectIncident={onInspectIncident}
            heightClassName="h-[560px]"
          />
        </div>

        <aside className="xl:col-span-4 space-y-4">
          {pickedPoint && (
            <div className="rounded-xl border border-amber-500/40 bg-[#0F1A2E] p-4 space-y-3">
              <div>
                <p className="text-xs font-medium text-amber-300">
                  Manual Corridor Pin Selected
                </p>
                <p className="font-mono text-xs text-slate-200 mt-1 tabular-nums">
                  {pickedPoint.coords.lat.toFixed(5)}°N, {pickedPoint.coords.lng.toFixed(5)}°E
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  Nearest Sector: {pickedPoint.nearestSector.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onLogAtCoordinates(pickedPoint.coords, pickedPoint.nearestSector)
                }
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-500 px-3.5 py-2 text-xs font-medium text-white transition-colors"
              >
                <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Log Incident at Pinned Point</span>
              </button>
            </div>
          )}

          <div className="rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] overflow-hidden">
            <div className="px-4 py-3.5 border-b border-[#1E2E4A] bg-[#0B1324]">
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Selected Corridor Sector
              </h2>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <p className="text-sm font-semibold text-slate-100">
                  {selectedSector.name}
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  {selectedSector.reach} · {selectedSector.corridorSegment}
                </p>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {selectedSector.landmarkNotes}
              </p>
              <p className="font-mono text-xs text-slate-400 tabular-nums">
                {selectedSector.coordinates.lat.toFixed(4)}°N,{' '}
                {selectedSector.coordinates.lng.toFixed(4)}°E
              </p>
              <button
                type="button"
                onClick={() => onLogAtSector(selectedSector)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[#243656] bg-[#16233B] hover:bg-blue-600 hover:border-blue-500 px-3.5 py-2 text-xs font-medium text-slate-200 hover:text-white transition-colors"
              >
                <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Log Incident in This Sector</span>
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#1E2E4A] bg-[#0B1324]">
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Corridor Checkpoints
              </h3>
            </div>
            <div className="divide-y divide-[#1E2E4A] max-h-[260px] overflow-y-auto">
              {CORRIDOR_SECTORS.map((sector) => {
                const isSelected = sector.id === selectedSector.id;
                return (
                  <button
                    key={sector.id}
                    type="button"
                    onClick={() => setSelectedSector(sector)}
                    className={`w-full text-left px-4 py-2.5 text-xs transition-colors flex items-center justify-between gap-2 ${
                      isSelected
                        ? 'bg-blue-600/15 text-blue-200'
                        : 'text-slate-300 hover:bg-[#16233B]'
                    }`}
                  >
                    <span className="truncate font-medium">{sector.name}</span>
                    <span className="font-mono text-[11px] text-slate-400 shrink-0 tabular-nums">
                      {sector.corridorSegment}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
