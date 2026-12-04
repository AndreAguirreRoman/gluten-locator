import { useCallback, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';

const BARCODE_TYPES = ['ean13', 'upc_a', 'upc_e', 'ean8'];

export default function ScanScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [manual, setManual] = useState('');
  const [active, setActive] = useState(true);
  const locked = useRef(false); // onBarcodeScanned fires many times per second; handle only the first

  // Re-arm the scanner every time this tab comes back into view.
  useFocusEffect(useCallback(() => {
    locked.current = false;
    setActive(true);
    return () => setActive(false);
  }, []));

  const openProduct = (code) => {
    const digits = String(code).replace(/\D/g, '');
    if (digits.length < 8) return;
    router.push(`/product/${digits}`);
  };

  const onScanned = ({ data }) => {
    if (locked.current) return;
    locked.current = true;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    openProduct(data);
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.cameraBox}>
        {!permission ? null : permission.granted ? (
          active && (
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: BARCODE_TYPES }}
              onBarcodeScanned={onScanned}
            />
          )
        ) : (
          <View style={styles.center}>
            <Text style={styles.help}>Camera access is needed to scan barcodes.</Text>
            <Pressable style={styles.button} onPress={requestPermission}>
              <Text style={styles.buttonText}>Allow camera</Text>
            </Pressable>
          </View>
        )}
        {permission?.granted && <View pointerEvents="none" style={styles.frame} />}
      </View>

      <Text style={styles.hint}>Point at a product barcode, or type it in:</Text>
      <View style={styles.row}>
        <TextInput
          style={styles.input}
          value={manual}
          onChangeText={setManual}
          placeholder="e.g. 016000275287"
          keyboardType="number-pad"
          returnKeyType="search"
          onSubmitEditing={() => openProduct(manual)}
        />
        <Pressable style={styles.button} onPress={() => openProduct(manual)}>
          <Text style={styles.buttonText}>Check</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 12, backgroundColor: '#fff' },
  cameraBox: { flex: 1, borderRadius: 20, overflow: 'hidden', backgroundColor: '#111' },
  frame: { position: 'absolute', left: '10%', right: '10%', top: '35%', height: '30%', borderWidth: 3, borderColor: '#fff', borderRadius: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  help: { color: '#fff', fontSize: 16, textAlign: 'center' },
  hint: { fontSize: 15, color: '#444' },
  row: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, borderWidth: 1, borderColor: '#ccc', borderRadius: 12, paddingHorizontal: 14, fontSize: 18, height: 50 },
  button: { backgroundColor: '#2E7D32', borderRadius: 12, paddingHorizontal: 18, justifyContent: 'center', height: 50 },
  buttonText: { color: '#fff', fontSize: 17, fontWeight: '700' },
});
