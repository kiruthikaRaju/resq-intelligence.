import { GoogleAuth } from 'google-auth-library';

export const CORRIDOR_BOUNDS = {
  south: 12.968,
  west: 80.065,
  north: 13.052,
  east: 80.295,
} as const;

export const CORRIDOR_BBOX: [number, number, number, number] = [
  CORRIDOR_BOUNDS.west,
  CORRIDOR_BOUNDS.south,
  CORRIDOR_BOUNDS.east,
  CORRIDOR_BOUNDS.north,
];

const STAC_SEARCH_URL = 'https://earth-search.aws.element84.com/v1/search';
const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const RECENT_DAYS_THRESHOLD = 14;
const OVERPASS_CACHE_TTL_MS = 15 * 60 * 1000;

export type ImpactLayerId =
  | 'floodExtent'
  | 'affectedRoads'
  | 'buildingsInfra'
  | 'populationExposure'
  | 'emergencyFacilities';

export type DataProvenance =
  | 'Live Data'
  | 'Historical Data'
  | 'Uploaded Evidence'
  | 'Reference Geography'
  | 'Demonstration Data';

export interface SentinelSceneMetadata {
  id: string;
  platform: string;
  datetime: string;
  orbitState: string;
  polarizations: string[];
  resolutionMeters: number;
  instrumentMode: string;
  geometry: unknown;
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

export interface ImpactLayerInfo {
  id: ImpactLayerId;
  label: string;
  description: string;
  available: boolean;
  sourceName: string;
  provenance: DataProvenance;
  statusMessage: string;
  featureCount: number;
  geojson: GeoJSONFeatureCollection | null;
}

interface GeoJSONFeature {
  type: 'Feature';
  geometry: {
    type: string;
    coordinates: unknown;
  };
  properties: Record<string, unknown>;
}

export interface GeoJSONFeatureCollection {
  type: 'FeatureCollection';
  features: GeoJSONFeature[];
}

let overpassCache: {
  timestamp: number;
  layers: Partial<Record<ImpactLayerId, ImpactLayerInfo>>;
} | null = null;

function classifyDateProvenance(isoDateStr: string): 'Live Data' | 'Historical Data' {
  const ts = Date.parse(isoDateStr);
  if (!Number.isFinite(ts)) return 'Historical Data';
  const ageDays = (Date.now() - ts) / (1000 * 60 * 60 * 24);
  return ageDays <= RECENT_DAYS_THRESHOLD ? 'Live Data' : 'Historical Data';
}

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
}

