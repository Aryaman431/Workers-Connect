import React, { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Animated from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';

import {
  AvailabilityToggle,
  FilterChip,
  ProfileHeader,
  Screen,
  SectionHeader,
  SecondaryButton,
  TextilePattern,
} from '../../components';
import { SkillChip } from '../../components/WorkerFlowBits';
import { colors, radius, shadows, spacing, typography } from '../../theme';
import { enter } from '../../theme/motion';
import { useAppState } from '../../state/AppContext';
import { useAuth } from '../../state/AuthProvider';
import { useProfile } from '../../hooks/useProfile';
import { useSkills } from '../../hooks/useSkills';
import { LANGUAGES } from '../../lib/constants';
import { formatExperience } from '../../lib/format';
import { toAppError } from '../../lib/errors';
import type { Skill } from '../../lib/types';

const TAB_CLEARANCE = 120;
const GO_TO_SKILLS = () => router.push('/worker-tabs/skills');

type InfoCardProps = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
};

function InfoCard({ icon, label, value }: InfoCardProps) {
  return (
    <View style={styles.infoCard}>
      <View style={styles.infoIcon}>
        <Ionicons name={icon} size={20} color={colors.primary} />
      </View>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

export default function WorkerProfileScreen() {
  const { language, setLanguage } = useAppState();
  const { profile: authProfile, refreshProfile, signOut } = useAuth();
  const { profile, loading, setAvailability, refresh } = useProfile();
  const { skills } = useSkills();
  const [toggleError, setToggleError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      refreshProfile().catch(() => undefined);
      refresh().catch(() => undefined);
    }, [refreshProfile, refresh])
  );

  const worker = profile?.worker;
  const available = worker?.isAvailable ?? true;
  const name = authProfile?.fullName?.trim() || profile?.fullName?.trim() || 'Your profile';

  const skillIds = worker?.skillIds ?? [];
  const profileSkills = skillIds
    .map((id) => skills.find((s) => s.id === id))
    .filter((s): s is Skill => Boolean(s));

  const handleToggleAvailable = () => {
    setToggleError(null);
    setAvailability(!available, worker?.availabilityWindow ?? 'today').catch((cause: unknown) =>
      setToggleError(toAppError(cause).message)
    );
  };

  if (loading && !profile) {
    return (
      <Screen bg={colors.bg}>
        <View style={styles.loadingBox}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.loadingText}>Loading your profile…</Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen bg={colors.bg}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {/* Hero header with a subtle weave treatment. */}
        <Animated.View entering={enter.fadeUp()} style={styles.hero}>
          <TextilePattern color={colors.navy} opacity={0.05} count={8} />
          <ProfileHeader name={name} available={available} onEdit={() => router.push('/profile-edit')} />
        </Animated.View>

        {/* Key facts */}
        <Animated.View entering={enter.fadeUp(60)} style={styles.infoGrid}>
          <InfoCard
            icon="briefcase"
            label="Experience"
            value={formatExperience(worker?.yearsExperience ?? 0)}
          />
          <InfoCard icon="location" label="Location" value={profile?.location || 'Not set'} />
          <InfoCard
            icon="time-outline"
            label="Preferred shift"
            value={worker?.preferredShift || 'No preference'}
          />
          <InfoCard
            icon="call-outline"
            label="Phone"
            value={worker?.phone?.trim() || 'Not added'}
          />
        </Animated.View>

        {/* Skills */}
        <Animated.View entering={enter.fadeUp(120)}>
          <SectionHeader title="MY SKILLS" action="Edit" onAction={GO_TO_SKILLS} />
          {profileSkills.length > 0 ? (
            <View style={styles.chipWrap}>
              {profileSkills.map((skill) => (
                <SkillChip key={skill.id} skill={skill} onPress={GO_TO_SKILLS} />
              ))}
            </View>
          ) : (
            <View style={styles.emptySkills}>
              <Ionicons name="add-circle-outline" size={22} color={colors.primary} />
              <Text style={styles.emptySkillsText}>Tap Edit to add your skills</Text>
            </View>
          )}
        </Animated.View>

        {/* Availability CTA */}
        <Animated.View entering={enter.fadeUp(160)} style={styles.ctaBlock}>
          <SectionHeader title="AVAILABILITY" />
          <AvailabilityToggle available={available} onToggle={handleToggleAvailable} />
          {toggleError ? (
            <Text style={styles.toggleError} accessibilityRole="alert">
              {toggleError}
            </Text>
          ) : null}
          <SecondaryButton label="EDIT SKILLS" onPress={GO_TO_SKILLS} style={styles.secondary} />
        </Animated.View>

        {/* Activity & shortcuts */}
        <Animated.View entering={enter.fadeUp(180)} style={styles.cardActions}>
          <SectionHeader title="ACTIVITY" />
          <SecondaryButton
            label="MY APPLICATIONS"
            onPress={() => router.push('/applications')}
            icon={<Ionicons name="document-text-outline" size={18} color={colors.primary} />}
            style={styles.fullBtn}
          />
          <SecondaryButton
            label="SAVED JOBS"
            onPress={() => router.push('/saved-jobs')}
            icon={<Ionicons name="bookmark-outline" size={18} color={colors.primary} />}
            style={styles.fullBtn}
          />
          <SecondaryButton
            label="NOTIFICATIONS"
            onPress={() => router.push('/notifications')}
            icon={<Ionicons name="notifications-outline" size={18} color={colors.primary} />}
            style={styles.fullBtn}
          />
          <SecondaryButton
            label="SIGN OUT"
            onPress={() => {
              signOut()
                .catch(() => undefined)
                .then(() => router.replace('/'));
            }}
            icon={<Ionicons name="log-out-outline" size={18} color={colors.primary} />}
            style={styles.fullBtn}
          />
        </Animated.View>

        {/* Language */}
        <Animated.View entering={enter.fadeUp(200)}>
          <SectionHeader title="LANGUAGE" />
          <View style={styles.chipWrap}>
            {LANGUAGES.map((lang) => (
              <FilterChip
                key={lang.id}
                label={lang.label}
                active={language === lang.id}
                onPress={() => setLanguage(lang.id)}
              />
            ))}
          </View>
          <Text style={styles.languageNote}>Voice hints follow the language you pick.</Text>
        </Animated.View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: TAB_CLEARANCE,
    gap: spacing.lg,
  },
  loadingBox: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  loadingText: { ...typography.body, color: colors.muted },
  hero: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    ...shadows.card,
  },

  infoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  infoCard: {
    flexBasis: '47.5%',
    flexGrow: 1,
    minHeight: 104,
    padding: spacing.md,
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  infoIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.sm,
    backgroundColor: `${colors.primary}14`,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  infoLabel: { ...typography.caption, color: colors.muted },
  infoValue: { ...typography.bodyBold, color: colors.dark },

  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  emptySkills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    backgroundColor: `${colors.primary}0D`,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    borderRadius: radius.lg,
  },
  emptySkillsText: { ...typography.label, color: colors.primary },

  ctaBlock: { gap: spacing.sm },
  cardActions: { gap: spacing.sm },
  fullBtn: { width: '100%' },
  toggleError: { ...typography.caption, color: colors.danger },
  secondary: { marginTop: spacing.xs },
  languageNote: { ...typography.caption, color: colors.muted, marginTop: spacing.sm },
});