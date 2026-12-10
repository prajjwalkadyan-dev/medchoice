import { createClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { AppState, Platform } from 'react-native';

export const DOCTOR_CREDENTIALS_BUCKET = 'doctor-credentials';
export const HEALTH_RECORDS_BUCKET = 'medical-records';
export const PRESCRIPTION_FILES_BUCKET = 'prescription-files';
export const DEFAULT_SIGNED_URL_TTL_SECONDS = 900;

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '';
export const SUPABASE_URL = supabaseUrl;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';

export const isSupabaseConfigured =
  supabaseUrl.length > 0 &&
  supabaseAnonKey.length > 0 &&
  !supabaseUrl.includes('your-project-id') &&
  !supabaseAnonKey.includes('PASTE_YOUR');

const CHUNK_SIZE = 1800;

function sanitizeKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9._-]/g, '_');
}

async function deleteChunkedSecureItem(safeKey: string): Promise<void> {
  const countRaw = await SecureStore.getItemAsync(`${safeKey}_chunks`);
  const count = countRaw ? Number.parseInt(countRaw, 10) : 0;

  if (Number.isFinite(count) && count > 0) {
    await Promise.all(
      Array.from({ length: count }, (_, idx) =>
        SecureStore.deleteItemAsync(`${safeKey}_chunk_${idx}`)
      )
    );
  }

  await SecureStore.deleteItemAsync(`${safeKey}_chunks`);
  await SecureStore.deleteItemAsync(safeKey);
}

/**
 * Storage adapter backed by expo-secure-store on native devices (with chunking
 * for sessions larger than 2048 bytes) and localStorage on web.
 */
export const ExpoSecureStoreAdapter = {
  async getItem(key: string): Promise<string | null> {
    const safeKey = sanitizeKey(key);

    if (Platform.OS === 'web') {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      return window.localStorage.getItem(safeKey);
    }

    const available = await SecureStore.isAvailableAsync();
    if (!available) return null;

    const countRaw = await SecureStore.getItemAsync(`${safeKey}_chunks`);
    if (countRaw) {
      const count = Number.parseInt(countRaw, 10);
      if (!Number.isFinite(count) || count <= 0) return null;

      const chunks = await Promise.all(
        Array.from({ length: count }, (_, idx) =>
          SecureStore.getItemAsync(`${safeKey}_chunk_${idx}`)
        )
      );
      if (chunks.some((chunk) => chunk === null)) return null;
      return chunks.join('');
    }

    return SecureStore.getItemAsync(safeKey);
  },

  async setItem(key: string, value: string): Promise<void> {
    const safeKey = sanitizeKey(key);

    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(safeKey, value);
      }
      return;
    }

    const available = await SecureStore.isAvailableAsync();
    if (!available) return;

    await deleteChunkedSecureItem(safeKey);

    if (value.length <= CHUNK_SIZE) {
      await SecureStore.setItemAsync(safeKey, value);
      return;
    }

    const chunks: string[] = [];
    for (let i = 0; i < value.length; i += CHUNK_SIZE) {
      chunks.push(value.slice(i, i + CHUNK_SIZE));
    }

    await Promise.all(
      chunks.map((chunk, idx) =>
        SecureStore.setItemAsync(`${safeKey}_chunk_${idx}`, chunk)
      )
    );
    await SecureStore.setItemAsync(`${safeKey}_chunks`, String(chunks.length));
  },

  async removeItem(key: string): Promise<void> {
    const safeKey = sanitizeKey(key);

    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(safeKey);
      }
      return;
    }

    const available = await SecureStore.isAvailableAsync();
    if (!available) return;

    await deleteChunkedSecureItem(safeKey);
  },
};

export const supabase = createClient(
  isSupabaseConfigured ? supabaseUrl : 'https://placeholder.supabase.co',
  isSupabaseConfigured ? supabaseAnonKey : 'placeholder-anon-key',
  {
    auth: {
      storage: ExpoSecureStoreAdapter,
      autoRefreshToken: isSupabaseConfigured,
      persistSession: true,
      detectSessionInUrl: false,
    },
  }
);

/**
 * Keeps Supabase auth tokens fresh when the app returns to the foreground on native.
 */
export function registerSupabaseAppStateListener(): () => void {
  if (!isSupabaseConfigured) {
    return () => {};
  }

  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });

  return () => {
    subscription.remove();
  };
}

export function isAdminAccount(
  profileRole?: string | null,
  appMetadata?: Record<string, unknown> | null
): boolean {
  return profileRole === 'admin' || appMetadata?.role === 'admin';
}