export async function querySentinel1Catalog(params: {
  beforeStart: string;
  beforeEnd: string;
  afterStart: string;
  afterEnd: string;
}): Promise<{
  status: 'ok' | 'error';
  error?: string;
  beforeScenes: SentinelSceneMetadata[];
  afterScenes: SentinelSceneMetadata[];
}> {
  async function searchWindow(start: string, end: string): Promise<SentinelSceneMetadata[]> {
    const response = await fetch(STAC_SEARCH_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'ResQ-Intelligence-Adyar-Monitor/1.0',
      },
      body: JSON.stringify({
        collections: ['sentinel-1-grd'],
        bbox: CORRIDOR_BBOX,
        datetime: `${start}T00:00:00Z/${end}T23:59:59Z`,
        limit: 12,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      throw new Error(`Sentinel-1 STAC catalog returned HTTP ${response.status}`);
    }

    const payload = (await response.json()) as {
      features?: Array<{
        id?: string;
        geometry?: unknown;
        properties?: Record<string, unknown>;
      }>;
    };

    const features = Array.isArray(payload.features) ? payload.features : [];
    return features.map((f) => {
      const props = f.properties ?? {};
      const datetime = typeof props.datetime === 'string' ? props.datetime : '';
      const rawPlatform = typeof props.platform === 'string' ? props.platform : 'Sentinel-1';
      const platform = rawPlatform.toUpperCase().replace('SENTINEL-1', 'Sentinel-1');
      const orbitState =
        typeof props['sat:orbit_state'] === 'string'
          ? props['sat:orbit_state']
          : 'Unknown';
      const polarizations = Array.isArray(props['sar:polarizations'])
        ? props['sar:polarizations'].filter((p): p is string => typeof p === 'string')
        : ['VV', 'VH'];
      const instrumentMode =
        typeof props['sar:instrument_mode'] === 'string'
          ? props['sar:instrument_mode']
          : 'IW';

      return {
        id: typeof f.id === 'string' ? f.id : 'S1-SCENE',
        platform,
        datetime,
        orbitState,
        polarizations,
        resolutionMeters: 10,
        instrumentMode,
        geometry: f.geometry ?? null,
        provenance: classifyDateProvenance(datetime),
      };
    });
  }

  try {
    const [beforeScenes, afterScenes] = await Promise.all([
      searchWindow(params.beforeStart, params.beforeEnd),
      searchWindow(params.afterStart, params.afterEnd),
    ]);
    return { status: 'ok', beforeScenes, afterScenes };
  } catch (err: unknown) {
    return {
      status: 'error',
      error:
        err instanceof Error
          ? err.message
          : 'Unable to query Sentinel-1 STAC observation catalog.',
      beforeScenes: [],
      afterScenes: [],
    };
  }
}

function buildGeeFloodDetectionGraph(params: {
  beforeStart: string;
  beforeEnd: string;
  afterStart: string;
  afterEnd: string;
  mode: 'floodMask' | 'permanentWater' | 'areaStats';
}) {
  const studyRing = [
    [CORRIDOR_BOUNDS.west, CORRIDOR_BOUNDS.south],
    [CORRIDOR_BOUNDS.east, CORRIDOR_BOUNDS.south],
    [CORRIDOR_BOUNDS.east, CORRIDOR_BOUNDS.north],
    [CORRIDOR_BOUNDS.west, CORRIDOR_BOUNDS.north],
    [CORRIDOR_BOUNDS.west, CORRIDOR_BOUNDS.south],
  ];

  // Construct Earth Engine v1 Expression graph for COPERNICUS/S1_GRD change detection
  const values: Record<string, unknown> = {
    studyGeom: {
      functionInvocationValue: {
        functionName: 'GeometryConstructors.Polygon',
        arguments: {
          coordinates: { constantValue: [studyRing] },
        },
      },
    },
    s1Collection: {
      functionInvocationValue: {
        functionName: 'ImageCollection.load',
        arguments: {
          id: { constantValue: 'COPERNICUS/S1_GRD' },
        },
      },
    },
    s1FilteredGeom: {
      functionInvocationValue: {
        functionName: 'Collection.filter',
        arguments: {
          collection: { valueReference: 's1Collection' },
          filter: {
            functionInvocationValue: {
              functionName: 'Filter.intersects',
              arguments: {
                leftField: { constantValue: '.geo' },
                rightValue: { valueReference: 'studyGeom' },
              },
            },
          },
        },
      },
    },
    s1IW: {
      functionInvocationValue: {
        functionName: 'Collection.filter',
        arguments: {
          collection: { valueReference: 's1FilteredGeom' },
          filter: {
            functionInvocationValue: {
              functionName: 'Filter.equals',
              arguments: {
                leftField: { constantValue: 'instrumentMode' },
                rightValue: { constantValue: 'IW' },
              },
            },
          },
        },
      },
    },
    s1VH: {
      functionInvocationValue: {
        functionName: 'Collection.filter',
        arguments: {
          collection: { valueReference: 's1IW' },
          filter: {
            functionInvocationValue: {
              functionName: 'Filter.listContains',
              arguments: {
                leftField: { constantValue: 'transmitterReceiverPolarisation' },
                rightValue: { constantValue: 'VH' },
              },
            },
          },
        },
      },
    },
    beforeCol: {
      functionInvocationValue: {
        functionName: 'Collection.filter',
        arguments: {
          collection: { valueReference: 's1VH' },
          filter: {
            functionInvocationValue: {
              functionName: 'Filter.dateRangeContains',
              arguments: {
                leftValue: {
                  functionInvocationValue: {
                    functionName: 'DateRange',
                    arguments: {
                      start: { constantValue: `${params.beforeStart}T00:00:00Z` },
                      end: { constantValue: `${params.beforeEnd}T23:59:59Z` },
                    },
                  },
                },
                rightField: { constantValue: 'system:time_start' },
              },
            },
          },
        },
      },
    },
    afterCol: {
      functionInvocationValue: {
        functionName: 'Collection.filter',
        arguments: {
          collection: { valueReference: 's1VH' },
          filter: {
            functionInvocationValue: {
              functionName: 'Filter.dateRangeContains',
              arguments: {
                leftValue: {
                  functionInvocationValue: {
                    functionName: 'DateRange',
                    arguments: {
                      start: { constantValue: `${params.afterStart}T00:00:00Z` },
                      end: { constantValue: `${params.afterEnd}T23:59:59Z` },
                    },
                  },
                },
                rightField: { constantValue: 'system:time_start' },
              },
            },
          },
        },
      },
    },
    beforeVH: {
      functionInvocationValue: {
        functionName: 'Image.select',
        arguments: {
          input: {
            functionInvocationValue: {
              functionName: 'ImageCollection.reduce',
              arguments: {
                collection: { valueReference: 'beforeCol' },
                reducer: {
                  functionInvocationValue: { functionName: 'Reducer.median', arguments: {} },
                },
              },
            },
          },
          bandSelectors: { constantValue: ['VH_median'] },
        },
      },
    },
    afterVH: {
      functionInvocationValue: {
        functionName: 'Image.select',
        arguments: {
          input: {
            functionInvocationValue: {
              functionName: 'ImageCollection.reduce',
              arguments: {
                collection: { valueReference: 'afterCol' },
                reducer: {
                  functionInvocationValue: { functionName: 'Reducer.min', arguments: {} },
                },
              },
            },
          },
          bandSelectors: { constantValue: ['VH_min'] },
        },
      },
    },
    // Backscatter drop > 1.5 dB AND absolute VH < -18 dB
    diffDrop: {
      functionInvocationValue: {
        functionName: 'Image.lt',
        arguments: {
          image1: {
            functionInvocationValue: {
              functionName: 'Image.subtract',
              arguments: {
                image1: { valueReference: 'afterVH' },
                image2: { valueReference: 'beforeVH' },
              },
            },
          },
          image2: {
            functionInvocationValue: {
              functionName: 'Image.constant',
              arguments: { value: { constantValue: -1.5 } },
            },
          },
        },
      },
    },
    lowBackscatter: {
      functionInvocationValue: {
        functionName: 'Image.lt',
        arguments: {
          image1: { valueReference: 'afterVH' },
          image2: {
            functionInvocationValue: {
              functionName: 'Image.constant',
              arguments: { value: { constantValue: -18.0 } },
            },
          },
        },
      },
    },
    potentialWater: {
      functionInvocationValue: {
        functionName: 'Image.and',
        arguments: {
          image1: { valueReference: 'diffDrop' },
          image2: { valueReference: 'lowBackscatter' },
        },
      },
    },
    jrcWater: {
      functionInvocationValue: {
        functionName: 'Image.load',
        arguments: {
          id: { constantValue: 'JRC/GSW1_4/GlobalSurfaceWater' },
        },
      },
    },
    permanentWaterMask: {
      functionInvocationValue: {
        functionName: 'Image.gte',
        arguments: {
          image1: {
            functionInvocationValue: {
              functionName: 'Image.select',
              arguments: {
                input: { valueReference: 'jrcWater' },
                bandSelectors: { constantValue: ['seasonality'] },
              },
            },
          },
          image2: {
            functionInvocationValue: {
              functionName: 'Image.constant',
              arguments: { value: { constantValue: 10 } },
            },
          },
        },
      },
    },
    newlyInundated: {
      functionInvocationValue: {
        functionName: 'Image.and',
        arguments: {
          image1: { valueReference: 'potentialWater' },
          image2: {
            functionInvocationValue: {
              functionName: 'Image.not',
              arguments: {
                value: { valueReference: 'permanentWaterMask' },
              },
            },
          },
        },
      },
    },
    floodClipped: {
      functionInvocationValue: {
        functionName: 'Image.selfMask',
        arguments: {
          image: {
            functionInvocationValue: {
              functionName: 'Image.clip',
              arguments: {
                input: { valueReference: 'newlyInundated' },
                geometry: { valueReference: 'studyGeom' },
              },
            },
          },
        },
      },
    },
    permClipped: {
      functionInvocationValue: {
        functionName: 'Image.selfMask',
        arguments: {
          image: {
            functionInvocationValue: {
              functionName: 'Image.clip',
              arguments: {
                input: { valueReference: 'permanentWaterMask' },
                geometry: { valueReference: 'studyGeom' },
              },
            },
          },
        },
      },
    },
  };

  if (params.mode === 'areaStats') {
    values.floodAreaSqM = {
      functionInvocationValue: {
        functionName: 'Image.reduceRegion',
        arguments: {
          image: {
            functionInvocationValue: {
              functionName: 'Image.multiply',
              arguments: {
                image1: { valueReference: 'floodClipped' },
                image2: {
                  functionInvocationValue: { functionName: 'Image.pixelArea', arguments: {} },
                },
              },
            },
          },
          reducer: {
            functionInvocationValue: { functionName: 'Reducer.sum', arguments: {} },
          },
          geometry: { valueReference: 'studyGeom' },
          scale: { constantValue: 20 },
          maxPixels: { constantValue: 10000000 },
        },
      },
    };
    return { values, result: 'floodAreaSqM' };
  }

  return {
    values,
    result: params.mode === 'permanentWater' ? 'permClipped' : 'floodClipped',
  };
}

function formatGeeMapNameToTileUrl(mapName: unknown): string | null {
  if (typeof mapName !== 'string') return null;
  const normalized = mapName.trim().replace(/^\/+/, '');
  if (!/^projects\/[^/]+\/maps\/[^/]+/.test(normalized)) {
    return null;
  }
  return `https://earthengine.googleapis.com/v1/${normalized}/tiles/{z}/{x}/{y}`;
}

function parseGeeApiError(status: number, rawBody: string): string {
  const trimmed = rawBody.trim();
  if (!trimmed) {
    return `Earth Engine API returned HTTP ${status} with an empty error body.`;
  }
  try {
    const parsed = JSON.parse(trimmed) as {
      error?: { code?: number; status?: string; message?: string };
    };
    if (parsed?.error?.message) {
      const code = parsed.error.code ?? status;
      const apiStatus = parsed.error.status ? ` ${parsed.error.status}` : '';
      return `Earth Engine API error (${code}${apiStatus}): ${parsed.error.message}`;
    }
  } catch {
    // Non-JSON response body
  }
  return `Earth Engine API error (${status}): ${trimmed.slice(0, 500)}`;
}

export async function runGoogleEarthEngineFloodDetection(params: {
  beforeStart: string;
  beforeEnd: string;
  afterStart: string;
  afterEnd: string;
  hasBeforeAndAfterScenes: boolean;
}): Promise<EarthEngineResult> {
  const projectId = (process.env.GEE_PROJECT_ID || '').trim();
  const serviceAccountJson = (process.env.GEE_SERVICE_ACCOUNT_JSON || '').trim();

  const baseInfo = {
    method:
      'Sentinel-1 IW VH Backscatter Difference (after - before < -1.5 dB, VH < -18 dB) with JRC Global Surface Water Permanent Water Masking',
    resolution: '10 m (Sentinel-1 IW GRD)',
    source: 'COPERNICUS/S1_GRD & JRC/GSW1_4/GlobalSurfaceWater via Google Earth Engine',
    setupInstructions: [
      'Register a Google Cloud project with the Earth Engine API enabled.',
      'Set GEE_PROJECT_ID in server environment secrets.',
      'Set GEE_SERVICE_ACCOUNT_JSON to your Google Cloud service account key JSON with Earth Engine Viewer/User permissions.',
    ],
  };

  if (!projectId || !serviceAccountJson) {
    return {
      configured: false,
      status: 'credentials_required',
      message:
        'Google Earth Engine credentials (GEE_PROJECT_ID and GEE_SERVICE_ACCOUNT_JSON) are not configured on the server. Sentinel-1 scene metadata is live from the STAC catalog, while pixel-level SAR flood extent requires Earth Engine access.',
      tileUrlTemplate: null,
      permanentWaterTileUrl: null,
      metrics: null,
      ...baseInfo,
    };
  }

  if (!params.hasBeforeAndAfterScenes) {
    return {
      configured: true,
      status: 'no_imagery',
      message:
        'Both before-flood and after-flood Sentinel-1 scenes are required in the selected date windows to compute SAR backscatter change.',
      tileUrlTemplate: null,
      permanentWaterTileUrl: null,
      metrics: null,
      ...baseInfo,
    };
  }

  try {
    const credentials = JSON.parse(serviceAccountJson) as Record<string, unknown>;
    const auth = new GoogleAuth({
      credentials,
      scopes: ['https://www.googleapis.com/auth/earthengine.readonly'],
    });
    const client = await auth.getClient();
    const tokenRes = await client.getAccessToken();
    const token = tokenRes.token;
    if (!token) {
      throw new Error('Failed to obtain OAuth2 token for Google Earth Engine.');
    }

    const floodExpr = buildGeeFloodDetectionGraph({
      beforeStart: params.beforeStart,
      beforeEnd: params.beforeEnd,
      afterStart: params.afterStart,
      afterEnd: params.afterEnd,
      mode: 'floodMask',
    });

    const permExpr = buildGeeFloodDetectionGraph({
      beforeStart: params.beforeStart,
      beforeEnd: params.beforeEnd,
      afterStart: params.afterStart,
      afterEnd: params.afterEnd,
      mode: 'permanentWater',
    });

    const statsExpr = buildGeeFloodDetectionGraph({
      beforeStart: params.beforeStart,
      beforeEnd: params.beforeEnd,
      afterStart: params.afterStart,
      afterEnd: params.afterEnd,
      mode: 'areaStats',
    });

    const runForProject = async (targetProjectId: string) => {
      const mapsEndpoint = `https://earthengine.googleapis.com/v1/projects/${encodeURIComponent(
        targetProjectId
      )}/maps`;

      return Promise.all([
        fetch(mapsEndpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            expression: floodExpr,
            fileFormat: 'PNG',
            visualizationOptions: {
              ranges: [{ min: 0, max: 1 }],
              paletteColors: ['#38BDF8'],
            },
          }),
          signal: AbortSignal.timeout(20000),
        }),
        fetch(mapsEndpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            expression: permExpr,
            fileFormat: 'PNG',
            visualizationOptions: {
              ranges: [{ min: 0, max: 1 }],
              paletteColors: ['#1D4ED8'],
            },
          }),
          signal: AbortSignal.timeout(20000),
        }),
        fetch(
          `https://earthengine.googleapis.com/v1/projects/${encodeURIComponent(
            targetProjectId
          )}/value:compute`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ expression: statsExpr }),
            signal: AbortSignal.timeout(20000),
          }
        ),
      ]);
    };

    let [floodMapRes, permMapRes, statsRes] = await runForProject(projectId);

    if (!floodMapRes.ok) {
      const primaryErrText = await floodMapRes.text();
      const saProjectId =
        typeof credentials.project_id === 'string' ? credentials.project_id.trim() : '';

      if (
        (floodMapRes.status === 403 || floodMapRes.status === 404) &&
        saProjectId &&
        saProjectId !== projectId
      ) {
        const retryResult = await runForProject(saProjectId);
        if (retryResult[0].ok) {
          [floodMapRes, permMapRes, statsRes] = retryResult;
        } else {
          await retryResult[0].text().catch(() => '');
          throw new Error(parseGeeApiError(floodMapRes.status, primaryErrText));
        }
      } else {
        throw new Error(parseGeeApiError(floodMapRes.status, primaryErrText));
      }
    }

    const floodMapData = (await floodMapRes.json()) as { name?: string };
    const tileUrlTemplate = formatGeeMapNameToTileUrl(floodMapData.name);
    if (!tileUrlTemplate) {
      throw new Error(
        `Earth Engine map creation succeeded but returned an unexpected map resource name: ${JSON.stringify(
          floodMapData.name ?? null
        )}`
      );
    }

    let permanentWaterTileUrl: string | null = null;
    if (permMapRes.ok) {
      const permMapData = (await permMapRes.json()) as { name?: string };
      permanentWaterTileUrl = formatGeeMapNameToTileUrl(permMapData.name);
    } else {
      const permErrText = await permMapRes.text();
      console.warn(
        'Earth Engine permanent water layer warning:',
        parseGeeApiError(permMapRes.status, permErrText)
      );
    }

    let newlyInundatedSqKm: number | null = null;
    if (statsRes.ok) {
      const statsData = (await statsRes.json()) as {
        result?: Record<string, unknown>;
      };
      const rawSqM =
        statsData?.result?.VH_min ??
        (statsData?.result
          ? Object.values(statsData.result).find(
              (v): v is number => typeof v === 'number' && Number.isFinite(v)
            )
          : undefined);
      if (typeof rawSqM === 'number' && Number.isFinite(rawSqM)) {
        newlyInundatedSqKm = Number((rawSqM / 1_000_000).toFixed(2));
      }
    } else {
      const statsErrText = await statsRes.text();
      console.warn(
        'Earth Engine area stats warning:',
        parseGeeApiError(statsRes.status, statsErrText)
      );
    }

    return {
      configured: true,
      status: 'completed',
      message:
        'Sentinel-1 SAR backscatter change detection and JRC permanent water masking completed via Google Earth Engine.',
      tileUrlTemplate,
      permanentWaterTileUrl,
      metrics: {
        potentialFloodSqKm: newlyInundatedSqKm,
        permanentWaterSqKm: null,
        newlyInundatedSqKm,
      },
      ...baseInfo,
    };
  } catch (err: unknown) {
    return {
      configured: true,
      status: 'error',
      message:
        err instanceof Error
          ? err.message
          : 'Google Earth Engine processing failed. Verify service account permissions and project registration.',
      tileUrlTemplate: null,
      permanentWaterTileUrl: null,
      metrics: null,
      ...baseInfo,
    };
  }
}

interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  geometry?: Array<{ lat: number; lon: number }>;
  tags?: Record<string, string>;
}

function overpassToGeoJson(elements: OverpassElement[], layerTag: string): GeoJSONFeatureCollection {
  const features: GeoJSONFeature[] = [];

  for (const el of elements) {
    const props: Record<string, unknown> = {
      osmId: el.id,
      osmType: el.type,
      layer: layerTag,
      name: el.tags?.name || el.tags?.['name:en'] || el.tags?.highway || el.tags?.amenity || 'Unnamed Feature',
      ...(el.tags ?? {}),
    };

    if (el.type === 'node' && typeof el.lat === 'number' && typeof el.lon === 'number') {
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [el.lon, el.lat] },
        properties: props,
      });
    } else if (el.type === 'way' && Array.isArray(el.geometry) && el.geometry.length >= 2) {
      const coords = el.geometry.map((pt) => [pt.lon, pt.lat]);
      const first = coords[0];
      const last = coords[coords.length - 1];
      const isClosed =
        coords.length >= 4 && first[0] === last[0] && first[1] === last[1] && Boolean(el.tags?.building || el.tags?.amenity);

      features.push({
        type: 'Feature',
        geometry: isClosed
          ? { type: 'Polygon', coordinates: [coords] }
          : { type: 'LineString', coordinates: coords },
        properties: props,
      });
    } else if (el.center) {
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [el.center.lon, el.center.lat] },
        properties: props,
      });
    }
  }

  return { type: 'FeatureCollection', features };
}

