import { useEffect, useRef, useState } from 'react';
import { View, Text, FlatList, ActivityIndicator, Pressable, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { searchFinds } from '../lib/api';
import { formatKm, timeAgo } from '../lib/location';
import { verdictFor, CUSTOMER_STATUSES } from '../lib/verdicts';
import { Field, Empty, ErrorText, styles, GREEN } from './ui';

const SUGGESTIONS = ['cinnamon rolls', 'bread', 'pizza', 'cookies', 'donuts', 'bagels', 'pasta', 'cake'];

/** "Where can I get gluten-free cinnamon rolls?": searches what other people reported at stores. */
export default function FindFood({ coords, header }) {
  const [q, setQ] = useState('');
  const [state, setState] = useState({ finds: [], loading: false, searched: '' });
  const latest = useRef(0);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) { setState({ finds: [], loading: false, searched: '' }); return; }
    const id = ++latest.current;
    setState((s) => ({ ...s, loading: true }));
    const t = setTimeout(() => {
      searchFinds(query, coords)
        .then(({ finds }) => { if (id === latest.current) setState({ finds, loading: false, searched: query }); })
        .catch((error) => { if (id === latest.current) setState({ finds: [], loading: false, searched: query, error }); });
    }, 350);
    return () => clearTimeout(t);
  }, [q, coords?.latitude, coords?.longitude]);

  return (
    <FlatList
      style={{ backgroundColor: '#fff' }}
      contentContainerStyle={styles.screen}
      keyboardShouldPersistTaps="handled"
      data={state.finds}
      keyExtractor={(f, i) => `${f.kind}-${f.offeringId ?? f.barcode}-${f.store?._id}-${i}`}
      renderItem={({ item }) => <FindRow find={item} />}
      ListHeaderComponent={
        <View style={{ gap: 10, marginBottom: 6 }}>
          {header}
          <Field value={q} onChangeText={setQ} placeholder="What are you looking for? e.g. cinnamon rolls" returnKeyType="search" autoCorrect={false} />
          {!q ? (
            <View style={s.chips}>
              {SUGGESTIONS.map((t) => (
                <Pressable key={t} onPress={() => setQ(t)} style={s.chip}><Text style={s.chipText}>{t}</Text></Pressable>
              ))}
            </View>
          ) : null}
          <Text style={styles.small}>
            {coords ? 'Gluten-free finds other people reported near you, closest first.' : 'Gluten-free finds other people reported. Turn on location to sort by distance.'}
          </Text>
          {state.loading ? <ActivityIndicator /> : null}
          <ErrorText error={state.error} />
        </View>
      }
      ListEmptyComponent={
        state.searched && !state.loading ? (
          <Empty icon="search-outline" title={`No gluten-free “${state.searched}” reported nearby yet`} body="Found some? Open the store in the Stores tab and add it, so the next person knows where to go." />
        ) : null
      }
    />
  );
}

function FindRow({ find: f }) {
  const packaged = f.kind === 'packaged';
  const look = packaged ? verdictFor(f.status) : CUSTOMER_STATUSES[f.status] ?? CUSTOMER_STATUSES.customer_reported;
  const detail = packaged
    ? [look.label, f.brand, `seen ${timeAgo(f.lastSeen)}`, f.lastPrice != null ? `$${Number(f.lastPrice).toFixed(2)}` : null]
    : [look.label, `${f.confirmCount} ${f.confirmCount === 1 ? 'report' : 'reports'}`];
  return (
    <Pressable
      onPress={() => router.push(`/store/${f.store._id}`)}
      onLongPress={packaged && f.barcode ? () => router.push(`/product/${f.barcode}`) : undefined}
      style={({ pressed }) => [s.card, { borderLeftColor: look.color }, pressed && { opacity: 0.7 }]}
      accessibilityRole="button"
    >
      <View style={styles.row}>
        <Ionicons name={packaged ? 'cube-outline' : 'restaurant-outline'} size={22} color={look.color} />
        <Text style={[styles.cardTitle, { flex: 1 }]} numberOfLines={2}>{f.name}</Text>
        {f.distanceKm != null ? <Text style={styles.small}>{formatKm(f.distanceKm)}</Text> : null}
      </View>
      <View style={styles.row}>
        <Ionicons name="storefront-outline" size={16} color={GREEN} />
        <Text style={[styles.body, { flex: 1, fontWeight: '600' }]} numberOfLines={1}>{f.store.name}</Text>
      </View>
      {f.store.address || f.store.city ? <Text style={styles.small}>{[f.store.address, f.store.city].filter(Boolean).join(', ')}</Text> : null}
      <Text style={[styles.small, { color: look.color }]}>{detail.filter(Boolean).join(' · ')}</Text>
      {!packaged && f.warnings?.length ? <Text style={[styles.small, { color: '#E65100' }]}>⚠︎ {f.warnings[0]}</Text> : null}
      <Text style={[styles.small, { color: '#999' }]}>{packaged ? 'Packaged product · tap for the store, hold for the product' : 'Made at this store · customer report, not verified'}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: '#cfe3cf', backgroundColor: '#F1F8F1', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  chipText: { color: GREEN, fontSize: 14 },
  card: { borderRadius: 14, padding: 14, gap: 4, backgroundColor: '#F6F6F6', borderLeftWidth: 5, marginBottom: 10 },
});
