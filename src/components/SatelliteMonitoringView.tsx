import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileUp,
  Info,
  Layers,
  Loader2,
  Radar,
  RefreshCw,
} from 'lucide-react';
import { CORRIDOR_BOUNDS } from '../data/adyarCorridor';
import type {
  GeospatialLayersResponse,
  ImpactLayerId,
  ImpactLayerInfo,
  SatelliteAnalysisResponse,
} from '../types/geospatial';
import type { IncidentReport } from '../types/incident';
import { CorridorMap, type MapOverlayGeoJsonLayer } from './CorridorMap';

interface SatelliteMonitoringViewProps {
  incidents: IncidentReport[];
  satelliteData: SatelliteAnalysisResponse | null;
  onSatelliteDataChange: (data: SatelliteAnalysisResponse | null) => void;
  onInspectIncident: (incident: IncidentReport) => void;
}

const LAYER_COLORS: Record<ImpactLayerId, string> = {
  floodExtent: '#38BDF8',
  affectedRoads: '#F59E0B',
  buildingsInfra: '#A78BFA',
  populationExposure: '#FB7185',
  emergencyFacilities: '#34D399',
};

const LAYER_ORDER: ImpactLayerId[] = [
  'floodExtent',
  'affectedRoads',
  'buildingsInfra',
  'populationExposure',
  'emergencyFacilities',
];

function extractFirstCoord(coords: unknown): [number, number] | null {
  if (!Array.isArray(coords) || coords.length === 0) return null;
  if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
    return [coords[0], coords[1]];
  }
  return extractFirstCoord(coords[0]);
}

function geoJsonOverlapsAdyarCorridor(fc: GeoJSON.FeatureCollection): boolean {
  if (!Array.isArray(fc.features) || fc.features.length === 0) return false;
  for (const feat of fc.features) {
    if (!feat.geometry || !('coordinates' in feat.geometry)) continue;
    const sample = extractFirstCoord(feat.geometry.coordinates);
    if (!sample) continue;
    const [lng, lat] = sample;
    // Allow generous proximity check around Chennai Adyar bounds
    if (
      lat >= CORRIDOR_BOUNDS.south - 0.05 &&
      lat <= CORRIDOR_BOUNDS.north + 0.05 &&
      lng >= CORRIDOR_BOUNDS.west - 0.05 &&
      lng <= CORRIDOR_BOUNDS.east + 0.05
    ) {
      return true;
    }
  }
  return false;
}

