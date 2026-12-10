import React from 'react';
import {
  Pressable,
  type StyleProp,
  View,
  type ViewStyle,
} from 'react-native';

import { useOptionalFamily } from '@/context/family-context';
import { DESIGN_TOKENS } from './tokens';

export type AppCardLevel = 'primary' | 'secondary' | 'alert';

interface AppCardProps {
  children: React.ReactNode;
  level?: AppCardLevel;
  className?: string;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  accessibilityLabel?: string;
}

/**
 * Standardized surface card with three visual hierarchy levels:
 * primary (white elevated surface), secondary (soft canvas/mint grouping),
 * and alert (high-contrast safety emphasis).
 */
export function AppCard({
  children,
  level = 'primary',
  className = '',
  style,
  onPress,
  accessibilityLabel,
}: AppCardProps) {
  const family = useOptionalFamily();
  const seniorMode = Boolean(family?.seniorMode);

  const levelClasses =
    level === 'alert'
      ? 'bg-allergy-bg border-allergy-border'
      : level === 'secondary'
        ? 'bg-canvas border-surface-border'
        : 'bg-surface border-surface-border';

  const borderWidthClass =
    level === 'alert' || seniorMode ? 'border-2' : 'border';

  const cardStyle: StyleProp<ViewStyle> = [
    level === 'primary'
      ? {
          shadowColor: DESIGN_TOKENS.navy,
          shadowOpacity: 0.05,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 2 },
          elevation: 2,
        }
      : undefined,
    style,
  ];

  const classes = `rounded-2xl p-4 gap-3 ${borderWidthClass} ${levelClasses} ${className}`;

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={cardStyle}
        className={`${classes} active:opacity-90`}
      >
        {children}
      </Pressable>
    );
  }

  return (
    <View style={cardStyle} className={classes}>
      {children}
    </View>
  );
}
