import { useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import MapView, { Marker, Callout } from 'react-native-maps';
import { router } from 'expo-router';
import { GREEN } from './ui';

const PROVO = { latitude: 40.2338, longitude: -111.6585 }; // fallback when location is off

const regionAround = (c) => ({ latitude: c.latitude, longitude: c.longitude, latitudeDelta: 0.12, longitudeDelta: 0.12 });

/** Map of stores. Green pins: packaged gluten-free finds; blue: only customer-reported bakery/restaurant items; grey: nothing yet.
 *  "Search this area" reloads stores around the map's center. */
export default function StoresMap({ stores, coords, onSearchArea }) {
  const first = stores[0]?.location?.coordinates;
  const start = coords ?? (first ? { latitude: first[1], longitude: first[0] } : PROVO);
  const [moved, setMoved] = useState(null);
  const ready = useRef(false);

  return (
    <View style={{ flex: 1 }}>
      <MapView
        style={StyleSheet.absoluteFill}
        initialRegion={regionAround(start)}
        showsUserLocation
        showsMyLocationButton
        onMapReady={() => { ready.current = true; }}
        onRegionChangeComplete={(r) => { if (ready.current) setMoved(r); }}
      >
        {stores.map((s) => {
          const [lng, lat] = s.location.coordinates;
          return (
            <Marker key={s._id} coordinate={{ latitude: lat, longitude: lng }} pinColor={s.sightingCount ? GREEN : s.offeringCount ? '#1565C0' : '#9E9E9E'}>
              <Callout onPress={() => router.push(`/store/${s._id}`)}>
                <View style={styles.callout}>
                  <Text style={styles.name}>{s.name}</Text>
                  <Text style={styles.sub}>
                    {[s.sightingCount ? `${s.sightingCount} packaged find${s.sightingCount === 1 ? '' : 's'}` : null, s.offeringCount ? `${s.offeringCount} made here` : null].filter(Boolean).join(' · ') || 'No finds yet'} · tap to open
                  </Text>
                </View>
              </Callout>
            </Marker>
          );
        })}
      </MapView>
      {moved ? (
        <Pressable
          style={styles.searchHere}
          onPress={() => { onSearchArea({ latitude: moved.latitude, longitude: moved.longitude }); setMoved(null); }}
        >
          <Text style={styles.searchText}>Search this area</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  callout: { minWidth: 160, maxWidth: 240, padding: 4, gap: 2 },
  name: { fontSize: 15, fontWeight: '700', color: '#111' },
  sub: { fontSize: 12, color: '#555' },
  searchHere: {
    position: 'absolute', top: 12, alignSelf: 'center', backgroundColor: '#fff', borderRadius: 999,
    paddingHorizontal: 16, paddingVertical: 9, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 4,
  },
  searchText: { color: GREEN, fontWeight: '700', fontSize: 15 },
});
