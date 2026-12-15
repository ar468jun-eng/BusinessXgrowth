/**
 * Authoritative Geospatial & Haversine Distance Calculation Utilities
 * 
 * Requirements:
 * - Input latitude and longitude in decimal degrees.
 * - Earth's radius in metres: 6,371,000 metres.
 * - Validate latitude [-90, 90] and longitude [-180, 180].
 * - Validate radius as a positive finite number (50 to 500 metres, default 200).
 * - Avoid km / metre conversion errors.
 * - Inside geofence: distance <= radius (with floating point precision tolerance).
 * - Distinguish GPS accuracy threshold from geofence radius.
 */

export const EARTH_RADIUS_METRES = 6371000; // 6,371,000 metres
export const DEFAULT_GEOFENCE_RADIUS_METRES = 200; // 200 m default
export const MIN_GEOFENCE_RADIUS_METRES = 50; // 50 m min
export const MAX_GEOFENCE_RADIUS_METRES = 500; // 500 m max
export const DEFAULT_GPS_ACCURACY_THRESHOLD_METRES = 50; // 50 m GPS accuracy threshold

export interface GeofenceValidationResult {
  valid: boolean;
  distanceMetres: number;
  radiusMetres: number;
  accuracyMetres?: number;
  isWithinGeofence: boolean;
  isAccuracyAcceptable: boolean;
  status:
    | 'WITHIN_RADIUS'
    | 'OUTSIDE_RADIUS'
    | 'INSUFFICIENT_ACCURACY'
    | 'INVALID_COORDINATES'
    | 'INVALID_WORKPLACE'
    | 'PERMISSION_DENIED'
    | 'LOCATION_UNAVAILABLE';
  action: 'ALLOW' | 'ALLOW_WITH_WARNING' | 'REQUIRE_APPROVAL' | 'BLOCK';
  message: string;
}

/**
 * Validates latitude [-90, 90] and longitude [-180, 180]
 */
export function isValidCoordinate(latitude: unknown, longitude: unknown): boolean {
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return false;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false;
  if (latitude < -90 || latitude > 90) return false;
  if (longitude < -180 || longitude > 180) return false;
  return true;
}

/**
 * Validates radius in metres (must be positive, finite, and between min and max)
 */
export function isValidRadius(radius: unknown, min: number = MIN_GEOFENCE_RADIUS_METRES, max: number = MAX_GEOFENCE_RADIUS_METRES): boolean {
  if (typeof radius !== 'number' || !Number.isFinite(radius)) return false;
  return radius >= min && radius <= max;
}

/**
 * Converts decimal degrees to radians
 */
function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Calculates Great-Circle distance between two coordinates in metres using the Haversine formula.
 * Formula:
 *   Δlat = lat2 - lat1
 *   Δlon = lon2 - lon1
 *   a = sin²(Δlat/2) + cos(lat1) * cos(lat2) * sin²(Δlon/2)
 *   c = 2 * atan2(√a, √(1−a))
 *   d = R * c
 *
 * @param lat1 Latitude of point 1 in decimal degrees
 * @param lon1 Longitude of point 1 in decimal degrees
 * @param lat2 Latitude of point 2 in decimal degrees
 * @param lon2 Longitude of point 2 in decimal degrees
 * @returns Distance in metres (rounded to 2 decimal places)
 */
export function calculateHaversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  if (!isValidCoordinate(lat1, lon1) || !isValidCoordinate(lat2, lon2)) {
    throw new Error(`Invalid coordinate provided to Haversine calculation: [${lat1}, ${lon1}], [${lat2}, ${lon2}]`);
  }

  // Exact same point edge-case
  if (lat1 === lat2 && lon1 === lon2) {
    return 0;
  }

  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const rLat1 = toRadians(lat1);
  const rLat2 = toRadians(lat2);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);

  const a =
    sinDLat * sinDLat +
    Math.cos(rLat1) * Math.cos(rLat2) * sinDLon * sinDLon;

  // Clamp a between 0 and 1 to prevent NaN from floating point inaccuracies
  const clampedA = Math.max(0, Math.min(1, a));
  const c = 2 * Math.atan2(Math.sqrt(clampedA), Math.sqrt(1 - clampedA));

  const distance = EARTH_RADIUS_METRES * c;
  return Math.round(distance * 100) / 100; // 2 decimal places precision in metres
}

/**
 * Determines whether a measured distance is within the geofence radius.
 * Handles floating point boundary precision with an epsilon of 1e-6 metres.
 */
export function isWithinGeofence(distanceMetres: number, radiusMetres: number): boolean {
  if (distanceMetres < 0 || radiusMetres <= 0) return false;
  // A location is inside when distance <= radius
  return distanceMetres <= radiusMetres + 1e-6;
}

/**
 * Formats distance in metres with unit display (e.g. "45 m", "1.2 km" if over 1000m)
 */
export function formatDistance(metres: number): string {
  if (metres < 1000) {
    return `${Math.round(metres)} m`;
  }
  return `${(metres / 1000).toFixed(2)} km`;
}

/**
 * Formats coordinates for display (e.g. "12.9716° N, 77.5946° E")
 */