export function SatelliteMonitoringView({
  incidents,
  satelliteData,
  onSatelliteDataChange,
  onInspectIncident,
}: SatelliteMonitoringViewProps) {
  // Default to Chennai Oct–Dec 2024 NE Monsoon Sentinel-1 archive window
  const [beforeStart, setBeforeStart] = useState('2024-10-01');
  const [beforeEnd, setBeforeEnd] = useState('2024-10-31');
  const [afterStart, setAfterStart] = useState('2024-11-20');
  const [afterEnd, setAfterEnd] = useState('2024-12-20');

  const [isQueryingSatellite, setIsQueryingSatellite] = useState(false);
  const [satelliteError, setSatelliteError] = useState<string | null>(null);

  const [isLoadingLayers, setIsLoadingLayers] = useState(false);
  const [layersError, setLayersError] = useState<string | null>(null);
  const [layersMap, setLayersMap] = useState<Record<ImpactLayerId, ImpactLayerInfo> | null>(
    null
  );
  const [uploadedGeoJsonLayers, setUploadedGeoJsonLayers] = useState<
    Partial<Record<ImpactLayerId, ImpactLayerInfo>>
  >({});
  const [uploadLayerError, setUploadLayerError] = useState<string | null>(null);

  const [enabledLayers, setEnabledLayers] = useState<Record<ImpactLayerId, boolean>>({
    floodExtent: true,
    affectedRoads: true,
    buildingsInfra: false,
    populationExposure: false,
    emergencyFacilities: true,
  });

  const [showSceneFootprints, setShowSceneFootprints] = useState(false);
  const [showUploadedEvidence, setShowUploadedEvidence] = useState(true);
  const [showGeoFeatures, setShowGeoFeatures] = useState(true);

  const uploadTargetLayerRef = useRef<ImpactLayerId | null>(null);
  const geoJsonInputRef = useRef<HTMLInputElement | null>(null);

  // Only incidents with explicit user-supplied or verified location inside Adyar corridor
  const verifiedLocationIncidents = useMemo(
    () =>
      incidents.filter(
        (item) => Boolean(item.coordinates) || Boolean(item.sectorId && item.locationDetail)
      ),
    [incidents]
  );

  const loadImpactLayers = useCallback(async () => {
    setIsLoadingLayers(true);
    setLayersError(null);
    try {
      const response = await fetch('/api/geospatial/layers');
      const payload = (await response.json()) as GeospatialLayersResponse & {
        error?: string;
      };
      if (!response.ok || !payload.layers) {
        setLayersError(payload.error || 'Failed to load geospatial impact layers.');
        return;
      }
      setLayersMap(payload.layers);
    } catch (err: unknown) {
      setLayersError(
        err instanceof Error
          ? err.message
          : 'Network error retrieving geospatial impact layers.'
      );
    } finally {
      setIsLoadingLayers(false);
    }
  }, []);

  useEffect(() => {
    void loadImpactLayers();
  }, [loadImpactLayers]);

  const handleRunSatelliteQuery = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSatelliteError(null);
    setIsQueryingSatellite(true);

    try {
      const response = await fetch('/api/satellite/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          beforeStart,
          beforeEnd,
          afterStart,
          afterEnd,
        }),
      });
      const payload = (await response.json()) as SatelliteAnalysisResponse & {
        error?: string;
      };
      if (!response.ok) {
        setSatelliteError(payload.error || 'Satellite query failed.');
        return;
      }
      onSatelliteDataChange(payload);
    } catch (err: unknown) {
      setSatelliteError(
        err instanceof Error
          ? err.message
          : 'Network error querying Sentinel-1 satellite service.'
      );
    } finally {
      setIsQueryingSatellite(false);
    }
  };

  const handleApplyHistoricalPreset = () => {
    setBeforeStart('2024-10-01');
    setBeforeEnd('2024-10-31');
    setAfterStart('2024-11-20');
    setAfterEnd('2024-12-20');
  };

  const handleApplyRecentPreset = () => {
    const now = new Date();
    const afterEndStr = now.toISOString().slice(0, 10);
    const afterStartDate = new Date(now.getTime() - 12 * 86400000);
    const beforeEndDate = new Date(now.getTime() - 15 * 86400000);
    const beforeStartDate = new Date(now.getTime() - 40 * 86400000);
    setBeforeStart(beforeStartDate.toISOString().slice(0, 10));
    setBeforeEnd(beforeEndDate.toISOString().slice(0, 10));
    setAfterStart(afterStartDate.toISOString().slice(0, 10));
    setAfterEnd(afterEndStr);
  };

  const triggerGeoJsonUpload = (layerId: ImpactLayerId) => {
    setUploadLayerError(null);
    uploadTargetLayerRef.current = layerId;
    geoJsonInputRef.current?.click();
  };

  const handleGeoJsonFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = uploadTargetLayerRef.current;
    e.target.value = '';
    if (!file || !targetId) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as GeoJSON.FeatureCollection;
        if (parsed.type !== 'FeatureCollection' || !Array.isArray(parsed.features)) {
          setUploadLayerError('Uploaded file must be a valid GeoJSON FeatureCollection.');
          return;
        }
        if (!geoJsonOverlapsAdyarCorridor(parsed)) {
          setUploadLayerError(
            'GeoJSON features appear outside the Adyar River corridor study area (12.968°N–13.052°N, 80.065°E–80.295°E).'
          );
          return;
        }
        const baseMeta = layersMap?.[targetId];
        setUploadedGeoJsonLayers((prev) => ({
          ...prev,
          [targetId]: {
            id: targetId,
            label: baseMeta?.label ?? targetId,
            description: baseMeta?.description ?? 'Uploaded GeoJSON layer',
            available: true,
            sourceName: `Uploaded GeoJSON (${file.name})`,
            provenance: 'Uploaded Evidence',
            statusMessage: `${parsed.features.length} features loaded from local GeoJSON file.`,
            featureCount: parsed.features.length,
            geojson: parsed,
          },
        }));
        setEnabledLayers((prev) => ({ ...prev, [targetId]: true }));
        setUploadLayerError(null);
      } catch {
        setUploadLayerError('Could not parse the selected file as valid GeoJSON.');
      }
    };
    reader.readAsText(file);
  };

  const mergedLayers = useMemo(() => {
    if (!layersMap) return null;
    const out: Record<ImpactLayerId, ImpactLayerInfo> = { ...layersMap };

    // Reflect active GEE flood extent if computed
    if (satelliteData?.earthEngine.status === 'completed') {
      out.floodExtent = {
        ...out.floodExtent,
        available: true,
        provenance: satelliteData.afterScenes.some((s) => s.provenance === 'Live Data')
          ? 'Live Data'
          : 'Historical Data',
        statusMessage: satelliteData.earthEngine.message,
      };
    }

    for (const id of LAYER_ORDER) {
      const uploaded = uploadedGeoJsonLayers[id];
      if (uploaded) {
        out[id] = uploaded;
      }
    }
    return out;
  }, [layersMap, uploadedGeoJsonLayers, satelliteData]);

  const activeOverlayGeoJsonLayers = useMemo<MapOverlayGeoJsonLayer[]>(() => {
    if (!mergedLayers) return [];
    const list: MapOverlayGeoJsonLayer[] = [];
    for (const id of LAYER_ORDER) {
      const info = mergedLayers[id];
      if (enabledLayers[id] && info.available && info.geojson) {
        list.push({
          id,
          label: info.label,
          color: LAYER_COLORS[id],
          geojson: info.geojson,
        });
      }
    }
    return list;
  }, [mergedLayers, enabledLayers]);

  const sentinelFootprints = useMemo(() => {
    if (!showSceneFootprints || !satelliteData) return [];
    return [...satelliteData.beforeScenes.slice(0, 1), ...satelliteData.afterScenes.slice(0, 1)];
  }, [showSceneFootprints, satelliteData]);

  const allScenes = useMemo(() => {
    if (!satelliteData) return [];
    return [
      ...satelliteData.afterScenes.map((s) => ({ ...s, windowLabel: 'After-Flood' })),
      ...satelliteData.beforeScenes.map((s) => ({ ...s, windowLabel: 'Before-Flood' })),
    ];
  }, [satelliteData]);

  return (
    <div className="space-y-6">
      <input
        ref={geoJsonInputRef}
        type="file"
        accept=".geojson,.json,application/geo+json,application/json"
        onChange={handleGeoJsonFileChange}
        className="sr-only"
        aria-label="Upload GeoJSON layer for Adyar River corridor"
      />

      {/* Top Controls: Sentinel-1 SAR Before/After Date Selection & Query */}
      <section className="rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Sentinel-1 SAR Flood Monitoring Workflow
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Select before-flood and after-flood observation windows restricted to the Adyar River study area.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleApplyHistoricalPreset}
              className="rounded-md border border-[#243656] bg-[#0B1324] hover:bg-[#16233B] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors whitespace-nowrap"
            >
              Nov–Dec 2024 NE Monsoon (Historical)
            </button>
            <button
              type="button"
              onClick={handleApplyRecentPreset}
              className="rounded-md border border-[#243656] bg-[#0B1324] hover:bg-[#16233B] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors whitespace-nowrap"
            >
              Recent 40-Day Window
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => void handleRunSatelliteQuery(e)}
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 items-end"
        >
          <div>
            <label htmlFor="before-start" className="block text-xs text-slate-300 mb-1.5">
              Before-Flood Start
            </label>
            <input
              id="before-start"
              type="date"
              value={beforeStart}
              onChange={(e) => setBeforeStart(e.target.value)}
              className="w-full rounded-lg border border-[#243656] bg-[#0B1324] px-3 py-2 text-xs font-mono text-slate-100 focus:border-blue-500 focus:outline-none"
              required
            />
          </div>
          <div>
            <label htmlFor="before-end" className="block text-xs text-slate-300 mb-1.5">
              Before-Flood End
            </label>
            <input
              id="before-end"
              type="date"
              value={beforeEnd}
              onChange={(e) => setBeforeEnd(e.target.value)}
              className="w-full rounded-lg border border-[#243656] bg-[#0B1324] px-3 py-2 text-xs font-mono text-slate-100 focus:border-blue-500 focus:outline-none"
              required
            />
          </div>
          <div>
            <label htmlFor="after-start" className="block text-xs text-slate-300 mb-1.5">
              After-Flood Start
            </label>
            <input
              id="after-start"
              type="date"
              value={afterStart}
              onChange={(e) => setAfterStart(e.target.value)}
              className="w-full rounded-lg border border-[#243656] bg-[#0B1324] px-3 py-2 text-xs font-mono text-slate-100 focus:border-blue-500 focus:outline-none"
              required
            />
          </div>
          <div>
            <label htmlFor="after-end" className="block text-xs text-slate-300 mb-1.5">
              After-Flood End
            </label>
            <input
              id="after-end"
              type="date"
              value={afterEnd}
              onChange={(e) => setAfterEnd(e.target.value)}
              className="w-full rounded-lg border border-[#243656] bg-[#0B1324] px-3 py-2 text-xs font-mono text-slate-100 focus:border-blue-500 focus:outline-none"
              required
            />
          </div>
          <div>
            <button
              type="submit"
              disabled={isQueryingSatellite}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:bg-blue-900/50 disabled:cursor-not-allowed px-4 py-2 text-xs sm:text-sm font-medium text-white transition-colors whitespace-nowrap"
            >
              {isQueryingSatellite ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
                  <span>Querying SAR...</span>
                </>
              ) : (
                <>
                  <Radar className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Query Sentinel-1</span>
                </>
              )}
            </button>
          </div>
        </form>

        {satelliteError && (
          <div className="rounded-lg border border-red-800/60 bg-red-950/40 px-4 py-2.5 text-xs text-red-200 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-red-400 shrink-0" aria-hidden="true" />
            <span>{satelliteError}</span>
          </div>
        )}
      </section>

      {/* Main Geospatial Split: Interactive Map (8 cols) + Flood Impact Layers & Provenance (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-6">
          <CorridorMap
            incidents={verifiedLocationIncidents}
            showGeoFeatures={showGeoFeatures}
            showUploadedEvidence={showUploadedEvidence}
            satelliteTileUrl={satelliteData?.earthEngine.tileUrlTemplate ?? null}
            permanentWaterTileUrl={satelliteData?.earthEngine.permanentWaterTileUrl ?? null}
            showFloodExtentTiles={enabledLayers.floodExtent}
            sentinelFootprints={sentinelFootprints}
            overlayGeoJsonLayers={activeOverlayGeoJsonLayers}
            onSelectIncident={onInspectIncident}
            heightClassName="h-[520px]"
          />

          {/* Earth Engine & Satellite Processing Status */}
          <section className="rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E2E4A] pb-3">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  Satellite Processing &amp; Google Earth Engine Status
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  COPERNICUS/S1_GRD backscatter change detection &amp; JRC permanent water separation
                </p>
              </div>
              {satelliteData && (
                <span className="font-mono text-xs text-slate-300">
                  {satelliteData.earthEngine.resolution}
                </span>
              )}
            </div>

            {!satelliteData ? (
              <div className="rounded-lg border border-dashed border-[#243656] bg-[#0B1324] p-5 text-xs text-slate-400 space-y-1.5">
                <p className="text-sm font-medium text-slate-200">
                  No Sentinel-1 Query Executed Yet
                </p>
                <p className="leading-relaxed">
                  Click <strong className="text-slate-200">Query Sentinel-1</strong> above to search real Sentinel-1 SAR acquisitions over the Adyar River flood corridor and run Google Earth Engine flood detection if server credentials are configured.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-lg border border-[#1E2E4A] bg-[#0B1324] p-3">
                    <p className="text-slate-400">Before-Flood Scenes</p>
                    <p className="font-mono text-lg font-semibold text-slate-100 mt-1 tabular-nums">
                      {satelliteData.beforeScenes.length}
                    </p>
                    <p className="font-mono text-[11px] text-slate-400">
                      {satelliteData.beforeRange.start} to {satelliteData.beforeRange.end}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#1E2E4A] bg-[#0B1324] p-3">
                    <p className="text-slate-400">After-Flood Scenes</p>
                    <p className="font-mono text-lg font-semibold text-slate-100 mt-1 tabular-nums">
                      {satelliteData.afterScenes.length}
                    </p>
                    <p className="font-mono text-[11px] text-slate-400">
                      {satelliteData.afterRange.start} to {satelliteData.afterRange.end}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#1E2E4A] bg-[#0B1324] p-3">
                    <p className="text-slate-400">GEE Processing Status</p>
                    <p className="text-sm font-semibold text-slate-100 mt-1.5">
                      {satelliteData.earthEngine.status === 'completed'
                        ? 'Completed (Live GEE)'
                        : satelliteData.earthEngine.status === 'credentials_required'
                          ? 'Credentials Required'
                          : satelliteData.earthEngine.status === 'no_imagery'
                            ? 'No Imagery Pair'
                            : 'Processing Error'}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {satelliteData.earthEngine.metrics?.newlyInundatedSqKm !== null &&
                      satelliteData.earthEngine.metrics?.newlyInundatedSqKm !== undefined
                        ? `Newly Inundated: ${satelliteData.earthEngine.metrics.newlyInundatedSqKm} km²`
                        : 'No simulated extent shown'}
                    </p>
                  </div>
                </div>

                <div
                  className={`rounded-lg border p-4 text-xs space-y-2 ${
                    satelliteData.earthEngine.status === 'completed'
                      ? 'border-emerald-700/50 bg-emerald-950/25 text-emerald-100'
                      : 'border-amber-700/50 bg-amber-950/25 text-amber-100'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {satelliteData.earthEngine.status === 'completed' ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <Info className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-1.5">
                      <p className="font-medium">{satelliteData.earthEngine.message}</p>
                      <p className="text-slate-300">
                        <span className="text-slate-400">Method:</span>{' '}
                        {satelliteData.earthEngine.method}
                      </p>
                      {!satelliteData.earthEngine.configured && (
                        <ul className="list-disc pl-4 space-y-0.5 text-slate-300 pt-1">
                          {satelliteData.earthEngine.setupInstructions.map((step, i) => (
                            <li key={i}>{step}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>

                {/* Real Sentinel-1 Acquisition Table */}
                {allScenes.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <h4 className="text-xs font-medium text-slate-300">
                        Retrieved Sentinel-1 SAR Acquisitions (Earth Search STAC)
                      </h4>
                      <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showSceneFootprints}
                          onChange={(e) => setShowSceneFootprints(e.target.checked)}
                          className="rounded border-slate-600 bg-[#0B1324] text-blue-600"
                        />
                        <span>Show Scene Footprints</span>
                      </label>
                    </div>
                    <div className="overflow-x-auto rounded-lg border border-[#1E2E4A]">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[#1E2E4A] bg-[#0B1324] text-slate-400">
                            <th className="py-2.5 px-3">Window</th>
                            <th className="py-2.5 px-3">Acquisition (UTC)</th>
                            <th className="py-2.5 px-3">Platform / Mode</th>
                            <th className="py-2.5 px-3">Polarization</th>
                            <th className="py-2.5 px-3">Provenance</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1E2E4A] bg-[#0B1324]/50">
                          {allScenes.slice(0, 8).map((scene) => (
                            <tr key={`${scene.windowLabel}-${scene.id}`}>
                              <td className="py-2 px-3 font-medium text-slate-200 whitespace-nowrap">
                                {scene.windowLabel}
                              </td>
                              <td className="py-2 px-3 font-mono text-slate-300 whitespace-nowrap tabular-nums">
                                {scene.datetime ? scene.datetime.slice(0, 19).replace('T', ' ') : '—'}
                              </td>
                              <td className="py-2 px-3 text-slate-300 whitespace-nowrap">
                                {scene.platform} · {scene.instrumentMode} ({scene.resolutionMeters} m)
                              </td>
                              <td className="py-2 px-3 font-mono text-slate-300 whitespace-nowrap">
                                {scene.polarizations.join('/')}
                              </td>
                              <td className="py-2 px-3 text-slate-300 whitespace-nowrap">
                                {scene.provenance}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Selectable Flood Impact Layers + Provenance Legend */}
        <aside className="xl:col-span-4 space-y-5">
          <section className="rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] p-4 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-[#1E2E4A] pb-3">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-blue-400 shrink-0" aria-hidden="true" />
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  Flood Impact Layers
                </h3>
              </div>
              <button
                type="button"
                disabled={isLoadingLayers}
                onClick={() => void loadImpactLayers()}
                className="inline-flex items-center gap-1 rounded-md border border-[#243656] bg-[#16233B] hover:bg-[#1E2E4A] px-2.5 py-1 text-xs text-slate-200 transition-colors"
              >
                <RefreshCw
                  className={`h-3 w-3 ${isLoadingLayers ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </button>
            </div>

            {layersError && (
              <p className="text-xs text-red-300 bg-red-950/40 border border-red-800/50 rounded-md px-3 py-2">
                {layersError}
              </p>
            )}

            {uploadLayerError && (
              <p className="text-xs text-amber-200 bg-amber-950/40 border border-amber-700/50 rounded-md px-3 py-2">
                {uploadLayerError}
              </p>
            )}

            <div className="space-y-2.5">
              {mergedLayers ? (
                LAYER_ORDER.map((id) => {
                  const info = mergedLayers[id];
                  const isChecked = enabledLayers[id] && info.available;
                  return (
                    <div
                      key={id}
                      className="rounded-lg border border-[#1E2E4A] bg-[#0B1324] p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <label className="flex items-start gap-2.5 cursor-pointer min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            disabled={!info.available}
                            onChange={(e) =>
                              setEnabledLayers((prev) => ({
                                ...prev,
                                [id]: e.target.checked,
                              }))
                            }
                            className="mt-0.5 rounded border-slate-600 bg-[#0F1A2E] text-blue-600 disabled:opacity-40"
                          />
                          <span className="min-w-0">
                            <span className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                              <span
                                className="inline-block h-2.5 w-2.5 rounded-sm shrink-0"
                                style={{ backgroundColor: LAYER_COLORS[id] }}
                                aria-hidden="true"
                              />
                              <span className="truncate">{info.label}</span>
                            </span>
                            <span className="block text-[11px] text-slate-400 mt-0.5">
                              {info.available
                                ? `${info.provenance} · ${info.sourceName}`
                                : `Unavailable · ${info.sourceName}`}
                            </span>
                          </span>
                        </label>

                        <button
                          type="button"
                          onClick={() => triggerGeoJsonUpload(id)}
                          className="inline-flex items-center gap-1 rounded border border-[#243656] bg-[#16233B] hover:bg-[#1E2E4A] px-2 py-1 text-[11px] font-medium text-slate-200 shrink-0 whitespace-nowrap"
                          title="Upload verified local GeoJSON for this layer"
                        >
                          <FileUp className="h-3 w-3" aria-hidden="true" />
                          <span>GeoJSON</span>
                        </button>
                      </div>

                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        {info.statusMessage}
                      </p>
                    </div>
                  );
                })
              ) : (
                <div className="py-6 text-center text-xs text-slate-400">
                  Loading corridor geospatial layer status...
                </div>
              )}
            </div>

            {/* Connected Uploaded Evidence & Reference Geography Toggles */}
            <div className="border-t border-[#1E2E4A] pt-3 space-y-2.5">
              <p className="text-xs font-medium text-slate-300">
                Connected Field &amp; Reference Layers
              </p>

              <label className="flex items-start gap-2.5 rounded-lg border border-[#1E2E4A] bg-[#0B1324] p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showUploadedEvidence}
                  onChange={(e) => setShowUploadedEvidence(e.target.checked)}
                  className="mt-0.5 rounded border-slate-600 bg-[#0F1A2E] text-blue-600"
                />
                <span className="text-xs">
                  <span className="font-semibold text-slate-100 block">
                    Verified Incident Evidence ({verifiedLocationIncidents.length})
                  </span>
                  <span className="text-[11px] text-slate-400 block mt-0.5">
                    Uploaded Evidence · Separate from Sentinel-1 flood extent and individual photo people/vehicle boxes.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 rounded-lg border border-[#1E2E4A] bg-[#0B1324] p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showGeoFeatures}
                  onChange={(e) => setShowGeoFeatures(e.target.checked)}
                  className="mt-0.5 rounded border-slate-600 bg-[#0F1A2E] text-blue-600"
                />
                <span className="text-xs">
                  <span className="font-semibold text-slate-100 block">
                    Corridor Bridges, Arterials &amp; Hydrology
                  </span>
                  <span className="text-[11px] text-slate-400 block mt-0.5">
                    Reference Geography · Fixed Adyar River bridges and crossings.
                  </span>
                </span>
              </label>
            </div>
          </section>

          {/* Data Provenance & Legend */}
          <section className="rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] p-4 space-y-3">
            <div className="flex items-center gap-2 border-b border-[#1E2E4A] pb-2.5">
              <Database className="h-4 w-4 text-slate-300 shrink-0" aria-hidden="true" />
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Data Provenance Classification
              </h3>
            </div>
            <dl className="space-y-2.5 text-xs">
              <div>
                <dt className="font-medium text-emerald-300">Live Data</dt>
                <dd className="text-slate-400 mt-0.5 leading-relaxed">
                  Recent Sentinel-1 STAC catalog queries (&le;14 days), live OSM Overpass queries, and live GEE processing when configured.
                </dd>
              </div>
              <div>
                <dt className="font-medium text-sky-300">Historical Data</dt>
                <dd className="text-slate-400 mt-0.5 leading-relaxed">
                  Archived Sentinel-1 SAR scenes (&gt;14 days) and JRC Global Surface Water permanent water baseline.
                </dd>
              </div>
              <div>
                <dt className="font-medium text-amber-300">Uploaded Evidence</dt>
                <dd className="text-slate-400 mt-0.5 leading-relaxed">
                  Field flood photographs with user-verified locations and locally uploaded GeoJSON corridor layers.
                </dd>
              </div>
              <div>
                <dt className="font-medium text-slate-300">Demonstration Data</dt>
                <dd className="text-slate-400 mt-0.5 leading-relaxed">
                  None active. Simulated flood extents, fake population counts, and unverified NavIC links are excluded.
                </dd>
              </div>
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}
