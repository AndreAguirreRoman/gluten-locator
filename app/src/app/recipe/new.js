import { useState } from 'react';
import { ScrollView, View, Text, Pressable, Switch, KeyboardAvoidingView, Platform } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { createRecipe } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { Button, Field, Empty, ErrorText, styles, GREEN } from '../../components/ui';

const emptyIngredient = () => ({ quantity: '', item: '', optional: false });

export default function NewRecipeScreen() {
  const { user } = useAuth();
  const [form, setForm] = useState({ title: '', description: '', prepMinutes: '', tags: '' });
  const [ingredients, setIngredients] = useState([emptyIngredient(), emptyIngredient(), emptyIngredient()]);
  const [steps, setSteps] = useState(['', '']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  if (!user) {
    return (
      <View style={styles.screen}>
        <Empty icon="lock-closed-outline" title="Log in to add recipes">
          <Button title="Log in" onPress={() => router.replace('/login')} style={{ alignSelf: 'stretch' }} />
        </Empty>
      </View>
    );
  }

  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const setIng = (i, k, v) => setIngredients((list) => list.map((x, n) => (n === i ? { ...x, [k]: v } : x)));

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const { recipe } = await createRecipe({
        ...form,
        ingredients: ingredients.filter((i) => i.item.trim()),
        steps: steps.filter((s) => s.trim()),
      });
      router.replace(`/recipe/${recipe._id}`);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
        <Field label="Title" value={form.title} onChangeText={set('title')} placeholder="e.g. Chicken fried rice" />
        <Field label="Description (optional)" value={form.description} onChangeText={set('description')} multiline />
        <View style={styles.row}>
          <View style={{ flex: 1 }}><Field label="Minutes" value={form.prepMinutes} onChangeText={set('prepMinutes')} keyboardType="number-pad" /></View>
          <View style={{ flex: 2 }}><Field label="Tags" value={form.tags} onChangeText={set('tags')} placeholder="dinner, quick" autoCapitalize="none" /></View>
        </View>

        <Text style={styles.sectionTitle}>Ingredients</Text>
        <Text style={styles.small}>Put the main word in "ingredient" (rice, egg, chicken) so recipe matching works.</Text>
        {ingredients.map((ing, i) => (
          <View key={i} style={[styles.row, { alignItems: 'flex-end' }]}>
            <View style={{ width: 90 }}><Field value={ing.quantity} onChangeText={(v) => setIng(i, 'quantity', v)} placeholder="1 cup" /></View>
            <View style={{ flex: 1 }}><Field value={ing.item} onChangeText={(v) => setIng(i, 'item', v)} placeholder="ingredient" autoCapitalize="none" /></View>
            <View style={{ alignItems: 'center' }}>
              <Text style={[styles.small, { fontSize: 11 }]}>optional</Text>
              <Switch value={ing.optional} onValueChange={(v) => setIng(i, 'optional', v)} trackColor={{ true: GREEN }} />
            </View>
          </View>
        ))}
        <Pressable onPress={() => setIngredients((l) => [...l, emptyIngredient()])} style={styles.row}>
          <Ionicons name="add-circle-outline" size={22} color={GREEN} /><Text style={{ color: GREEN, fontWeight: '700' }}>Add ingredient</Text>
        </Pressable>

        <Text style={styles.sectionTitle}>Steps</Text>
        {steps.map((s, i) => (
          <Field key={i} value={s} onChangeText={(v) => setSteps((l) => l.map((x, n) => (n === i ? v : x)))} placeholder={`Step ${i + 1}`} multiline />
        ))}
        <Pressable onPress={() => setSteps((l) => [...l, ''])} style={styles.row}>
          <Ionicons name="add-circle-outline" size={22} color={GREEN} /><Text style={{ color: GREEN, fontWeight: '700' }}>Add step</Text>
        </Pressable>

        <ErrorText error={error} />
        <Button title="Save recipe" onPress={save} loading={busy} />
        <Text style={styles.small}>Recipes are checked for gluten ingredients. Use the gluten-free version of things like flour, pasta and soy sauce (tamari).</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
