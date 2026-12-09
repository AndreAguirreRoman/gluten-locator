import { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator, Pressable, StyleSheet, Image } from 'react-native';
import { useLocalSearchParams, router, useFocusEffect } from 'expo-router';
import VerdictBanner from '../../components/VerdictBanner';
import LabelPhotoButton from '../../components/LabelPhotoButton';
import { CertificationBadge, CertificationButton, CertificationNeedsPhoto } from '../../components/Certification';
import { getProduct, getWhereToBuy } from '../../lib/api';
import { verdictFor } from '../../lib/verdicts';
import { useAuth, ensureLoggedIn } from '../../lib/auth';
import { useCurrentLocation, formatKm, timeAgo } from '../../lib/location';

function WhereToBuy({ product }) {
  const { user } = useAuth();
  const loc = useCurrentLocation();
  const [stores, setStores] = useState(null);

  // Reload when coming back from "I saw it at a store" so the new report shows up.
  useFocusEffect(useCallback(() => {
    if (loc.loading && !loc.coords) return;
    getWhereToBuy(product.barcode, loc.coords).then(({ stores }) => setStores(stores)).catch(() => setStores([]));
  }, [product.barcode, loc.coords, loc.loading]));

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Where to buy</Text>
      {stores === null ? <ActivityIndicator /> : null}
      {stores?.length === 0 ? <Text style={styles.body}>Nobody has reported this product at a store yet.</Text> : null}
      {stores?.slice(0, 5).map((s) => (
        <Pressable key={s.store._id} onPress={() => router.push(`/store/${s.store._id}`)} style={styles.storeRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.storeName}>{s.store.name}</Text>
            <Text style={styles.small}>
              {[s.distanceKm != null ? formatKm(s.distanceKm) : s.store.city, `seen ${timeAgo(s.lastSeen)}`, s.note].filter(Boolean).join(' · ')}
            </Text>
          </View>
          {s.lastPrice != null ? <Text style={styles.body}>${s.lastPrice.toFixed(2)}</Text> : null}
        </Pressable>
      ))}
      <Pressable
        style={[styles.button, styles.secondary, { marginTop: 6 }]}
        onPress={() => ensureLoggedIn(user) && router.push({ pathname: '/sighting/new', params: { barcode: product.barcode, name: product.name } })}
      >
        <Text style={[styles.buttonText, { color: '#2E7D32' }]}>I saw it at a store</Text>
      </Pressable>
    </View>
  );
}

