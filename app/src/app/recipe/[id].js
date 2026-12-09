import { useEffect, useState } from 'react';
import { ScrollView, View, Text, ActivityIndicator, Alert, Image, Linking } from 'react-native';
import { useLocalSearchParams, router, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getRecipe, deleteRecipe } from '../../lib/api';
import { Button, Card, Empty, ErrorText, styles, GREEN } from '../../components/ui';

export default function RecipeScreen() {
  const { id, have } = useLocalSearchParams();
  const haveSet = new Set(String(have ?? '').split(',').filter(Boolean));
  const [state, setState] = useState({ loading: true });

  useEffect(() => {
    getRecipe(id).then(({ recipe }) => setState({ recipe })).catch((error) => setState({ error }));
  }, [id]);

  if (state.loading) return <View style={[styles.screen, { justifyContent: 'center' }]}><ActivityIndicator size="large" /></View>;
  if (state.error) return <View style={styles.screen}><Empty icon="alert-circle-outline" title="Couldn't load this recipe" /><ErrorText error={state.error} /></View>;

  const r = state.recipe;
  const remove = () =>
    Alert.alert('Delete recipe?', `"${r.title}" will be removed for everyone.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteRecipe(r._id).then(() => router.back()).catch((e) => Alert.alert('Could not delete', e.message)) },
    ]);

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.screen}>
      <Stack.Screen options={{ title: r.title }} />
      {r.imageUrl ? <Image source={{ uri: r.imageUrl }} style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 14, backgroundColor: '#eee' }} accessibilityIgnoresInvertColors /> : null}
      <Text style={styles.title}>{r.title}</Text>
      {r.description ? <Text style={styles.body}>{r.description}</Text> : null}
      <Text style={styles.small}>
        {[r.prepMinutes ? `${r.prepMinutes} min` : null, r.tags?.join(', '), r.source === 'seed' ? 'Starter recipe' : r.source === 'themealdb' ? 'From TheMealDB' : r.createdBy?.name ? `By ${r.createdBy.name}` : null].filter(Boolean).join(' · ')}
      </Text>

      {r.glutenCheck?.status === 'possible_contamination' ? (
        <Card style={{ backgroundColor: '#FFF3E0' }}>
          <Text style={[styles.body, { color: '#E65100', fontWeight: '700' }]}>Check these labels: {r.glutenCheck.flagged.join(', ')}</Text>
        </Card>
      ) : null}

      <Card>
        <Text style={styles.sectionTitle}>Ingredients</Text>
        {r.ingredients.map((i, n) => {
          const got = haveSet.has(i.item);
          return (
            <View key={n} style={styles.row}>
              <Ionicons name={got ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={got ? GREEN : '#999'} />
              <Text style={[styles.body, { flex: 1 }]}>{i.name || i.item}{i.optional ? ' (optional)' : ''}</Text>
            </View>
          );
        })}
      </Card>

      {r.steps?.length ? (
        <Card>
          <Text style={styles.sectionTitle}>Steps</Text>
          {r.steps.map((s, n) => <Text key={n} style={styles.body}>{n + 1}. {s}</Text>)}
        </Card>
      ) : null}

      {r.source === 'themealdb' && r.sourceUrl ? (
        <Text style={[styles.small, { color: GREEN }]} onPress={() => Linking.openURL(r.sourceUrl)}>Recipe from TheMealDB · view original</Text>
      ) : null}
      <Text style={[styles.small, { fontStyle: 'italic' }]}>Always check that packaged ingredients are labeled gluten-free.</Text>
      {r.canEdit ? <Button title="Delete recipe" variant="danger" icon="trash-outline" onPress={remove} /> : null}
    </ScrollView>
  );
}
