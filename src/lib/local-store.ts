import AsyncStorage from '@react-native-async-storage/async-storage';

export function scopedUserKey(
  userId: string | null | undefined,
  scope: string,
  memberId?: string | null
): string | null {
  const cleanUser = userId?.trim();
  if (!cleanUser) return null;
  const cleanMember = memberId?.trim();
  if (cleanMember) {
    return `medchoice:${cleanUser}:${cleanMember}:${scope}`;
  }
  return `medchoice:${cleanUser}:${scope}`;
}

export async function readJsonStore<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function writeJsonStore<T>(key: string, value: T): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage write errors in constrained environments.
  }
}

export async function readScopedJsonStore<T>(
  userId: string | null | undefined,
  scope: string,
  fallback: T,
  memberId?: string | null
): Promise<T> {
  const key = scopedUserKey(userId, scope, memberId);
  if (!key) return fallback;
  return readJsonStore<T>(key, fallback);
}

export async function writeScopedJsonStore<T>(
  userId: string | null | undefined,
  scope: string,
  value: T,
  memberId?: string | null
): Promise<void> {
  const key = scopedUserKey(userId, scope, memberId);
  if (!key) return;
  await writeJsonStore(key, value);
}

export async function clearAllUserScopedStorage(
  userId?: string | null
): Promise<void> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const targetPrefix = userId?.trim() ? `medchoice:${userId.trim()}:` : null;
    const keysToRemove = keys.filter(
      (k) =>
        (targetPrefix ? k.startsWith(targetPrefix) : false) ||
        k.startsWith('medchoice:') ||
        k.startsWith('medchoice_') ||
        k.startsWith('carevault_')
    );
    if (keysToRemove.length > 0) {
      await AsyncStorage.multiRemove(keysToRemove);
    }
  } catch {
    // Best-effort cleanup on logout/account switch
  }
}
