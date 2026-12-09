import { useCallback, useState } from 'react';
import { View, Text, FlatList, ActivityIndicator, Pressable } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { listStores } from '../../lib/api';
import { useAuth, ensureLoggedIn } from '../../lib/auth';
import { useCurrentLocation, formatKm } from '../../lib/location';
import { Field, Card, Empty, ErrorText, Button, Segmented, styles, GREEN } from '../../components/ui';
import StoresMap from '../../components/StoresMap';
import FindFood from '../../components/FindFood';

export default function StoresScreen() {
  const { user } = useAuth();
  const loc = useCurrentLocation();
  const [q, setQ] = useState('');
  const [state, setState] = useState({ loading: true, stores: [] });
  const [view, setView] = useState('list');
  const [mode, setMode] = useState('find'); // 'find' = search gluten-free food, 'stores' = browse stores

  // `center` lets the map search around wherever it was moved to; defaults to the phone's location.
  const load = useCallback((query, center) => {
    setState((s) => ({ ...s, loading: true, error: null }));
    listStores(center ?? loc.coords, query)
      .then(({ stores }) => setState({ loading: false, stores }))
      .catch((error) => setState({ loading: false, stores: [], error }));
  }, [loc.coords]);

  useFocusEffect(useCallback(() => {
    if (loc.loading && !loc.coords) return; // wait for the first location fix
    load(q);
  }, [load, loc.loading])); // eslint-disable-line react-hooks/exhaustive-deps

  const modeSwitch = (
    <Segmented options={[{ value: 'find', label: 'Find food' }, { value: 'stores', label: 'Stores' }]} value={mode} onChange={setMode} />
  );

  if (mode === 'find') return <FindFood coords={loc.coords} header={modeSwitch} />;

  const header = (
    <View style={{ gap: 12, marginBottom: 6 }}>
      {modeSwitch}
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Field value={q} onChangeText={setQ} placeholder="Search stores" returnKeyType="search" onSubmitEditing={() => load(q)} />
        </View>
        <Pressable accessibilityLabel="Add a store" onPress={() => ensureLoggedIn(user) && router.push('/store/new')} hitSlop={10}>
          <Ionicons name="add-circle" size={40} color={GREEN} />
        </Pressable>
      </View>
      <Segmented options={[{ value: 'list', label: 'List' }, { value: 'map', label: 'Map' }]} value={view} onChange={setView} />
      {view === 'list' ? (
        <Text style={styles.small}>
          {loc.coords ? 'Nearest stores within 25 km.' : loc.denied ? 'Location is off, so stores are listed A–Z. Turn it on in Settings to see the nearest ones.' : 'Finding your location…'}
        </Text>
      ) : null}
      {state.loading ? <ActivityIndicator /> : null}
      <ErrorText error={state.error} />
    </View>
  );

  if (view === 'map') {
    return (
      <View style={{ flex: 1, backgroundColor: '#fff' }}>
        <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>{header}</View>
        <StoresMap stores={state.stores} coords={loc.coords} onSearchArea={(center) => load(q, center)} />
      </View>
    );
  }

  return (
    <FlatList
      style={{ backgroundColor: '#fff' }}
      data={state.stores}
      keyExtractor={(s) => s._id}
      contentContainerStyle={styles.screen}
      keyboardShouldPersistTaps="handled"
      renderItem={({ item: s }) => (
        <Card onPress={() => router.push(`/store/${s._id}`)} style={{ marginBottom: 10 }}>
          <View style={styles.row}>
            <Ionicons name="storefront-outline" size={22} color={GREEN} />
            <Text style={[styles.cardTitle, { flex: 1 }]}>{s.name}</Text>
            {s.distanceKm != null ? <Text style={styles.small}>{formatKm(s.distanceKm)}</Text> : null}
          </View>
          {s.address || s.city ? <Text style={styles.small}>{[s.address, s.city].filter(Boolean).join(', ')}</Text> : null}
          <Text style={[styles.small, { color: s.sightingCount ? GREEN : s.offeringCount ? '#1565C0' : '#888' }]}>
            {[s.sightingCount ? `${s.sightingCount} packaged find${s.sightingCount === 1 ? '' : 's'}` : null, s.offeringCount ? `${s.offeringCount} made here (customer reports)` : null].filter(Boolean).join(' · ') || 'No finds reported yet'}
          </Text>
        </Card>
      )}
      ListHeaderComponent={header}
      ListEmptyComponent={
        state.loading ? null : (
          <Empty icon="storefront-outline" title="No stores yet" body="Add the stores where you shop, then report the gluten-free products you find there.">
            <Button title="Add a store" onPress={() => ensureLoggedIn(user) && router.push('/store/new')} style={{ alignSelf: 'stretch' }} />
          </Empty>
        )
      }
    />
  );
}
