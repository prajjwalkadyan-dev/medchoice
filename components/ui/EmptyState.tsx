import React from 'react';
import { Pressable, Text, View } from 'react-native';

import { useOptionalFamily } from '@/context/family-context';
import { AppCard } from './AppCard';

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onActionPress?: () => void;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onActionPress,
}: EmptyStateProps) {
  const family = useOptionalFamily();
  const seniorMode = Boolean(family?.seniorMode);

  return (
    <AppCard level="primary" className="items-center py-7 gap-3">
      <View className="w-14 h-14 rounded-2xl bg-[#E9F8F6] border border-[#0D9488]/30 items-center justify-center">
        {icon}
      </View>
      <Text className="text-lg font-extrabold text-[#0F294A] text-center">
        {title}
      </Text>
      <Text
        className={`${
          seniorMode ? 'text-[18px] leading-7' : 'text-base leading-6'
        } text-slate-600 text-center max-w-[340px]`}
      >
        {description}
      </Text>
      {actionLabel && onActionPress ? (
        <Pressable
          onPress={onActionPress}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          className={`${
            seniorMode ? 'min-h-[54px]' : 'min-h-[48px]'
          } px-5 rounded-xl bg-[#0D9488] items-center justify-center mt-1 active:opacity-90`}
        >
          <Text className="text-base font-bold text-white">{actionLabel}</Text>
        </Pressable>
      ) : null}
    </AppCard>
  );
}
