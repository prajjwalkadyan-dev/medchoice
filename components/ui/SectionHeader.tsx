import React from 'react';
import { Pressable, Text, View } from 'react-native';

import { useOptionalFamily } from '@/context/family-context';

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  actionLabel?: string;
  onActionPress?: () => void;
}

export function SectionHeader({
  title,
  subtitle,
  icon,
  actionLabel,
  onActionPress,
}: SectionHeaderProps) {
  const family = useOptionalFamily();
  const seniorMode = Boolean(family?.seniorMode);

  return (
    <View className="flex-row items-start justify-between gap-3 pt-1">
      <View className="flex-1 gap-0.5">
        <View className="flex-row items-center gap-2">
          {icon}
          <Text
            className={`${
              seniorMode ? 'text-xl' : 'text-lg'
            } font-extrabold text-[#0F294A] tracking-tight flex-1`}
          >
            {title}
          </Text>
        </View>
        {subtitle ? (
          <Text
            className={`${
              seniorMode ? 'text-[18px] leading-6' : 'text-sm leading-5'
            } text-slate-600`}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>

      {actionLabel && onActionPress ? (
        <Pressable
          onPress={onActionPress}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          className="min-h-[36px] px-2.5 py-1 rounded-lg justify-center active:opacity-75"
        >
          <Text className="text-base font-bold text-[#0D9488]">
            {actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
