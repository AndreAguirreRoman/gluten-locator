import { useState } from 'react';
import { ScrollView, View, Text, KeyboardAvoidingView, Platform, ActivityIndicator } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { createStore } from '../../lib/api';
import { useCurrentLocation } from '../../lib/location';
import { setPendingStore } from '../../lib/pending';
import { Button, Field, ErrorText, styles } from '../../components/ui';

// The store's location is the phone's current location, so add it while you're in the store.
export default function NewStoreScreen() {
  const { barcode } = useLocalSearchParams(); // set when coming from "I saw it at a store"
  const loc = useCurrentLocation();
  const [form, setForm] = useState({ name: '', address: '', city: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    if (!loc.coords) return setError(new Error('We need your location to place the store. Turn on location for Expo Go in Settings.'));
    setBusy(true);
    setError(null);
    try {
      const { store } = await createStore({ ...form, lat: loc.coords.latitude, lng: loc.coords.longitude });
      if (barcode) { setPendingStore(store); router.back(); } // back to the "I saw it at…" screen
      else router.replace(`/store/${store._id}`);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
        <Field label="Store name" value={form.name} onChangeText={set('name')} placeholder="e.g. Smith's Marketplace" />
        <Field label="Address (optional)" value={form.address} onChangeText={set('address')} />
        <Field label="City (optional)" value={form.city} onChangeText={set('city')} />
        <View style={styles.row}>
          {loc.loading ? <ActivityIndicator /> : null}
          <Text style={styles.small}>
            {loc.coords ? `📍 Using your current location (±${Math.round(loc.coords.accuracy ?? 0)} m). Add the store while you're there.` : loc.denied ? 'Location permission is off.' : 'Getting your location…'}
          </Text>
        </View>
        <ErrorText error={error} />
        <Button title="Save store" onPress={save} loading={busy} disabled={!form.name.trim()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
