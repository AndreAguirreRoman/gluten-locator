import { View, Text, StyleSheet } from 'react-native';

export default function StoresScreen() {
  return (
    <View style={styles.center}>
      <Text style={styles.title}>Stores</Text>
      <Text style={styles.body}>See which nearby stores carry a gluten-free product. Coming Tuesday.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8, backgroundColor: '#fff' },
  title: { fontSize: 22, fontWeight: '700' },
  body: { fontSize: 15, color: '#555', textAlign: 'center' },
});
