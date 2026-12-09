import { useCallback, useEffect, useState } from 'react';
import { ScrollView, View, Text, ActivityIndicator, KeyboardAvoidingView, Platform } from 'react-native';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { listStores, reportSighting } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useCurrentLocation, formatKm } from '../../lib/location';
import { takePendingStore } from '../../lib/pending';
import { Button, Field, Card, Empty, ErrorText, styles, GREEN } from '../../components/ui';

// "I saw this product at this store." Opened from the product screen with ?barcode=&name=
export default function NewSightingScreen() {
  const params = useLocalSearchParams();
  const { user } = useAuth();
  const loc = useCurrentLocation();
  const [stores, setStores] = useState(null);
  const [storeId, setStoreId] = useState(null);
  const [price, setPrice] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (loc.loading && !loc.coords) return;
    listStores(loc.coords).then(({ stores }) => {
      setStores(stores);
      if (!storeId && stores[0]?.distanceKm != null && stores[0].distanceKm < 0.3) setStoreId(stores[0]._id); // you're probably in it
    }).catch(setError);
  }, [loc.coords, loc.loading]); // eslint-disable-line react-hooks/exhaustive-deps

  // Coming back from "Add a store": select the store that was just created.
  useFocusEffect(useCallback(() => {
    const s = takePendingStore();
    if (!s) return;
    setStores((list) => [{ ...s, distanceKm: 0 }, ...(list ?? []).filter((x) => x._id !== s._id)]);
    setStoreId(s._id);
  }, []));

  if (!user) {
    return (
      <View style={styles.screen}>
        <Empty icon="lock-closed-outline" title="Log in to report finds">
          <Button title="Log in" onPress={() => router.push('/login')} style={{ alignSelf: 'stretch' }} />
        </Empty>
      </View>
    );
  }

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await reportSighting({ barcode: params.barcode, storeId, price: price.replace(/[^0-9.]/g, ''), note });
      router.back();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const list = stores ?? [];

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
        <Text style={styles.title} numberOfLines={2}>{params.name || params.barcode}</Text>

        <Text style={styles.sectionTitle}>Which store?</Text>
        {!stores ? <ActivityIndicator /> : null}
        {list.slice(0, 8).map((s) => (
          <Card key={s._id} onPress={() => setStoreId(s._id)} style={s._id === storeId ? { borderWidth: 2, borderColor: GREEN, backgroundColor: '#E8F5E9' } : { borderWidth: 2, borderColor: 'transparent' }}>
            <View style={styles.row}>
              <Text style={[styles.cardTitle, { flex: 1 }]}>{s.name}</Text>
              {s.distanceKm != null ? <Text style={styles.small}>{formatKm(s.distanceKm)}</Text> : null}
            </View>
          </Card>
        ))}
        <Button
          title="It's a store not on the list"
          variant="secondary"
          icon="add"
          onPress={() => router.push({ pathname: '/store/new', params: { barcode: params.barcode, name: params.name } })}
        />

        <Field label="Price (optional)" value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="$4.99" />
        <Field label="Note (optional)" value={note} onChangeText={setNote} placeholder="e.g. frozen aisle, bottom shelf" maxLength={200} />
        <ErrorText error={error} />
        <Button title="Save" onPress={save} loading={busy} disabled={!storeId} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
