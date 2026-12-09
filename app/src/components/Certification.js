import { useState } from 'react';
import { View, Text, Alert, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { addCertificationPhoto, reportCertification } from '../lib/api';
import { useAuth, ensureLoggedIn } from '../lib/auth';
import { styles, GREEN } from './ui';

const fmtDate = (d) => new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

/** Shown when someone confirmed a certification logo with a package photo. It doesn't change the verdict. */
export function CertificationBadge({ barcode, certification, onChange }) {
  const { user } = useAuth();
  const report = () => {
    if (!ensureLoggedIn(user)) return;
    Alert.alert('Report this certification as wrong?', 'For example: the package has no certification logo, or the logo is on a different product. Two reports remove the badge until someone adds a new photo.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Report', style: 'destructive', onPress: () => reportCertification(barcode).then((p) => { Alert.alert('Thanks', p.message); onChange?.(p); }).catch((e) => Alert.alert('Could not report', e.message)) },
    ]);
  };
  return (
    <View style={s.badge} accessibilityLabel={`Certified gluten-free: ${certification.mark}`}>
      <Ionicons name="ribbon" size={26} color={GREEN} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.badgeTitle}>{certification.mark || 'Certified gluten-free'}</Text>
        <Text style={styles.small}>Logo confirmed from a package photo · {fmtDate(certification.verifiedAt)} · valid until {fmtDate(certification.expiresAt)}</Text>
        <Text style={[styles.small, { color: '#C62828' }]} onPress={report} accessibilityRole="button">Report wrong certification</Text>
      </View>
    </View>
  );
}

/** The badge expired, the ingredients changed, or people reported it: ask for a new photo. */
export function CertificationNeedsPhoto({ info }) {
  return (
    <View style={s.needs}>
      <Ionicons name="ribbon-outline" size={22} color="#E65100" />
      <Text style={[styles.small, { flex: 1, color: '#E65100' }]}>
        Previously marked “{info.mark}”. {info.reason}
      </Text>
    </View>
  );
}

/** "This package has a certification logo": photo → AI checks for a real third-party mark. */
export function CertificationButton({ barcode, onDone }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const take = async () => {
    if (!ensureLoggedIn(user)) return;
    setMsg(null);
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return Alert.alert('Camera access needed', 'Allow camera access for Expo Go in Settings.');
    const shot = await ImagePicker.launchCameraAsync({ mediaTypes: 'images', quality: 0.5, base64: true });
    if (shot.canceled || !shot.assets?.[0]?.base64) return;
    setBusy(true);
    try {
      const product = await addCertificationPhoto(barcode, shot.assets[0].base64, shot.assets[0].mimeType || 'image/jpeg');
      onDone?.(product);
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 6 }}>
      <Pressable onPress={take} disabled={busy} style={({ pressed }) => [s.button, (pressed || busy) && { opacity: 0.6 }]} accessibilityRole="button">
        <Ionicons name="ribbon-outline" size={20} color={GREEN} />
        <Text style={s.buttonText}>{busy ? 'Checking the logo…' : 'Package has a Certified GF logo? Add a photo'}</Text>
      </Pressable>
      {msg ? <Text style={styles.error}>{msg}</Text> : <Text style={[styles.small, { textAlign: 'center' }]}>Logos like GFCO "Certified Gluten-Free". The words "gluten-free" alone don't count.</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 14, borderWidth: 2, borderColor: GREEN, backgroundColor: '#F1F8F1' },
  badgeTitle: { fontSize: 16, fontWeight: '800', color: GREEN },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: GREEN, borderStyle: 'dashed' },
  buttonText: { color: GREEN, fontSize: 15, fontWeight: '600' },
  needs: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, backgroundColor: '#FFF3E0' },
});
