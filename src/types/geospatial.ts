export type DataProvenance =
  | 'Live Data'
  | 'Historical Data'
  | 'Uploaded Evidence'
  | 'Reference Geography'
  | 'Demonstration Data';

export type ImpactLayerId =
  | 'floodExtent'
  | 'affectedRoads'
  | 'buildingsInfra'
  | 'populationExposure'
  | 'emergencyFacilities';

export interface SentinelSceneMetadata {
  id: string;
  platform: string;
  datetime: string;
  orbitState: string;
  polarizations: string[];
  resolutionMeters: number;
  instrumentMode: string;
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon | null;
  provenance: 'Live Data' | 'Historical Data';
}

export interface EarthEngineResult {
  configured: boolean;
  status: 'completed' | 'credentials_required' | 'no_imagery' | 'error';
  message: string;
  method: string;
  resolution: string;
  source: string;
  tileUrlTemplate: string | null;
  permanentWaterTileUrl: string | null;
  metrics: {
    potentialFloodSqKm: number | null;
    permanentWaterSqKm: number | null;
    newlyInundatedSqKm: number | null;
  } | null;
  setupInstructions: string[];
}

export interface SatelliteAnalysisResponse {
  studyArea: string;
  bbox: [number, number, number, number];
  beforeRange: { start: string; end: string };
  afterRange: { start: string; end: string };
  stacStatus: 'ok' | 'error';
  stacError?: string;
  beforeScenes: SentinelSceneMetadata[];
  afterScenes: SentinelSceneMetadata[];
  earthEngine: EarthEngineResult;
  queriedAt: string;
}

export interface ImpactLayerInfo {
  id: ImpactLayerId;
  label: string;
  description: string;
  available: boolean;
  sourceName: string;
  provenance: DataProvenance;
  statusMessage: string;
  featureCount: number;
  geojson: GeoJSON.FeatureCollection | null;
}

export interface GeospatialLayersResponse {
  studyArea: string;
  bbox: [number, number, number, number];
  fetchedAt: string;
  layers: Record<ImpactLayerId, ImpactLayerInfo>;
}
