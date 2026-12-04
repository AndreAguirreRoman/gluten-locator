import { View, Text, StyleSheet } from 'react-native';

export default function RecipesScreen() {
  return (
    <View style={styles.center}>
      <Text style={styles.title}>Recipes</Text>
      <Text style={styles.body}>Find gluten-free recipes by the ingredients you have. Coming Monday.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8, backgroundColor: '#fff' },
  title: { fontSize: 22, fontWeight: '700' },
  body: { fontSize: 15, color: '#555', textAlign: 'center' },
});
