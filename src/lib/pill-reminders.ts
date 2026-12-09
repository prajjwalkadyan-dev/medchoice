import { readJsonStore, writeJsonStore } from '@/lib/local-store';

export type PillTimeOfDay = 'Morning' | 'Afternoon' | 'Night';
export type FoodTiming = 'Before Food' | 'After Food';

export interface PillReminder {
  id: string;
  medicineName: string;
  timesOfDay: PillTimeOfDay[];
  foodTiming: FoodTiming;
  createdAt: string;
}

const REMINDERS_BASE_KEY = 'medchoice_pill_reminders_v1';

function remindersKey(memberId?: string | null): string {
  if (!memberId || memberId === 'self') return REMINDERS_BASE_KEY;
  return `${REMINDERS_BASE_KEY}_${memberId}`;
}

export async function loadPillReminders(
  memberId?: string | null
): Promise<PillReminder[]> {
  return readJsonStore<PillReminder[]>(remindersKey(memberId), []);
}

export async function savePillReminder(
  input: {
    medicineName: string;
    timesOfDay: PillTimeOfDay[];
    foodTiming: FoodTiming;
  },
  memberId?: string | null
): Promise<PillReminder[]> {
  const current = await loadPillReminders(memberId);
  const created: PillReminder = {
    id: `rem-${Date.now()}`,
    medicineName: input.medicineName.trim(),
    timesOfDay: input.timesOfDay,
    foodTiming: input.foodTiming,
    createdAt: new Date().toISOString(),
  };
  const next = [created, ...current];
  await writeJsonStore(remindersKey(memberId), next);
  return next;
}

export async function removePillReminder(
  reminderId: string,
  memberId?: string | null
): Promise<PillReminder[]> {
  const current = await loadPillReminders(memberId);
  const next = current.filter((r) => r.id !== reminderId);
  await writeJsonStore(remindersKey(memberId), next);
  return next;
}
