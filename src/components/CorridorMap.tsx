import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Crosshair, Layers, RotateCcw } from 'lucide-react';
import {
  ADYAR_GEO_FEATURES,
  ADYAR_RIVER_CENTERLINE,
  ADYAR_STUDY_CORRIDOR_POLYGON,
  CORRIDOR_BOUNDS,
  CORRIDOR_CENTER,
  CORRIDOR_SECTORS,
  findNearestCorridorSector,
  isWithinCorridorBounds,
} from '../data/adyarCorridor';
import type { ImpactLayerId, SentinelSceneMetadata } from '../types/geospatial';
import type { CorridorSector, IncidentReport } from '../types/incident';

export interface MapOverlayGeoJsonLayer {
  id: ImpactLayerId;
  label: string;
  color: string;
  geojson: GeoJSON.FeatureCollection;
}

interface CorridorMapProps {
  incidents: IncidentReport[];
  selectedSectorId?: string;
  selectedCoordinates?: { lat: number; lng: number } | null;
  pickMode?: boolean;
  showGeoFeatures?: boolean;
  showUploadedEvidence?: boolean;
  satelliteTileUrl?: string | null;
  permanentWaterTileUrl?: string | null;
  showFloodExtentTiles?: boolean;
  sentinelFootprints?: SentinelSceneMetadata[];
  overlayGeoJsonLayers?: MapOverlayGeoJsonLayer[];
  onSelectSector?: (sector: CorridorSector) => void;
  onPickCoordinates?: (
    coords: { lat: number; lng: number },
    nearestSector: CorridorSector
  ) => void;
  onSelectIncident?: (incident: IncidentReport) => void;
  heightClassName?: string;
}

const SEVERITY_COLORS: Record<string, string> = {
  Critical: '#ef4444',
  Severe: '#f59e0b',
  Moderate: '#38bdf8',
  Minor: '#4ade80',
  Undetermined: '#94a3b8',
};

function createIncidentPopupNode(incident: IncidentReport, severityText: string): HTMLElement {
  const root = document.createElement('div');
  root.style.minWidth = '195px';
  root.style.fontSize = '12px';
  root.style.lineHeight = '1.45';

  const title = document.createElement('div');
  title.style.fontWeight = '600';
  title.style.color = '#f8fafc';
  title.style.marginBottom = '2px';
  title.textContent = `${incident.id} · ${severityText}`;
  root.appendChild(title);

  const sector = document.createElement('div');
  sector.style.color = '#cbd5e1';
  sector.textContent = incident.sectorName;
  root.appendChild(sector);

  const detail = document.createElement('div');
  detail.style.color = '#94a3b8';
  detail.style.marginTop = '2px';
  detail.textContent = incident.locationDetail;
  root.appendChild(detail);

  const timestamp = document.createElement('div');
  timestamp.style.color = '#94a3b8';
  timestamp.style.marginTop = '4px';
  timestamp.style.fontFamily = 'monospace';
  timestamp.textContent = `${incident.incidentDate} ${incident.incidentTime} IST`;
  root.appendChild(timestamp);

  if (incident.agentSummary) {
    const agentLine = document.createElement('div');
    agentLine.style.color = '#93c5fd';
    agentLine.style.marginTop = '4px';
    const approvalText =
      incident.agentSummary.approvalStatus === 'approved'
        ? 'Approved'
        : incident.agentSummary.approvalStatus === 'rejected'
          ? 'Rejected'
          : 'Awaiting Approval';
    agentLine.textContent = `Risk: ${incident.agentSummary.riskLevel} · ${approvalText}`;
    root.appendChild(agentLine);
  }

  return root;
}

function createGeoFeaturePopupNode(
  titleText: string,
  subtitleText: string,
  noteText: string
): HTMLElement {
  const root = document.createElement('div');
  root.style.minWidth = '180px';
  root.style.fontSize = '12px';
  root.style.lineHeight = '1.45';

  const title = document.createElement('div');
  title.style.fontWeight = '600';
  title.style.color = '#f8fafc';
  title.textContent = titleText;
  root.appendChild(title);

  const sub = document.createElement('div');
  sub.style.color = '#93c5fd';
  sub.style.fontSize = '11px';
  sub.style.marginTop = '2px';
  sub.textContent = subtitleText;
  root.appendChild(sub);

  if (noteText) {
    const notes = document.createElement('div');
    notes.style.color = '#cbd5e1';
    notes.style.marginTop = '4px';
    notes.textContent = noteText;
    root.appendChild(notes);
  }

  return root;
}

