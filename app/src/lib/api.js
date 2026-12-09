import Constants from 'expo-constants';

// In Expo Go the phone loads the app from your Mac, so the Mac's LAN IP is known:
// hostUri looks like "192.168.1.23:8081". The API runs on the same Mac at port 3000.
// Override with EXPO_PUBLIC_API_URL in app/.env (e.g. once the server is deployed on Render).
function guessApiUrl() {
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return host ? `http://${host}:3000` : 'http://localhost:3000';
}

export const API_URL = process.env.EXPO_PUBLIC_API_URL || guessApiUrl();

// Set by AuthProvider (lib/auth.js) after login; sent on every request.
let authToken = null;
export const setAuthToken = (t) => { authToken = t; };

export async function api(method, path, { body, timeoutMs = 15000 } = {}) {
  let res;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(authToken ? { authorization: `Bearer ${authToken}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    const e = new Error(`Can't reach the server at ${API_URL}. Is it running (npm run dev) and is your phone on the same Wi-Fi?`);
    e.network = true;
    throw e;
  }
  if (res.status === 204) return null;
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(json.error || `Server error (${res.status})`);
    e.status = res.status;
    e.body = json;
    throw e;
  }
  return json;
}

export const apiGet = (path, opts) => api('GET', path, opts);
const qs = (params) => {
  const s = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return s ? `?${s}` : '';
};

// Products
export const getProduct = (barcode) => apiGet(`/products/${encodeURIComponent(barcode)}`);
export const addLabelPhoto = (barcode, imageBase64, mediaType = 'image/jpeg') =>
  api('POST', `/products/${encodeURIComponent(barcode)}/label`, { body: { imageBase64, mediaType }, timeoutMs: 60000 });
export const addCertificationPhoto = (barcode, imageBase64, mediaType = 'image/jpeg') =>
  api('POST', `/products/${encodeURIComponent(barcode)}/certification`, { body: { imageBase64, mediaType }, timeoutMs: 60000 });
export const reportCertification = (barcode) => api('POST', `/products/${encodeURIComponent(barcode)}/certification/report`);
export const getWhereToBuy = (barcode, coords) => apiGet(`/products/${encodeURIComponent(barcode)}/stores${qs({ lat: coords?.latitude, lng: coords?.longitude })}`);

// Scan history (logged-in users)
export const listScans = (params = {}) => apiGet(`/scans${qs(params)}`);
export const deleteScan = (id) => api('DELETE', `/scans/${id}`);
export const clearScans = () => api('DELETE', '/scans');

// Auth
export const login = (email, password) => api('POST', '/auth/login', { body: { email, password } });
export const register = (data) => api('POST', '/auth/register', { body: data });
export const getMe = () => apiGet('/auth/me');

// Recipes
export const listRecipes = (params = {}) => apiGet(`/recipes${qs(params)}`);
export const getRecipe = (id) => apiGet(`/recipes/${id}`);
export const getRecipeIngredients = () => apiGet('/recipes/ingredients');
export const matchRecipes = (have, mode) => api('POST', '/recipes/match', { body: { have, mode } });
export const createRecipe = (recipe) => api('POST', '/recipes', { body: recipe });
export const deleteRecipe = (id) => api('DELETE', `/recipes/${id}`);

// Stores & sightings
export const listStores = (coords, q) => apiGet(`/stores${qs({ lat: coords?.latitude, lng: coords?.longitude, q })}`);
export const getStore = (id) => apiGet(`/stores/${id}`);
export const createStore = (data) => api('POST', '/stores', { body: data });
export const searchStores = (q, coords, session) => apiGet(`/stores/search${qs({ q, lat: coords?.latitude, lng: coords?.longitude, session })}`);
export const createStoreFromPlace = (data) => api('POST', '/stores/from-place', { body: data });
export const reportSighting = (data) => api('POST', '/sightings', { body: data });

// "Where can I get gluten-free X?" across community reports
export const searchFinds = (q, coords) => apiGet(`/finds${qs({ q, lat: coords?.latitude, lng: coords?.longitude })}`);

// Bakery / restaurant items (customer reports)
export const listOfferings = (storeId) => apiGet(`/offerings${qs({ storeId })}`);
export const reportOffering = (data) => api('POST', '/offerings', { body: data });
export const confirmOffering = (id) => api('POST', `/offerings/${id}/confirm`);
export const concernOffering = (id, kind, note) => api('POST', `/offerings/${id}/concern`, { body: { kind, note } });
export const removeConcern = (id) => api('DELETE', `/offerings/${id}/concern`);
export const deleteOffering = (id) => api('DELETE', `/offerings/${id}`);
