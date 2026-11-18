import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';

import { AppHeader, PrimaryButton, Screen, SecondaryButton } from '../components';
import { EmptyState } from '../components/EmployerFlowBits';
import { isAppError, toAppError } from '../lib/errors';
import { colors, radius, spacing, typography } from '../theme';
import { useAuth } from '../state/AuthProvider';
import { useProfile } from '../hooks/useProfile';

type FormState = {
  companyName: string;
  companyDescription: string;
  website: string;
  location: string;
};

const EMPTY: FormState = { companyName: '', companyDescription: '', website: '', location: '' };

/** Employer company profile editor (logo upload skipped — no image picker installed). */
export default function CompanyScreen() {
  const { status: authStatus } = useAuth();
  const { profile, loading, error, update, refresh } = useProfile();

  const [form, setForm] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  // Hydrate from the loaded profile inside a microtask (`set-state-in-effect`).
  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setForm({
        companyName: profile.employer?.companyName ?? '',
        companyDescription: profile.employer?.companyDescription ?? '',
        website: profile.employer?.website ?? '',
        location: profile.location,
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
    setSaved(false);
  };

  const handleSave = async () => {
    if (saving) return;
    setFormError(null);
    setSaved(false);

    const nextErrors: Record<string, string> = {};
    if (form.companyName.trim().length < 2) nextErrors['companyName'] = 'Enter the company name';
    if (form.website.trim() && !/^https?:\/\/.+\..+/.test(form.website.trim())) {
      nextErrors['website'] = 'Enter a full URL, e.g. https://example.com';
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    try {
      await update({
        location: form.location.trim(),
        employer: {
          companyName: form.companyName.trim(),
          companyDescription: form.companyDescription.trim() || null,
          website: form.website.trim() || null,
          // logo_url intentionally left untouched (no image picker installed).
        },
      });
      setErrors({});
      setSaved(true);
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
      <EmptyState
        icon={{ lib: 'Ionicons', name: 'cloud-offline-outline' }}
        title="Could not load company"
        message={error.message}
        actionLabel="Try again"
        onAction={() => {
          refresh().catch(() => undefined);
        }}
      />
    );
  } else {
    content = (
      <View style={styles.form}>
        {formError ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorBoxText}>{formError}</Text>
          </View>
        ) : null}
        {saved ? (
          <View style={styles.savedBox}>
            <Text style={styles.savedText}>Company profile saved.</Text>
          </View>
        ) : null}

        <Field label="Company name" error={errors['companyName']}>
          <TextInput
            value={form.companyName}
            onChangeText={(text) => set('companyName', text)}
            placeholder="e.g. Shakti Staffing"
            placeholderTextColor={colors.muted}
            style={styles.input}
            accessibilityLabel="Company name"
          />
        </Field>

        <Field label="About the company" error={errors['companyDescription']}>
          <TextInput
            value={form.companyDescription}
            onChangeText={(text) => set('companyDescription', text)}
            placeholder="What your company does, who you hire for."
            placeholderTextColor={colors.muted}
            style={[styles.input, styles.multiline]}
            multiline
            textAlignVertical="top"
            accessibilityLabel="About the company"
          />
        </Field>

        <Field label="Website (optional)" error={errors['website']}>
          <TextInput
            value={form.website}
            onChangeText={(text) => set('website', text)}
            placeholder="https://example.com"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            keyboardType="url"
            style={styles.input}
            accessibilityLabel="Website"
          />
        </Field>

        <Field label="Location" error={errors['location']}>
          <TextInput
            value={form.location}
            onChangeText={(text) => set('location', text)}
            placeholder="e.g. Deoghar, Jharkhand"
            placeholderTextColor={colors.muted}
            style={styles.input}
            accessibilityLabel="Location"
          />
        </Field>

        <PrimaryButton
          label={saving ? 'SAVING…' : 'SAVE CHANGES'}
          onPress={() => {
            void handleSave();
          }}
          disabled={saving}
          style={styles.save}
        />
        <SecondaryButton
          label="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/employer-tabs/account'))}
          style={styles.back}
        />
      </View>
    );
  }

  return (
    <Screen bg={colors.bg} edges={['top']}>
      <AppHeader title="Edit company" showBack />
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
  multiline: { minHeight: 120 },
  errorText: { ...typography.caption, color: colors.danger },
  errorBox: {
    backgroundColor: `${colors.danger}14`,
    borderColor: `${colors.danger}59`,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  errorBoxText: { ...typography.caption, color: colors.danger },
  savedBox: {
    backgroundColor: colors.successSoft,
    borderColor: `${colors.success}59`,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  savedText: { ...typography.caption, color: colors.success, fontWeight: '700' },
  save: { width: '100%' },
  back: { width: '100%' },
});