export function CorridorMap({
  incidents,
  selectedSectorId,
  selectedCoordinates,
  pickMode = false,
  showGeoFeatures = true,
  showUploadedEvidence = true,
  satelliteTileUrl = null,
  permanentWaterTileUrl = null,
  showFloodExtentTiles = true,
  sentinelFootprints = [],
  overlayGeoJsonLayers = [],
  onSelectSector,
  onPickCoordinates,
  onSelectIncident,
  heightClassName = 'h-[440px]',
}: CorridorMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const sectorLayerRef = useRef<L.LayerGroup | null>(null);
  const geoFeatureLayerRef = useRef<L.LayerGroup | null>(null);
  const footprintLayerRef = useRef<L.LayerGroup | null>(null);
  const impactGeoJsonLayerRef = useRef<L.LayerGroup | null>(null);
  const incidentLayerRef = useRef<L.LayerGroup | null>(null);
  const floodTileLayerRef = useRef<L.TileLayer | null>(null);
  const permWaterTileLayerRef = useRef<L.TileLayer | null>(null);
  const pickedMarkerRef = useRef<L.CircleMarker | null>(null);

  const [darkTiles, setDarkTiles] = useState(true);
  const [outOfBoundsNotice, setOutOfBoundsNotice] = useState<string | null>(null);

  const onSelectSectorRef = useRef(onSelectSector);
  const onPickCoordinatesRef = useRef(onPickCoordinates);
  const onSelectIncidentRef = useRef(onSelectIncident);
  const pickModeRef = useRef(pickMode);

  onSelectSectorRef.current = onSelectSector;
  onPickCoordinatesRef.current = onPickCoordinates;
  onSelectIncidentRef.current = onSelectIncident;
  pickModeRef.current = pickMode;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const bounds = L.latLngBounds(
      [CORRIDOR_BOUNDS.south, CORRIDOR_BOUNDS.west],
      [CORRIDOR_BOUNDS.north, CORRIDOR_BOUNDS.east]
    );

    const map = L.map(containerRef.current, {
      center: CORRIDOR_CENTER,
      zoom: 13,
      minZoom: 12,
      maxZoom: 18,
      maxBounds: bounds,
      maxBoundsViscosity: 1.0,
      zoomControl: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    // Study corridor polygon boundary
    L.polygon(ADYAR_STUDY_CORRIDOR_POLYGON, {
      color: '#38bdf8',
      weight: 1.5,
      opacity: 0.55,
      dashArray: '6 5',
      fillColor: '#0284c7',
      fillOpacity: 0.08,
      interactive: false,
    }).addTo(map);

    // Adyar River centerline trace
    L.polyline(ADYAR_RIVER_CENTERLINE, {
      color: '#60a5fa',
      weight: 3.5,
      opacity: 0.85,
      interactive: false,
    }).addTo(map);

    footprintLayerRef.current = L.layerGroup().addTo(map);
    impactGeoJsonLayerRef.current = L.layerGroup().addTo(map);
    geoFeatureLayerRef.current = L.layerGroup().addTo(map);
    sectorLayerRef.current = L.layerGroup().addTo(map);
    incidentLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    map.fitBounds(bounds, { padding: [18, 18] });

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (!pickModeRef.current || !onPickCoordinatesRef.current) return;
      const { lat, lng } = e.latlng;
      if (!isWithinCorridorBounds(lat, lng)) {
        setOutOfBoundsNotice(
          'Selected point is outside the Adyar River flood corridor study bounds.'
        );
        return;
      }
      setOutOfBoundsNotice(null);
      const rounded = {
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
      };
      const nearest = findNearestCorridorSector(rounded.lat, rounded.lng);
      onPickCoordinatesRef.current(rounded, nearest);
    });

    const observer = new ResizeObserver(() => {
      map.invalidateSize();
    });
    observer.observe(containerRef.current);

    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Render Earth Engine SAR tile overlays when configured and enabled
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (permWaterTileLayerRef.current) {
      permWaterTileLayerRef.current.remove();
      permWaterTileLayerRef.current = null;
    }
    if (floodTileLayerRef.current) {
      floodTileLayerRef.current.remove();
      floodTileLayerRef.current = null;
    }

    if (showFloodExtentTiles && permanentWaterTileUrl) {
      permWaterTileLayerRef.current = L.tileLayer(permanentWaterTileUrl, {
        opacity: 0.55,
        maxZoom: 18,
      }).addTo(map);
    }

    if (showFloodExtentTiles && satelliteTileUrl) {
      floodTileLayerRef.current = L.tileLayer(satelliteTileUrl, {
        opacity: 0.72,
        maxZoom: 18,
      }).addTo(map);
    }
  }, [satelliteTileUrl, permanentWaterTileUrl, showFloodExtentTiles]);

  // Render Sentinel-1 scene footprint bounds (clipped visually by map maxBounds)
  useEffect(() => {
    const layer = footprintLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const scene of sentinelFootprints) {
      if (!scene.geometry) continue;
      L.geoJSON(scene.geometry as GeoJSON.GeoJsonObject, {
        style: {
          color: '#a78bfa',
          weight: 1,
          dashArray: '4 4',
          fillOpacity: 0.03,
        },
        interactive: false,
      }).addTo(layer);
    }
  }, [sentinelFootprints]);

  // Render selectable GeoJSON impact layers (OSM Overpass or user-uploaded GeoJSON)
  useEffect(() => {
    const layer = impactGeoJsonLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const overlay of overlayGeoJsonLayers) {
      L.geoJSON(overlay.geojson as GeoJSON.GeoJsonObject, {
        style: () => ({
          color: overlay.color,
          weight: 2.5,
          opacity: 0.85,
          fillColor: overlay.color,
          fillOpacity: 0.22,
        }),
        pointToLayer: (_feature, latlng) =>
          L.circleMarker(latlng, {
            radius: 5.5,
            color: '#070d19',
            weight: 1.5,
            fillColor: overlay.color,
            fillOpacity: 0.92,
          }),
        onEachFeature: (feature, leafletLayer) => {
          const props = (feature.properties ?? {}) as Record<string, unknown>;
          const featureName =
            typeof props.name === 'string' && props.name.trim()
              ? props.name
              : overlay.label;
          const kind =
            typeof props.amenity === 'string'
              ? props.amenity
              : typeof props.highway === 'string'
                ? `Road (${props.highway})`
                : typeof props.power === 'string'
                  ? `Power (${props.power})`
                  : overlay.label;
          leafletLayer.bindPopup(
            createGeoFeaturePopupNode(featureName, overlay.label, String(kind))
          );
        },
      }).addTo(layer);
    }
  }, [overlayGeoJsonLayers]);

  // Render verified geographical corridor bridges & landmarks
  useEffect(() => {
    const layer = geoFeatureLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!showGeoFeatures) return;

    for (const feat of ADYAR_GEO_FEATURES) {
      const markerColor =
        feat.kind === 'bridge'
          ? '#94a3b8'
          : feat.kind === 'arterial'
            ? '#f59e0b'
            : '#38bdf8';

      const marker = L.circleMarker([feat.coordinates.lat, feat.coordinates.lng], {
        radius: 4.5,
        color: '#070d19',
        weight: 1.5,
        fillColor: markerColor,
        fillOpacity: 0.9,
      });

      marker.bindTooltip(`${feat.name}`, { direction: 'top', offset: [0, -5] });
      marker.bindPopup(
        createGeoFeaturePopupNode(
          feat.name,
          `Reference Geography · ${feat.kind}`,
          feat.notes
        )
      );
      marker.addTo(layer);
    }
  }, [showGeoFeatures]);

  // Render fixed reference sectors
  useEffect(() => {
    const layer = sectorLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const sector of CORRIDOR_SECTORS) {
      const isSelected = sector.id === selectedSectorId;
      const marker = L.circleMarker([sector.coordinates.lat, sector.coordinates.lng], {
        radius: isSelected ? 8 : 6,
        color: isSelected ? '#ffffff' : '#93c5fd',
        weight: isSelected ? 2.5 : 1.5,
        fillColor: isSelected ? '#2563eb' : '#0f1a2e',
        fillOpacity: 0.95,
      });

      marker.bindTooltip(`${sector.name} (${sector.corridorSegment})`, {
        direction: 'top',
        offset: [0, -6],
      });

      marker.on('click', () => {
        if (pickModeRef.current && onPickCoordinatesRef.current) {
          onPickCoordinatesRef.current(sector.coordinates, sector);
        } else if (onSelectSectorRef.current) {
          onSelectSectorRef.current(sector);
        }
      });

      marker.addTo(layer);
    }
  }, [selectedSectorId]);

  // Render user-logged incident markers (only incidents with user-supplied/verified corridor locations)
  useEffect(() => {
    const layer = incidentLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!showUploadedEvidence) return;

    for (const incident of incidents) {
      const coords =
        incident.coordinates ??
        CORRIDOR_SECTORS.find((s) => s.id === incident.sectorId)?.coordinates;

      if (!coords || !isWithinCorridorBounds(coords.lat, coords.lng)) continue;

      const color = incident.assessment
        ? SEVERITY_COLORS[incident.assessment.severityLevel] ?? '#38bdf8'
        : '#cbd5e1';

      const marker = L.circleMarker([coords.lat, coords.lng], {
        radius: 9,
        color: '#070d19',
        weight: 2,
        fillColor: color,
        fillOpacity: 0.95,
      });

      const severityText = incident.assessment
        ? incident.assessment.severityLevel
        : 'Awaiting Assessment';

      marker.bindPopup(createIncidentPopupNode(incident, severityText));

      marker.on('click', () => {
        if (onSelectIncidentRef.current) {
          onSelectIncidentRef.current(incident);
        }
      });

      marker.addTo(layer);
    }
  }, [incidents, showUploadedEvidence]);

  // Render manually picked coordinate pin
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (pickedMarkerRef.current) {
      pickedMarkerRef.current.remove();
      pickedMarkerRef.current = null;
    }

    if (
      selectedCoordinates &&
      isWithinCorridorBounds(selectedCoordinates.lat, selectedCoordinates.lng)
    ) {
      const marker = L.circleMarker([selectedCoordinates.lat, selectedCoordinates.lng], {
        radius: 8,
        color: '#fef08a',
        weight: 2.5,
        fillColor: '#eab308',
        fillOpacity: 0.9,
      }).addTo(map);
      marker.bindTooltip(
        `Selected Point: ${selectedCoordinates.lat.toFixed(5)}, ${selectedCoordinates.lng.toFixed(5)}`,
        { direction: 'top', offset: [0, -8] }
      );
      pickedMarkerRef.current = marker;
    }
  }, [selectedCoordinates]);

  const handleResetView = () => {
    const map = mapRef.current;
    if (!map) return;
    const bounds = L.latLngBounds(
      [CORRIDOR_BOUNDS.south, CORRIDOR_BOUNDS.west],
      [CORRIDOR_BOUNDS.north, CORRIDOR_BOUNDS.east]
    );
    map.fitBounds(bounds, { padding: [18, 18] });
  };

  return (
    <div className="flex flex-col rounded-xl border border-[#1E2E4A] bg-[#0F1A2E] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[#1E2E4A] bg-[#0B1324]">
        <div className="flex items-center gap-3 text-xs text-slate-300 min-w-0">
          <span className="font-medium text-slate-100 whitespace-nowrap">
            Adyar River Flood Corridor
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="font-mono text-slate-400 truncate">
            OpenStreetMap Study Bounds
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {pickMode && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300 pr-2 whitespace-nowrap">
              <Crosshair className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Click corridor to pin location
            </span>
          )}
          <button
            type="button"
            onClick={() => setDarkTiles((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#1E2E4A] bg-[#0F1A2E] hover:bg-[#16233B] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Layers className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            <span>{darkTiles ? 'Standard OSM' : 'Dark Navy OSM'}</span>
          </button>
          <button
            type="button"
            onClick={handleResetView}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#1E2E4A] bg-[#0F1A2E] hover:bg-[#16233B] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <RotateCcw className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            <span>Reset View</span>
          </button>
        </div>
      </div>

      {outOfBoundsNotice && (
        <div className="px-4 py-2 bg-amber-950/60 border-b border-amber-700/50 text-xs text-amber-200">
          {outOfBoundsNotice}
        </div>
      )}

      <div
        ref={containerRef}
        className={`w-full ${heightClassName} ${darkTiles ? 'osm-dark-tiles' : ''} ${
          pickMode ? 'cursor-crosshair' : ''
        }`}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-t border-[#1E2E4A] bg-[#0B1324] text-xs text-slate-400">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-4 rounded-sm bg-blue-400" aria-hidden="true" />
            Adyar River Centerline
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full border border-blue-300 bg-[#0F1A2E]"
              aria-hidden="true"
            />
            Reference Sectors ({CORRIDOR_SECTORS.length})
          </span>
          {showGeoFeatures && (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full bg-slate-400" aria-hidden="true" />
              Bridges &amp; Landmarks ({ADYAR_GEO_FEATURES.length})
            </span>
          )}
          {showUploadedEvidence && (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-400" aria-hidden="true" />
              Uploaded Evidence ({incidents.length})
            </span>
          )}
        </div>
        <span className="font-mono text-[11px] text-slate-400">
          Restricted Corridor · No GPS Tracking
        </span>
      </div>
    </div>
  );
}
