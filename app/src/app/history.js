import { useCallback, useState } from 'react';
import { FlatList, View, Text, ActivityIndicator, Alert, Pressable } from 'react-native';
import { useFocusEffect, Stack } from 'expo-router';
import { listScans, clearScans, deleteScan } from '../lib/api';
import ScanRow from '../components/ScanRow';
import { Empty, ErrorText, styles } from '../components/ui';

const PAGE = 50;

export default function HistoryScreen() {
  const [state, setState] = useState({ scans: [], total: 0, loading: true, more: false });

  const load = useCallback(async (before) => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const { scans, total } = await listScans({ limit: PAGE, before });
      setState((s) => ({ scans: before ? [...s.scans, ...scans] : scans, total, loading: false, more: scans.length === PAGE }));
    } catch (error) {
      setState((s) => ({ ...s, loading: false, error }));
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const clearAll = () =>
    Alert.alert('Clear scan history?', 'This removes every product from your history. It can\'t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: () => clearScans().then(() => load()).catch((e) => Alert.alert('Could not clear', e.message)) },
    ]);

  const removeOne = (scan) =>
    Alert.alert('Remove from history?', scan.name, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => deleteScan(scan._id).then(() => setState((s) => ({ ...s, scans: s.scans.filter((x) => x._id !== scan._id), total: s.total - 1 }))).catch((e) => Alert.alert('Could not remove', e.message)) },
    ]);

  return (
    <>
      <Stack.Screen options={{ headerRight: () => (state.scans.length ? <Pressable onPress={clearAll} hitSlop={10}><Text style={{ color: '#C62828', fontSize: 16 }}>Clear</Text></Pressable> : null) }} />
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.screen, { gap: 0 }]}
        data={state.scans}
        keyExtractor={(s) => s._id}
        renderItem={({ item }) => <ScanRow scan={item} onLongPress={() => removeOne(item)} />}
        ListHeaderComponent={state.total ? <Text style={[styles.small, { marginBottom: 6 }]}>{state.total} scanned product{state.total === 1 ? '' : 's'} · tap to open, hold to remove</Text> : null}
        ListEmptyComponent={state.loading ? null : <Empty icon="barcode-outline" title="No scans yet" body="Products you scan while logged in show up here." />}
        ListFooterComponent={
          <View style={{ paddingVertical: 12 }}>
            {state.loading ? <ActivityIndicator /> : null}
            <ErrorText error={state.error} />
          </View>
        }
        onEndReached={() => { if (state.more && !state.loading) load(state.scans.at(-1)?.scannedAt); }}
        onEndReachedThreshold={0.4}
      />
    </>
  );
}
