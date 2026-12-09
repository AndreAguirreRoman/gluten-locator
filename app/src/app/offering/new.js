import { useState } from 'react';
import { ScrollView, View, Text, KeyboardAvoidingView, Platform } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { reportOffering } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { Button, Field, Chip, Empty, ErrorText, styles } from '../../components/ui';

const CLAIMS = [
  { value: 'dedicated_gf', label: 'Whole place is gluten-free' },
  { value: 'menu_says', label: 'Menu says gluten-free' },
  { value: 'staff_said', label: 'Staff told me' },
];
const KITCHEN = [
  { value: 'no', label: 'Separate prep' },
  { value: 'yes', label: 'Shared with wheat' },
  { value: 'unknown', label: "Don't know" },
];

// "This bakery / restaurant makes something gluten-free" — for food with no barcode or ingredient list.
// These are customer reports, so they can't be marked certified (only barcoded products can, with a logo photo).
export default function NewOfferingScreen() {
  const { storeId, storeName } = useLocalSearchParams();
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [claim, setClaim] = useState(null);
  const [sharedKitchen, setShared] = useState('unknown');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  if (!user) {
    return (
      <View style={styles.screen}>
        <Empty icon="lock-closed-outline" title="Log in to report items">
          <Button title="Log in" onPress={() => router.replace('/login')} style={{ alignSelf: 'stretch' }} />
        </Empty>
      </View>
    );
  }

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await reportOffering({ storeId, name, claim, sharedKitchen, note });
      router.back();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
        {storeName ? <Text style={styles.title}>{storeName}</Text> : null}
        <Text style={styles.small}>For food without a package or ingredient list — bakeries, restaurants, cafés. It will be shown as a customer report, not as verified gluten-free.</Text>
        <Field label="Item" value={name} onChangeText={setName} placeholder="e.g. GF cinnamon rolls" />

        <Text style={styles.sectionTitle}>How do you know it's gluten-free?</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {CLAIMS.map((c) => <Chip key={c.value} label={c.label} selected={claim === c.value} onPress={() => setClaim(c.value)} color="#1565C0" />)}
        </View>

        <Text style={styles.sectionTitle}>Is it made in the same kitchen as wheat products?</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {KITCHEN.map((k) => <Chip key={k.value} label={k.label} selected={sharedKitchen === k.value} onPress={() => setShared(k.value)} color="#1565C0" />)}
        </View>

        <Field label="Note (optional)" value={note} onChangeText={setNote} placeholder="e.g. ask for the GF tongs; Saturdays only" maxLength={200} />
        <ErrorText error={error} />
        <Button title="Save" onPress={save} loading={busy} disabled={!name.trim() || !claim} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
