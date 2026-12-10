import { AlarmClock, AlertTriangle, CheckCircle2, Pencil, Trash2, Utensils, X } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  PrimaryButton,
  SurfaceCard,
  THEME_COLORS,
} from '@/components/carevault-ui';
import { useAuth } from '@/context/auth-context';
import { useFamily } from '@/context/family-context';
import {
  type FoodTiming,
  loadPillReminders,
  type PillReminder,
  type PillTimeOfDay,
  removePillReminder,
  savePillReminder,
  updatePillReminder,
} from '@/lib/pill-reminders';

interface PillReminderModalProps {
  visible: boolean;
  onClose: () => void;
  medicineName: string;
}

const TIME_CARDS: {
  key: PillTimeOfDay;
  emoji: string;
  hint: string;
}[] = [
  { key: 'Morning', emoji: '🌅', hint: '8:00 AM' },
  { key: 'Afternoon', emoji: '☀️', hint: '1:30 PM' },
  { key: 'Night', emoji: '🌙', hint: '9:00 PM' },
];

export function PillReminderModal({
  visible,
  onClose,
  medicineName,
}: PillReminderModalProps) {
  const { user } = useAuth();
  const { activeMember, activeMemberId, seniorMode } = useFamily();
  const userId = user?.id ?? null;

  const [editingReminderId, setEditingReminderId] = useState<string | null>(null);
  const [selectedTimes, setSelectedTimes] = useState<PillTimeOfDay[]>([
    'Morning',
  ]);
  const [foodTiming, setFoodTiming] = useState<FoodTiming>('After Food');
  const [reminders, setReminders] = useState<PillReminder[]>([]);
  const [savedBanner, setSavedBanner] = useState<{
    message: string;
    osScheduled: boolean;
  } | null>(null);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    void loadPillReminders(activeMemberId, userId).then((loaded) => {
      if (!active) return;
      setSavedBanner(null);
      setEditingReminderId(null);
      setSelectedTimes(['Morning']);
      setFoodTiming('After Food');
      setReminders(loaded);
    });
    return () => {
      active = false;
    };
  }, [visible, activeMemberId, userId]);

  function toggleTime(t: PillTimeOfDay) {
    setSavedBanner(null);
    setSelectedTimes((prev) =>
      prev.includes(t) ? prev.filter((item) => item !== t) : [...prev, t]
    );
  }

  async function handleSave() {
    if (selectedTimes.length === 0) {
      Alert.alert(
        'Select Time of Day',
        'Please tap Morning, Afternoon, or Night.'
      );
      return;
    }

    const result = editingReminderId
      ? await updatePillReminder(
          editingReminderId,
          {
            medicineName,
            timesOfDay: selectedTimes,
            foodTiming,
          },
          activeMemberId,
          userId
        )
      : await savePillReminder(
          {
            medicineName,
            timesOfDay: selectedTimes,
            foodTiming,
          },
          activeMemberId,
          userId
        );

    setReminders(result.reminders);
    setEditingReminderId(null);
    setSavedBanner({
      osScheduled: result.osNotificationsScheduled,
      message: result.osNotificationsScheduled
        ? `Daily alarm scheduled on this device for ${activeMember.label}!`
        : result.error ||
          `Saved locally for ${activeMember.label}, but device notifications are blocked or unsupported.`,
    });
  }

  function handleStartEdit(rem: PillReminder) {
    setEditingReminderId(rem.id);
    setSelectedTimes(rem.timesOfDay);
    setFoodTiming(rem.foodTiming);
    setSavedBanner(null);
  }

  async function handleDelete(id: string) {
    if (editingReminderId === id) {
      setEditingReminderId(null);
    }
    const updated = await removePillReminder(id, activeMemberId, userId);
    setReminders(updated);
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-canvas">
        <View className="px-4 pt-3 pb-3 flex-row items-center justify-between border-b border-surface-border bg-surface">
          <View className="flex-row items-center gap-2 flex-1 pr-2">
            <AlarmClock size={22} color={THEME_COLORS.primaryDark} />
            <Text className="text-xl font-bold text-navy" numberOfLines={1}>
              Daily Pill Reminder
            </Text>
          </View>
          <Pressable
            onPress={onClose}
            className="w-11 h-11 rounded-full bg-slate-100 items-center justify-center"
          >
            <X size={22} color={THEME_COLORS.navy} />
          </Pressable>
        </View>

        <ScrollView contentContainerClassName="p-4 gap-4">
          <SurfaceCard className="gap-3">
            <Text className="text-base font-semibold text-primary-dark">
              For {activeMember.label} ({activeMember.fullName})
            </Text>
            <Text className="text-xl font-bold text-navy">{medicineName}</Text>

            {/* Visual Time-of-Day Cards */}
            <Text className="text-base font-bold text-navy mt-1">
              1. Tap When to Take
            </Text>
            <View className="flex-row gap-2.5">
              {TIME_CARDS.map((card) => {
                const active = selectedTimes.includes(card.key);
                return (
                  <Pressable
                    key={card.key}
                    onPress={() => toggleTime(card.key)}
                    className={`flex-1 rounded-2xl p-3.5 items-center justify-center gap-1 border-2 ${
                      active
                        ? 'bg-mint border-primary'
                        : 'bg-canvas border-surface-border'
                    }`}
                  >
                    <Text className="text-2xl">{card.emoji}</Text>
                    <Text
                      className={`${
                        seniorMode ? 'text-[18px]' : 'text-base'
                      } font-bold text-navy`}
                    >
                      {card.key}
                    </Text>
                    <Text className="text-base text-slate-600">
                      {card.hint}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Before Food / After Food Toggles */}
            <Text className="text-base font-bold text-navy mt-1">
              2. Meal Timing
            </Text>
            <View className="flex-row gap-2.5">
              {(['Before Food', 'After Food'] as const).map((option) => {
                const active = foodTiming === option;
                return (
                  <Pressable
                    key={option}
                    onPress={() => {
                      setFoodTiming(option);
                      setSavedBanner(null);
                    }}
                    className={`flex-1 min-h-[54px] rounded-xl border-2 flex-row items-center justify-center gap-2 ${
                      active
                        ? 'bg-navy border-navy'
                        : 'bg-canvas border-surface-border'
                    }`}
                  >
                    <Utensils
                      size={18}
                      color={active ? '#16C6B1' : THEME_COLORS.navy}
                    />
                    <Text
                      className={`text-base font-bold ${
                        active ? 'text-white' : 'text-navy'
                      }`}
                    >
                      {option}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {savedBanner ? (
              <View
                className={`rounded-xl p-3 flex-row items-center gap-2 border ${
                  savedBanner.osScheduled
                    ? 'bg-mint border-primary-border'
                    : 'bg-soft-orange-bg border-soft-orange-border'
                }`}
              >
                {savedBanner.osScheduled ? (
                  <CheckCircle2 size={20} color={THEME_COLORS.primaryDark} />
                ) : (
                  <AlertTriangle size={20} color={THEME_COLORS.softOrangeText} />
                )}
                <Text
                  className={`text-base font-bold flex-1 ${
                    savedBanner.osScheduled
                      ? 'text-primary-dark'
                      : 'text-soft-orange-text'
                  }`}
                >
                  {savedBanner.message}
                </Text>
              </View>
            ) : null}

            <PrimaryButton
              label={
                editingReminderId
                  ? 'Update Daily Pill Reminder'
                  : 'Save Daily Pill Reminder'
              }
              onPress={() => void handleSave()}
            />
            {editingReminderId ? (
              <PrimaryButton
                label="Cancel Edit"
                variant="outline"
                onPress={() => {
                  setEditingReminderId(null);
                  setSelectedTimes(['Morning']);
                  setFoodTiming('After Food');
                }}
              />
            ) : null}
          </SurfaceCard>

          {/* Saved Reminders for Active Member */}
          {reminders.length > 0 ? (
            <SurfaceCard className="gap-2.5">
              <Text className="text-lg font-bold text-navy">
                Saved Reminders for {activeMember.label} ({reminders.length})
              </Text>
              {reminders.map((rem) => (
                <View
                  key={rem.id}
                  className="bg-canvas border border-surface-border rounded-xl p-3 flex-row items-center justify-between gap-2"
                >
                  <View className="flex-1">
                    <Text className="text-base font-bold text-navy">
                      {rem.medicineName}
                    </Text>
                    <Text className="text-base text-primary-dark">
                      {rem.timesOfDay.join(' • ')} ({rem.foodTiming})
                    </Text>
                    <Text className="text-xs text-slate-500 mt-0.5">
                      {rem.osNotificationsScheduled
                        ? 'Device notification alarm active'
                        : 'Saved locally only (device notification permission needed)'}
                    </Text>
                  </View>
                  <View className="flex-row items-center gap-1.5">
                    <Pressable
                      onPress={() => handleStartEdit(rem)}
                      accessibilityLabel="Edit pill reminder"
                      className="w-10 h-10 rounded-full bg-mint items-center justify-center"
                    >
                      <Pencil size={16} color={THEME_COLORS.primaryDark} />
                    </Pressable>
                    <Pressable
                      onPress={() => void handleDelete(rem.id)}
                      accessibilityLabel="Delete pill reminder"
                      className="w-10 h-10 rounded-full bg-allergy-bg items-center justify-center"
                    >
                      <Trash2 size={17} color={THEME_COLORS.warningText} />
                    </Pressable>
                  </View>
                </View>
              ))}
            </SurfaceCard>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
