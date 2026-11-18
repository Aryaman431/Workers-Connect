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

import { PrimaryButton, RoleCard, Screen, SecondaryButton, TextilePattern } from '../components';
import { colors, radius, spacing, typography } from '../theme';
import { enter } from '../theme/motion';
import { useAuth } from '../state/AuthProvider';
import { signUp } from '../services/auth.service';
import { getMyProfile } from '../services/profiles.service';
import { toAppError, type AppError } from '../lib/errors';
import type { Role } from '../lib/types';

export default function SignupScreen() {
  const { pendingRole, setPendingRole, refreshProfile } = useAuth();
  const role = pendingRole;

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<AppError | null>(null);
  const [loading, setLoading] = useState(false);
  const [confirmSent, setConfirmSent] = useState(false);

  const fieldError = (name: string) => error?.fields?.[name];

  const pickRole = (next: Role) => {
    setPendingRole(next);
    setError(null);
  };

  const submit = async () => {
    if (loading || !role) return;
    setLoading(true);
    setError(null);
    try {
      const result = await signUp({
        role,
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        ...(role === 'worker'
          ? { phone: phone.trim(), location: location.trim() || undefined }
          : { companyName: companyName.trim() }),
      });

      if (result.session) {
        // Session returned immediately (email confirmation disabled).
        await refreshProfile();
        const profile = await getMyProfile();
        if (!profile?.role) router.replace('/role');
        else if (profile.role === 'worker') router.replace('/worker-tabs/home');
        else router.replace('/employer-tabs/search');
        return;
      }

      // Supabase requires email confirmation — no session yet.
      setConfirmSent(true);
    } catch (cause) {
      setError(toAppError(cause));
    } finally {
      setLoading(false);
    }
  };

  /* ---------------- Role picker (no pending role yet) ---------------- */
  if (!role) {
    return (
      <Screen bg={colors.bg} edges={['top', 'bottom']}>
        <TextilePattern color={colors.navy} opacity={0.05} count={10} />
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Animated.View entering={enter.fadeUp()} style={styles.header}>
            <Text style={styles.kicker}>GET STARTED</Text>
            <Text style={styles.title} accessibilityRole="header">
              How will you use Worker Connect?
            </Text>
            <Text style={styles.subtitle}>Choose one to continue.</Text>
          </Animated.View>

          <Animated.View entering={enter.fadeUp(120)} style={styles.cards}>
            <RoleCard
              role="worker"
              title="WORKER"
              subtitle="Find work using your skills"
              primaryIcon={{ lib: 'Ionicons', name: 'person' }}
              secondaryIcon={{ lib: 'MaterialCommunityIcons', name: 'needle' }}
              onPress={() => pickRole('worker')}
            />
            <RoleCard
              role="employer"
              title="EMPLOYER"
              subtitle="Find workers by skill"
              primaryIcon={{ lib: 'MaterialCommunityIcons', name: 'factory' }}
              secondaryIcon={{ lib: 'MaterialCommunityIcons', name: 'account-group' }}
              onPress={() => pickRole('employer')}
            />
          </Animated.View>

          <Pressable
            onPress={() => router.replace('/login')}
            accessibilityRole="link"
            accessibilityLabel="Already have an account? Sign in"
            style={({ pressed }) => [styles.link, pressed && { opacity: 0.7 }]}
          >
            <Text style={styles.linkText}>
              Already have an account? <Text style={styles.linkAccent}>Sign in</Text>
            </Text>
          </Pressable>
        </ScrollView>
      </Screen>
    );
  }

  /* ---------------- Email-confirmation sent state ---------------- */
  if (confirmSent) {
    return (
      <Screen bg={colors.bg} edges={['top', 'bottom']}>
        <TextilePattern color={colors.navy} opacity={0.05} count={10} />
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Animated.View entering={enter.fadeUp()} style={styles.confirmWrap}>
            <View style={styles.confirmIcon}>
              <Ionicons name="mail-outline" size={40} color={colors.primary} />
            </View>
            <Text style={styles.title} accessibilityRole="header">
              Check your email
            </Text>
            <Text style={[styles.subtitle, styles.center]}>
              We sent a confirmation link to {email.trim()}. Confirm your address, then sign in.
            </Text>
            <PrimaryButton
              label="I'VE CONFIRMED — SIGN IN"
              onPress={() => router.replace('/login')}
              icon={<Ionicons name="log-in-outline" size={20} color={colors.white} />}
            />
            <SecondaryButton label="USE A DIFFERENT EMAIL" onPress={() => setConfirmSent(false)} />
          </Animated.View>
        </ScrollView>
      </Screen>
    );
  }

  /* ---------------- Role-aware sign-up form ---------------- */
  const isWorker = role === 'worker';

  return (
    <Screen bg={colors.bg} edges={['top', 'bottom']}>
      <TextilePattern color={colors.navy} opacity={0.05} count={10} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Animated.View entering={enter.fadeUp()} style={styles.header}>
            <Text style={styles.kicker}>{isWorker ? 'WORKER ACCOUNT' : 'EMPLOYER ACCOUNT'}</Text>
            <Text style={styles.title} accessibilityRole="header">
              {isWorker ? 'Create your worker profile' : 'Create your company account'}
            </Text>
            <Pressable
              onPress={() => setPendingRole(null)}
              accessibilityRole="button"
              accessibilityLabel="Change chosen role"
              style={({ pressed }) => [styles.changeRole, pressed && { opacity: 0.7 }]}
            >
              <Ionicons name="swap-horizontal" size={16} color={colors.primary} />
              <Text style={styles.changeRoleText}>Not {isWorker ? 'a worker' : 'an employer'}? Change</Text>
            </Pressable>
          </Animated.View>

          <Animated.View entering={enter.fadeUp(80)} style={styles.form}>
            <View style={styles.fieldWrap}>
              <Text style={styles.label}>Full name</Text>
              <TextInput
                value={fullName}
                onChangeText={setFullName}
                placeholder="Your full name"
                placeholderTextColor={colors.muted}
                autoCapitalize="words"
                accessibilityLabel="Full name"
                style={[styles.input, fieldError('fullName') && styles.inputError]}
              />
              {fieldError('fullName') ? (
                <Text style={styles.fieldError}>{fieldError('fullName')}</Text>
              ) : null}
            </View>

            {isWorker ? (
              <>
                <View style={styles.fieldWrap}>
                  <Text style={styles.label}>Phone</Text>
                  <TextInput
                    value={phone}
                    onChangeText={setPhone}
                    placeholder="+91 98765 43210"
                    placeholderTextColor={colors.muted}
                    keyboardType="phone-pad"
                    accessibilityLabel="Phone number"
                    style={[styles.input, fieldError('phone') && styles.inputError]}
                  />
                  {fieldError('phone') ? <Text style={styles.fieldError}>{fieldError('phone')}</Text> : null}
                </View>
                <View style={styles.fieldWrap}>
                  <Text style={styles.label}>Location (optional)</Text>
                  <TextInput
                    value={location}
                    onChangeText={setLocation}
                    placeholder="e.g. Deoghar"
                    placeholderTextColor={colors.muted}
                    accessibilityLabel="Location"
                    style={[styles.input, fieldError('location') && styles.inputError]}
                  />
                </View>
              </>
            ) : (
              <View style={styles.fieldWrap}>
                <Text style={styles.label}>Company name</Text>
                <TextInput
                  value={companyName}
                  onChangeText={setCompanyName}
                  placeholder="Your company"
                  placeholderTextColor={colors.muted}
                  autoCapitalize="words"
                  accessibilityLabel="Company name"
                  style={[styles.input, fieldError('companyName') && styles.inputError]}
                />
                {fieldError('companyName') ? (
                  <Text style={styles.fieldError}>{fieldError('companyName')}</Text>
                ) : null}
              </View>
            )}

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
                placeholder="At least 8 characters"
                placeholderTextColor={colors.muted}
                secureTextEntry
                autoComplete="password-new"
                textContentType="newPassword"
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
              label={loading ? 'CREATING ACCOUNT…' : 'CREATE ACCOUNT'}
              onPress={submit}
              disabled={loading}
              icon={
                loading ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <Ionicons name="person-add-outline" size={20} color={colors.white} />
                )
              }
            />

            <Pressable
              onPress={() => router.replace('/login')}
              accessibilityRole="link"
              accessibilityLabel="Already have an account? Sign in"
              style={({ pressed }) => [styles.link, pressed && { opacity: 0.7 }]}
            >
              <Text style={styles.linkText}>
                Already have an account? <Text style={styles.linkAccent}>Sign in</Text>
              </Text>
            </Pressable>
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
  center: { textAlign: 'center' },
  cards: { gap: spacing.lg },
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
  changeRole: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 48,
    alignSelf: 'flex-start',
  },
  changeRoleText: { ...typography.label, color: colors.primary, fontWeight: '700' },
  link: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  linkText: { ...typography.label, color: colors.muted },
  linkAccent: { color: colors.primary, fontWeight: '800' },
  confirmWrap: { alignItems: 'center', gap: spacing.lg, paddingTop: spacing.xxxl },
  confirmIcon: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
