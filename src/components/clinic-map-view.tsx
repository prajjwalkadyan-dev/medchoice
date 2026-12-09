import { MapPin, Navigation } from 'lucide-react-native';
import React from 'react';
import { Pressable, Text, View } from 'react-native';

import { THEME_COLORS } from '@/components/carevault-ui';
import type { DoctorProfile } from '@/lib/doctors';

export interface ClinicMapViewProps {
  doctors: DoctorProfile[];
  selectedDoctorId?: string | null;
  onSelectDoctor?: (doctor: DoctorProfile) => void;
  height?: number;
}

/**
 * Web/SSR-safe clinic pin map view fallback. Native builds use clinic-map-view.native.tsx
 * backed by react-native-maps.
 */
export function ClinicMapView({
  doctors,
  selectedDoctorId,
  onSelectDoctor,
  height = 320,
}: ClinicMapViewProps) {
  return (
    <View
      style={{ minHeight: height }}
      className="w-full rounded-2xl border border-surface-border bg-accent-soft p-4 justify-between gap-3"
    >
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-2">
          <Navigation size={18} color={THEME_COLORS.accent} />
          <Text className="text-base font-bold text-royal">
            Clinic Locations Map
          </Text>
        </View>
        <Text className="text-base font-semibold text-accent">
          {doctors.length} {doctors.length === 1 ? 'Pin' : 'Pins'}
        </Text>
      </View>

      <View className="flex-1 gap-2 justify-center">
        {doctors.map((doctor) => {
          const isSelected = doctor.id === selectedDoctorId;
          return (
            <Pressable
              key={doctor.id}
              onPress={() => onSelectDoctor?.(doctor)}
              className={`rounded-xl border p-3 flex-row items-center justify-between gap-3 ${
                isSelected
                  ? 'bg-primary-soft border-primary'
                  : 'bg-surface border-surface-border'
              }`}
            >
              <View className="flex-row items-center gap-2.5 flex-1">
                <MapPin
                  size={20}
                  color={isSelected ? THEME_COLORS.primary : THEME_COLORS.accent}
                />
                <View className="flex-1">
                  <Text className="text-base font-bold text-royal">
                    {doctor.clinicName}
                  </Text>
                  <Text className="text-base text-slate-600">
                    {doctor.name} • {doctor.distanceLabel}
                  </Text>
                </View>
              </View>
              <Text className="text-base font-bold text-primary">
                ₹{doctor.consultationFee}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
