import { useCallback, useState } from 'react';
import { ScrollView, View, Text, ActivityIndicator, Linking, Platform } from 'react-native';
import { useLocalSearchParams, router, Stack, useFocusEffect } from 'expo-router';
import { getStore, listOfferings } from '../../lib/api';
import OfferingCard from '../../components/OfferingCard';
import { verdictFor } from '../../lib/verdicts';
import { timeAgo } from '../../lib/location';
import { Card, Empty, ErrorText, Button, styles } from '../../components/ui';

export default function StoreScreen() {
  const { id } = useLocalSearchParams();
  const [state, setState] = useState({ loading: true });
  const [offerings, setOfferings] = useState([]);

  useFocusEffect(useCallback(() => {
    getStore(id).then((data) => setState(data)).catch((error) => setState({ error }));
    listOfferings(id).then(({ offerings }) => setOfferings(offerings)).catch(() => {});
  }, [id]));

  if (state.loading) return <View style={[styles.screen, { justifyContent: 'center' }]}><ActivityIndicator size="large" /></View>;
  if (state.error) return <View style={styles.screen}><ErrorText error={state.error} /></View>;

  const { store, sightings } = state;
  const [lng, lat] = store.location.coordinates;
  const openMaps = () => {
    const label = encodeURIComponent(store.name);
    Linking.openURL(Platform.OS === 'ios' ? `http://maps.apple.com/?q=${label}&ll=${lat},${lng}` : `geo:${lat},${lng}?q=${lat},${lng}(${label})`);
  };

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.screen}>
      <Stack.Screen options={{ title: store.name }} />
      <Text style={styles.title}>{store.name}</Text>
      {store.address || store.city ? <Text style={styles.small}>{[store.address, store.city].filter(Boolean).join(', ')}</Text> : null}
      <Button title="Directions" icon="navigate-outline" variant="secondary" onPress={openMaps} />

      <Text style={styles.sectionTitle}>Made here (bakery, restaurant, café)</Text>
      {offerings.map((o) => (
        <OfferingCard
          key={o._id}
          offering={o}
          onChange={(next) => setOfferings((list) => list.map((x) => (x._id === next._id ? next : x)))}
          onDeleted={(gone) => setOfferings((list) => list.filter((x) => x._id !== gone))}
        />
      ))}
      {!offerings.length ? <Text style={styles.small}>No customer reports yet for unpackaged food here.</Text> : null}
      <Button
        title="Report a gluten-free item made here"
        icon="add"
        variant="secondary"
        onPress={() => router.push({ pathname: '/offering/new', params: { storeId: store._id, storeName: store.name } })}
      />

      <Text style={styles.sectionTitle}>Packaged gluten-free finds</Text>
      {!sightings.length ? (
        <Empty icon="search-outline" title="Nothing reported yet" body='Scan a product at this store and tap "I saw it at a store".' />
      ) : (
        sightings.map((s) => {
          const v = verdictFor(s.product.glutenStatus);
          return (
            <Card key={s.product._id} onPress={() => router.push(`/product/${s.product.barcode}`)}>
              <View style={styles.row}>
                <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: v.color }} accessibilityLabel={v.label} />
                <Text style={[styles.cardTitle, { flex: 1 }]} numberOfLines={2}>{s.product.name}</Text>
                {s.lastPrice != null ? <Text style={styles.body}>${s.lastPrice.toFixed(2)}</Text> : null}
              </View>
              <Text style={styles.small}>
                {[s.product.brand, `seen ${timeAgo(s.lastSeen)}`, s.reports > 1 ? `${s.reports} reports` : null].filter(Boolean).join(' · ')}
              </Text>
              {s.note ? <Text style={styles.small}>“{s.note}”</Text> : null}
            </Card>
          );
        })
      )}
    </ScrollView>
  );
}
