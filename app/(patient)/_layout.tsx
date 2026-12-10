import { Tabs } from 'expo-router';
import {
  FolderHeart,
  Home,
  Pill,
  Stethoscope,
  UserRound,
} from 'lucide-react-native';
import React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { THEME_COLORS } from '@/components/carevault-ui';

export default function PatientTabLayout() {
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: THEME_COLORS.primaryDark,
        tabBarInactiveTintColor: THEME_COLORS.textMuted,
        tabBarHideOnKeyboard: false,
        tabBarAllowFontScaling: true,
        sceneStyle: { backgroundColor: THEME_COLORS.canvas },
        tabBarStyle: {
          backgroundColor: THEME_COLORS.surface,
          borderTopColor: THEME_COLORS.surfaceBorder,
          borderTopWidth: 1,
          minHeight: 70 + insets.bottom,
          paddingTop: 8,
          paddingBottom: Math.max(insets.bottom, 10),
          elevation: 8,
        },
        tabBarItemStyle: {
          paddingVertical: 2,
          minHeight: 54,
        },
        tabBarLabelStyle: {
          fontSize: 12,
          lineHeight: 16,
          fontWeight: '700',
          marginTop: 2,
        },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, size }) => <Home size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="medicines"
        options={{
          title: 'Medicines',
          tabBarIcon: ({ color, size }) => <Pill size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="doctors"
        options={{
          title: 'Doctors',
          tabBarIcon: ({ color, size }) => (
            <Stethoscope size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="locker"
        options={{
          title: 'Records',
          tabBarIcon: ({ color, size }) => (
            <FolderHeart size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, size }) => (
            <UserRound size={size} color={color} />
          ),
        }}
      />

      {/* Hidden Stack-like Detail & Secondary Screens */}
      <Tabs.Screen
        name="medicine/[id]"
        options={{
          href: null,
          tabBarStyle: { display: 'none' },
        }}
      />
      <Tabs.Screen
        name="doctor/[id]"
        options={{
          href: null,
          tabBarStyle: { display: 'none' },
        }}
      />
      <Tabs.Screen
        name="diseases"
        options={{
          href: null,
          tabBarStyle: { display: 'none' },
        }}
      />
      <Tabs.Screen
        name="disease/[id]"
        options={{
          href: null,
          tabBarStyle: { display: 'none' },
        }}
      />
      <Tabs.Screen
        name="appointments"
        options={{
          href: null,
          tabBarStyle: { display: 'none' },
        }}
      />
      <Tabs.Screen
        name="records"
        options={{
          href: null,
        }}
      />
    </Tabs>
  );
}
