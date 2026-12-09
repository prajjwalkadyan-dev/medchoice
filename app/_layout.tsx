import '../global.css';

import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider, useAuth } from '@/context/auth-context';
import { FamilyProvider } from '@/context/family-context';
import { AnimatedLaunchScreen } from '../components/AnimatedLaunchScreen';

SplashScreen.preventAutoHideAsync().catch(() => {});

function AppShellWithSplash() {
  const { isLoading } = useAuth();

  const onLayoutRootView = useCallback(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  return (
    <View
      onLayout={onLayoutRootView}
      style={{ flex: 1, backgroundColor: '#F4F7FA' }}
    >
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: '#F4F7FA' },
        }}
      />
      <AnimatedLaunchScreen isAuthReady={!isLoading} />
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <FamilyProvider>
          <AppShellWithSplash />
        </FamilyProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
