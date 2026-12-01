import type { CorridorSector } from '../types/incident';

export const CORRIDOR_BOUNDS = {
  south: 12.968,
  west: 80.065,
  north: 13.052,
  east: 80.295,
} as const;

export const CORRIDOR_BBOX_ARRAY: [number, number, number, number] = [
  CORRIDOR_BOUNDS.west,
  CORRIDOR_BOUNDS.south,
  CORRIDOR_BOUNDS.east,
  CORRIDOR_BOUNDS.north,
];

export const CORRIDOR_CENTER: [number, number] = [13.008, 80.185];

// Traced centerline of the Adyar River from Chembarambakkam Surplus Outfall to the Adyar Estuary
export const ADYAR_RIVER_CENTERLINE: [number, number][] = [
  [13.0115, 80.0725],
  [13.0012, 80.0885],
  [12.9865, 80.1022],
  [12.9762, 80.1145],
  [12.9845, 80.1285],
  [12.9935, 80.1445],
  [13.0025, 80.1585],
  [13.0088, 80.1715],
  [13.0105, 80.1835],
  [13.0124, 80.1945],
  [13.0148, 80.2078],
  [13.0195, 80.2232],
  [13.0185, 80.2345],
  [13.0168, 80.2442],
  [13.0132, 80.2585],
  [13.0146, 80.2742],
  [13.0155, 80.2815],
];

// Study corridor boundary envelope along the Adyar River flood corridor
export const ADYAR_STUDY_CORRIDOR_POLYGON: [number, number][] = [
  [13.0215, 80.0695],
  [13.0115, 80.0955],
  [12.9925, 80.1145],
  [13.0035, 80.1455],
  [13.0195, 80.1725],
  [13.0235, 80.1975],
  [13.0295, 80.2235],
  [13.0275, 80.2485],
  [13.0245, 80.2815],
  [13.0045, 80.2815],
  [13.0025, 80.2545],
  [13.0065, 80.2295],
  [13.0035, 80.2045],
  [12.9995, 80.1745],
  [12.9835, 80.1445],
  [12.9695, 80.1125],
  [12.9825, 80.0885],
  [13.0025, 80.0695],
];

export interface CorridorGeographicalFeature {
  id: string;
  name: string;
  kind: 'bridge' | 'neighbourhood' | 'hydrology' | 'arterial';
  coordinates: { lat: number; lng: number };
  notes: string;
}

export const ADYAR_GEO_FEATURES: CorridorGeographicalFeature[] = [
  {
    id: 'feat-chembarambakkam',
    name: 'Chembarambakkam Surplus Regulator',
    kind: 'hydrology',
    coordinates: { lat: 13.0115, lng: 80.0725 },
    notes: 'Primary reservoir surplus discharge channel feeding the Adyar River.',
  },
  {
    id: 'feat-thiruneermalai-bridge',
    name: 'Outer Ring Road / Thiruneermalai Bridge',
    kind: 'bridge',
    coordinates: { lat: 12.9788, lng: 80.1155 },
    notes: 'Major western arterial crossing near Anakaputhur–Thiruneermalai.',
  },
  {
    id: 'feat-manapakkam-crossing',
    name: 'Manapakkam River Crossing',
    kind: 'bridge',
    coordinates: { lat: 13.0085, lng: 80.1722 },
    notes: 'Channel constriction zone adjacent to Manapakkam & Ramapuram.',
  },
  {
    id: 'feat-nandambakkam-bridge',
    name: 'Nandambakkam / Mount-Poonamallee Crossing',
    kind: 'bridge',
    coordinates: { lat: 13.0124, lng: 80.1935 },
    notes: 'Approach corridor near Chennai Trade Centre and Defence Colony.',
  },
  {
    id: 'feat-kathipara',
    name: 'Kathipara Interchange (Guindy)',
    kind: 'arterial',
    coordinates: { lat: 13.0073, lng: 80.2039 },
    notes: 'Major NH48 / Inner Ring Road / Anna Salai arterial junction.',
  },
  {
    id: 'feat-saidapet-bridge',
    name: 'Maraimalai Adigalar Bridge (Saidapet)',
    kind: 'bridge',
    coordinates: { lat: 13.0196, lng: 80.2232 },
    notes: 'Anna Salai crossing over the Adyar River at Saidapet.',
  },
  {
    id: 'feat-kotturpuram-bridge',
    name: 'Kotturpuram Bridge',
    kind: 'bridge',
    coordinates: { lat: 13.0176, lng: 80.2422 },
    notes: 'Sardar Patel / Gandhi Mandapam link across lower Adyar floodplain.',
  },
  {
    id: 'feat-thiru-vi-ka-bridge',
    name: 'Thiru-Vi-Ka Bridge (Adyar)',
    kind: 'bridge',
    coordinates: { lat: 13.0132, lng: 80.2584 },
    notes: 'Estuarine crossing linking Adyar and Mylapore / Foreshore Estate.',
  },
  {
    id: 'feat-adyar-mouth',
    name: 'Adyar Estuary & Bay of Bengal Mouth',
    kind: 'hydrology',
    coordinates: { lat: 13.0155, lng: 80.2782 },
    notes: 'Tidal river mouth and sandbar outflow point.',
  },
];

