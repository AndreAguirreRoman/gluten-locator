import { useCallback, useState } from 'react';
import { ScrollView, View, Text, ActivityIndicator } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useAuth } from '../../lib/auth';
import { listRecipes, listScans, API_URL } from '../../lib/api';
import ScanRow from '../../components/ScanRow';
import { Button, Card, Empty, ErrorText, styles } from '../../components/ui';

export default function AccountScreen() {
  const { user, ready, signOut } = useAuth();
  const [mine, setMine] = useState({ loading: false, recipes: [] });
  const [history, setHistory] = useState({ loading: false, scans: [], total: 0 });

  useFocusEffect(useCallback(() => {
    if (!user) return;
    setMine((m) => ({ ...m, loading: true }));
    setHistory((h) => ({ ...h, loading: true }));
    listScans({ limit: 5 })
      .then(({ scans, total }) => setHistory({ loading: false, scans, total }))
      .catch((error) => setHistory({ loading: false, scans: [], total: 0, error }));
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

      <Text style={styles.sectionTitle}>Recent scans</Text>
      {history.loading && !history.scans.length ? <ActivityIndicator /> : null}
      <ErrorText error={history.error} />
      {!history.loading && !history.scans.length ? <Text style={styles.small}>Products you scan show up here.</Text> : null}
      {history.scans.length ? (
        <Card>
          {history.scans.map((s) => <ScanRow key={s._id} scan={s} />)}
          {history.total > history.scans.length ? (
            <Button title={`See all ${history.total} scans`} variant="secondary" onPress={() => router.push('/history')} style={{ marginTop: 8 }} />
          ) : null}
        </Card>
      ) : null}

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
