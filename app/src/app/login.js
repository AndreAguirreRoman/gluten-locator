import { useState } from 'react';
import { ScrollView, Text, KeyboardAvoidingView, Platform } from 'react-native';
import { router } from 'expo-router';
import { useAuth } from '../lib/auth';
import { Button, Field, Segmented, ErrorText, styles } from '../components/ui';

export default function LoginScreen() {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '', homeCity: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (mode === 'login') await signIn(form.email.trim(), form.password);
      else await signUp({ ...form, email: form.email.trim() });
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
        <Segmented options={[{ value: 'login', label: 'Log in' }, { value: 'register', label: 'Create account' }]} value={mode} onChange={setMode} />
        <Text style={styles.small}>An account lets you add recipes and tell others where you found gluten-free products.</Text>
        {mode === 'register' && <Field label="Name" value={form.name} onChangeText={set('name')} autoComplete="name" textContentType="name" />}
        <Field label="Email" value={form.email} onChangeText={set('email')} autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="emailAddress" />
        <Field
          label="Password"
          value={form.password}
          onChangeText={set('password')}
          secureTextEntry
          textContentType={mode === 'login' ? 'password' : 'newPassword'}
          placeholder={mode === 'register' ? 'At least 8 characters' : undefined}
          onSubmitEditing={submit}
        />
        {mode === 'register' && <Field label="City (optional)" value={form.homeCity} onChangeText={set('homeCity')} />}
        <ErrorText error={error} />
        <Button title={mode === 'login' ? 'Log in' : 'Create account'} onPress={submit} loading={busy} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