export default function ProductScreen() {
  const { barcode } = useLocalSearchParams();
  const [state, setState] = useState({ loading: true });

  const load = () => {
    setState({ loading: true });
    getProduct(barcode)
      .then((product) => setState({ product }))
      .catch((error) => setState({ error }));
  };
  useEffect(load, [barcode]);

  if (state.loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" />
        <Text style={styles.muted}>Checking {barcode}…</Text>
      </View>
    );
  }

  if (state.error) {
    const notFound = state.error.status === 404;
    return (
      <View style={styles.center}>
        {notFound && <VerdictBanner status="unknown" />}
        <Text style={styles.title}>{notFound ? 'Product not found' : 'Something went wrong'}</Text>
        <Text style={styles.muted}>
          {notFound ? `We couldn't find ${barcode} in USDA or Open Food Facts. Take a photo of the ingredient list and we'll check it — it will be saved for everyone.` : state.error.message}
        </Text>
        {notFound ? <LabelPhotoButton barcode={barcode} onDone={(product) => setState({ product })} /> : null}
        <View style={styles.actions}>
          {!notFound && (
            <Pressable style={styles.button} onPress={load}><Text style={styles.buttonText}>Try again</Text></Pressable>
          )}
          <Pressable style={[styles.button, styles.secondary]} onPress={() => router.back()}>
            <Text style={[styles.buttonText, { color: '#2E7D32' }]}>Scan another</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const p = state.product;
  const v = verdictFor(p.glutenStatus);
  const flagged = new Set((p.flaggedIngredients ?? []).map((f) => f.toLowerCase()));

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.screen}>
      <VerdictBanner status={p.glutenStatus} />

      <View style={styles.header}>
        {p.imageUrl ? <Image source={{ uri: p.imageUrl }} style={styles.image} /> : null}
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{p.name}</Text>
          {p.brand ? <Text style={styles.muted}>{p.brand}</Text> : null}
          <Text style={styles.small}>{p.barcode}</Text>
        </View>
      </View>

      {p.certification ? <CertificationBadge barcode={p.barcode} certification={p.certification} onChange={(product) => setState({ product })} /> : null}
      {!p.certification && p.certificationNeedsPhoto ? <CertificationNeedsPhoto info={p.certificationNeedsPhoto} /> : null}

      <View style={[styles.card, { backgroundColor: v.bg }]}>
        <Text style={styles.cardTitle}>Why</Text>
        {(p.reasons ?? []).map((r, i) => <Text key={i} style={styles.body}>• {r}</Text>)}
        {p.aiReason && p.statusSource === 'ai' ? <Text style={styles.small}>AI check: {p.aiReason}</Text> : null}
      </View>

      {p.ingredients?.length ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Ingredients</Text>
          <Text style={styles.body}>
            {p.ingredients.map((raw) => raw.replace(/^[\s.,;:*]+|[\s.,;:*]+$/g, '')).filter(Boolean).map((ing, i, list) => (
              <Text key={i} style={flagged.has(ing.toLowerCase()) ? [styles.flagged, { color: v.color }] : null}>
                {ing}{i < list.length - 1 ? ', ' : ''}
              </Text>
            ))}
          </Text>
        </View>
      ) : null}

      {p.glutenStatus === 'unknown' && !p.ingredientsText && !p.ingredients?.length ? (
        <LabelPhotoButton barcode={p.barcode} onDone={(product) => setState({ product })} />
      ) : null}

      {!p.certification && (p.ingredients?.length || p.ingredientsText) ? (
        <CertificationButton barcode={p.barcode} onDone={(product) => setState({ product })} />
      ) : null}

      <WhereToBuy product={p} />

      <Text style={styles.small}>
        Source: {p.dataSource === 'off' ? 'Open Food Facts' : p.dataSource === 'user' ? 'photo of the label' : 'USDA FoodData Central'} · verdict by {p.statusSource === 'ai' ? 'rules + AI' : 'rules'}
        {p.cached ? ' · cached' : ''}
      </Text>
      <Text style={styles.disclaimer}>{p.disclaimer}</Text>

      <Pressable style={styles.button} onPress={() => router.back()}>
        <Text style={styles.buttonText}>Scan another</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 16, gap: 14, backgroundColor: '#fff' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, backgroundColor: '#fff' },
  header: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  image: { width: 72, height: 72, borderRadius: 8, backgroundColor: '#eee' },
  title: { fontSize: 20, fontWeight: '700', color: '#111' },
  muted: { fontSize: 15, color: '#555' },
  small: { fontSize: 12, color: '#777' },
  card: { borderRadius: 14, padding: 14, gap: 6, backgroundColor: '#F6F6F6' },
  cardTitle: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', color: '#555' },
  body: { fontSize: 15, lineHeight: 22, color: '#222' },
  flagged: { fontWeight: '800', textDecorationLine: 'underline' },
  disclaimer: { fontSize: 12, color: '#777', fontStyle: 'italic' },
  actions: { flexDirection: 'row', gap: 10 },
  button: { backgroundColor: '#2E7D32', borderRadius: 12, padding: 14, alignItems: 'center' },
  secondary: { backgroundColor: '#fff', borderWidth: 2, borderColor: '#2E7D32' },
  buttonText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  storeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#ddd' },
  storeName: { fontSize: 16, fontWeight: '600', color: '#111' },
});
