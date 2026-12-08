import { useCallback, useEffect, useState } from 'react';
import * as Location from 'expo-location';

/** Asks for "while using the app" location once and returns the phone's coordinates (or null if denied). */
export function useCurrentLocation() {
  const [state, setState] = useState({ coords: null, loading: true, denied: false, error: null });

  const refresh = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return setState({ coords: null, loading: false, denied: true, error: null });
      const last = await Location.getLastKnownPositionAsync().catch(() => null);
      if (last) setState({ coords: last.coords, loading: true, denied: false, error: null }); // show something fast
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setState({ coords: pos.coords, loading: false, denied: false, error: null });
    } catch (error) {
      setState((s) => ({ ...s, loading: false, error }));
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);
  return { ...state, refresh };
}

export const formatKm = (km) => (km == null ? '' : km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`);

export function timeAgo(date) {
  const s = (Date.now() - new Date(date).getTime()) / 1000;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}
