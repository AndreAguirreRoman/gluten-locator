import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, View, Text, TextInput, Pressable, KeyboardAvoidingView, Platform, ActivityIndicator, StyleSheet } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { createStore, createStoreFromPlace, searchStores } from '../../lib/api';
import { useCurrentLocation, formatKm } from '../../lib/location';
import { setPendingStore } from '../../lib/pending';
import { Button, Field, ErrorText, GREEN, styles } from '../../components/ui';

// One Google "session" per visit: all the typing plus the final tap are billed as one search.
const newSessionToken = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

export default function NewStoreScreen() {
  const { barcode } = useLocalSearchParams(); // set when coming from "I saw it at a store"
  const loc = useCurrentLocation();
  const session = useMemo(newSessionToken, []);
  const [mode, setMode] = useState('search');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState({ local: [], google: [], googleEnabled: true });
  const [searching, setSearching] = useState(false);
  const [picking, setPicking] = useState(null); // id of the row being saved
  const [error, setError] = useState(null);
  const latest = useRef(0);

  // Search 300 ms after the user stops typing; ignore answers that arrive out of order.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) { setResults((r) => ({ ...r, local: [], google: [] })); return; }
    const id = ++latest.current;
    setSearching(true);
    const t = setTimeout(() => {
      searchStores(q, loc.coords, session)
        .then((r) => { if (id === latest.current) { setResults(r); setError(null); } })
        .catch((e) => { if (id === latest.current) setError(e); })
        .finally(() => { if (id === latest.current) setSearching(false); });
    }, 300);
    return () => clearTimeout(t);
  }, [query, loc.coords?.latitude, loc.coords?.longitude]);

  const done = (store) => {
    if (barcode) { setPendingStore(store); router.back(); } // back to the "I saw it at…" screen
    else router.replace(`/store/${store._id}`);
  };

  const pickGoogle = async (g) => {
    setPicking(g.placeId);
    setError(null);
    try {
      const { store } = await createStoreFromPlace({ placeId: g.placeId, name: g.name, session });
      done(store);
    } catch (e) {
      setError(e.status === 401 ? new Error('Log in (Account tab) to add stores.') : e);
    } finally {
      setPicking(null);
    }
  };

  if (mode === 'manual') return <ManualStore loc={loc} initialName={query} onSaved={done} onBack={() => setMode('search')} />;

  const q = query.trim();
  const nothing = q.length >= 2 && !searching && !results.local.length && !results.google.length;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
        <View style={s.searchBox}>
          <Ionicons name="search" size={20} color="#777" />
          <TextInput
            style={s.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder="Search for the store, e.g. Bella's Market"
            placeholderTextColor="#999"
            autoFocus
            autoCorrect={false}
            returnKeyType="search"
          />
          {searching ? <ActivityIndicator /> : query ? (
            <Pressable onPress={() => setQuery('')} hitSlop={10}><Ionicons name="close-circle" size={20} color="#aaa" /></Pressable>
          ) : null}
        </View>
        <Text style={styles.small}>
          {loc.coords ? '📍 Showing stores near you first.' : loc.denied ? 'Location is off, so results aren\'t sorted by distance.' : 'Getting your location…'}
        </Text>

        {results.local.length > 0 && (
          <View style={s.section}>
            <Text style={s.sectionTitle}>Already in Gluten-Free Locator</Text>
            {results.local.map((st) => (
              <ResultRow key={st._id} icon="leaf" title={st.name} subtitle={[st.address, st.city].filter(Boolean).join(', ')} distanceKm={st.distanceKm} onPress={() => done(st)} />
            ))}
          </View>
        )}

        {results.google.length > 0 && (
          <View style={s.section}>
            <Text style={s.sectionTitle}>Places</Text>
            {results.google.map((g) => (
              <ResultRow key={g.placeId} icon="storefront-outline" title={g.name} subtitle={g.secondary} distanceKm={g.distanceKm} loading={picking === g.placeId} disabled={!!picking} onPress={() => pickGoogle(g)} />
            ))}
            <Text style={s.attribution}>Powered by Google</Text>
          </View>
        )}

        {results.googleError ? <Text style={styles.small}>{results.googleError}</Text> : null}
        {!results.googleEnabled && q.length >= 2 ? <Text style={styles.small}>Place search isn't set up on the server yet, so only stores already in the app are shown.</Text> : null}
        {nothing ? <Text style={styles.muted}>No matches for “{q}”.</Text> : null}
        <ErrorText error={error} />

        <Pressable onPress={() => setMode('manual')} style={s.manualLink} accessibilityRole="button">
          <Ionicons name="add-circle-outline" size={20} color={GREEN} />
          <Text style={s.manualText}>Can't find it? Add it manually</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function ResultRow({ icon, title, subtitle, distanceKm, onPress, loading, disabled }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => [s.row, pressed && { backgroundColor: '#F1F8F1' }]} accessibilityRole="button">
      <Ionicons name={icon} size={22} color={GREEN} />
      <View style={{ flex: 1 }}>
        <Text style={s.rowTitle} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={s.rowSub} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {loading ? <ActivityIndicator /> : distanceKm ? <Text style={s.distance}>{formatKm(distanceKm)}</Text> : null}
    </Pressable>
  );
}