export const CORRIDOR_SECTORS: CorridorSector[] = [
  {
    id: 'chembarambakkam-outfall',
    name: 'Chembarambakkam Surplus Outfall',
    reach: 'Upper Catchment',
    coordinates: { lat: 13.0112, lng: 80.0745 },
    landmarkNotes: 'Reservoir surplus discharge regulator and upper Adyar channel head.',
    corridorSegment: '0.0 – 5.2 km',
  },
  {
    id: 'thiruneermalai-anakaputhur',
    name: 'Thiruneermalai – Anakaputhur',
    reach: 'Upper-Middle Reach',
    coordinates: { lat: 12.9825, lng: 80.1248 },
    landmarkNotes: 'Outer Ring Road crossing, Thiruneermalai low-lying bank settlements.',
    corridorSegment: '5.2 – 12.6 km',
  },
  {
    id: 'manapakkam-ramapuram',
    name: 'Manapakkam – Ramapuram',
    reach: 'Middle Reach',
    coordinates: { lat: 13.0088, lng: 80.1715 },
    landmarkNotes: 'Mount-Poonamallee corridor crossings and Manapakkam channel constriction.',
    corridorSegment: '12.6 – 19.4 km',
  },
  {
    id: 'nandambakkam-defence',
    name: 'Nandambakkam – Defence Colony',
    reach: 'Middle-Lower Reach',
    coordinates: { lat: 13.0122, lng: 80.1932 },
    landmarkNotes: 'Chennai Trade Centre approach and Nandambakkam bridge embankment.',
    corridorSegment: '19.4 – 24.1 km',
  },
  {
    id: 'guindy-ekkaduthangal',
    name: 'Guindy – Ekkaduthangal',
    reach: 'Urban Crossing',
    coordinates: { lat: 13.0148, lng: 80.2082 },
    landmarkNotes: 'Kathipara arterial interchange approach and Guindy Industrial Estate edge.',
    corridorSegment: '24.1 – 27.8 km',
  },
  {
    id: 'saidapet-bridge',
    name: 'Saidapet – Maraimalai Adigalar Bridge',
    reach: 'Lower Urban Reach',
    coordinates: { lat: 13.0194, lng: 80.2234 },
    landmarkNotes: 'Anna Salai river crossing, Saidapet market, and dense riverbank wards.',
    corridorSegment: '27.8 – 31.5 km',
  },
  {
    id: 'kotturpuram-riverview',
    name: 'Kotturpuram – Riverview Colony',
    reach: 'Lower Floodplain',
    coordinates: { lat: 13.0172, lng: 80.2418 },
    landmarkNotes: 'Kotturpuram bridge, Anna Centenary approach, and low-elevation floodplain.',
    corridorSegment: '31.5 – 36.2 km',
  },
  {
    id: 'adyar-estuary',
    name: 'Adyar Estuary – Foreshore Estate',
    reach: 'Tidal Outfall',
    coordinates: { lat: 13.0146, lng: 80.2742 },
    landmarkNotes: 'Thiru-Vi-Ka Bridge to Bay of Bengal sandbar mouth and tidal backwater zone.',
    corridorSegment: '36.2 – 42.0 km',
  },
];

export function isWithinCorridorBounds(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= CORRIDOR_BOUNDS.south &&
    lat <= CORRIDOR_BOUNDS.north &&
    lng >= CORRIDOR_BOUNDS.west &&
    lng <= CORRIDOR_BOUNDS.east
  );
}

export function findNearestCorridorSector(lat: number, lng: number): CorridorSector {
  let best = CORRIDOR_SECTORS[0];
  let minDistance = Number.POSITIVE_INFINITY;

  for (const sector of CORRIDOR_SECTORS) {
    const dLat = sector.coordinates.lat - lat;
    const dLng = sector.coordinates.lng - lng;
    const distSq = dLat * dLat + dLng * dLng;
    if (distSq < minDistance) {
      minDistance = distSq;
      best = sector;
    }
  }

  return best;
}
