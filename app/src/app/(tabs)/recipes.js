import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, FlatList, ActivityIndicator, Pressable } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { listRecipes, matchRecipes, getRecipeIngredients } from '../../lib/api';
import { useAuth, ensureLoggedIn } from '../../lib/auth';
import { Field, Chip, Segmented, Card, Empty, ErrorText, styles, GREEN } from '../../components/ui';

function RecipeCard({ r, showMatch }) {
  return (
    <Card onPress={() => router.push({ pathname: '/recipe/[id]', params: { id: r._id, have: r.matched?.join(',') } })} style={{ marginBottom: 10 }}>
      <View style={styles.row}>
        <Text style={[styles.cardTitle, { flex: 1 }]}>{r.title}</Text>
        {r.prepMinutes ? <Text style={styles.small}>{r.prepMinutes} min</Text> : null}
      </View>
      {r.description ? <Text style={styles.small} numberOfLines={2}>{r.description}</Text> : null}
      {showMatch ? (
        <Text style={[styles.small, { color: r.missing.length ? '#E65100' : GREEN, fontWeight: '700' }]}>
          {r.missing.length ? `You have ${r.matchCount} of ${r.requiredCount} · need ${r.missing.join(', ')}` : 'You have everything ✓'}
        </Text>
      ) : null}
      {r.glutenCheck?.status === 'possible_contamination' ? <Text style={[styles.small, { color: '#E65100' }]}>Check labels: {r.glutenCheck.flagged.join(', ')}</Text> : null}
    </Card>
  );
}

function HaveTab() {
  const [have, setHave] = useState([]);
  const [text, setText] = useState('');
  const [mode, setMode] = useState('flexible');
  const [known, setKnown] = useState([]);
  const [state, setState] = useState({ loading: false, recipes: null });

  useEffect(() => { getRecipeIngredients().then(({ items }) => setKnown(items.map((i) => i.item))).catch(() => {}); }, []);

  const add = (raw) => {
    const items = raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (items.length) setHave((h) => [...new Set([...h, ...items])]);
    setText('');
  };
  const suggestions = useMemo(() => {
    const t = text.trim().toLowerCase();
    return known.filter((k) => !have.includes(k) && (!t || k.includes(t))).slice(0, t ? 8 : 14);
  }, [known, have, text]);

  useEffect(() => {
    if (!have.length) { setState({ loading: false, recipes: null }); return; }
    setState((s) => ({ ...s, loading: true, error: null }));
    matchRecipes(have, mode)
      .then(({ recipes }) => setState({ loading: false, recipes }))
      .catch((error) => setState({ loading: false, recipes: null, error }));
  }, [have, mode]);

  return (
    <FlatList
      data={state.recipes ?? []}
      keyExtractor={(r) => r._id}
      renderItem={({ item }) => <RecipeCard r={item} showMatch />}
      contentContainerStyle={styles.screen}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={{ gap: 12, marginBottom: 6 }}>
          <Field value={text} onChangeText={setText} placeholder="What do you have? e.g. rice, eggs" returnKeyType="done" onSubmitEditing={() => add(text)} autoCapitalize="none" />
          {have.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {have.map((h) => <Chip key={h} label={h} selected onRemove={() => setHave((x) => x.filter((y) => y !== h))} />)}
            </View>
          ) : null}
          {suggestions.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {suggestions.map((s) => <Chip key={s} label={`+ ${s}`} onPress={() => add(s)} />)}
            </View>
          ) : null}
          <Segmented
            options={[{ value: 'flexible', label: 'Close matches' }, { value: 'strict', label: 'Only what I have' }]}
            value={mode}
            onChange={setMode}
          />
          <Text style={styles.small}>Salt, pepper, oil and water are assumed. {mode === 'strict' ? 'Showing recipes you can make right now.' : 'Best matches first.'}</Text>
          {state.loading ? <ActivityIndicator /> : null}
          <ErrorText error={state.error} />
        </View>
      }
      ListEmptyComponent={
        state.loading ? null : have.length ? (
          <Empty icon="sad-outline" title="No recipes found" body={mode === 'strict' ? 'Try "Close matches" to see recipes that need one or two more things.' : 'Try adding more ingredients.'} />
        ) : (
          <Empty icon="restaurant-outline" title="What's in your kitchen?" body="Add a few ingredients and we'll find gluten-free recipes you can make." />
        )
      }
    />
  );
}

function BrowseTab() {
  const [q, setQ] = useState('');
  const [state, setState] = useState({ loading: true, recipes: [] });
  const load = useCallback((query) => {
    setState((s) => ({ ...s, loading: true, error: null }));
    listRecipes({ q: query })
      .then(({ recipes }) => setState({ loading: false, recipes }))
      .catch((error) => setState({ loading: false, recipes: [], error }));
  }, []);
  useFocusEffect(useCallback(() => { load(q); }, [load])); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <FlatList
      data={state.recipes}
      keyExtractor={(r) => r._id}
      renderItem={({ item }) => <RecipeCard r={item} />}
      contentContainerStyle={styles.screen}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={{ gap: 12, marginBottom: 6 }}>
          <Field value={q} onChangeText={setQ} placeholder="Search recipes" returnKeyType="search" onSubmitEditing={() => load(q)} />
          {state.loading ? <ActivityIndicator /> : null}
          <ErrorText error={state.error} />
        </View>
      }
      ListEmptyComponent={state.loading ? null : <Empty title="No recipes yet" body="Be the first to add one." />}
    />
  );
}

export default function RecipesScreen() {
  const { user } = useAuth();
  const [tab, setTab] = useState('have');
  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 12, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Segmented options={[{ value: 'have', label: 'What I have' }, { value: 'browse', label: 'All recipes' }]} value={tab} onChange={setTab} />
        </View>
        <Pressable accessibilityLabel="Add a recipe" onPress={() => ensureLoggedIn(user) && router.push('/recipe/new')} hitSlop={10}>
          <Ionicons name="add-circle" size={36} color={GREEN} />
        </Pressable>
      </View>
      {tab === 'have' ? <HaveTab /> : <BrowseTab />}
    </View>
  );
}
