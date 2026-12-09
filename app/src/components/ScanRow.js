import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { verdictFor } from '../lib/verdicts';
import { timeAgo } from '../lib/location';

/** One line of scan history: colored verdict icon, product name, brand · when. Tap to open the result again. */
export default function ScanRow({ scan, onLongPress }) {
  const v = verdictFor(scan.glutenStatus);
  const changed = scan.statusAtScan && scan.statusAtScan !== scan.glutenStatus;
  return (
    <Pressable
      onPress={() => router.push(`/product/${scan.barcode}`)}
      onLongPress={onLongPress}
      style={({ pressed }) => [s.row, pressed && { backgroundColor: '#F5F5F5' }]}
      accessibilityRole="button"
      accessibilityLabel={`${scan.name}, ${v.label}, scanned ${timeAgo(scan.scannedAt)}`}
    >
      <Ionicons name={v.icon} size={26} color={v.color} />
      <View style={{ flex: 1 }}>
        <Text style={s.name} numberOfLines={1}>{scan.name}</Text>
        <Text style={s.sub} numberOfLines={1}>{[scan.brand, timeAgo(scan.scannedAt)].filter(Boolean).join(' · ')}</Text>
        {changed ? <Text style={[s.sub, { color: v.color }]}>Verdict updated since you scanned it</Text> : null}
      </View>
      <Text style={[s.badge, { color: v.color, backgroundColor: v.bg }]}>{v.short ?? v.label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#ddd' },
  name: { fontSize: 16, fontWeight: '600', color: '#111' },
  sub: { fontSize: 13, color: '#666' },
  badge: { fontSize: 12, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: 'hidden' },
});
