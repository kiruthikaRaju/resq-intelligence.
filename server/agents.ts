import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { CORRIDOR_BOUNDS, fetchGeospatialImpactLayers } from './geospatial.ts';

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';

export type AgentId = 'vision' | 'geospatial' | 'damage' | 'risk' | 'response';
export type AgentStatus = 'Pending' | 'Processing' | 'Completed' | 'Failed';
export type AgentDataTag = 'Verified Data' | 'AI Estimate' | 'Unavailable Data';
export type RiskLevel = 'Low' | 'Medium' | 'High' | 'Critical';
export type HumanApprovalStatus = 'pending_approval' | 'approved' | 'rejected';

export interface AgentFindingItem {
  label: string;
  value: string;
  classification: AgentDataTag;
}

export interface AgentStepOutput {
  id: AgentId;
  name: string;
  role: string;
  status: AgentStatus;
  startedAt: string | null;
  completedAt: string | null;
  reasoning: string;
  findings: AgentFindingItem[];
  error: string | null;
}

export interface GeospatialAgentPayload {
  withinStudyBoundary: boolean;
  coordinateSource:
    | 'User-Pinned'
    | 'Sector Reference Only'
    | 'Invalid / Outside Bounds';
  validatedCoordinates: { lat: number; lng: number } | null;
  sectorName: string;
  availableLayers: string[];
  unavailableLayers: string[];
  satelliteExtentAvailable: boolean;
  satelliteSummary: string;
}

export interface DamageAssessmentAgentPayload {
  buildingDamageSummary: string;
  roadImpactSummary: string;
  infrastructureImpactSummary: string;
  dataCompletenessNote: string;
}

export interface RiskFactor {
  factor: string;
  assessment: string;
  classification: AgentDataTag;
  weightImpact: 'Low' | 'Moderate' | 'High' | 'Unavailable';
}

export interface RiskPrioritizationPayload {
  riskLevel: RiskLevel;
  explainableFactors: RiskFactor[];
  justification: string;
}

export interface EmergencyResponsePayload {
  rescueTeams: string[];
  shelters: string[];
  medicalSupport: string[];
  evacuationPriorities: string[];
  resourceLimitationsNote: string;
}

export interface MultiAgentRunRecord {
  runId: string;
  incidentId: string | null;
  sectorId: string;
  sectorName: string;
  locationDetail: string;
  coordinates: { lat: number; lng: number } | null;
  incidentDate: string;
  incidentTime: string;
  description: string;
  hasImage: boolean;
  status: 'running' | 'completed' | 'failed';
  createdAt: string;
  completedAt: string | null;
  agents: Record<AgentId, AgentStepOutput>;
  visionResult: Record<string, unknown> | null;
  geospatialResult: GeospatialAgentPayload | null;
  damageResult: DamageAssessmentAgentPayload | null;
  riskResult: RiskPrioritizationPayload | null;
  responseResult: EmergencyResponsePayload | null;
  approval: {
    status: HumanApprovalStatus;
    decidedBy: string | null;
    notes: string | null;
    decidedAt: string | null;
  };
}

export interface AgentExecutionInput {
  incidentId: string | null;
  sectorId: string;
  sectorName: string;
  locationDetail: string;
  coordinates: { lat: number; lng: number } | null;
  incidentDate: string;
  incidentTime: string;
  description: string;
  imageBase64: string | null;
  imageMimeType: string | null;
  existingVisionResult: Record<string, unknown> | null;
  satelliteContext: {
    beforeCount: number;
    afterCount: number;
    geeStatus: string;
    newlyInundatedSqKm: number | null;
  } | null;
  runVisionAnalysis: (params: {
    imageBase64: string;
    mimeType: string;
    sectorName?: string;
    locationDetail?: string;
    coordinates?: { lat: number; lng: number } | null;
    incidentDate?: string;
    incidentTime?: string;
    description?: string;
  }) => Promise<Record<string, unknown>>;
}

const VALID_SECTOR_IDS = new Set([
  'chembarambakkam-outfall',
  'thiruneermalai-anakaputhur',
  'manapakkam-ramapuram',
  'nandambakkam-defence',
  'guindy-ekkaduthangal',
  'saidapet-bridge',
  'kotturpuram-riverview',
  'adyar-estuary',
]);

