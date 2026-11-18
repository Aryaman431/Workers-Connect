import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { Stack } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppProvider } from '../state/AppContext';
import { AuthProvider, useAuth } from '../state/AuthProvider';
import { colors } from '../theme';

/**
 * Root stack. Every screen draws its own header (`headerShown: false`),
 * dark status bar content throughout (light backgrounds).
 *
 * Route protection uses `Stack.Protected` (expo-router 57 `guard` prop —
 * verified against the installed `expo-router@57.0.24`; `redirectTo` is
 * SDK 58+ and is deliberately NOT used). Protected routes require a
 * session; when the guard fails the navigator redirects to its anchor
 * route (the index screen), which then targets the right destination for
 * the resolved auth state.
 */
function RootStack() {
  const { status, session } = useAuth();
  const signedIn = status === 'ready' && session !== null;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'fade_from_bottom',
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      {/* Public */}
      <Stack.Screen name="index" />
      <Stack.Screen name="onboarding" />
      <Stack.Screen name="role" />
      <Stack.Screen name="login" />
      <Stack.Screen name="signup" />

      {/* Protected — require a session */}
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="worker-tabs" />
        <Stack.Screen name="employer-tabs" />
        <Stack.Screen name="job/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="worker/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="availability" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="profile-edit" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="applications" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="saved-jobs" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="notifications" options={{ animation: 'slide_from_right' }} />
      </Stack.Protected>
    </Stack>
  );
}

/**
 * Root layout. SafeAreaProvider > AuthProvider > AppProvider > StatusBar >
 * Stack — AuthProvider sits above AppProvider so both provider consumers
 * (screens + employer tabs) resolve against one shared session.
 */
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <AppProvider>
          <StatusBar style="dark" />
          <RootStack />
        </AppProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