// Fallback: name typed by hand, location = where the phone is now, address/city filled in from the phone's geocoder.
function ManualStore({ loc, initialName, onSaved, onBack }) {
  const [form, setForm] = useState({ name: initialName, address: '', city: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    if (!loc.coords) return;
    Location.reverseGeocodeAsync({ latitude: loc.coords.latitude, longitude: loc.coords.longitude })
      .then(([a]) => {
        if (!a) return;
        const street = [a.streetNumber, a.street].filter(Boolean).join(' ');
        setForm((f) => ({ ...f, address: f.address || street, city: f.city || a.city || '' }));
      })
      .catch(() => {}); // the fields just stay empty
  }, [loc.coords?.latitude, loc.coords?.longitude]);

  const save = async () => {
    if (!loc.coords) return setError(new Error('We need your location to place the store. Turn on location for Expo Go in Settings.'));
    setBusy(true);
    setError(null);
    try {
      const { store } = await createStore({ ...form, lat: loc.coords.latitude, lng: loc.coords.longitude });
      onSaved(store);
    } catch (e) {
      setError(e.status === 401 ? new Error('Log in (Account tab) to add stores.') : e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
        <Pressable onPress={onBack} style={s.manualLink} accessibilityRole="button">
          <Ionicons name="arrow-back" size={18} color={GREEN} />
          <Text style={s.manualText}>Back to search</Text>
        </Pressable>
        <Field label="Store name" value={form.name} onChangeText={set('name')} placeholder="e.g. Smith's Marketplace" />
        <Field label="Address" value={form.address} onChangeText={set('address')} placeholder={loc.coords ? 'Filling in from your location…' : undefined} />
        <Field label="City" value={form.city} onChangeText={set('city')} />
        <View style={styles.row}>
          {loc.loading ? <ActivityIndicator /> : null}
          <Text style={[styles.small, { flex: 1 }]}>
            {loc.coords ? `📍 The pin goes where you are now (±${Math.round(loc.coords.accuracy ?? 0)} m), so add the store while you're there.` : loc.denied ? 'Location permission is off.' : 'Getting your location…'}
          </Text>
        </View>
        <ErrorText error={error} />
        <Button title="Save store" onPress={save} loading={busy} disabled={!form.name.trim()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: '#ccc', borderRadius: 12, paddingHorizontal: 12, height: 50, backgroundColor: '#fff' },
  searchInput: { flex: 1, fontSize: 17 },
  section: { gap: 2 },
  sectionTitle: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', color: '#555', marginBottom: 4, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 8, borderRadius: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#ddd' },
  rowTitle: { fontSize: 16, fontWeight: '600', color: '#111' },
  rowSub: { fontSize: 13, color: '#666' },
  distance: { fontSize: 13, color: '#555' },
  attribution: { fontSize: 11, color: '#888', textAlign: 'right', marginTop: 4 },
  manualLink: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 10 },
  manualText: { color: GREEN, fontSize: 16, fontWeight: '600' },
});
