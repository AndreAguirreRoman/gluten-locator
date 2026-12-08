import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { router } from 'expo-router';
import { setAuthToken, login as apiLogin, register as apiRegister, getMe } from './api';

const KEY = 'gluten-locator.token';
const AuthContext = createContext(null);

async function saveToken(token) {
  setAuthToken(token);
  try {
    if (token) await SecureStore.setItemAsync(KEY, token);
    else await SecureStore.deleteItemAsync(KEY);
  } catch {
    // SecureStore isn't available on web; the token just lasts until reload there.
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  // Restore the saved session on app start.
  useEffect(() => {
    (async () => {
      try {
        const token = await SecureStore.getItemAsync(KEY).catch(() => null);
        if (token) {
          setAuthToken(token);
          const { user } = await getMe();
          setUser(user);
        }
      } catch (e) {
        if (e.status === 401) await saveToken(null); // expired; a network error keeps the token for later
      } finally {
        setReady(true);
      }
    })();
  }, []);

  const value = useMemo(() => ({
    user,
    ready,
    async signIn(email, password) {
      const { token, user } = await apiLogin(email, password);
      await saveToken(token);
      setUser(user);
    },
    async signUp(data) {
      const { token, user } = await apiRegister(data);
      await saveToken(token);
      setUser(user);
    },
    async signOut() {
      await saveToken(null);
      setUser(null);
    },
  }), [user, ready]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

/** Returns true if logged in; otherwise opens the login screen and returns false. */
export function ensureLoggedIn(user) {
  if (user) return true;
  router.push('/login');
  return false;
}
