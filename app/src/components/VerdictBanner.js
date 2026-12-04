import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { verdictFor } from '../lib/verdicts';

export default function VerdictBanner({ status }) {
  const v = verdictFor(status);
  return (
    <View style={[styles.banner, { backgroundColor: v.color }]} accessibilityRole="header" accessibilityLabel={`Verdict: ${v.label}`}>
      <Ionicons name={v.icon} size={44} color="#fff" />
      <Text style={styles.label}>{v.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 20, borderRadius: 16, alignSelf: 'stretch' },
  label: { flex: 1, color: '#fff', fontSize: 24, fontWeight: '800' },
});
