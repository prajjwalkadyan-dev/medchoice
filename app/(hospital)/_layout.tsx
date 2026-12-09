import { Stack } from 'expo-router';
import React from 'react';

export default function HospitalLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: '#F4F7FA' },
      }}
    >
      <Stack.Screen name="dashboard" />
    </Stack>
  );
}
