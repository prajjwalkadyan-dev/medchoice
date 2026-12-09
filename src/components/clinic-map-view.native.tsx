import React from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import type { DoctorProfile } from '@/lib/doctors';

export interface ClinicMapViewProps {
  doctors: DoctorProfile[];
  selectedDoctorId?: string | null;
  onSelectDoctor?: (doctor: DoctorProfile) => void;
  height?: number;
}

export function ClinicMapView({
  doctors,
  selectedDoctorId,
  onSelectDoctor,
  height = 320,
}: ClinicMapViewProps) {
  const focusDoctor =
    doctors.find((d) => d.id === selectedDoctorId) ?? doctors[0];

  const initialRegion = {
    latitude: focusDoctor?.latitude ?? 12.9462,
    longitude: focusDoctor?.longitude ?? 77.6145,
    latitudeDelta: doctors.length <= 1 ? 0.015 : 0.075,
    longitudeDelta: doctors.length <= 1 ? 0.015 : 0.075,
  };

  return (
    <View
      style={[styles.container, { height }]}
      className="rounded-2xl overflow-hidden border border-surface-border bg-surface"
    >
      <MapView style={styles.map} initialRegion={initialRegion}>
        {doctors.map((doctor) => (
          <Marker
            key={doctor.id}
            coordinate={{
              latitude: doctor.latitude,
              longitude: doctor.longitude,
            }}
            title={doctor.clinicName}
            description={`${doctor.name} • ₹${doctor.consultationFee}`}
            pinColor={
              doctor.id === selectedDoctorId ? '#0D9488' : '#0284C7'
            }
            onPress={() => onSelectDoctor?.(doctor)}
          />
        ))}
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  map: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
});
