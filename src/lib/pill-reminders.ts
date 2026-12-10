import {
  AndroidImportance,
  cancelScheduledNotificationAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  SchedulableTriggerInputTypes,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications';
import { Platform } from 'react-native';

import { readScopedJsonStore, writeScopedJsonStore } from '@/lib/local-store';

export type PillTimeOfDay = 'Morning' | 'Afternoon' | 'Night';
export type FoodTiming = 'Before Food' | 'After Food';

export interface PillReminder {
  id: string;
  medicineName: string;
  timesOfDay: PillTimeOfDay[];
  foodTiming: FoodTiming;
  notificationIds?: string[];
  osNotificationsScheduled: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface PillReminderMutationResult {
  reminders: PillReminder[];
  osNotificationsScheduled: boolean;
  permissionStatus: string;
  error?: string;
}

const REMINDERS_SCOPE = 'pill_reminders';
const ANDROID_CHANNEL_ID = 'medchoice-pill-reminders';

const TIME_HOUR_MINUTE: Record<PillTimeOfDay, { hour: number; minute: number }> = {
  Morning: { hour: 8, minute: 0 },
  Afternoon: { hour: 13, minute: 30 },
  Night: { hour: 21, minute: 0 },
};

try {
  setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
} catch {
  // Ignore on unsupported web/headless test environments
}

export async function ensurePillReminderPermissions(): Promise<{
  granted: boolean;
  status: string;
  error?: string;
}> {
  if (Platform.OS === 'web') {
    return {
      granted: false,
      status: 'web_unsupported',
      error: 'Web browsers do not support native offline background pill alarms.',
    };
  }

  try {
    if (Platform.OS === 'android') {
      await setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
        name: 'MEDCHOICE Pill Reminders',
        importance: AndroidImportance.HIGH,
        sound: 'default',
        vibrationPattern: [0, 250, 250, 250],
      });
    }

    const existing = await getPermissionsAsync();
    let finalStatus = existing.status;

    if (finalStatus !== 'granted') {
      const requested = await requestPermissionsAsync();
      finalStatus = requested.status;
    }

    if (finalStatus !== 'granted') {
      return {
        granted: false,
        status: String(finalStatus),
        error:
          'Device notification permission was denied. Enable notifications in System Settings so daily alarms can ring.',
      };
    }

    return { granted: true, status: 'granted' };
  } catch (err) {
    return {
      granted: false,
      status: 'error',
      error:
        err instanceof Error
          ? err.message
          : 'Unable to configure device notification permissions.',
    };
  }
}

async function scheduleReminderAlarms(input: {
  medicineName: string;
  timesOfDay: PillTimeOfDay[];
  foodTiming: FoodTiming;
}): Promise<{ ids: string[]; error?: string }> {
  const ids: string[] = [];
  try {
    for (const slot of input.timesOfDay) {
      const { hour, minute } = TIME_HOUR_MINUTE[slot];
      const scheduledId = await scheduleNotificationAsync({
        content: {
          title: `Time for ${input.medicineName}`,
          body: `${slot} dose (${input.foodTiming}) — MEDCHOICE Daily Pill Reminder`,
          sound: 'default',
          data: { medicineName: input.medicineName, slot },
        },
        trigger: {
          type: SchedulableTriggerInputTypes.DAILY,
          hour,
          minute,
          channelId: Platform.OS === 'android' ? ANDROID_CHANNEL_ID : undefined,
        },
      });
      if (scheduledId) ids.push(scheduledId);
    }
    return { ids };
  } catch (err) {
    await cancelReminderAlarms(ids);
    return {
      ids: [],
      error:
        err instanceof Error
          ? err.message
          : 'Failed to schedule native device notification.',
    };
  }
}

