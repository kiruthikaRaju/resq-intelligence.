import type { DamageAssessmentResult } from './incident';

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

export interface HumanApprovalRecord {
  status: HumanApprovalStatus;
  decidedBy: string | null;
  notes: string | null;
  decidedAt: string | null;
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
  visionResult: DamageAssessmentResult | null;
  geospatialResult: GeospatialAgentPayload | null;
  damageResult: DamageAssessmentAgentPayload | null;
  riskResult: RiskPrioritizationPayload | null;
  responseResult: EmergencyResponsePayload | null;
  approval: HumanApprovalRecord;
}

export type AgentStreamEvent =
  | {
      type: 'run_started';
      run: MultiAgentRunRecord;
    }
  | {
      type: 'agent_update';
      runId: string;
      agentId: AgentId;
      agent: AgentStepOutput;
      run: MultiAgentRunRecord;
    }
  | {
      type: 'run_completed';
      run: MultiAgentRunRecord;
    }
  | {
      type: 'run_error';
      error: string;
    };