export function formatCoordinate(lat: number, lon: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lonDir = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(4)}° ${latDir}, ${Math.abs(lon).toFixed(4)}° ${lonDir}`;
}

/**
 * Validates a punch-in or punch-out against workplace geofence and policy rules.
 */
export function validateGeofencePunch(params: {
  employeeLat?: number;
  employeeLon?: number;
  gpsAccuracy?: number;
  workplaceLat: number;
  workplaceLon: number;
  workplaceRadius?: number;
  workplaceName?: string;
  outsideGeofenceAction?: 'BLOCK' | 'ALLOW_WITH_WARNING' | 'REQUIRE_APPROVAL';
  gpsAccuracyThreshold?: number;
  isFieldEmployee?: boolean;
}): GeofenceValidationResult {
  const {
    employeeLat,
    employeeLon,
    gpsAccuracy,
    workplaceLat,
    workplaceLon,
    workplaceRadius = DEFAULT_GEOFENCE_RADIUS_METRES,
    workplaceName = 'Workplace',
    outsideGeofenceAction = 'REQUIRE_APPROVAL',
    gpsAccuracyThreshold = DEFAULT_GPS_ACCURACY_THRESHOLD_METRES,
    isFieldEmployee = false,
  } = params;

  // 1. Validate workplace coordinates
  if (!isValidCoordinate(workplaceLat, workplaceLon)) {
    return {
      valid: false,
      distanceMetres: 0,
      radiusMetres: workplaceRadius,
      isWithinGeofence: false,
      isAccuracyAcceptable: false,
      status: 'INVALID_WORKPLACE',
      action: 'BLOCK',
      message: 'Configured workplace has invalid GPS coordinates. Please contact management.',
    };
  }

  // 2. Validate employee coordinates
  if (employeeLat === undefined || employeeLon === undefined || !isValidCoordinate(employeeLat, employeeLon)) {
    return {
      valid: false,
      distanceMetres: 0,
      radiusMetres: workplaceRadius,
      isWithinGeofence: false,
      isAccuracyAcceptable: false,
      status: 'INVALID_COORDINATES',
      action: 'BLOCK',
      message: 'Device did not provide valid GPS coordinates.',
    };
  }

  // 3. Compute Server-Authoritative Haversine Distance in Metres
  const distanceMetres = calculateHaversineDistance(employeeLat, employeeLon, workplaceLat, workplaceLon);
  const withinGeofence = isWithinGeofence(distanceMetres, workplaceRadius);

  // 4. Check GPS Accuracy
  const isAccuracyAcceptable = gpsAccuracy !== undefined ? gpsAccuracy <= gpsAccuracyThreshold : true;

  // Field employee exemption
  if (isFieldEmployee) {
    return {
      valid: true,
      distanceMetres,
      radiusMetres: workplaceRadius,
      accuracyMetres: gpsAccuracy,
      isWithinGeofence: withinGeofence,
      isAccuracyAcceptable,
      status: withinGeofence ? 'WITHIN_RADIUS' : 'OUTSIDE_RADIUS',
      action: 'ALLOW',
      message: `Field employee duty verified. Recorded at ${formatDistance(distanceMetres)} from ${workplaceName}.`,
    };
  }

  // If GPS accuracy is insufficient (> threshold e.g. 50m)
  if (!isAccuracyAcceptable && gpsAccuracy !== undefined) {
    return {
      valid: false,
      distanceMetres,
      radiusMetres: workplaceRadius,
      accuracyMetres: gpsAccuracy,
      isWithinGeofence: withinGeofence,
      isAccuracyAcceptable: false,
      status: 'INSUFFICIENT_ACCURACY',
      action: outsideGeofenceAction === 'BLOCK' ? 'BLOCK' : 'REQUIRE_APPROVAL',
      message: `Location accuracy (${Math.round(gpsAccuracy)} m) is insufficient (Threshold: ${gpsAccuracyThreshold} m). Please move to an open area with clear sky visibility.`,
    };
  }

  // 5. Check Geofence Radius
  if (withinGeofence) {
    return {
      valid: true,
      distanceMetres,
      radiusMetres: workplaceRadius,
      accuracyMetres: gpsAccuracy,
      isWithinGeofence: true,
      isAccuracyAcceptable: true,
      status: 'WITHIN_RADIUS',
      action: 'ALLOW',
      message: `Within workplace radius (${formatDistance(distanceMetres)} away from ${workplaceName}, radius: ${workplaceRadius} m).`,
    };
  }

  // Outside Geofence: apply business policy
  let action: 'ALLOW_WITH_WARNING' | 'REQUIRE_APPROVAL' | 'BLOCK' = 'REQUIRE_APPROVAL';
  let message = '';

  if (outsideGeofenceAction === 'BLOCK') {
    action = 'BLOCK';
    message = `Check-in blocked: You are ${formatDistance(distanceMetres)} away from ${workplaceName} (Allowed radius: ${workplaceRadius} m).`;
  } else if (outsideGeofenceAction === 'ALLOW_WITH_WARNING') {
    action = 'ALLOW_WITH_WARNING';
    message = `Outside workplace radius: You are ${formatDistance(distanceMetres)} away from ${workplaceName} (Radius: ${workplaceRadius} m). Check-in recorded with location flag.`;
  } else {
    action = 'REQUIRE_APPROVAL';
    message = `Outside workplace radius: You are ${formatDistance(distanceMetres)} away from ${workplaceName} (Radius: ${workplaceRadius} m). Manager review is required.`;
  }

  return {
    valid: action !== 'BLOCK',
    distanceMetres,
    radiusMetres: workplaceRadius,
    accuracyMetres: gpsAccuracy,
    isWithinGeofence: false,
    isAccuracyAcceptable: true,
    status: 'OUTSIDE_RADIUS',
    action,
    message,
  };
}