async function cancelReminderAlarms(notificationIds?: string[]): Promise<void> {
  if (!Array.isArray(notificationIds) || notificationIds.length === 0) return;
  for (const id of notificationIds) {
    try {
      await cancelScheduledNotificationAsync(id);
    } catch {
      // Notification may already have fired or been removed
    }
  }
}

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
): Promise<PillReminderMutationResult> {
  if (!userId?.trim()) {
    return {
      reminders: [],
      osNotificationsScheduled: false,
      permissionStatus: 'unauthenticated',
      error: 'Sign in required to save reminders.',
    };
  }

  const perm = await ensurePillReminderPermissions();
  let notificationIds: string[] = [];
  let scheduleError = perm.error;

  if (perm.granted) {
    const scheduled = await scheduleReminderAlarms({
      medicineName: input.medicineName.trim(),
      timesOfDay: input.timesOfDay,
      foodTiming: input.foodTiming,
    });
    notificationIds = scheduled.ids;
    if (scheduled.error) {
      scheduleError = scheduled.error;
    }
  }

  const osNotificationsScheduled =
    perm.granted && notificationIds.length === input.timesOfDay.length;

  const current = await loadPillReminders(memberId, userId);
  const created: PillReminder = {
    id: `rem-${Date.now()}`,
    medicineName: input.medicineName.trim(),
    timesOfDay: input.timesOfDay,
    foodTiming: input.foodTiming,
    notificationIds,
    osNotificationsScheduled,
    createdAt: new Date().toISOString(),
  };
  const next = [created, ...current];
  await writeScopedJsonStore(userId, REMINDERS_SCOPE, next, memberId || 'self');

  return {
    reminders: next,
    osNotificationsScheduled,
    permissionStatus: perm.status,
    error: scheduleError,
  };
}

export async function updatePillReminder(
  reminderId: string,
  updates: {
    medicineName: string;
    timesOfDay: PillTimeOfDay[];
    foodTiming: FoodTiming;
  },
  memberId?: string | null,
  userId?: string | null
): Promise<PillReminderMutationResult> {
  if (!userId?.trim()) {
    return {
      reminders: [],
      osNotificationsScheduled: false,
      permissionStatus: 'unauthenticated',
      error: 'Sign in required.',
    };
  }

  const current = await loadPillReminders(memberId, userId);
  const target = current.find((r) => r.id === reminderId);
  await cancelReminderAlarms(target?.notificationIds);

  const perm = await ensurePillReminderPermissions();
  let notificationIds: string[] = [];
  let scheduleError = perm.error;

  if (perm.granted) {
    const scheduled = await scheduleReminderAlarms({
      medicineName: updates.medicineName.trim(),
      timesOfDay: updates.timesOfDay,
      foodTiming: updates.foodTiming,
    });
    notificationIds = scheduled.ids;
    if (scheduled.error) scheduleError = scheduled.error;
  }

  const osNotificationsScheduled =
    perm.granted && notificationIds.length === updates.timesOfDay.length;

  const next = current.map((r) =>
    r.id === reminderId
      ? {
          ...r,
          medicineName: updates.medicineName.trim(),
          timesOfDay: updates.timesOfDay,
          foodTiming: updates.foodTiming,
          notificationIds,
          osNotificationsScheduled,
          updatedAt: new Date().toISOString(),
        }
      : r
  );

  await writeScopedJsonStore(userId, REMINDERS_SCOPE, next, memberId || 'self');
  return {
    reminders: next,
    osNotificationsScheduled,
    permissionStatus: perm.status,
    error: scheduleError,
  };
}

export async function removePillReminder(
  reminderId: string,
  memberId?: string | null,
  userId?: string | null
): Promise<PillReminder[]> {
  if (!userId?.trim()) return [];
  const current = await loadPillReminders(memberId, userId);
  const target = current.find((r) => r.id === reminderId);
  await cancelReminderAlarms(target?.notificationIds);
  const next = current.filter((r) => r.id !== reminderId);
  await writeScopedJsonStore(userId, REMINDERS_SCOPE, next, memberId || 'self');
  return next;
}
