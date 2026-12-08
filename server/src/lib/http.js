import mongoose from 'mongoose';

export function httpError(status, message, extra = {}) {
  const e = new Error(message);
  e.status = status;
  Object.assign(e, extra);
  return e;
}

export function toObjectId(id, what = 'id') {
  if (!mongoose.isValidObjectId(id)) throw httpError(400, `Invalid ${what}`);
  return new mongoose.Types.ObjectId(String(id));
}

export const cleanString = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);

/** Reads ?lat=&lng= (or body fields). Returns [lng, lat] or null. */
export function readPoint(src = {}) {
  const lat = Number(src.lat), lng = Number(src.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (src.lat === undefined || src.lng === undefined || src.lat === '' || src.lng === '') return null;
  return [lng, lat];
}

/** Great-circle distance in km between two [lng, lat] points. */
export function distanceKm([lng1, lat1], [lng2, lat2]) {
  const r = (d) => (d * Math.PI) / 180;
  const a = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lng2 - lng1) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}
