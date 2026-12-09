import { useCallback, useState } from 'react';
import { ScrollView, View, Text, ActivityIndicator } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useAuth } from '../../lib/auth';
import { listRecipes, API_URL } from '../../lib/api';
import { Button, Card, Empty, ErrorText, styles } from '../../components/ui';

export default function AccountScreen() {
  const { user, ready, signOut } = useAuth();
  const [mine, setMine] = useState({ loading: false, recipes: [] });

  useFocusEffect(useCallback(() => {
    if (!user) return;
    setMine((m) => ({ ...m, loading: true }));
    listRecipes({ mine: 1 })
      .then(({ recipes }) => setMine({ loading: false, recipes }))
      .catch((error) => setMine({ loading: false, recipes: [], error }));
  }, [user]));

  if (!ready) return <View style={[styles.screen, { justifyContent: 'center' }]}><ActivityIndicator /></View>;

  if (!user) {
    return (
      <View style={styles.screen}>
        <Empty icon="person-circle-outline" title="You're not logged in" body="Scanning works without an account. Log in to add recipes and report where you found products.">
          <Button title="Log in or create account" onPress={() => router.push('/login')} style={{ alignSelf: 'stretch', marginTop: 8 }} />
        </Empty>
      </View>
    );
  }

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.screen}>
      <Card>
        <Text style={styles.title}>{user.name}</Text>
        <Text style={styles.small}>{user.email}{user.homeCity ? ` · ${user.homeCity}` : ''}</Text>
      </Card>

      <Text style={styles.sectionTitle}>My recipes</Text>
      {mine.loading ? <ActivityIndicator /> : null}
      <ErrorText error={mine.error} />
      {!mine.loading && !mine.recipes.length ? <Text style={styles.small}>You haven't added any recipes yet.</Text> : null}
      {mine.recipes.map((r) => (
        <Card key={r._id} onPress={() => router.push(`/recipe/${r._id}`)}>
          <Text style={styles.cardTitle}>{r.title}</Text>
          {r.prepMinutes ? <Text style={styles.small}>{r.prepMinutes} min</Text> : null}
        </Card>
      ))}
      <Button title="Add a recipe" icon="add" variant="secondary" onPress={() => router.push('/recipe/new')} />

      <View style={{ flex: 1 }} />
      <Button title="Log out" variant="danger" onPress={signOut} />
      <Text style={[styles.small, { textAlign: 'center' }]}>Server: {API_URL}</Text>
    </ScrollView>
  );
}
