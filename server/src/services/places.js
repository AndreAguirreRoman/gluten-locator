// Google Places API (New): store search for "Add a store".
// Only Essentials-tier fields are requested so calls stay in Google's free monthly allowance.
// The store name comes from the autocomplete suggestion (displayName is a Pro-tier field).
import { httpError } from '../lib/http.js';

const BASE = 'https://places.googleapis.com/v1';
const key = () => process.env.GOOGLE_PLACES_API_KEY;
export const placesEnabled = () => Boolean(key());

// Kinds of places worth suggesting when someone adds a store that sells food.
export const FOOD_TYPES = ['grocery_store', 'supermarket', 'convenience_store', 'bakery', 'restaurant'];

async function call(url, init) {
  let res;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(8000) });
  } catch {
    throw httpError(503, 'Store search is unreachable right now. You can still add the store manually.');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.warn('[places]', res.status, body?.error?.message);
    throw httpError(502, 'Store search failed. You can still add the store manually.');
  }
  return body;
}

/**
 * Suggestions for what the user is typing, closest first when we know where they are.
 * @returns {Promise<Array<{placeId, name, secondary, distanceKm?}>>}
 */
export async function autocomplete(input, { lat, lng, sessionToken } = {}) {
  const body = { input, includedRegionCodes: ['us'] };
  if (sessionToken) body.sessionToken = sessionToken;
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    const center = { latitude: lat, longitude: lng };
    body.locationBias = { circle: { center, radius: 30000 } };
    body.origin = center;
  }
  const data = await call(`${BASE}/places:autocomplete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key() },
    body: JSON.stringify(body),
  });
  return parseSuggestions(data);
}

export function parseSuggestions(data) {
  return (data?.suggestions ?? [])
    .map((s) => s.placePrediction)
    .filter((p) => p?.placeId)
    .map((p) => ({
      placeId: p.placeId,
      name: p.structuredFormat?.mainText?.text ?? p.text?.text ?? '',
      secondary: p.structuredFormat?.secondaryText?.text ?? '',
      ...(p.distanceMeters ? { distanceKm: +(p.distanceMeters / 1000).toFixed(2) } : {}),
      types: p.types ?? [],
    }));
}

/** Address + coordinates for the place the user picked (same session token as the autocomplete calls). */
export async function placeDetails(placeId, { sessionToken } = {}) {
  if (!/^[\w-]{10,300}$/.test(placeId)) throw httpError(400, 'Invalid place id');
  const qs = sessionToken ? `?sessionToken=${encodeURIComponent(sessionToken)}` : '';
  const data = await call(`${BASE}/places/${placeId}${qs}`, {
    headers: { 'X-Goog-Api-Key': key(), 'X-Goog-FieldMask': 'id,shortFormattedAddress,formattedAddress,location,addressComponents' },
  });
  return parseDetails(data);
}

export function parseDetails(data) {
  const lat = data?.location?.latitude, lng = data?.location?.longitude;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw httpError(502, 'Google did not return a location for that place');
  const part = (type) => (data.addressComponents ?? []).find((c) => c.types?.includes(type));
  const city = part('locality')?.longText || part('postal_town')?.longText || part('sublocality')?.longText;
  // "123 N Main St, Provo" → keep only the street part for the address field.
  const street = [part('street_number')?.longText, part('route')?.shortText].filter(Boolean).join(' ');
  return {
    placeId: data.id,
    address: street || data.shortFormattedAddress?.split(',')[0] || data.formattedAddress,
    city,
    lat,
    lng,
  };
}
