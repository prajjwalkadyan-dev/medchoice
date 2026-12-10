import React from 'react';
import { Text, View } from 'react-native';

export type StatusBadgeVariant =
  | 'verified'
  | 'pending'
  | 'rx'
  | 'otc'
  | 'severe'
  | 'moderate'
  | 'mild'
  | 'info'
  | 'neutral';

interface StatusBadgeProps {
  label: string;
  variant?: StatusBadgeVariant;
  icon?: React.ReactNode;
}

const BADGE_STYLE_MAP: Record<
  StatusBadgeVariant,
  { container: string; text: string }
> = {
  verified: {
    container: 'bg-[#E9F8F6] border border-[#0D9488]/40',
    text: 'text-[#0B6B5F]',
  },
  pending: {
    container: 'bg-[#FFF5EB] border border-[#FFB86B]',
    text: 'text-[#8F4700]',
  },
  rx: {
    container: 'bg-[#FFF5EB] border border-[#FFB86B]',
    text: 'text-[#8F4700]',
  },
  otc: {
    container: 'bg-[#E9F8F6] border border-[#0D9488]/40',
    text: 'text-[#0D9488]',
  },
  severe: {
    container: 'bg-[#991B1B] border border-[#7F1D1D]',
    text: 'text-white',
  },
  moderate: {
    container: 'bg-[#B45309] border border-[#92400E]',
    text: 'text-white',
  },
  mild: {
    container: 'bg-[#475569] border border-[#334155]',
    text: 'text-white',
  },
  info: {
    container: 'bg-[#EFF6FF] border border-[#BFDBFE]',
    text: 'text-[#0F294A]',
  },
  neutral: {
    container: 'bg-[#F4F7FA] border border-[#DCE4EE]',
    text: 'text-[#172B4D]',
  },
};

export function StatusBadge({
  label,
  variant = 'neutral',
  icon,
}: StatusBadgeProps) {
  const palette = BADGE_STYLE_MAP[variant];

  return (
    <View
      style={{
        borderRadius: 10,
        paddingHorizontal: 10,
        paddingVertical: 5,
        alignSelf: 'flex-start',
        maxWidth: '100%',
      }}
      className={`flex-row items-center gap-1.5 ${palette.container}`}
    >
      {icon}
      <Text
        numberOfLines={2}
        ellipsizeMode="tail"
        style={{ flexShrink: 1 }}
        className={`text-xs font-extrabold ${palette.text}`}
      >
        {label}
      </Text>
    </View>
  );
}
