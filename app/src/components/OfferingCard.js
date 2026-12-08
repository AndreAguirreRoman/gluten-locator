import { useState } from 'react';
import { View, Text, Alert, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { confirmOffering, concernOffering, removeConcern, deleteOffering } from '../lib/api';
import { useAuth, ensureLoggedIn } from '../lib/auth';
import { CUSTOMER_STATUSES } from '../lib/verdicts';
import { timeAgo } from '../lib/location';
import { styles } from './ui';

const CONCERN_OPTIONS = [
  { kind: 'shared_equipment', label: 'Shared equipment or fryer' },
  { kind: 'reaction', label: 'I had a reaction' },
  { kind: 'not_available', label: "They don't sell it anymore" },
];

/** A bakery / restaurant item reported by customers: blue when unchallenged, orange once someone pushes back. */
export default function OfferingCard({ offering, onChange, onDeleted }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const o = offering;
  const look = CUSTOMER_STATUSES[o.status];

  const run = async (fn) => {
    if (!ensureLoggedIn(user)) return;
    setBusy(true);
    try {
      const res = await fn();
      if (res?.offering) onChange(res.offering);
    } catch (e) {
      Alert.alert('Something went wrong', e.message);
    } finally {
      setBusy(false);
    }
  };

  const pushBack = () =>
    ensureLoggedIn(user) &&
    Alert.alert('What happened?', 'Your report warns other people with celiac or gluten sensitivity.', [
      ...CONCERN_OPTIONS.map((c) => ({ text: c.label, onPress: () => run(() => concernOffering(o._id, c.kind)) })),
      { text: 'Cancel', style: 'cancel' },
    ]);

  const remove = () =>
    Alert.alert('Remove this item?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => run(async () => { await deleteOffering(o._id); onDeleted(o._id); }) },
    ]);

  return (
    <View style={[styles.card, { backgroundColor: look.bg, borderLeftWidth: 5, borderLeftColor: look.color }]}>
      <View style={styles.row}>
        <Ionicons name={look.icon} size={20} color={look.color} />
        <Text style={[styles.cardTitle, { flex: 1 }]}>{o.name}</Text>
        {o.canDelete ? (
          <Pressable onPress={remove} hitSlop={10} accessibilityLabel="Remove item"><Ionicons name="trash-outline" size={18} color="#777" /></Pressable>
        ) : null}
      </View>
      <Text style={[styles.small, { color: look.color, fontWeight: '700' }]}>{look.label}</Text>
      {o.warnings.map((w) => <Text key={w} style={[styles.body, { color: '#B23C00' }]}>⚠ {w}</Text>)}
      <Text style={styles.small}>
        {o.claimText}
        {o.sharedKitchen === 'no' ? ' · separate gluten-free prep reported' : ''}
        {` · ${o.confirmCount} ${o.confirmCount === 1 ? 'person' : 'people'} · last confirmed ${timeAgo(o.lastConfirmed)}`}
      </Text>
      {o.note ? <Text style={styles.small}>“{o.note}”</Text> : null}
      <View style={[styles.row, { marginTop: 4 }]}>
        <Pressable disabled={busy || o.iConfirmed} onPress={() => run(() => confirmOffering(o._id))} style={[chip, o.iConfirmed && { opacity: 0.5 }]}>
          <Ionicons name="checkmark" size={16} color="#1565C0" />
          <Text style={chipText}>{o.iConfirmed ? 'Confirmed' : 'I had it, still GF'}</Text>
        </Pressable>
        {o.iConcerned ? (
          <Pressable disabled={busy} onPress={() => run(() => removeConcern(o._id))} style={chip}>
            <Text style={chipText}>Undo my report</Text>
          </Pressable>
        ) : (
          <Pressable disabled={busy} onPress={pushBack} style={chip}>
            <Ionicons name="flag-outline" size={16} color="#B23C00" />
            <Text style={[chipText, { color: '#B23C00' }]}>Report a problem</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const chip = { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999, backgroundColor: '#fff' };
const chipText = { fontSize: 14, fontWeight: '600', color: '#1565C0' };