async function queryOverpass(overpassQuery: string): Promise<OverpassElement[]> {
  const res = await fetch(OVERPASS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': 'ResQ-Intelligence-Adyar-Monitor/1.0',
    },
    body: `data=${encodeURIComponent(overpassQuery)}`,
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) {
    throw new Error(`OpenStreetMap Overpass returned HTTP ${res.status}`);
  }
  const json = (await res.json()) as { elements?: OverpassElement[] };
  return Array.isArray(json.elements) ? json.elements : [];
}

export async function fetchGeospatialImpactLayers(): Promise<Record<ImpactLayerId, ImpactLayerInfo>> {
  const now = Date.now();
  const geeConfigured = Boolean(
    (process.env.GEE_PROJECT_ID || '').trim() &&
      (process.env.GEE_SERVICE_ACCOUNT_JSON || '').trim()
  );

  const bboxStr = `${CORRIDOR_BOUNDS.south},${CORRIDOR_BOUNDS.west},${CORRIDOR_BOUNDS.north},${CORRIDOR_BOUNDS.east}`;

  let roadsLayer: ImpactLayerInfo;
  let buildingsLayer: ImpactLayerInfo;
  let facilitiesLayer: ImpactLayerInfo;

  if (overpassCache && now - overpassCache.timestamp < OVERPASS_CACHE_TTL_MS && overpassCache.layers.affectedRoads) {
    roadsLayer = overpassCache.layers.affectedRoads;
    buildingsLayer = overpassCache.layers.buildingsInfra!;
    facilitiesLayer = overpassCache.layers.emergencyFacilities!;
  } else {
    const [roadsResult, infraResult, facilitiesResult] = await Promise.allSettled([
      queryOverpass(
        `[out:json][timeout:6];(way["highway"~"trunk|primary|secondary|bridge"](${bboxStr}););out geom 250;`
      ),
      queryOverpass(
        `[out:json][timeout:6];(way["bridge"="yes"](${bboxStr});node["power"="substation"](${bboxStr});way["power"="substation"](${bboxStr});node["railway"="station"](${bboxStr}););out geom center 150;`
      ),
      queryOverpass(
        `[out:json][timeout:6];(node["amenity"~"hospital|clinic|fire_station|police|shelter|community_centre"](${bboxStr});way["amenity"~"hospital|clinic|fire_station|police|shelter|community_centre"](${bboxStr}););out center 180;`
      ),
    ]);

    if (roadsResult.status === 'fulfilled') {
      const geojson = overpassToGeoJson(roadsResult.value, 'affectedRoads');
      roadsLayer = {
        id: 'affectedRoads',
        label: 'Affected Roads',
        description:
          'Corridor arterial roads and river bridges (road inundation intersection activates when Sentinel-1 flood extent is available).',
        available: geojson.features.length > 0,
        sourceName: 'OpenStreetMap Overpass API',
        provenance: 'Live Data',
        statusMessage:
          geojson.features.length > 0
            ? `${geojson.features.length} road segments loaded from OpenStreetMap. Flood intersection awaits Sentinel-1 GEE layer.`
            : 'No road geometries returned in study box.',
        featureCount: geojson.features.length,
        geojson,
      };
    } else {
      roadsLayer = {
        id: 'affectedRoads',
        label: 'Affected Roads',
        description:
          'Corridor arterial roads and bridges potentially impacted by Adyar River flooding.',
        available: false,
        sourceName: 'OpenStreetMap Overpass API',
        provenance: 'Live Data',
        statusMessage:
          'Live OSM Overpass road vector query unreachable or timed out from server. Load a local GeoJSON file or inspect Reference Geography crossings on the map.',
        featureCount: 0,
        geojson: null,
      };
    }

    if (infraResult.status === 'fulfilled') {
      const geojson = overpassToGeoJson(infraResult.value, 'buildingsInfra');
      buildingsLayer = {
        id: 'buildingsInfra',
        label: 'Buildings and Infrastructure',
        description:
          'Bridges, power substations, transit stations, and critical corridor infrastructure.',
        available: geojson.features.length > 0,
        sourceName: 'OpenStreetMap Overpass API',
        provenance: 'Live Data',
        statusMessage: `${geojson.features.length} infrastructure features loaded from OpenStreetMap.`,
        featureCount: geojson.features.length,
        geojson,
      };
    } else {
      buildingsLayer = {
        id: 'buildingsInfra',
        label: 'Buildings and Infrastructure',
        description:
          'Structures, bridges, power substations, and public infrastructure along the corridor.',
        available: false,
        sourceName: 'OpenStreetMap Overpass API / Municipal GIS',
        provenance: 'Live Data',
        statusMessage:
          'Live OSM Overpass building & infrastructure feed unreachable from server. Upload a verified GeoJSON footprint layer to display structures.',
        featureCount: 0,
        geojson: null,
      };
    }

    if (facilitiesResult.status === 'fulfilled') {
      const geojson = overpassToGeoJson(facilitiesResult.value, 'emergencyFacilities');
      facilitiesLayer = {
        id: 'emergencyFacilities',
        label: 'Hospitals, Shelters & Emergency Facilities',
        description:
          'Hospitals, clinics, fire stations, police stations, and community relief shelters.',
        available: geojson.features.length > 0,
        sourceName: 'OpenStreetMap Overpass API',
        provenance: 'Live Data',
        statusMessage: `${geojson.features.length} emergency & medical facilities loaded from OpenStreetMap.`,
        featureCount: geojson.features.length,
        geojson,
      };
    } else {
      facilitiesLayer = {
        id: 'emergencyFacilities',
        label: 'Hospitals, Shelters & Emergency Facilities',
        description:
          'Hospitals, clinics, fire stations, police stations, and relief shelters.',
        available: false,
        sourceName: 'OpenStreetMap Overpass API / GCC Relief Registry',
        provenance: 'Live Data',
        statusMessage:
          'Live OSM Overpass facility feed unreachable from server. Upload a verified GeoJSON facility registry to overlay shelters and hospitals.',
        featureCount: 0,
        geojson: null,
      };
    }

    if (
      roadsLayer.available ||
      buildingsLayer.available ||
      facilitiesLayer.available
    ) {
      overpassCache = {
        timestamp: now,
        layers: {
          affectedRoads: roadsLayer,
          buildingsInfra: buildingsLayer,
          emergencyFacilities: facilitiesLayer,
        },
      };
    }
  }

  const floodExtentLayer: ImpactLayerInfo = {
    id: 'floodExtent',
    label: 'Potential Flood Extent',
    description:
      'Sentinel-1 SAR backscatter change detection distinguishing newly inundated zones from permanent water.',
    available: false,
    sourceName: 'COPERNICUS/S1_GRD + JRC GSW (Google Earth Engine)',
    provenance: 'Historical Data',
    statusMessage: geeConfigured
      ? 'Run Sentinel-1 analysis with before-flood and after-flood dates to compute flood extent.'
      : 'Unavailable — Requires Google Earth Engine credentials (GEE_PROJECT_ID & GEE_SERVICE_ACCOUNT_JSON) or an uploaded GeoJSON extent.',
    featureCount: 0,
    geojson: null,
  };

  const populationLayer: ImpactLayerInfo = {
    id: 'populationExposure',
    label: 'Population Exposure',
    description:
      'Estimated residential population exposed inside flooded corridor zones.',
    available: false,
    sourceName: 'WorldPop 100m / Census of India Ward GIS',
    provenance: 'Historical Data',
    statusMessage:
      'Unavailable — External gridded population dataset (WorldPop / Chennai Ward Census GIS) or Earth Engine computation required.',
    featureCount: 0,
    geojson: null,
  };

  return {
    floodExtent: floodExtentLayer,
    affectedRoads: roadsLayer,
    buildingsInfra: buildingsLayer,
    populationExposure: populationLayer,
    emergencyFacilities: facilitiesLayer,
  };
}
