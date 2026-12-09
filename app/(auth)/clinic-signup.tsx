import { Redirect } from 'expo-router';
import React from 'react';

export default function ClinicSignupRedirect() {
  return <Redirect href="/(auth)/doctor-signup?role=clinic" />;
}
