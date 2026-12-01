import type { HumanApprovalStatus, RiskLevel } from './agents';

export type NavSection =
  | 'dashboard'
  | 'analysis'
  | 'map'
  | 'satellite'
  | 'agents'
  | 'reports';

export interface IncidentAgentSummary {
  runId: string;
  riskLevel: RiskLevel;
  approvalStatus: HumanApprovalStatus;
  updatedAt: string;
}

export type DamageSeverity =
  | 'Critical'
  | 'Severe'
  | 'Moderate'
  | 'Minor'
  | 'Undetermined';

export type AssessmentStatus = 'assessed' | 'pending' | 'error';

export type DetectionCategory =
  | 'People'
  | 'Vehicles'
  | 'Buildings'
  | 'Flooding'
  | 'Roads';

export type ConfidenceLevel = 'High' | 'Medium' | 'Low' | 'Uncertain';

export interface CategoryAnalysis {
  detected: boolean;
  approximateCount: string;
  confidence: ConfidenceLevel;
  observations: string;
  uncertainOrOccluded: string;
}

export interface DetectionBoundingBox {
  id: string;
  category: DetectionCategory;
  label: string;
  confidence: ConfidenceLevel;
  uncertain: boolean;
  /** Normalized [ymin, xmin, ymax, xmax] in 0..1000 image coordinate space */
  box2d: [number, number, number, number];
}

export interface CorridorSector {
  id: string;
  name: string;
  reach: string;
  coordinates: {
    lat: number;
    lng: number;
  };
  landmarkNotes: string;
  corridorSegment: string;
}

export interface DamageAssessmentResult {
  severityLevel: DamageSeverity;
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

export interface IncidentReport {
  id: string;
  sectorId: string;
  sectorName: string;
  locationDetail: string;
  coordinates: {
    lat: number;
    lng: number;
  } | null;
  incidentDate: string;
  incidentTime: string;
  description: string;
  imageDataUrl: string | null;
  imageName: string | null;
  imageMimeType: string | null;
  assessmentStatus: AssessmentStatus;
  assessment: DamageAssessmentResult | null;
  assessmentError: string | null;
  agentSummary?: IncidentAgentSummary | null;
  createdAt: string;
}

export interface IncidentDraft {
  sectorId: string;
  locationDetail: string;
  coordinates: {
    lat: number;
    lng: number;
  } | null;
  incidentDate: string;
  incidentTime: string;
  description: string;
  imageDataUrl: string | null;
  imageName: string | null;
  imageMimeType: string | null;
}
