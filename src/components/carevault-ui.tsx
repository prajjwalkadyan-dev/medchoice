import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  type RefreshControlProps,
  ScrollView,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useOptionalFamily } from '@/context/family-context';

export const THEME_COLORS = {
  canvas: '#F4F7FA',
  surface: '#FFFFFF',
  surfaceBorder: '#DCE4EE',
  navy: '#102A56',
  royal: '#102A56',
  ink: '#172B4D',
  primary: '#16C6B1',
  primaryDark: '#0B7E71',
  cyan: '#16C6B1',
  mint: '#E9F8F6',
  primarySoft: '#E9F8F6',
  accent: '#102A56',
  accentSoft: '#E9F8F6',
  softOrange: '#FFB86B',
  softOrangeBg: '#FFF5EB',
  softOrangeText: '#8F4700',
  benefitBg: '#E9F8F6',
  benefitText: '#0B6B5F',
  warningBg: '#FEF2F2',
  warningText: '#991B1B',
  textPrimary: '#172B4D',
  textSecondary: '#475569',
  textMuted: '#64748B',
} as const;

interface ScreenContainerProps {
  children: React.ReactNode;
  scrollable?: boolean;
  className?: string;
  refreshControl?: React.ReactElement<RefreshControlProps>;
}

export function ScreenContainer({
  children,
  scrollable = true,
  className = '',
  refreshControl,
}: ScreenContainerProps) {
  if (!scrollable) {
    return (
      <SafeAreaView edges={['top']} className={`flex-1 bg-canvas ${className}`}>
        <View className="flex-1 px-4 pt-3 pb-4 gap-3">{children}</View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top']} className={`flex-1 bg-canvas ${className}`}>
      <ScrollView
        contentContainerClassName="px-4 pt-3 gap-3"
        contentContainerStyle={{ paddingBottom: 100 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={refreshControl}
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

interface SurfaceCardProps {
  children: React.ReactNode;
  className?: string;
}

export function SurfaceCard({ children, className = '' }: SurfaceCardProps) {
  const family = useOptionalFamily();
  const seniorBorder = family?.seniorMode
    ? 'border-2 border-navy/25'
    : 'border border-surface-border';

  return (
    <View
      className={`bg-surface ${seniorBorder} rounded-2xl p-4 ${className}`}
    >
      {children}
    </View>
  );
}

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  rightElement?: React.ReactNode;
}

export function ScreenHeader({ title, subtitle, rightElement }: ScreenHeaderProps) {
  const family = useOptionalFamily();
  const subtitleSize = family?.seniorMode
    ? 'text-[20px] leading-7 text-navy'
    : 'text-base leading-6 text-ink opacity-80';

  return (
    <View className="flex-row items-start justify-between gap-3 pb-1">
      <View className="flex-1">
        <Text className="text-2xl font-bold text-navy tracking-tight">
          {title}
        </Text>
        {subtitle ? (
          <Text className={`mt-1 ${subtitleSize}`}>{subtitle}</Text>
        ) : null}
      </View>
      {rightElement}
    </View>
  );
}

type BadgeVariant = 'benefit' | 'warning' | 'info' | 'teal' | 'allergy';

const BADGE_STYLES: Record<BadgeVariant, { container: string; text: string }> = {
  benefit: {
    container: 'bg-mint border border-primary-border',
    text: 'text-primary-dark',
  },
  warning: {
    container: 'bg-soft-orange-bg border border-soft-orange-border',
    text: 'text-soft-orange-text',
  },
  allergy: {
    container: 'bg-allergy-bg border border-allergy-border',
    text: 'text-allergy-text',
  },
  info: {
    container: 'bg-mint border border-primary-border',
    text: 'text-navy',
  },
  teal: {
    container: 'bg-mint border border-primary-border',
    text: 'text-primary-dark',
  },
};

interface StatusBadgeProps {
  label: string;
  variant?: BadgeVariant;
  icon?: React.ReactNode;
}

export function StatusBadge({ label, variant = 'teal', icon }: StatusBadgeProps) {
  const styles = BADGE_STYLES[variant];
  return (
    <View
      className={`flex-row items-center self-start gap-1.5 px-3 py-1.5 rounded-full ${styles.container}`}
    >
      {icon}
      <Text className={`text-base font-semibold ${styles.text}`}>{label}</Text>
    </View>
  );
}

type ButtonVariant = 'primary' | 'accent' | 'outline' | 'subtle-danger';

const BUTTON_STYLES: Record<
  ButtonVariant,
  { container: string; text: string; spinner: string }
> = {
  primary: {
    container: 'bg-primary active:opacity-90',
    text: 'text-navy',
    spinner: '#102A56',
  },
  accent: {
    container: 'bg-navy active:opacity-90',
    text: 'text-white',
    spinner: '#FFFFFF',
  },
  outline: {
    container: 'bg-surface border border-surface-border active:bg-slate-50',
    text: 'text-navy',
    spinner: '#102A56',
  },
  'subtle-danger': {
    container: 'bg-soft-orange-bg border border-soft-orange-border active:opacity-85',
    text: 'text-soft-orange-text',
    spinner: '#8F4700',
  },
};

interface PrimaryButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: React.ReactNode;
  loading?: boolean;
  disabled?: boolean;
  className?: string;
}

export function PrimaryButton({
  label,
  onPress,
  variant = 'primary',
  icon,
  loading = false,
  disabled = false,
  className = '',
}: PrimaryButtonProps) {
  const family = useOptionalFamily();
  const seniorMode = Boolean(family?.seniorMode);
  const styles = BUTTON_STYLES[variant];
  const isDisabled = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      className={`${
        seniorMode ? 'min-h-[56px]' : 'min-h-[52px]'
      } rounded-xl px-5 flex-row items-center justify-center gap-2.5 ${
        styles.container
      } ${isDisabled ? 'opacity-60' : ''} ${className}`}
    >
      {loading ? (
        <ActivityIndicator color={styles.spinner} />
      ) : (
        <>
          {icon}
          <Text
            className={`${
              seniorMode ? 'text-[19px]' : 'text-base'
            } font-bold ${styles.text}`}
          >
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

interface FormFieldProps extends TextInputProps {
  label: string;
  helperText?: string;
  leftIcon?: React.ReactNode;
}

export function FormField({
  label,
  helperText,
  leftIcon,
  ...inputProps
}: FormFieldProps) {
  const family = useOptionalFamily();
  const seniorMode = Boolean(family?.seniorMode);

  return (
    <View className="gap-1.5">
      <Text
        className={`${
          seniorMode ? 'text-[19px]' : 'text-base'
        } font-semibold text-ink`}
      >
        {label}
      </Text>
      <View
        className={`${
          seniorMode ? 'min-h-[56px] border-2' : 'min-h-[52px] border'
        } bg-surface border-surface-border rounded-xl px-3.5 flex-row items-center gap-2.5`}
      >
        {leftIcon}
        <TextInput
          placeholderTextColor="#64748B"
          className={`flex-1 ${
            seniorMode ? 'text-[20px]' : 'text-base'
          } text-ink py-3`}
          {...inputProps}
        />
      </View>
      {helperText ? (
        <Text
          className={`${seniorMode ? 'text-[18px]' : 'text-base'} text-slate-500`}
        >
          {helperText}
        </Text>
      ) : null}
    </View>
  );
}
