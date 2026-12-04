import Constants from 'expo-constants';

// In Expo Go the phone loads the app from your Mac, so the Mac's LAN IP is known:
// hostUri looks like "192.168.1.23:8081". The API runs on the same Mac at port 3000.
// Override with EXPO_PUBLIC_API_URL in app/.env (e.g. once the server is deployed on Render).
function guessApiUrl() {
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return host ? `http://${host}:3000` : 'http://localhost:3000';
}

export const API_URL = process.env.EXPO_PUBLIC_API_URL || guessApiUrl();

export async function apiGet(path, { timeoutMs = 15000 } = {}) {
  let res;
  try {
    res = await fetch(`${API_URL}${path}`, { signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    const e = new Error(`Can't reach the server at ${API_URL}. Is it running (npm run dev) and is your phone on the same Wi-Fi?`);
    e.network = true;
    throw e;
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(body.error || `Server error (${res.status})`);
    e.status = res.status;
    e.body = body;
    throw e;
  }
  return body;
}

export const getProduct = (barcode) => apiGet(`/products/${encodeURIComponent(barcode)}`);
