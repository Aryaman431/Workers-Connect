import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';

import { AppHeader, PrimaryButton, Screen, SecondaryButton } from '../components';
import { isAppError, toAppError } from '../lib/errors';
import { colors, radius, spacing, typography } from '../theme';
import { useAuth } from '../state/AuthProvider';
import { useProfile } from '../hooks/useProfile';

type FormState = {
  fullName: string;
  phone: string;
  location: string;
  yearsExperience: string;
  preferredShift: string;
  bio: string;
};

const EMPTY: FormState = {
  fullName: '',
  phone: '',
  location: '',
  yearsExperience: '0',
  preferredShift: '',
  bio: '',
};

export default function WorkerProfileEditScreen() {
  const { status: authStatus, refreshProfile } = useAuth();
  const { profile, loading, error, update, refresh } = useProfile();

  const [form, setForm] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const w = profile.worker;
      setForm({
        fullName: profile.fullName ?? '',
        phone: w?.phone ?? '',
        location: profile.location ?? '',
        yearsExperience: String(w?.yearsExperience ?? 0),
        preferredShift: w?.preferredShift ?? '',
        bio: w?.bio ?? '',
      });
    });
    return () => {
      cancelled = true;
    };
  }, [profile]);

  const set = (key: keyof FormState, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleSave = async () => {
    if (saving) return;
    setFormError(null);

    const nextErrors: Record<string, string> = {};
    if (form.fullName.trim().length < 2) nextErrors['fullName'] = 'Enter your full name';
    if (form.phone.trim().length > 0 && !/^\+?[0-9]{10,15}$/.test(form.phone.trim().replace(/\s+/g, ''))) {
      nextErrors['phone'] = 'Enter a valid phone number (10-15 digits)';
    }
    const expNum = parseInt(form.yearsExperience.trim(), 10);
    if (isNaN(expNum) || expNum < 0 || expNum > 60) {
      nextErrors['yearsExperience'] = 'Enter valid years of experience (0-60)';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    try {
      await update({
        fullName: form.fullName.trim(),
        location: form.location.trim(),
        phone: form.phone.trim() || undefined,
        worker: {
          yearsExperience: expNum,
          preferredShift: form.preferredShift.trim() || null,
          bio: form.bio.trim() || null,
        },
      });
      await refreshProfile().catch(() => undefined);
      Alert.alert('Profile updated', 'Your changes have been saved.', [
        { text: 'OK', onPress: () => (router.canGoBack() ? router.back() : router.replace('/worker-tabs/profile')) },
      ]);
    } catch (cause) {
      const appError = isAppError(cause) ? cause : toAppError(cause);
      if (appError.fields) setErrors(appError.fields);
      setFormError(appError.message);
    } finally {
      setSaving(false);
    }
  };

  let content: React.ReactNode;
  if (authStatus === 'booting' || (loading && !profile)) {
    content = (
      <View style={styles.stateBox}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  } else if (error && !profile) {
    content = (
      <View style={styles.stateBox}>
        <Text style={styles.errorBoxText}>{error.message}</Text>
        <SecondaryButton
          label="Try again"
          onPress={() => {
            refresh().catch(() => undefined);
          }}
          style={{ marginTop: spacing.md }}
        />
      </View>
    );
  } else {
    content = (
      <View style={styles.form}>
        {formError ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorBoxText}>{formError}</Text>
          </View>
        ) : null}

        <Field label="Full name" error={errors['fullName']}>
          <TextInput
            value={form.fullName}
            onChangeText={(text) => set('fullName', text)}
            placeholder="e.g. Ramesh Kumar"
            placeholderTextColor={colors.muted}
            style={styles.input}
            accessibilityLabel="Full name"
          />
        </Field>

        <Field label="Phone number" error={errors['phone']}>
          <TextInput
            value={form.phone}
            onChangeText={(text) => set('phone', text)}
            placeholder="e.g. 9876543210"
            placeholderTextColor={colors.muted}
            keyboardType="phone-pad"
            style={styles.input}
            accessibilityLabel="Phone number"
          />
        </Field>

        <Field label="Location / City" error={errors['location']}>
          <TextInput
            value={form.location}
            onChangeText={(text) => set('location', text)}
            placeholder="e.g. Surat, Gujarat"
            placeholderTextColor={colors.muted}
            style={styles.input}
            accessibilityLabel="Location"
          />
        </Field>

        <Field label="Years of experience" error={errors['yearsExperience']}>
          <TextInput
            value={form.yearsExperience}
            onChangeText={(text) => set('yearsExperience', text)}
            placeholder="e.g. 3"
            placeholderTextColor={colors.muted}
            keyboardType="number-pad"
            style={styles.input}
            accessibilityLabel="Years of experience"
          />
        </Field>

        <Field label="Preferred shift (optional)" error={errors['preferredShift']}>
          <TextInput
            value={form.preferredShift}
            onChangeText={(text) => set('preferredShift', text)}
            placeholder="e.g. Morning, Night, General"
            placeholderTextColor={colors.muted}
            style={styles.input}
            accessibilityLabel="Preferred shift"
          />
        </Field>

        <Field label="About you / Bio (optional)" error={errors['bio']}>
          <TextInput
            value={form.bio}
            onChangeText={(text) => set('bio', text)}
            placeholder="Brief description of your textile work experience"
            placeholderTextColor={colors.muted}
            style={[styles.input, styles.multiline]}
            multiline
            textAlignVertical="top"
            accessibilityLabel="Bio"
          />
        </Field>

        <PrimaryButton
          label={saving ? 'SAVING…' : 'SAVE PROFILE'}
          onPress={() => {
            void handleSave();
          }}
          disabled={saving}
          style={styles.save}
        />
        <SecondaryButton
          label="Cancel"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/worker-tabs/profile'))}
          style={styles.back}
        />
      </View>
    );
  }

  return (
    <Screen bg={colors.bg} edges={['top']}>
      <AppHeader title="Edit profile" showBack />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
      >
        {content}
      </ScrollView>
    </Screen>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <View style={styles.block}>
      <Text style={styles.label}>{label}</Text>
      {children}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xxxl },
  stateBox: { paddingVertical: spacing.xxxl, alignItems: 'center' },
  form: { gap: spacing.lg },
  block: { gap: spacing.sm },
  label: { ...typography.label, color: colors.dark },
  input: {
    ...typography.body,
    color: colors.dark,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    minHeight: 52,
  },
  multiline: { minHeight: 100 },
  errorText: { ...typography.caption, color: colors.danger },
  errorBox: {
    backgroundColor: `${colors.danger}14`,
    borderColor: `${colors.danger}59`,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  errorBoxText: { ...typography.caption, color: colors.danger },
  save: { width: '100%' },
  back: { width: '100%' },
});