export const agentRunsStore: MultiAgentRunRecord[] = [];
let runSequence = 1;

function nextRunId(): string {
  const padded = String(runSequence).padStart(3, '0');
  runSequence += 1;
  return `MA-ADY-${padded}`;
}

function isWithinAdyarBounds(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= CORRIDOR_BOUNDS.south &&
    lat <= CORRIDOR_BOUNDS.north &&
    lng >= CORRIDOR_BOUNDS.west &&
    lng <= CORRIDOR_BOUNDS.east
  );
}

function isTransientError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  const name = (err instanceof Error ? err.name : '').toLowerCase();
  return (
    name === 'aborterror' ||
    name === 'timeouterror' ||
    msg.includes('abort') ||
    msg.includes('timeout') ||
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('429') ||
    msg.includes('high demand') ||
    msg.includes('fetch failed')
  );
}

async function generateStructuredJsonWithFallback(params: {
  systemInstruction: string;
  prompt: string;
  responseSchema: Record<string, unknown>;
}): Promise<Record<string, unknown>> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your API key in Settings > Secrets.'
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });

  const attempts = [
    { model: PRIMARY_MODEL, delayMs: 0 },
    { model: PRIMARY_MODEL, delayMs: 650 },
    { model: FALLBACK_MODEL, delayMs: 350 },
    { model: FALLBACK_MODEL, delayMs: 700 },
  ];

  let lastError: unknown;
  for (const step of attempts) {
    if (step.delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, step.delayMs));
    }
    try {
      const response = await ai.models.generateContent({
        model: step.model,
        contents: params.prompt,
        config: {
          systemInstruction: params.systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: params.responseSchema,
          abortSignal: AbortSignal.timeout(25000),
        },
      });
      const text = (response.text ?? '').trim();
      if (!text) {
        throw new Error('Gemini returned an empty structured response.');
      }
      return JSON.parse(text) as Record<string, unknown>;
    } catch (err: unknown) {
      lastError = err;
      if (!isTransientError(err)) {
        throw err;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Gemini reasoning request failed after retries.');
}

function createInitialAgents(): Record<AgentId, AgentStepOutput> {
  return {
    vision: {
      id: 'vision',
      name: 'Vision Agent',
      role: 'Aerial/ground image detection for people, vehicles, buildings, floodwater & damage',
      status: 'Pending',
      startedAt: null,
      completedAt: null,
      reasoning: '',
      findings: [],
      error: null,
    },
    geospatial: {
      id: 'geospatial',
      name: 'Geospatial Agent',
      role: 'Adyar corridor boundary validation & GIS/satellite layer verification',
      status: 'Pending',
      startedAt: null,
      completedAt: null,
      reasoning: '',
      findings: [],
      error: null,
    },
    damage: {
      id: 'damage',
      name: 'Damage Assessment Agent',
      role: 'Building, road & infrastructure damage synthesis across imagery & satellite feeds',
      status: 'Pending',
      startedAt: null,
      completedAt: null,
      reasoning: '',
      findings: [],
      error: null,
    },
    risk: {
      id: 'risk',
      name: 'Risk Prioritization Agent',
      role: 'Explainable Low/Medium/High/Critical risk classification from verified & AI inputs',
      status: 'Pending',
      startedAt: null,
      completedAt: null,
      reasoning: '',
      findings: [],
      error: null,
    },
    response: {
      id: 'response',
      name: 'Emergency Response Agent',
      role: 'Actionable rescue, shelter, medical & evacuation recommendations (approval gated)',
      status: 'Pending',
      startedAt: null,
      completedAt: null,
      reasoning: '',
      findings: [],
      error: null,
    },
  };
}

function cloneRun(run: MultiAgentRunRecord): MultiAgentRunRecord {
  return JSON.parse(JSON.stringify(run)) as MultiAgentRunRecord;
}

export async function executeMultiAgentWorkflow(
  input: AgentExecutionInput,
  emit: (event: Record<string, unknown>) => void
): Promise<MultiAgentRunRecord> {
  const run: MultiAgentRunRecord = {
    runId: nextRunId(),
    incidentId: input.incidentId,
    sectorId: input.sectorId,
    sectorName: input.sectorName,
    locationDetail: input.locationDetail,
    coordinates: input.coordinates,
    incidentDate: input.incidentDate,
    incidentTime: input.incidentTime,
    description: input.description,
    hasImage: Boolean(input.imageBase64 || input.existingVisionResult),
    status: 'running',
    createdAt: new Date().toISOString(),
    completedAt: null,
    agents: createInitialAgents(),
    visionResult: null,
    geospatialResult: null,
    damageResult: null,
    riskResult: null,
    responseResult: null,
    approval: {
      status: 'pending_approval',
      decidedBy: null,
      notes: null,
      decidedAt: null,
    },
  };

  agentRunsStore.unshift(run);
  emit({ type: 'run_started', run: cloneRun(run) });

  const updateAgent = (agentId: AgentId, patch: Partial<AgentStepOutput>) => {
    run.agents[agentId] = {
      ...run.agents[agentId],
      ...patch,
    };
    emit({
      type: 'agent_update',
      runId: run.runId,
      agentId,
      agent: run.agents[agentId],
      run: cloneRun(run),
    });
  };

  // =========================================================================
  // 1. VISION AGENT
  // =========================================================================
  updateAgent('vision', {
    status: 'Processing',
    startedAt: new Date().toISOString(),
  });

  if (input.existingVisionResult) {
    run.visionResult = input.existingVisionResult;
  } else if (input.imageBase64 && input.imageMimeType) {
    try {
      const visionOut = await input.runVisionAnalysis({
        imageBase64: input.imageBase64,
        mimeType: input.imageMimeType,
        sectorName: input.sectorName,
        locationDetail: input.locationDetail,
        coordinates: input.coordinates,
        incidentDate: input.incidentDate,
        incidentTime: input.incidentTime,
        description: input.description,
      });
      run.visionResult = visionOut;
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Vision Agent failed to process the uploaded image.';
      updateAgent('vision', {
        status: 'Failed',
        completedAt: new Date().toISOString(),
        error: msg,
        reasoning: 'Gemini Vision analysis could not complete for the uploaded photograph.',
        findings: [
          {
            label: 'Imagery Analysis',
            value: 'Failed — downstream agents will rely on operator notes and geospatial checks.',
            classification: 'Unavailable Data',
          },
        ],
      });
    }
  } else {
    updateAgent('vision', {
      status: 'Failed',
      completedAt: new Date().toISOString(),
      error: 'No flood photograph was supplied for Vision Agent analysis.',
      reasoning:
        'Vision Agent requires an uploaded JPG, PNG, or WEBP image. No people counts or visual flood detections were invented.',
      findings: [
        {
          label: 'Image Input',
          value: 'Not provided',
          classification: 'Unavailable Data',
        },
      ],
    });
  }

  if (run.visionResult) {
    const cats = (run.visionResult.categories ?? {}) as Record<
      string,
      { approximateCount?: string; confidence?: string; observations?: string }
    >;
    const detections = Array.isArray(run.visionResult.detections)
      ? run.visionResult.detections
      : [];

    updateAgent('vision', {
      status: 'Completed',
      completedAt: new Date().toISOString(),
      reasoning: String(
        run.visionResult.visualObservations ??
          'Processed uploaded image with Gemini Vision.'
      ),
      findings: [
        {
          label: 'People',
          value: `${cats.people?.approximateCount ?? '0'} (${cats.people?.confidence ?? 'Uncertain'})`,
          classification: 'AI Estimate',
        },
        {
          label: 'Vehicles',
          value: `${cats.vehicles?.approximateCount ?? '0'} (${cats.vehicles?.confidence ?? 'Uncertain'})`,
          classification: 'AI Estimate',
        },
        {
          label: 'Buildings',
          value: `${cats.buildings?.approximateCount ?? '0'} (${cats.buildings?.confidence ?? 'Uncertain'})`,
          classification: 'AI Estimate',
        },
        {
          label: 'Floodwater & Roads',
          value: `${cats.flooding?.approximateCount ?? 'Uncertain'} · ${String(run.visionResult.accessStatus ?? 'Unknown')}`,
          classification: 'AI Estimate',
        },
        {
          label: 'Visual Annotations',
          value: `${detections.length} localized bounding box(es)`,
          classification: 'AI Estimate',
        },
      ],
    });
  }

  // =========================================================================
  // 2. GEOSPATIAL AGENT
  // =========================================================================
  updateAgent('geospatial', {
    status: 'Processing',
    startedAt: new Date().toISOString(),
  });

  try {
    const sectorValid = VALID_SECTOR_IDS.has(input.sectorId);
    let withinBounds = sectorValid;
    let coordinateSource: GeospatialAgentPayload['coordinateSource'] = 'Sector Reference Only';

    if (input.coordinates) {
      if (isWithinAdyarBounds(input.coordinates.lat, input.coordinates.lng)) {
        withinBounds = true;
        coordinateSource = 'User-Pinned';
      } else {
        withinBounds = false;
        coordinateSource = 'Invalid / Outside Bounds';
      }
    }

    const layers = await fetchGeospatialImpactLayers();
    const availableLayers: string[] = [];
    const unavailableLayers: string[] = [];

    for (const info of Object.values(layers)) {
      if (info.id === 'floodExtent') {
        if (input.satelliteContext?.geeStatus === 'completed') {
          availableLayers.push(`${info.label} (GEE Sentinel-1)`);
        } else {
          unavailableLayers.push(`${info.label} (GEE credentials/processing required)`);
        }
      } else if (info.available) {
        availableLayers.push(`${info.label} (${info.featureCount} features)`);
      } else {
        unavailableLayers.push(info.label);
      }
    }

    const satelliteExtentAvailable =
      input.satelliteContext?.geeStatus === 'completed';
    const satelliteSummary = input.satelliteContext
      ? `Sentinel-1 STAC catalog: ${input.satelliteContext.beforeCount} before-flood, ${input.satelliteContext.afterCount} after-flood scenes; GEE status: ${input.satelliteContext.geeStatus}${
          input.satelliteContext.newlyInundatedSqKm !== null
            ? ` (${input.satelliteContext.newlyInundatedSqKm} km² newly inundated)`
            : ''
        }.`
      : 'No Sentinel-1 satellite query attached to this incident run.';

    const geoPayload: GeospatialAgentPayload = {
      withinStudyBoundary: withinBounds,
      coordinateSource,
      validatedCoordinates: withinBounds ? input.coordinates : null,
      sectorName: input.sectorName,
      availableLayers,
      unavailableLayers,
      satelliteExtentAvailable,
      satelliteSummary,
    };

    run.geospatialResult = geoPayload;

    if (!withinBounds) {
      updateAgent('geospatial', {
        status: 'Failed',
        completedAt: new Date().toISOString(),
        error:
          'Reported coordinates fall outside the predefined Adyar River flood corridor study boundary (12.968°N–13.052°N, 80.065°E–80.295°E).',
        reasoning:
          'Location validation rejected out-of-corridor coordinates without substituting or inventing new coordinates.',
        findings: [
          {
            label: 'Boundary Validation',
            value: 'Outside Adyar River study boundary',
            classification: 'Verified Data',
          },
        ],
      });
    } else {
      updateAgent('geospatial', {
        status: 'Completed',
        completedAt: new Date().toISOString(),
        reasoning: `Location validated within the Adyar River study corridor (${coordinateSource}). Checked ${
          availableLayers.length + unavailableLayers.length
        } impact layers: ${availableLayers.length} available, ${unavailableLayers.length} unavailable.`,
        findings: [
          {
            label: 'Corridor Boundary Check',
            value: `Valid (${input.sectorName} · ${coordinateSource})`,
            classification: 'Verified Data',
          },
          {
            label: 'Coordinates',
            value: input.coordinates
              ? `${input.coordinates.lat.toFixed(5)}°N, ${input.coordinates.lng.toFixed(5)}°E`
              : 'No user-pinned coordinates (sector-level location only)',
            classification: input.coordinates ? 'Verified Data' : 'Unavailable Data',
          },
          {
            label: 'Available GIS Layers',
            value:
              availableLayers.length > 0
                ? availableLayers.join('; ')
                : 'Reference Corridor Geometry only',
            classification: availableLayers.length > 0 ? 'Verified Data' : 'Unavailable Data',
          },
          {
            label: 'Unavailable External Datasets',
            value: unavailableLayers.join('; '),
            classification: 'Unavailable Data',
          },
          {
            label: 'Satellite Flood Extent',
            value: satelliteSummary,
            classification: satelliteExtentAvailable ? 'Verified Data' : 'Unavailable Data',
          },
        ],
      });
    }
  } catch (err: unknown) {
    updateAgent('geospatial', {
      status: 'Failed',
      completedAt: new Date().toISOString(),
      error: err instanceof Error ? err.message : 'Geospatial validation failed.',
      reasoning: 'Geospatial Agent encountered an unexpected error checking corridor layers.',
      findings: [],
    });
  }

  // =========================================================================
  // 3. DAMAGE ASSESSMENT AGENT
  // =========================================================================
  updateAgent('damage', {
    status: 'Processing',
    startedAt: new Date().toISOString(),
  });

  try {
    const visionCats = (run.visionResult?.categories ?? null) as Record<
      string,
      {
        approximateCount?: string;
        confidence?: string;
        observations?: string;
        uncertainOrOccluded?: string;
      }
    > | null;

    const damagePrompt = [
      'Evaluate building, road, and infrastructure damage for an Adyar River flood corridor incident in Chennai.',
      `Sector: ${input.sectorName}`,
      `Location Detail: ${input.locationDetail}`,
      `Date & Time: ${input.incidentDate} ${input.incidentTime} IST`,
      `Operator Description (Verified Field Note): ${input.description}`,
      '',
      'Vision Agent Output (AI Estimate from uploaded photograph):',
      run.visionResult
        ? JSON.stringify({
            severityLevel: run.visionResult.severityLevel,
            inundationDepthEstimate: run.visionResult.inundationDepthEstimate,
            accessStatus: run.visionResult.accessStatus,
            buildings: visionCats?.buildings,
            roads: visionCats?.roads,
            flooding: visionCats?.flooding,
            vehicles: visionCats?.vehicles,
          })
        : 'UNAVAILABLE — No photograph analyzed.',
      '',
      'Geospatial Agent Output:',
      run.geospatialResult ? JSON.stringify(run.geospatialResult) : 'UNAVAILABLE',
      '',
      'Rules:',
      '- Distinguish clearly between what is observed in the photo/notes vs what cannot be confirmed due to missing satellite flood extent or engineering inspection.',
      '- Never invent damaged building counts or road closures not supported above.',
    ].join('\n');

    const damageJson = await generateStructuredJsonWithFallback({
      systemInstruction:
        'You are the Damage Assessment Agent in a Chennai Adyar River flood response pipeline. ' +
        'Synthesize building, road, and infrastructure impact strictly from the shared Vision Agent, Geospatial Agent, and operator report. Never fabricate damage.',
      prompt: damagePrompt,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          buildingDamageSummary: {
            type: Type.STRING,
            description:
              'Assessment of visible or reported building/structural impact, or note if undeterminable.',
          },
          roadImpactSummary: {
            type: Type.STRING,
            description:
              'Assessment of road flooding, blockage, or bridge passability.',
          },
          infrastructureImpactSummary: {
            type: Type.STRING,
            description:
              'Assessment of utilities, drainage, vehicles, or public assets affected.',
          },
          dataCompletenessNote: {
            type: Type.STRING,
            description:
              'Explicit statement of missing datasets (e.g. GEE SAR flood extent, on-ground structural survey).',
          },
          reasoning: {
            type: Type.STRING,
            description:
              'Concise reasoning connecting visual, geospatial, and operator evidence.',
          },
        },
        required: [
          'buildingDamageSummary',
          'roadImpactSummary',
          'infrastructureImpactSummary',
          'dataCompletenessNote',
          'reasoning',
        ],
      },
    });

    const damagePayload: DamageAssessmentAgentPayload = {
      buildingDamageSummary: String(
        damageJson.buildingDamageSummary ?? 'Not determinable from current inputs.'
      ),
      roadImpactSummary: String(
        damageJson.roadImpactSummary ?? 'Field verification required.'
      ),
      infrastructureImpactSummary: String(
        damageJson.infrastructureImpactSummary ?? 'No confirmed utility outage reported.'
      ),
      dataCompletenessNote: String(
        damageJson.dataCompletenessNote ??
          'Satellite extent and structural survey unavailable.'
      ),
    };

    run.damageResult = damagePayload;

    updateAgent('damage', {
      status: 'Completed',
      completedAt: new Date().toISOString(),
      reasoning: String(
        damageJson.reasoning ?? 'Synthesized damage profile from shared incident evidence.'
      ),
      findings: [
        {
          label: 'Building Impact',
          value: damagePayload.buildingDamageSummary,
          classification: run.visionResult ? 'AI Estimate' : 'Verified Data',
        },
        {
          label: 'Road & Access Impact',
          value: damagePayload.roadImpactSummary,
          classification: run.visionResult ? 'AI Estimate' : 'Verified Data',
        },
        {
          label: 'Infrastructure & Utilities',
          value: damagePayload.infrastructureImpactSummary,
          classification: run.visionResult ? 'AI Estimate' : 'Verified Data',
        },
        {
          label: 'Data Gaps',
          value: damagePayload.dataCompletenessNote,
          classification: 'Unavailable Data',
        },
      ],
    });
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : 'Damage Assessment Agent encountered an error.';
    updateAgent('damage', {
      status: 'Failed',
      completedAt: new Date().toISOString(),
      error: msg,
      reasoning: 'Damage Assessment synthesis could not complete.',
      findings: [],
    });
  }

  // =========================================================================
  // 4. RISK PRIORITIZATION AGENT (Explainable, Auditable Rubric)
  // =========================================================================
  updateAgent('risk', {
    status: 'Processing',
    startedAt: new Date().toISOString(),
  });

  try {
    const factors: RiskFactor[] = [];
    let score = 0;

    const visionSeverity = String(run.visionResult?.severityLevel ?? '');
    const visionCats = (run.visionResult?.categories ?? {}) as Record<
      string,
      { detected?: boolean; approximateCount?: string; confidence?: string }
    >;
    const peopleDetected = Boolean(visionCats.people?.detected);
    const peopleCountStr = String(visionCats.people?.approximateCount ?? '0');

    const descLower = input.description.toLowerCase();
    const mentionsStrandedOrLifeSafety =
      /strand|trap|rescue|elderly|child|hospital|ambulance|submerg|waist|chest|neck/.test(
        descLower
      );

    // Factor 1: Life Safety & People Exposure
    if (run.visionResult) {
      if (peopleDetected) {
        score += 3;
        factors.push({
          factor: 'Life Safety & People Presence',
          assessment: `Vision Agent identified people (${peopleCountStr}, confidence: ${
            visionCats.people?.confidence ?? 'Uncertain'
          })${mentionsStrandedOrLifeSafety ? ' alongside field notes mentioning urgent conditions' : ''}.`,
          classification: 'AI Estimate',
          weightImpact: 'High',
        });
      } else if (mentionsStrandedOrLifeSafety) {
        score += 2;
        factors.push({
          factor: 'Life Safety & People Presence',
          assessment:
            'No people detected visually in photo, but operator field description indicates life-safety/submersion concern.',
          classification: 'Verified Data',
          weightImpact: 'Moderate',
        });
      } else {
        factors.push({
          factor: 'Life Safety & People Presence',
          assessment: 'No individuals visually detected in submitted photograph.',
          classification: 'AI Estimate',
          weightImpact: 'Low',
        });
      }
    } else if (mentionsStrandedOrLifeSafety) {
      score += 2;
      factors.push({
        factor: 'Life Safety & People Presence',
        assessment:
          'Operator field report indicates submerged or stranded risk; visual verification unavailable without photo.',
        classification: 'Verified Data',
        weightImpact: 'Moderate',
      });
    } else {
      factors.push({
        factor: 'Life Safety & People Presence',
        assessment: 'No visual imagery available to assess stranded individuals.',
        classification: 'Unavailable Data',
        weightImpact: 'Unavailable',
      });
    }

    // Factor 2: Flood Extent & Inundation
    if (run.geospatialResult?.satelliteExtentAvailable) {
      score += 2;
      factors.push({
        factor: 'Satellite Flood Extent',
        assessment: run.geospatialResult.satelliteSummary,
        classification: 'Verified Data',
        weightImpact: 'High',
      });
    } else if (run.visionResult) {
      const sevWeight =
        visionSeverity === 'Critical'
          ? 3
          : visionSeverity === 'Severe'
            ? 2
            : visionSeverity === 'Moderate'
              ? 1
              : 0;
      score += sevWeight;
      factors.push({
        factor: 'Flood Extent & Visual Inundation',
        assessment: `Sentinel-1 GEE flood extent unavailable; relying on Vision Agent severity "${visionSeverity}" and depth estimate "${String(
          run.visionResult.inundationDepthEstimate ?? 'Not determinable'
        )}".`,
        classification: 'AI Estimate',
        weightImpact: sevWeight >= 2 ? 'High' : sevWeight === 1 ? 'Moderate' : 'Low',
      });
    } else {
      score += 1;
      factors.push({
        factor: 'Flood Extent & Visual Inundation',
        assessment:
          'Neither satellite flood extent (GEE) nor analyzed photograph is available.',
        classification: 'Unavailable Data',
        weightImpact: 'Unavailable',
      });
    }

    // Factor 3: Infrastructure & Road Impact
    if (run.damageResult) {
      const roadLower = run.damageResult.roadImpactSummary.toLowerCase();
      const bldgLower = run.damageResult.buildingDamageSummary.toLowerCase();
      const impassable = /impassable|submerg|block|closed|boat|cut off|severe|collapse/.test(
        `${roadLower} ${bldgLower}`
      );
      if (impassable) {
        score += 2;
      } else {
        score += 1;
      }
      factors.push({
        factor: 'Road & Building Infrastructure Impact',
        assessment: run.damageResult.roadImpactSummary,
        classification: run.visionResult ? 'AI Estimate' : 'Verified Data',
        weightImpact: impassable ? 'High' : 'Moderate',
      });
    } else {
      factors.push({
        factor: 'Road & Building Infrastructure Impact',
        assessment: 'Damage Assessment Agent did not complete.',
        classification: 'Unavailable Data',
        weightImpact: 'Unavailable',
      });
    }

    // Factor 4: Population Exposure Dataset
    factors.push({
      factor: 'Gridded Population Exposure',
      assessment:
        'Unavailable — External WorldPop 100m or Chennai ward census GIS dataset is not connected. Risk score is not inflated with synthetic population counts.',
      classification: 'Unavailable Data',
      weightImpact: 'Unavailable',
    });

    let riskLevel: RiskLevel = 'Low';
    if (visionSeverity === 'Critical' || score >= 7) {
      riskLevel = 'Critical';
    } else if (visionSeverity === 'Severe' || score >= 4) {
      riskLevel = 'High';
    } else if (visionSeverity === 'Moderate' || score >= 2) {
      riskLevel = 'Medium';
    } else {
      riskLevel = 'Low';
    }

    const justification = `Assigned ${riskLevel} risk level (rubric points: ${score}) from ${
      factors.filter((f) => f.classification !== 'Unavailable Data').length
    } evaluated evidence factors. ${
      factors.filter((f) => f.classification === 'Unavailable Data').length
    } factor(s) could not be scored due to unavailable external datasets (WorldPop population / GEE SAR flood extent).`;

    run.riskResult = {
      riskLevel,
      explainableFactors: factors,
      justification,
    };

    updateAgent('risk', {
      status: 'Completed',
      completedAt: new Date().toISOString(),
      reasoning: justification,
      findings: [
        {
          label: 'Calculated Risk Level',
          value: riskLevel,
          classification: run.visionResult ? 'AI Estimate' : 'Verified Data',
        },
        ...factors.map((f) => ({
          label: f.factor,
          value: `${f.weightImpact} impact — ${f.assessment}`,
          classification: f.classification,
        })),
      ],
    });
  } catch (err: unknown) {
    updateAgent('risk', {
      status: 'Failed',
      completedAt: new Date().toISOString(),
      error: err instanceof Error ? err.message : 'Risk prioritization failed.',
      reasoning: 'Unable to compute risk prioritization.',
      findings: [],
    });
  }

  // =========================================================================
  // 5. EMERGENCY RESPONSE AGENT
  // =========================================================================
  updateAgent('response', {
    status: 'Processing',
    startedAt: new Date().toISOString(),
  });

  try {
    const responsePrompt = [
      'Generate actionable emergency response recommendations for the Adyar River flood corridor incident in Chennai.',
      `Sector: ${input.sectorName}`,
      `Location: ${input.locationDetail}`,
      `Risk Prioritization: ${run.riskResult?.riskLevel ?? 'Unknown'} — ${
        run.riskResult?.justification ?? ''
      }`,
      `Damage Summary: ${
        run.damageResult ? JSON.stringify(run.damageResult) : 'Unavailable'
      }`,
      `Geospatial Availability: ${
        run.geospatialResult ? JSON.stringify(run.geospatialResult) : 'Unavailable'
      }`,
      '',
      'Rules:',
      '- Provide concrete recommendations for Rescue Teams, Shelters, Medical Support, and Evacuation Priorities.',
      '- Do NOT invent specific hospital bed counts, ambulance unit IDs, or shelter capacities when live facility datasets are unavailable.',
      '- Explicitly note any missing resource/facility feeds in resourceLimitationsNote.',
      '- Remember: all recommendations require human command approval before dispatch.',
    ].join('\n');

    const responseJson = await generateStructuredJsonWithFallback({
      systemInstruction:
        'You are the Emergency Response Agent supporting Greater Chennai Corporation / NDRF / TNSDMA flood coordination along the Adyar River corridor. ' +
        'Produce practical, safety-first recommendations strictly grounded in upstream agent evidence. Never invent unavailable resources.',
      prompt: responsePrompt,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          rescueTeams: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description:
              '2-4 specific actions for swift-water rescue or reconnaissance teams.',
          },
          shelters: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description:
              '2-3 recommendations for relief shelter readiness and verification.',
          },
          medicalSupport: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description:
              '2-3 recommendations for medical triage, ambulance staging, or waterborne risk.',
          },
          evacuationPriorities: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description:
              '2-4 prioritized evacuation or corridor access control measures.',
          },
          resourceLimitationsNote: {
            type: Type.STRING,
            description:
              'Explicit statement of unavailable facility/resource datasets requiring human coordination.',
          },
          reasoning: {
            type: Type.STRING,
            description:
              'Brief summary explaining why these recommendations match the assessed risk level.',
          },
        },
        required: [
          'rescueTeams',
          'shelters',
          'medicalSupport',
          'evacuationPriorities',
          'resourceLimitationsNote',
          'reasoning',
        ],
      },
    });

    const toStringList = (val: unknown): string[] =>
      Array.isArray(val)
        ? val.filter(
            (item): item is string => typeof item === 'string' && item.trim().length > 0
          )
        : [];

    const respPayload: EmergencyResponsePayload = {
      rescueTeams: toStringList(responseJson.rescueTeams),
      shelters: toStringList(responseJson.shelters),
      medicalSupport: toStringList(responseJson.medicalSupport),
      evacuationPriorities: toStringList(responseJson.evacuationPriorities),
      resourceLimitationsNote: String(
        responseJson.resourceLimitationsNote ??
          'Verify live shelter capacity and ambulance availability with Chennai EOC before dispatch.'
      ),
    };

    run.responseResult = respPayload;

    updateAgent('response', {
      status: 'Completed',
      completedAt: new Date().toISOString(),
      reasoning: String(
        responseJson.reasoning ??
          'Generated multi-agency response recommendations pending human command approval.'
      ),
      findings: [
        {
          label: 'Rescue Teams',
          value: respPayload.rescueTeams.join(' | ') || 'None generated',
          classification: 'AI Estimate',
        },
        {
          label: 'Shelters',
          value: respPayload.shelters.join(' | ') || 'None generated',
          classification: 'AI Estimate',
        },
        {
          label: 'Medical Support',
          value: respPayload.medicalSupport.join(' | ') || 'None generated',
          classification: 'AI Estimate',
        },
        {
          label: 'Evacuation Priorities',
          value: respPayload.evacuationPriorities.join(' | ') || 'None generated',
          classification: 'AI Estimate',
        },
        {
          label: 'Resource Verification Note',
          value: respPayload.resourceLimitationsNote,
          classification: 'Unavailable Data',
        },
      ],
    });
  } catch (err: unknown) {
    updateAgent('response', {
      status: 'Failed',
      completedAt: new Date().toISOString(),
      error: err instanceof Error ? err.message : 'Emergency Response Agent failed.',
      reasoning: 'Could not generate response recommendations.',
      findings: [],
    });
  }

  run.status =
    run.agents.risk.status === 'Completed' || run.agents.response.status === 'Completed'
      ? 'completed'
      : 'failed';
  run.completedAt = new Date().toISOString();

  emit({ type: 'run_completed', run: cloneRun(run) });
  return run;
}
