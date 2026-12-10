import { Redirect } from 'expo-router';
import React from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import { useAuth } from '@/context/auth-context';

export default function IndexScreen() {
  const {
    isLoading,
    effectiveRole,
    session,
    profile,
    doctorApplication,
  } = useAuth();

  if (isLoading) {
    return (
      <View className="flex-1 bg-canvas items-center justify-center px-4 gap-3">
        <ActivityIndicator size="large" color="#16C6B1" />
        <Text className="text-base text-ink font-medium">
          Preparing MEDCHOICE...
        </Text>
      </View>
    );
  }

  if (!session) {
    return <Redirect href="/(auth)/welcome" />;
  }

  if (effectiveRole === 'admin') {
    return <Redirect href="/(admin)/dashboard" />;
  }

  if (effectiveRole === 'doctor' || effectiveRole === 'clinic' || doctorApplication) {
    if (!doctorApplication) {
      return <Redirect href="/(auth)/doctor-signup" />;
    }
    return <Redirect href="/(doctor)/appointments" />;
  }

  if (!profile?.full_name?.trim()) {
    return <Redirect href="/(auth)/login?setup=1" />;
  }

  return <Redirect href="/(patient)/home" />;
}
