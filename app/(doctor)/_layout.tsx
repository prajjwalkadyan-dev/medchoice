import { Tabs } from 'expo-router';
import {
  Building2,
  CalendarClock,
  ClipboardPlus,
} from 'lucide-react-native';
import React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { THEME_COLORS } from '@/components/carevault-ui';

export default function DoctorTabLayout() {
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: THEME_COLORS.accent,
        tabBarInactiveTintColor: THEME_COLORS.textMuted,
        tabBarHideOnKeyboard: false,
        tabBarAllowFontScaling: false,
        sceneStyle: { backgroundColor: THEME_COLORS.canvas },
        tabBarStyle: {
          backgroundColor: THEME_COLORS.surface,
          borderTopColor: THEME_COLORS.surfaceBorder,
          borderTopWidth: 1,
          height: 62 + insets.bottom,
          paddingTop: 6,
          paddingBottom: Math.max(insets.bottom, 8),
          elevation: 8,
        },
        tabBarLabelStyle: {
          fontSize: 13,
          fontWeight: '600',
        },
      }}
    >
      <Tabs.Screen
        name="appointments"
        options={{
          title: 'Appointments',
          tabBarIcon: ({ color, size }) => (
            <CalendarClock size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="patient-view"
        options={{
          title: 'Patient Care',
          tabBarIcon: ({ color, size }) => (
            <ClipboardPlus size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="clinic-setup"
        options={{
          title: 'Clinic Profile',
          tabBarIcon: ({ color, size }) => (
            <Building2 size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="dashboard"
        options={{
          href: null,
        }}
      />
    </Tabs>
  );
}
