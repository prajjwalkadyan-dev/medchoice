import {
  Activity,
  Droplets,
  Gauge,
  HeartPulse,
  Plus,
  Thermometer,
  Wind,
} from 'lucide-react-native';
import React from 'react';
import { Pressable, Text, View } from 'react-native';

import { SurfaceCard, THEME_COLORS } from '@/components/carevault-ui';
import type { PatientVitals } from '@/lib/health-locker';

interface VitalsSummaryCardProps {
  vitals: PatientVitals;
  title?: string;
  onAddVitals?: () => void;
}

export function VitalsSummaryCard({
  vitals,
  title = 'Latest Vitals & Examination Summary',
  onAddVitals,
}: VitalsSummaryCardProps) {
  const hasAnyVitals =
    vitals.heartRate !== '--' ||
    vitals.bloodPressure !== '--' ||
    vitals.bodyTemp !== '--' ||
    vitals.spo2 !== '--' ||
    vitals.bloodSugar !== '--' ||
    vitals.bmi !== '--';
  const cells = [
    {
      label: 'Heart Rate',
      value: vitals.heartRate,
      icon: <HeartPulse size={17} color="#DC2626" />,
      bg: 'bg-warning-bg',
    },
    {
      label: 'Blood Pressure',
      value: vitals.bloodPressure,
      icon: <Activity size={17} color={THEME_COLORS.royal} />,
      bg: 'bg-accent-soft',
    },
    {
      label: 'Body Temp',
      value: vitals.bodyTemp,
      icon: <Thermometer size={17} color={THEME_COLORS.softOrangeText} />,
      bg: 'bg-soft-orange-bg',
    },
    {
      label: 'SpO2',
      value: vitals.spo2,
      icon: <Wind size={17} color={THEME_COLORS.cyan} />,
      bg: 'bg-primary-soft',
    },
    {
      label: 'Blood Sugar',
      value: vitals.bloodSugar,
      icon: <Droplets size={17} color={THEME_COLORS.primary} />,
      bg: 'bg-benefit-bg',
    },
    {
      label: 'BMI',
      value: vitals.bmi,
      icon: <Gauge size={17} color={THEME_COLORS.royal} />,
      bg: 'bg-slate-100',
    },
  ];

  return (
    <SurfaceCard className="gap-3">
      <View className="flex-row items-center justify-between gap-2">
        <View className="flex-1">
          <Text className="text-lg font-bold text-royal">{title}</Text>
          <Text className="text-sm text-slate-500 mt-0.5">
            {vitals.recordedAt}
          </Text>
        </View>
        {onAddVitals ? (
          <Pressable
            onPress={onAddVitals}
            accessibilityRole="button"
            accessibilityLabel={hasAnyVitals ? 'Update Vitals' : 'Add Vitals'}
            className="min-h-[40px] px-3 rounded-xl bg-mint border border-primary-border flex-row items-center gap-1"
          >
            <Plus size={16} color={THEME_COLORS.navy} />
            <Text className="text-sm font-bold text-navy">
              {hasAnyVitals ? 'Update Vitals' : '+ Add Vitals'}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {/* 3x2 Vitals Grid */}
      <View className="flex-row flex-wrap gap-2">
        {cells.map((cell) => (
          <View
            key={cell.label}
            style={{ width: '31.5%' }}
            className="bg-canvas border border-surface-border rounded-xl p-2.5 gap-1.5"
          >
            <View
              className={`w-8 h-8 rounded-lg ${cell.bg} items-center justify-center`}
            >
              {cell.icon}
            </View>
            <Text className="text-base text-slate-600" numberOfLines={1}>
              {cell.label}
            </Text>
            <Text className="text-base font-bold text-royal" numberOfLines={1}>
              {cell.value}
            </Text>
          </View>
        ))}
      </View>
    </SurfaceCard>
  );
}
