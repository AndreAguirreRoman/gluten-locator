// Small shared building blocks so every screen looks the same.
import { View, Text, TextInput, Pressable, ActivityIndicator, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export const GREEN = '#2E7D32';

export function Button({ title, onPress, variant = 'primary', icon, loading, disabled, style }) {
  const secondary = variant === 'secondary';
  const danger = variant === 'danger';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        secondary && styles.secondary,
        danger && styles.danger,
        (pressed || disabled) && { opacity: 0.6 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={secondary ? GREEN : '#fff'} />
      ) : (
        <View style={styles.row}>
          {icon ? <Ionicons name={icon} size={20} color={secondary ? GREEN : '#fff'} /> : null}
          <Text style={[styles.buttonText, secondary && { color: GREEN }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function Field({ label, style, ...props }) {
  return (
    <View style={{ gap: 4 }}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TextInput placeholderTextColor="#999" style={[styles.input, style]} {...props} />
    </View>
  );
}

export function Chip({ label, selected, onPress, onRemove, color = GREEN }) {
  return (
    <Pressable
      onPress={onPress ?? onRemove}
      style={[styles.chip, selected ? { backgroundColor: color, borderColor: color } : { borderColor: '#ccc' }]}
      accessibilityRole="button"
    >
      <Text style={[styles.chipText, selected && { color: '#fff' }]}>{label}</Text>
      {onRemove ? <Ionicons name="close" size={14} color={selected ? '#fff' : '#555'} /> : null}
    </Pressable>
  );
}

export function Segmented({ options, value, onChange }) {
  return (
    <View style={styles.segmented}>
      {options.map((o) => (
        <Pressable key={o.value} onPress={() => onChange(o.value)} style={[styles.segment, value === o.value && styles.segmentOn]}>
          <Text style={[styles.segmentText, value === o.value && { color: '#fff' }]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Card({ children, style, onPress }) {
  if (!onPress) return <View style={[styles.card, style]}>{children}</View>;
  return <Pressable onPress={onPress} style={({ pressed }) => [styles.card, pressed && { opacity: 0.7 }, style]}>{children}</Pressable>;
}

export function Empty({ icon = 'leaf-outline', title, body, children }) {
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={40} color="#9E9E9E" />
      {title ? <Text style={styles.emptyTitle}>{title}</Text> : null}
      {body ? <Text style={styles.muted}>{body}</Text> : null}
      {children}
    </View>
  );
}

export function ErrorText({ error }) {
  if (!error) return null;
  return <Text style={styles.error}>{error.message ?? String(error)}</Text>;
}

export const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  button: { backgroundColor: GREEN, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', minHeight: 50 },
  secondary: { backgroundColor: '#fff', borderWidth: 2, borderColor: GREEN },
  danger: { backgroundColor: '#C62828' },
  buttonText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  label: { fontSize: 13, fontWeight: '700', color: '#555', textTransform: 'uppercase' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 17, backgroundColor: '#fff', color: '#111' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1.5, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12, backgroundColor: '#fff' },
  chipText: { fontSize: 15, color: '#333' },
  segmented: { flexDirection: 'row', backgroundColor: '#EEE', borderRadius: 12, padding: 3 },
  segment: { flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: 'center' },
  segmentOn: { backgroundColor: GREEN },
  segmentText: { fontSize: 15, fontWeight: '700', color: '#444' },
  card: { borderRadius: 14, padding: 14, gap: 6, backgroundColor: '#F6F6F6' },
  title: { fontSize: 20, fontWeight: '700', color: '#111' },
  cardTitle: { fontSize: 17, fontWeight: '700', color: '#111' },
  sectionTitle: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', color: '#555' },
  body: { fontSize: 15, lineHeight: 22, color: '#222' },
  muted: { fontSize: 15, color: '#555', textAlign: 'center' },
  small: { fontSize: 13, color: '#666' },
  error: { color: '#C62828', fontSize: 15 },
  empty: { alignItems: 'center', justifyContent: 'center', gap: 8, padding: 32 },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: '#333' },
  screen: { padding: 16, gap: 14, backgroundColor: '#fff', flexGrow: 1 },
});
