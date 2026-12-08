import { useState } from 'react';
import { View, Text, Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { addLabelPhoto } from '../lib/api';
import { useAuth, ensureLoggedIn } from '../lib/auth';
import { Button, styles } from './ui';

// Lets the user photograph the ingredient list when we have no data for a barcode.
// The server reads the photo with AI, runs the gluten rules, saves the product and returns it.
export default function LabelPhotoButton({ barcode, onDone, variant = 'primary' }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [left, setLeft] = useState(null);

  const take = async () => {
    if (!ensureLoggedIn(user)) return;
    if (left === 0) return setError(new Error("You've used all your label photos for today. Try again tomorrow."));
    setError(null);
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Camera access needed', 'Allow camera access for Expo Go in Settings to photograph the label.');
      return;
    }
    const shot = await ImagePicker.launchCameraAsync({ mediaTypes: 'images', quality: 0.5, base64: true });
    if (shot.canceled || !shot.assets?.[0]?.base64) return;
    const a = shot.assets[0];
    setBusy(true);
    try {
      const product = await addLabelPhoto(barcode, a.base64, a.mimeType || 'image/jpeg');
      onDone?.(product);
    } catch (e) {
      if (e.body?.labelPhotosLeft != null) setLeft(e.body.labelPhotosLeft);
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 8, alignSelf: 'stretch' }}>
      <Button title={busy ? 'Reading the label…' : 'Photograph the ingredient label'} icon="camera-outline" onPress={take} loading={busy} variant={variant} />
      {error ? <Text style={styles.error}>{error.message}</Text> : null}
      {left != null && error?.status === 422 ? <Text style={[styles.small, { textAlign: 'center' }]}>{left} label photo{left === 1 ? '' : 's'} left today.</Text> : null}
      {!error && !busy ? <Text style={[styles.small, { textAlign: 'center' }]}>Fit the whole ingredient list and any "Contains / May contain" line in the photo.</Text> : null}
    </View>
  );
}
