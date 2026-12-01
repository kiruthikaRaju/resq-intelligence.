import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  CORRIDOR_BBOX,
  fetchGeospatialImpactLayers,
  isValidIsoDate,
  querySentinel1Catalog,
  runGoogleEarthEngineFloodDetection,
} from './server/geospatial.ts';
import {
  agentRunsStore,
  executeMultiAgentWorkflow,
  type HumanApprovalStatus,
  type RiskLevel,
} from './server/agents.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-4-hydrogen';
const FALLBACK_MODEL_NAME = 'gemini-3.1-flash-lite';

const CORRIDOR_BOUNDS = {
  south: 12.968,
  west: 80.065,
  north: 13.052,
  east: 80.295,
};

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

type DetectionCategory = 'People' | 'Vehicles' | 'Buildings' | 'Flooding' | 'Roads';
type ConfidenceLevel = 'High' | 'Medium' | 'Low' | 'Uncertain';
type SeverityLevel = 'Critical' | 'Severe' | 'Moderate' | 'Minor' | 'Undetermined';

interface CorridorCoordinates {
  lat: number;
  lng: number;
}

interface CategoryAnalysis {
  detected: boolean;
  approximateCount: string;
  confidence: ConfidenceLevel;
  observations: string;
  uncertainOrOccluded: string;
}

interface DetectionBoundingBox {
  id: string;
  category: DetectionCategory;
  label: string;
  confidence: ConfidenceLevel;
  uncertain: boolean;
  box2d: [number, number, number, number];
}

interface DamageAssessmentResult {
  severityLevel: SeverityLevel;
  inundationDepthEstimate: string;
  accessStatus: string;
  affectedInfrastructure: string[];
  recommendedResponse: string[];
  visualObservations: string;
  confidenceNote: string;
  categories: {
    people: CategoryAnalysis;
    vehicles: CategoryAnalysis;
    buildings: CategoryAnalysis;
    flooding: CategoryAnalysis;
    roads: CategoryAnalysis;
  };
  detections: DetectionBoundingBox[];
  analyzedAt: string;
  model: string;
}

interface IncidentRecord {
  id: string;
  sectorId: string;
  sectorName: string;
  locationDetail: string;
  coordinates: CorridorCoordinates | null;
  incidentDate: string;
  incidentTime: string;
  description: string;
  imageDataUrl: string | null;
  imageName: string | null;
  imageMimeType: string | null;
  assessmentStatus: 'assessed' | 'pending' | 'error';
  assessment: DamageAssessmentResult | null;
  assessmentError: string | null;
  agentSummary?: {
    runId: string;
    riskLevel: RiskLevel;
    approvalStatus: HumanApprovalStatus;
    updatedAt: string;
  } | null;
  createdAt: string;
}

const incidentStore: IncidentRecord[] = [];
let incidentSequence = 1;

function isValidCorridorCoords(coords: unknown): coords is CorridorCoordinates {
  if (!coords || typeof coords !== 'object') return false;
  const candidate = coords as { lat?: unknown; lng?: unknown };
  if (typeof candidate.lat !== 'number' || typeof candidate.lng !== 'number') {
    return false;
  }
  return (
    Number.isFinite(candidate.lat) &&
    Number.isFinite(candidate.lng) &&
    candidate.lat >= CORRIDOR_BOUNDS.south &&
    candidate.lat <= CORRIDOR_BOUNDS.north &&
    candidate.lng >= CORRIDOR_BOUNDS.west &&
    candidate.lng <= CORRIDOR_BOUNDS.east
  );
}

function nextIncidentId(): string {
  const padded = String(incidentSequence).padStart(3, '0');
  incidentSequence += 1;
  return `RQ-ADY-${padded}`;
}

function extractBase64Payload(
  dataUrlOrBase64: string,
  fallbackMime: string
): { mimeType: string; data: string } | null {
  const trimmed = dataUrlOrBase64.trim();
  const dataUrlMatch = /^data:([a-zA-Z0-9/+.-]+);base64,(.+)$/.exec(trimmed);
  if (dataUrlMatch) {
    const rawMime = dataUrlMatch[1].toLowerCase();
    const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    return {
      mimeType: normalizedMime,
      data: dataUrlMatch[2],
    };
  }
  if (trimmed.length > 0) {
    const rawMime = (fallbackMime || 'image/jpeg').toLowerCase();
    const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    return {
      mimeType: normalizedMime,
      data: trimmed,
    };
  }
  return null;
}

function normalizeConfidence(value: unknown): ConfidenceLevel {
  const valid: ConfidenceLevel[] = ['High', 'Medium', 'Low', 'Uncertain'];
  if (typeof value === 'string' && valid.includes(value as ConfidenceLevel)) {
    return value as ConfidenceLevel;
  }
  return 'Uncertain';
}

