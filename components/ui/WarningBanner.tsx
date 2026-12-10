import {
  AlertOctagon,
  AlertTriangle,
  Info,
  WifiOff,
} from 'lucide-react-native';
import React from 'react';
import { Pressable, Text, View } from 'react-native';

import { useOptionalFamily } from '@/context/family-context';
import { DESIGN_TOKENS } from './tokens';

export type WarningBannerTone = 'allergy' | 'interaction' | 'offline' | 'info';

interface WarningBannerProps {
  tone?: WarningBannerTone;
  title?: string;
  message: string;
  actionLabel?: string;
  onActionPress?: () => void;
}

export function WarningBanner({
  tone = 'info',
  title,
  message,
  actionLabel,
  onActionPress,
}: WarningBannerProps) {
  const family = useOptionalFamily();
  const seniorMode = Boolean(family?.seniorMode);

  const toneConfig =
    tone === 'allergy'
      ? {
          container: 'bg-[#FEF2F2] border-2 border-[#FECACA]',
          titleColor: 'text-[#991B1B]',
          textColor: 'text-[#991B1B]',
          icon: <AlertOctagon size={20} color={DESIGN_TOKENS.allergyText} />,
        }
      : tone === 'interaction'
        ? {
            container: 'bg-[#FFF5EB] border border-[#FFB86B]',
            titleColor: 'text-[#8F4700]',
            textColor: 'text-[#8F4700]',
            icon: <AlertTriangle size={20} color={DESIGN_TOKENS.warningText} />,
          }
        : tone === 'offline'
          ? {
              container: 'bg-[#0F294A] border border-[#0F294A]',
              titleColor: 'text-white',
              textColor: 'text-slate-100',
              icon: <WifiOff size={20} color="#5EEAD4" />,
            }
          : {
              container: 'bg-[#E9F8F6] border border-[#0D9488]/30',
              titleColor: 'text-[#0F294A]',
              textColor: 'text-[#0B6B5F]',
              icon: <Info size={20} color={DESIGN_TOKENS.turquoise} />,
            };

  return (
    <View className={`rounded-2xl p-3.5 gap-2 ${toneConfig.container}`}>
      <View className="flex-row items-start gap-2.5">
        <View className="pt-0.5">{toneConfig.icon}</View>
        <View className="flex-1 gap-1">
          {title ? (
            <Text className={`text-base font-extrabold ${toneConfig.titleColor}`}>
              {title}
            </Text>
          ) : null}
          <Text
            className={`${
              seniorMode ? 'text-[18px] leading-7' : 'text-base leading-6'
            } font-medium ${toneConfig.textColor}`}
          >
            {message}
          </Text>
        </View>
      </View>

      {actionLabel && onActionPress ? (
        <Pressable
          onPress={onActionPress}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          className="self-start min-h-[42px] px-3.5 rounded-xl bg-white/90 border border-surface-border items-center justify-center mt-0.5"
        >
          <Text className="text-sm font-bold text-[#0F294A]">
            {actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
