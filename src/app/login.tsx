import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Animated from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';

import { PrimaryButton, Screen, SecondaryButton, TextilePattern } from '../components';
import { colors, radius, spacing, typography } from '../theme';
import { enter } from '../theme/motion';
import { useAuth } from '../state/AuthProvider';
import { signIn } from '../services/auth.service';
import { getMyProfile } from '../services/profiles.service';
import { toAppError, type AppError } from '../lib/errors';

export default function LoginScreen() {
  const { refreshProfile } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<AppError | null>(null);
  const [loading, setLoading] = useState(false);

  const fieldError = (name: string) => error?.fields?.[name];

  const submit = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      await signIn({ email: email.trim(), password });
      await refreshProfile();
      // refreshProfile updates context state asynchronously — read the fresh
      // profile directly so routing uses the persisted role.
      const profile = await getMyProfile();
      if (!profile?.role) router.replace('/role');
      else if (profile.role === 'worker') router.replace('/worker-tabs/home');
      else router.replace('/employer-tabs/search');
    } catch (cause) {
      setError(toAppError(cause));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen bg={colors.bg} edges={['top', 'bottom']}>
      <TextilePattern color={colors.navy} opacity={0.05} count={10} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Animated.View entering={enter.fadeUp()} style={styles.header}>
            <Text style={styles.kicker}>WELCOME BACK</Text>
            <Text style={styles.title} accessibilityRole="header">
              Sign in to Worker Connect
            </Text>
            <Text style={styles.subtitle}>Pick up where you left off.</Text>
          </Animated.View>

          <Animated.View entering={enter.fadeUp(80)} style={styles.form}>
            <View style={styles.fieldWrap}>
              <Text style={styles.label}>Email</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor={colors.muted}
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                textContentType="emailAddress"
                accessibilityLabel="Email"
                style={[styles.input, fieldError('email') && styles.inputError]}
              />
              {fieldError('email') ? <Text style={styles.fieldError}>{fieldError('email')}</Text> : null}
            </View>

            <View style={styles.fieldWrap}>
              <Text style={styles.label}>Password</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Your password"
                placeholderTextColor={colors.muted}
                secureTextEntry
                autoComplete="password"
                textContentType="password"
                accessibilityLabel="Password"
                style={[styles.input, fieldError('password') && styles.inputError]}
              />
              {fieldError('password') ? (
                <Text style={styles.fieldError}>{fieldError('password')}</Text>
              ) : null}
            </View>

            {error && !error.fields ? (
              <View style={styles.errorBox} accessibilityRole="alert">
                <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
                <Text style={styles.errorText}>{error.message}</Text>
              </View>
            ) : null}

            <PrimaryButton
              label={loading ? 'SIGNING IN…' : 'SIGN IN'}
              onPress={submit}
              disabled={loading}
              icon={
                loading ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <Ionicons name="log-in-outline" size={20} color={colors.white} />
                )
              }
            />

            <Pressable
              onPress={() => router.replace('/signup')}
              accessibilityRole="link"
              accessibilityLabel="Don't have an account? Sign up"
              style={({ pressed }) => [styles.link, pressed && { opacity: 0.7 }]}
            >
              <Text style={styles.linkText}>
                New here? <Text style={styles.linkAccent}>Create an account</Text>
              </Text>
            </Pressable>

            <SecondaryButton label="BACK" onPress={() => router.replace('/role')} />
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.xl, paddingBottom: spacing.xxxl, flexGrow: 1 },
  header: { gap: spacing.sm, marginTop: spacing.lg },
  kicker: { ...typography.caption, color: colors.accent, fontWeight: '800', letterSpacing: 2 },
  title: { ...typography.h1, color: colors.dark },
  subtitle: { ...typography.body, color: colors.muted },
  form: { gap: spacing.lg },
  fieldWrap: { gap: spacing.xs },
  label: { ...typography.label, color: colors.dark },
  input: {
    minHeight: 52,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    ...typography.body,
    color: colors.dark,
  },
  inputError: { borderColor: colors.danger },
  fieldError: { ...typography.caption, color: colors.danger },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: `${colors.danger}14`,
    borderWidth: 1,
    borderColor: `${colors.danger}40`,
  },
  errorText: { ...typography.label, color: colors.danger, flex: 1 },
  link: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  linkText: { ...typography.label, color: colors.muted },
  linkAccent: { color: colors.primary, fontWeight: '800' },
});