function normalizeCategory(
  raw: unknown,
  fallbackName: string
): CategoryAnalysis {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const detected = typeof obj.detected === 'boolean' ? obj.detected : false;
  const approximateCount =
    typeof obj.approximateCount === 'string' && obj.approximateCount.trim()
      ? obj.approximateCount.trim()
      : detected
        ? 'Uncertain'
        : '0';
  const confidence = normalizeConfidence(obj.confidence);
  const observations =
    typeof obj.observations === 'string' && obj.observations.trim()
      ? obj.observations.trim()
      : `No ${fallbackName.toLowerCase()} clearly observed in the submitted image.`;
  const uncertainOrOccluded =
    typeof obj.uncertainOrOccluded === 'string' && obj.uncertainOrOccluded.trim()
      ? obj.uncertainOrOccluded.trim()
      : 'None noted';

  return {
    detected,
    approximateCount,
    confidence,
    observations,
    uncertainOrOccluded,
  };
}

function normalizeDetections(rawDetections: unknown): DetectionBoundingBox[] {
  if (!Array.isArray(rawDetections)) return [];
  const validCategories: DetectionCategory[] = [
    'People',
    'Vehicles',
    'Buildings',
    'Flooding',
    'Roads',
  ];

  const results: DetectionBoundingBox[] = [];
  for (let i = 0; i < rawDetections.length && results.length < 30; i += 1) {
    const item = rawDetections[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawCat = typeof obj.category === 'string' ? obj.category.trim() : '';
    const category = validCategories.find(
      (c) => c.toLowerCase() === rawCat.toLowerCase()
    );
    if (!category) continue;

    const rawBox = obj.box_2d ?? obj.box2d;
    if (!Array.isArray(rawBox) || rawBox.length !== 4) continue;

    const nums = rawBox.map((n) => Number(n));
    if (nums.some((n) => !Number.isFinite(n))) continue;

    const ymin = Math.max(0, Math.min(1000, Math.round(nums[0])));
    const xmin = Math.max(0, Math.min(1000, Math.round(nums[1])));
    const ymax = Math.max(0, Math.min(1000, Math.round(nums[2])));
    const xmax = Math.max(0, Math.min(1000, Math.round(nums[3])));

    if (ymax - ymin < 8 || xmax - xmin < 8) continue;

    const confidence = normalizeConfidence(obj.confidence);
    const uncertain =
      typeof obj.uncertain === 'boolean'
        ? obj.uncertain
        : confidence === 'Low' || confidence === 'Uncertain';

    const label =
      typeof obj.label === 'string' && obj.label.trim()
        ? obj.label.trim()
        : category;

    results.push({
      id: `det-${results.length + 1}`,
      category,
      label,
      confidence,
      uncertain,
      box2d: [ymin, xmin, ymax, xmax],
    });
  }

  return results;
}

const categorySchema = {
  type: Type.OBJECT,
  properties: {
    detected: {
      type: Type.BOOLEAN,
      description: 'True if any objects/regions in this category are visible or tentatively spotted.',
    },
    approximateCount: {
      type: Type.STRING,
      description:
        'Approximate count or extent (e.g., "4", "~6-8", "2 cars, 1 bus", "Extensive (~60% of frame)", "0", or "Uncertain").',
    },
    confidence: {
      type: Type.STRING,
      description: 'Confidence level: High, Medium, Low, or Uncertain.',
    },
    observations: {
      type: Type.STRING,
      description:
        'Factual visual description strictly grounded in the photograph. Note submersion, damage, or blockage.',
    },
    uncertainOrOccluded: {
      type: Type.STRING,
      description:
        'Explicit note about any partially hidden, blurred, dark, submerged, or ambiguous objects. Use "None noted" if visibility is clear.',
    },
  },
  required: [
    'detected',
    'approximateCount',
    'confidence',
    'observations',
    'uncertainOrOccluded',
  ],
};

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (raw.includes('GEMINI_API_KEY')) {
    return { status: 503, message: raw };
  }
  try {
    const parsed = JSON.parse(raw) as { error?: { code?: number; message?: string; status?: string } };
    if (parsed?.error?.message) {
      const code = parsed.error.code;
      if (code === 503 || parsed.error.status === 'UNAVAILABLE') {
        return {
          status: 503,
          message: 'Gemini vision service is temporarily experiencing high demand. Please retry in a few moments.',
        };
      }
      if (code === 429 || parsed.error.status === 'RESOURCE_EXHAUSTED') {
        return {
          status: 429,
          message: 'Gemini API rate limit reached. Please wait briefly and try again.',
        };
      }
      if (code === 400 || parsed.error.status === 'INVALID_ARGUMENT') {
        return {
          status: 400,
          message: 'The uploaded image could not be processed by Gemini. Try a standard JPG, PNG, or WEBP photograph.',
        };
      }
      return { status: 502, message: parsed.error.message };
    }
  } catch {
    // Not JSON error string
  }
  return {
    status: 502,
    message: raw || 'Unexpected error during Gemini image analysis.',
  };
}

function isTransientGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const name = err instanceof Error ? err.name : '';
  return (
    name === 'AbortError' ||
    name === 'TimeoutError' ||
    msg.includes('aborted') ||
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('429') ||
    msg.includes('high demand')
  );
}

async function runGeminiFloodAnalysis(params: {
  imageBase64: string;
  mimeType: string;
  sectorName?: string;
  locationDetail?: string;
  coordinates?: CorridorCoordinates | null;
  incidentDate?: string;
  incidentTime?: string;
  description?: string;
}): Promise<DamageAssessmentResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your API key in Settings > Secrets to enable AI flood image analysis.'
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const contextLines: string[] = [
    'Analyze this uploaded photograph for flood damage and emergency response in the Adyar River flood corridor, Chennai, Tamil Nadu, India.',
  ];
  if (params.sectorName) contextLines.push(`Corridor Sector: ${params.sectorName}`);
  if (params.locationDetail) contextLines.push(`Location Detail: ${params.locationDetail}`);
  if (params.coordinates) {
    contextLines.push(
      `Reported Corridor Coordinates: ${params.coordinates.lat}, ${params.coordinates.lng}`
    );
  }
  if (params.incidentDate) {
    contextLines.push(
      `Incident Date & Time: ${params.incidentDate} ${params.incidentTime || ''}`.trim()
    );
  }
  if (params.description) contextLines.push(`Field Description: ${params.description}`);

  contextLines.push(
    '',
    'Required detection & analysis categories:',
    '1. People: individuals, pedestrians, motorists, or potentially stranded groups.',
    '2. Vehicles: cars, buses, motorcycles/two-wheelers, auto-rickshaws, trucks, or submerged vehicles.',
    '3. Buildings: residential/commercial structures, boundary walls, and any visible structural or flood damage.',
    '4. Flooding: standing or flowing floodwater, water-covered surfaces, depth cues, debris/turbidity.',
    '5. Roads: flooded, submerged, eroded, or debris-blocked roads, bridges, and approaches.',
    '',
    'Important rules:',
    '- Base all counts and observations strictly on what is visible in the photograph.',
    '- Do NOT invent detections, coordinates, or sensor telemetry.',
    '- Whenever objects are partially submerged, occluded, distant, dark, or ambiguous, clearly report the uncertainty in uncertainOrOccluded and set confidence to Low or Uncertain.',
    '- For visual bounding-box annotations (detections), return box_2d as [ymin, xmin, ymax, xmax] in normalized 0..1000 coordinates for the clearly visible or tentatively identifiable regions/objects across the 5 categories. Set uncertain=true if the object is partially hidden or ambiguous. Omit bounding boxes if no object can be reasonably localized.'
  );

  const requestParams = {
    model: MODEL_NAME,
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: params.mimeType,
            data: params.imageBase64,
          },
        },
        {
          text: contextLines.join('\n'),
        },
      ],
    },
    config: {
      systemInstruction:
        'You are an emergency flood-image visual analyst supporting municipal response along the Adyar River flood corridor in Chennai, Tamil Nadu. ' +
        'Perform structured object & hazard analysis across People, Vehicles, Buildings, Flooding, and Roads. ' +
        'Report uncertain or partially hidden objects honestly rather than fabricating detections. Never invent GPS coordinates, gauge readings, or live satellite data.',
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.LOW,
      },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          severityLevel: {
            type: Type.STRING,
            description:
              'Overall flood impact classification. Must be exactly one of: Critical, Severe, Moderate, Minor, Undetermined.',
          },
          inundationDepthEstimate: {
            type: Type.STRING,
            description:
              'Estimated water depth inferred from visible reference cues (e.g., wheels, curbs, doorways), or "Not determinable from image".',
          },
          accessStatus: {
            type: Type.STRING,
            description:
              'Roadway/bridge passability assessment (e.g., Impassable to light vehicles, Boat/high-clearance access only, Partially passable, Not determinable).',
          },
          affectedInfrastructure: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'List of visibly affected infrastructure elements or assets.',
          },
          recommendedResponse: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '3 to 5 concrete emergency response or field verification actions.',
          },
          visualObservations: {
            type: Type.STRING,
            description: 'Concise overall summary of flood scene conditions visible in the image.',
          },
          confidenceNote: {
            type: Type.STRING,
            description: 'Note on image clarity, lighting, occlusion, or limitations requiring field verification.',
          },
          categories: {
            type: Type.OBJECT,
            properties: {
              people: categorySchema,
              vehicles: categorySchema,
              buildings: categorySchema,
              flooding: categorySchema,
              roads: categorySchema,
            },
            required: ['people', 'vehicles', 'buildings', 'flooding', 'roads'],
          },
          detections: {
            type: Type.ARRAY,
            description:
              'Visual bounding-box annotations in normalized 0..1000 image coordinates [ymin, xmin, ymax, xmax].',
            items: {
              type: Type.OBJECT,
              properties: {
                category: {
                  type: Type.STRING,
                  description: 'Must be one of: People, Vehicles, Buildings, Flooding, Roads.',
                },
                label: {
                  type: Type.STRING,
                  description: 'Short descriptive label for the localized region or object.',
                },
                confidence: {
                  type: Type.STRING,
                  description: 'High, Medium, Low, or Uncertain.',
                },
                uncertain: {
                  type: Type.BOOLEAN,
                  description: 'True if object is partially hidden, submerged, blurry, or tentative.',
                },
                box_2d: {
                  type: Type.ARRAY,
                  items: { type: Type.INTEGER },
                  description: '4 integers [ymin, xmin, ymax, xmax] normalized from 0 to 1000.',
                },
              },
              required: ['category', 'label', 'confidence', 'uncertain', 'box_2d'],
            },
          },
        },
        required: [
          'severityLevel',
          'inundationDepthEstimate',
          'accessStatus',
          'affectedInfrastructure',
          'recommendedResponse',
          'visualObservations',
          'confidenceNote',
          'categories',
          'detections',
        ],
      },
    },
  };

  let response: Awaited<ReturnType<typeof ai.models.generateContent>> | undefined;
  let usedModel = MODEL_NAME;
  const attempts: Array<{ model: string; delayMs: number }> = [
    { model: MODEL_NAME, delayMs: 0 },
    { model: MODEL_NAME, delayMs: 700 },
    { model: FALLBACK_MODEL_NAME, delayMs: 400 },
  ];

  let lastError: unknown;
  for (const step of attempts) {
    if (step.delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, step.delayMs));
    }
    try {
      usedModel = step.model;
      response = await ai.models.generateContent({
        ...requestParams,
        model: step.model,
        config: {
          ...requestParams.config,
          abortSignal: AbortSignal.timeout(20000),
        },
      });
      lastError = undefined;
      break;
    } catch (err: unknown) {
      lastError = err;
      if (!isTransientGeminiError(err)) {
        throw err;
      }
    }
  }

  if (lastError !== undefined) {
    throw lastError;
  }

  const rawText = (response?.text ?? '').trim();
  if (!rawText) {
    throw new Error('The AI vision service returned an empty response. Please try again.');
  }

  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  const validSeverities: SeverityLevel[] = [
    'Critical',
    'Severe',
    'Moderate',
    'Minor',
    'Undetermined',
  ];
  const severityLevel = validSeverities.includes(parsed.severityLevel as SeverityLevel)
    ? (parsed.severityLevel as SeverityLevel)
    : 'Undetermined';

  const rawCategories =
    parsed.categories && typeof parsed.categories === 'object'
      ? (parsed.categories as Record<string, unknown>)
      : {};

  return {
    severityLevel,
    inundationDepthEstimate:
      typeof parsed.inundationDepthEstimate === 'string' &&
      parsed.inundationDepthEstimate.trim()
        ? parsed.inundationDepthEstimate.trim()
        : 'Not determinable from image',
    accessStatus:
      typeof parsed.accessStatus === 'string' && parsed.accessStatus.trim()
        ? parsed.accessStatus.trim()
        : 'Field verification required',
    affectedInfrastructure: Array.isArray(parsed.affectedInfrastructure)
      ? parsed.affectedInfrastructure.filter(
          (item): item is string => typeof item === 'string' && item.trim().length > 0
        )
      : [],
    recommendedResponse: Array.isArray(parsed.recommendedResponse)
      ? parsed.recommendedResponse.filter(
          (item): item is string => typeof item === 'string' && item.trim().length > 0
        )
      : [],
    visualObservations:
      typeof parsed.visualObservations === 'string' && parsed.visualObservations.trim()
        ? parsed.visualObservations.trim()
        : 'No visual observations returned.',
    confidenceNote:
      typeof parsed.confidenceNote === 'string' && parsed.confidenceNote.trim()
        ? parsed.confidenceNote.trim()
        : 'Visual estimate from submitted photograph; verify on ground prior to dispatch.',
    categories: {
      people: normalizeCategory(rawCategories.people, 'People'),
      vehicles: normalizeCategory(rawCategories.vehicles, 'Vehicles'),
      buildings: normalizeCategory(rawCategories.buildings, 'Buildings'),
      flooding: normalizeCategory(rawCategories.flooding, 'Floodwater'),
      roads: normalizeCategory(rawCategories.roads, 'Roads'),
    },
    detections: normalizeDetections(parsed.detections),
    analyzedAt: new Date().toISOString(),
    model: usedModel,
  };
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '18mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'resq-intelligence',
      studyArea: 'Adyar River Flood Corridor, Chennai, Tamil Nadu, India',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      earthEngineConfigured: Boolean(
        (process.env.GEE_PROJECT_ID || '').trim() &&
          (process.env.GEE_SERVICE_ACCOUNT_JSON || '').trim()
      ),
    });
  });

  app.post('/api/geospatial/validate-location', (req, res) => {
    const coords = req.body?.coordinates;
    if (!isValidCorridorCoords(coords)) {
      res.status(400).json({
        valid: false,
        error:
          'Coordinates must fall within the Adyar River flood corridor study bounds (12.968°N–13.052°N, 80.065°E–80.295°E).',
      });
      return;
    }
    res.json({
      valid: true,
      coordinates: {
        lat: Number(coords.lat.toFixed(6)),
        lng: Number(coords.lng.toFixed(6)),
      },
    });
  });

  app.get('/api/geospatial/layers', async (_req, res) => {
    try {
      const layers = await fetchGeospatialImpactLayers();
      res.json({
        studyArea: 'Adyar River Flood Corridor, Chennai, Tamil Nadu, India',
        bbox: CORRIDOR_BBOX,
        fetchedAt: new Date().toISOString(),
        layers,
      });
    } catch (err: unknown) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to retrieve geospatial impact layers.',
      });
    }
  });

  app.post('/api/satellite/analyze', async (req, res) => {
    const body = req.body ?? {};
    const beforeStart = body.beforeStart;
    const beforeEnd = body.beforeEnd;
    const afterStart = body.afterStart;
    const afterEnd = body.afterEnd;

    if (
      !isValidIsoDate(beforeStart) ||
      !isValidIsoDate(beforeEnd) ||
      !isValidIsoDate(afterStart) ||
      !isValidIsoDate(afterEnd)
    ) {
      res.status(400).json({
        error: 'Valid YYYY-MM-DD dates are required for before-flood and after-flood windows.',
      });
      return;
    }

    if (beforeStart > beforeEnd || afterStart > afterEnd) {
      res.status(400).json({
        error: 'Each date window start date must be on or before its end date.',
      });
      return;
    }

    try {
      const catalog = await querySentinel1Catalog({
        beforeStart,
        beforeEnd,
        afterStart,
        afterEnd,
      });

      const earthEngine = await runGoogleEarthEngineFloodDetection({
        beforeStart,
        beforeEnd,
        afterStart,
        afterEnd,
        hasBeforeAndAfterScenes:
          catalog.beforeScenes.length > 0 && catalog.afterScenes.length > 0,
      });

      res.json({
        studyArea: 'Adyar River Flood Corridor, Chennai, Tamil Nadu, India',
        bbox: CORRIDOR_BBOX,
        beforeRange: { start: beforeStart, end: beforeEnd },
        afterRange: { start: afterStart, end: afterEnd },
        stacStatus: catalog.status,
        stacError: catalog.error,
        beforeScenes: catalog.beforeScenes,
        afterScenes: catalog.afterScenes,
        earthEngine,
        queriedAt: new Date().toISOString(),
      });
    } catch (err: unknown) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : 'Sentinel-1 satellite monitoring query failed.',
      });
    }
  });

  app.get('/api/incidents', (_req, res) => {
    res.json({ incidents: incidentStore });
  });

  app.post('/api/incidents', (req, res) => {
    const body = req.body ?? {};
    const sectorId = typeof body.sectorId === 'string' ? body.sectorId.trim() : '';
    const sectorName = typeof body.sectorName === 'string' ? body.sectorName.trim() : '';
    const locationDetail =
      typeof body.locationDetail === 'string' ? body.locationDetail.trim() : '';
    const incidentDate =
      typeof body.incidentDate === 'string' ? body.incidentDate.trim() : '';
    const incidentTime =
      typeof body.incidentTime === 'string' ? body.incidentTime.trim() : '';
    const description =
      typeof body.description === 'string' ? body.description.trim() : '';

    if (!sectorId || !sectorName || !locationDetail || !incidentDate || !description) {
      res.status(400).json({
        error: 'Sector, location detail, incident date, and description are required.',
      });
      return;
    }

    let coordinates: CorridorCoordinates | null = null;
    if (body.coordinates !== null && body.coordinates !== undefined) {
      if (!isValidCorridorCoords(body.coordinates)) {
        res.status(400).json({
          error: 'Coordinates must fall within the Adyar River flood corridor study bounds.',
        });
        return;
      }
      coordinates = {
        lat: Number(body.coordinates.lat.toFixed(6)),
        lng: Number(body.coordinates.lng.toFixed(6)),
      };
    }

    const attachedAssessment =
      body.assessment && typeof body.assessment === 'object'
        ? (body.assessment as DamageAssessmentResult)
        : null;

    const record: IncidentRecord = {
      id: nextIncidentId(),
      sectorId,
      sectorName,
      locationDetail,
      coordinates,
      incidentDate,
      incidentTime: incidentTime || '00:00',
      description,
      imageDataUrl: typeof body.imageDataUrl === 'string' ? body.imageDataUrl : null,
      imageName: typeof body.imageName === 'string' ? body.imageName : null,
      imageMimeType: typeof body.imageMimeType === 'string' ? body.imageMimeType : null,
      assessmentStatus: attachedAssessment ? 'assessed' : 'pending',
      assessment: attachedAssessment,
      assessmentError: null,
      agentSummary: null,
      createdAt: new Date().toISOString(),
    };

    incidentStore.unshift(record);
    res.status(201).json({ incident: record });
  });

  app.delete('/api/incidents/:id', (req, res) => {
    const idx = incidentStore.findIndex((item) => item.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Incident record not found.' });
      return;
    }
    incidentStore.splice(idx, 1);
    res.json({ deleted: true });
  });

  // Standalone Flood Image Analysis endpoint (does not require incident form completion first)
  app.post('/api/analyze-image', async (req, res) => {
    const body = req.body ?? {};
    const imageDataUrl = typeof body.imageDataUrl === 'string' ? body.imageDataUrl : '';
    const imageMimeType =
      typeof body.imageMimeType === 'string' ? body.imageMimeType : 'image/jpeg';

    if (!imageDataUrl) {
      res.status(400).json({
        error: 'Please upload a flood photograph (JPG, JPEG, PNG, or WEBP) before analyzing.',
      });
      return;
    }

    const parsedImage = extractBase64Payload(imageDataUrl, imageMimeType);
    if (!parsedImage) {
      res.status(400).json({ error: 'Uploaded image could not be decoded.' });
      return;
    }

    if (!ALLOWED_IMAGE_MIME_TYPES.has(parsedImage.mimeType)) {
      res.status(400).json({
        error: 'Unsupported image format. Only JPG, JPEG, PNG, and WEBP images are supported.',
      });
      return;
    }

    let coordinates: CorridorCoordinates | null = null;
    if (body.coordinates !== null && body.coordinates !== undefined) {
      if (isValidCorridorCoords(body.coordinates)) {
        coordinates = {
          lat: Number(body.coordinates.lat.toFixed(6)),
          lng: Number(body.coordinates.lng.toFixed(6)),
        };
      }
    }

    try {
      const assessment = await runGeminiFloodAnalysis({
        imageBase64: parsedImage.data,
        mimeType: parsedImage.mimeType,
        sectorName: typeof body.sectorName === 'string' ? body.sectorName.trim() : undefined,
        locationDetail:
          typeof body.locationDetail === 'string' ? body.locationDetail.trim() : undefined,
        coordinates,
        incidentDate:
          typeof body.incidentDate === 'string' ? body.incidentDate.trim() : undefined,
        incidentTime:
          typeof body.incidentTime === 'string' ? body.incidentTime.trim() : undefined,
        description:
          typeof body.description === 'string' ? body.description.trim() : undefined,
      });

      res.json({ assessment });
    } catch (err: unknown) {
      const formatted = formatGeminiError(err);
      console.error('Gemini analyze-image error:', err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Full Incident Assessment + Log persistence endpoint
  app.post('/api/assess', async (req, res) => {
    const body = req.body ?? {};
    const sectorId = typeof body.sectorId === 'string' ? body.sectorId.trim() : '';
    const sectorName = typeof body.sectorName === 'string' ? body.sectorName.trim() : '';
    const locationDetail =
      typeof body.locationDetail === 'string' ? body.locationDetail.trim() : '';
    const incidentDate =
      typeof body.incidentDate === 'string' ? body.incidentDate.trim() : '';
    const incidentTime =
      typeof body.incidentTime === 'string' ? body.incidentTime.trim() : '';
    const description =
      typeof body.description === 'string' ? body.description.trim() : '';
    const imageDataUrl = typeof body.imageDataUrl === 'string' ? body.imageDataUrl : '';
    const imageName = typeof body.imageName === 'string' ? body.imageName : null;
    const imageMimeType =
      typeof body.imageMimeType === 'string' ? body.imageMimeType : 'image/jpeg';
    const existingIncidentId =
      typeof body.incidentId === 'string' ? body.incidentId.trim() : '';

    if (!sectorId || !sectorName || !locationDetail || !incidentDate || !description) {
      res.status(400).json({
        error:
          'Please complete sector, location detail, date, and description before logging assessment.',
      });
      return;
    }

    if (!imageDataUrl) {
      res.status(400).json({
        error: 'A flood-related photograph is required to run AI visual damage assessment.',
      });
      return;
    }

    let coordinates: CorridorCoordinates | null = null;
    if (body.coordinates !== null && body.coordinates !== undefined) {
      if (!isValidCorridorCoords(body.coordinates)) {
        res.status(400).json({
          error: 'Coordinates must fall within the Adyar River flood corridor study bounds.',
        });
        return;
      }
      coordinates = {
        lat: Number(body.coordinates.lat.toFixed(6)),
        lng: Number(body.coordinates.lng.toFixed(6)),
      };
    }

    const parsedImage = extractBase64Payload(imageDataUrl, imageMimeType);
    if (!parsedImage) {
      res.status(400).json({ error: 'Uploaded image could not be decoded.' });
      return;
    }

    if (!ALLOWED_IMAGE_MIME_TYPES.has(parsedImage.mimeType)) {
      res.status(400).json({
        error: 'Unsupported image format. Only JPG, JPEG, PNG, and WEBP images are supported.',
      });
      return;
    }

    try {
      const assessment = await runGeminiFloodAnalysis({
        imageBase64: parsedImage.data,
        mimeType: parsedImage.mimeType,
        sectorName,
        locationDetail,
        coordinates,
        incidentDate,
        incidentTime,
        description,
      });

      let savedIncident: IncidentRecord | undefined;
      if (existingIncidentId) {
        const existing = incidentStore.find((item) => item.id === existingIncidentId);
        if (existing) {
          existing.sectorId = sectorId;
          existing.sectorName = sectorName;
          existing.locationDetail = locationDetail;
          existing.coordinates = coordinates;
          existing.incidentDate = incidentDate;
          existing.incidentTime = incidentTime || '00:00';
          existing.description = description;
          existing.imageDataUrl = imageDataUrl;
          existing.imageName = imageName;
          existing.imageMimeType = parsedImage.mimeType;
          existing.assessmentStatus = 'assessed';
          existing.assessment = assessment;
          existing.assessmentError = null;
          savedIncident = existing;
        }
      }

      if (!savedIncident) {
        savedIncident = {
          id: nextIncidentId(),
          sectorId,
          sectorName,
          locationDetail,
          coordinates,
          incidentDate,
          incidentTime: incidentTime || '00:00',
          description,
          imageDataUrl,
          imageName,
          imageMimeType: parsedImage.mimeType,
          assessmentStatus: 'assessed',
          assessment,
          assessmentError: null,
          agentSummary: null,
          createdAt: new Date().toISOString(),
        };
        incidentStore.unshift(savedIncident);
      }

      res.json({
        incident: savedIncident,
        assessment,
      });
    } catch (err: unknown) {
      const formatted = formatGeminiError(err);
      console.error('Gemini assessment error:', err);
      res.status(formatted.status).json({
        error: `AI assessment failed: ${formatted.message}`,
      });
    }
  });

  // =========================================================================
  // Multi-Agent Emergency Response System Endpoints
  // =========================================================================
  app.get('/api/agents/runs', (_req, res) => {
    res.json({ runs: agentRunsStore });
  });

  app.post('/api/agents/run', async (req, res) => {
    const body = req.body ?? {};
    const incidentId =
      typeof body.incidentId === 'string' && body.incidentId.trim()
        ? body.incidentId.trim()
        : null;
    const sectorId = typeof body.sectorId === 'string' ? body.sectorId.trim() : '';
    const sectorName = typeof body.sectorName === 'string' ? body.sectorName.trim() : '';
    const locationDetail =
      typeof body.locationDetail === 'string' && body.locationDetail.trim()
        ? body.locationDetail.trim()
        : sectorName || 'Adyar Corridor Location';
    const incidentDate =
      typeof body.incidentDate === 'string' && body.incidentDate.trim()
        ? body.incidentDate.trim()
        : new Date().toISOString().slice(0, 10);
    const incidentTime =
      typeof body.incidentTime === 'string' && body.incidentTime.trim()
        ? body.incidentTime.trim()
        : new Date().toTimeString().slice(0, 5);
    const description =
      typeof body.description === 'string' && body.description.trim()
        ? body.description.trim()
        : 'Field flood report submitted for Adyar River corridor multi-agent assessment.';

    if (!sectorId || !sectorName) {
      res.status(400).json({
        error: 'A valid Adyar River corridor sector is required to run the multi-agent pipeline.',
      });
      return;
    }

    let coordinates: CorridorCoordinates | null = null;
    if (body.coordinates !== null && body.coordinates !== undefined) {
      const rawCoords = body.coordinates as { lat?: unknown; lng?: unknown };
      if (
        typeof rawCoords !== 'object' ||
        typeof rawCoords.lat !== 'number' ||
        typeof rawCoords.lng !== 'number' ||
        !Number.isFinite(rawCoords.lat) ||
        !Number.isFinite(rawCoords.lng)
      ) {
        res.status(400).json({
          error: 'Coordinates must contain finite numeric lat and lng values.',
        });
        return;
      }
      coordinates = {
        lat: Number(rawCoords.lat.toFixed(6)),
        lng: Number(rawCoords.lng.toFixed(6)),
      };
    }

    let imageBase64: string | null = null;
    let imageMimeType: string | null = null;
    const rawImageDataUrl =
      typeof body.imageDataUrl === 'string' ? body.imageDataUrl.trim() : '';
    const rawMime =
      typeof body.imageMimeType === 'string' ? body.imageMimeType : 'image/jpeg';

    if (rawImageDataUrl) {
      const parsedImage = extractBase64Payload(rawImageDataUrl, rawMime);
      if (!parsedImage) {
        res.status(400).json({ error: 'Uploaded image could not be decoded.' });
        return;
      }
      if (!ALLOWED_IMAGE_MIME_TYPES.has(parsedImage.mimeType)) {
        res.status(400).json({
          error: 'Unsupported image format. Only JPG, JPEG, PNG, and WEBP images are supported.',
        });
        return;
      }
      imageBase64 = parsedImage.data;
      imageMimeType = parsedImage.mimeType;
    }

    const existingVisionResult =
      body.existingVisionResult && typeof body.existingVisionResult === 'object'
        ? (body.existingVisionResult as Record<string, unknown>)
        : null;

    const rawSat =
      body.satelliteContext && typeof body.satelliteContext === 'object'
        ? (body.satelliteContext as Record<string, unknown>)
        : null;
    const satelliteContext = rawSat
      ? {
          beforeCount:
            typeof rawSat.beforeCount === 'number' && Number.isFinite(rawSat.beforeCount)
              ? rawSat.beforeCount
              : 0,
          afterCount:
            typeof rawSat.afterCount === 'number' && Number.isFinite(rawSat.afterCount)
              ? rawSat.afterCount
              : 0,
          geeStatus: typeof rawSat.geeStatus === 'string' ? rawSat.geeStatus : 'unknown',
          newlyInundatedSqKm:
            typeof rawSat.newlyInundatedSqKm === 'number' &&
            Number.isFinite(rawSat.newlyInundatedSqKm)
              ? rawSat.newlyInundatedSqKm
              : null,
        }
      : null;

    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    const writeEvent = (event: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`${JSON.stringify(event)}\n`);
      }
    };

    try {
      const run = await executeMultiAgentWorkflow(
        {
          incidentId,
          sectorId,
          sectorName,
          locationDetail,
          coordinates,
          incidentDate,
          incidentTime,
          description,
          imageBase64,
          imageMimeType,
          existingVisionResult,
          satelliteContext,
          runVisionAnalysis: async (params) => {
            const result = await runGeminiFloodAnalysis(params);
            return result as unknown as Record<string, unknown>;
          },
        },
        writeEvent
      );

      if (run.incidentId) {
        const linked = incidentStore.find((item) => item.id === run.incidentId);
        if (linked) {
          if (!linked.assessment && run.visionResult) {
            linked.assessment = run.visionResult as unknown as DamageAssessmentResult;
            linked.assessmentStatus = 'assessed';
            linked.assessmentError = null;
          }
          linked.agentSummary = {
            runId: run.runId,
            riskLevel: run.riskResult?.riskLevel ?? 'Low',
            approvalStatus: run.approval.status,
            updatedAt: run.completedAt ?? new Date().toISOString(),
          };
        }
      }

      if (!res.writableEnded) {
        res.end();
      }
    } catch (err: unknown) {
      console.error('Multi-agent pipeline error:', err);
      writeEvent({
        type: 'run_error',
        error:
          err instanceof Error
            ? err.message
            : 'Unexpected server error executing multi-agent pipeline.',
      });
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  app.post('/api/agents/runs/:runId/decision', (req, res) => {
    const run = agentRunsStore.find((item) => item.runId === req.params.runId);
    if (!run) {
      res.status(404).json({ error: 'Multi-agent run record not found.' });
      return;
    }

    const body = req.body ?? {};
    const decision = body.decision;
    if (decision !== 'approved' && decision !== 'rejected') {
      res.status(400).json({
        error: 'Decision must be either "approved" or "rejected".',
      });
      return;
    }

    const decidedBy =
      typeof body.decidedBy === 'string' && body.decidedBy.trim()
        ? body.decidedBy.trim().slice(0, 120)
        : 'Corridor Operations Officer';
    const notes =
      typeof body.notes === 'string' && body.notes.trim()
        ? body.notes.trim().slice(0, 800)
        : null;
    const decidedAt = new Date().toISOString();

    run.approval = {
      status: decision,
      decidedBy,
      notes,
      decidedAt,
    };

    let linkedIncident: IncidentRecord | null = null;
    if (run.incidentId) {
      const found = incidentStore.find((item) => item.id === run.incidentId);
      if (found) {
        found.agentSummary = {
          runId: run.runId,
          riskLevel: run.riskResult?.riskLevel ?? 'Low',
          approvalStatus: decision,
          updatedAt: decidedAt,
        };
        linkedIncident = found;
      }
    }

    res.json({ run, incident: linkedIncident });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ResQ Intelligence server running on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start ResQ Intelligence server:', err);
  process.exit(1);
});
