import { readScopedJsonStore, writeScopedJsonStore } from '@/lib/local-store';

export type PillTimeOfDay = 'Morning' | 'Afternoon' | 'Night';
export type FoodTiming = 'Before Food' | 'After Food';

export interface PillReminder {
  id: string;
  medicineName: string;
  timesOfDay: PillTimeOfDay[];
  foodTiming: FoodTiming;
  createdAt: string;
}

const REMINDERS_SCOPE = 'pill_reminders';

export async function loadPillReminders(
  memberId?: string | null,
  userId?: string | null
): Promise<PillReminder[]> {
  if (!userId?.trim()) return [];
  return readScopedJsonStore<PillReminder[]>(
    userId,
    REMINDERS_SCOPE,
    [],
    memberId || 'self'
  );
}

export async function savePillReminder(
  input: {
    medicineName: string;
    timesOfDay: PillTimeOfDay[];
    foodTiming: FoodTiming;
  },
  memberId?: string | null,
  userId?: string | null
): Promise<PillReminder[]> {
  if (!userId?.trim()) return [];
  const current = await loadPillReminders(memberId, userId);
  const created: PillReminder = {
    id: `rem-${Date.now()}`,
    medicineName: input.medicineName.trim(),
    timesOfDay: input.timesOfDay,
    foodTiming: input.foodTiming,
    createdAt: new Date().toISOString(),
  };
  const next = [created, ...current];
  await writeScopedJsonStore(userId, REMINDERS_SCOPE, next, memberId || 'self');
  return next;
}

export async function removePillReminder(
  reminderId: string,
  memberId?: string | null,
  userId?: string | null
): Promise<PillReminder[]> {
  if (!userId?.trim()) return [];
  const current = await loadPillReminders(memberId, userId);
  const next = current.filter((r) => r.id !== reminderId);
  await writeScopedJsonStore(userId, REMINDERS_SCOPE, next, memberId || 'self');
  return next;
}
