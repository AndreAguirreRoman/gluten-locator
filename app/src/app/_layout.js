import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider } from '../lib/auth';

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerTintColor: '#2E7D32',
          headerTitleStyle: { color: '#111' },
          // Solid header so screen content starts below it (newer iOS draws see-through headers by default).
          headerTransparent: false,
          headerStyle: { backgroundColor: '#F7F7F7' },
          headerShadowVisible: true,
          contentStyle: { backgroundColor: '#fff' },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="product/[barcode]" options={{ title: 'Result', presentation: 'modal' }} />
        <Stack.Screen name="login" options={{ title: 'Log in', presentation: 'modal' }} />
        <Stack.Screen name="history" options={{ title: 'Scan history' }} />
        <Stack.Screen name="recipe/[id]" options={{ title: 'Recipe' }} />
        <Stack.Screen name="recipe/new" options={{ title: 'New recipe', presentation: 'modal' }} />
        <Stack.Screen name="store/[id]" options={{ title: 'Store' }} />
        <Stack.Screen name="store/new" options={{ title: 'Add a store', presentation: 'modal' }} />
        <Stack.Screen name="sighting/new" options={{ title: 'I saw it at…', presentation: 'modal' }} />
        <Stack.Screen name="offering/new" options={{ title: 'Gluten-free item here', presentation: 'modal' }} />
      </Stack>
    </AuthProvider>
  );
}
