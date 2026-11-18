import React, { useMemo } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';

import {
  AppIcon,
  GlassSurface,
  Screen,
  SecondaryButton,
  PrimaryButton,
  SectionHeader,
  StatusBadge,
  TextilePattern,
} from '../../components';
import { EmptyState, HeroStatusBar } from '../../components/EmployerFlowBits';
import { colors, glass, radius, shadows, spacing, typography } from '../../theme';
import { enter } from '../../theme/motion';
import { useAuth } from '../../state/AuthProvider';
import { useAsync } from '../../hooks/useAsync';
import { useSavedWorkers } from '../../hooks/useSaved';
import { useSkills } from '../../hooks/useSkills';
import { createReport } from '../../services/reports.service';
import { fetchWorkerDetail } from './workerDetail.helpers';

const REPORT_REASONS = [
  'Inappropriate behaviour',
  'Fake profile',
  'Spam or scam',
  'Wrong skills listed',
  'Other',
] as const;

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Worker detail — shared by both modes, pushed on the root stack. */
export default function WorkerDetailScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const workerId = typeof id === 'string' ? id : '';

  const { role } = useAuth();
  const { skills } = useSkills();
  const { workers: savedList, toggle: toggleSave } = useSavedWorkers();

  const { data: worker, loading, error, refetch } = useAsync(() => fetchWorkerDetail(workerId), [workerId], {
    enabled: Boolean(workerId),
  });

  const skillById = useMemo(
    () => Object.fromEntries(skills.map((skill) => [skill.id, skill])),
    [skills]
  );

  const saved = useMemo(
    () => worker != null && savedList.some((entry) => entry.id === worker.profileId),
    [savedList, worker]
  );

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/role');
  };

  const handleReport = () => {
    Alert.alert(
      'Report worker',
      'Why are you reporting this profile?',
      [
        { text: 'Cancel', style: 'cancel' },
        ...REPORT_REASONS.map((reason) => ({
          text: reason,
          onPress: () => {
            createReport({ targetType: 'worker', targetId: workerId, reason })
              .then(() => Alert.alert('Report submitted', 'Thanks — our team will review this profile.'))
              .catch((cause: unknown) =>
                Alert.alert(
                  'Could not report',
                  cause instanceof Error ? cause.message : 'Please try again.'
                )
              );
          },
        })),
      ],
      { cancelable: true }
    );
  };

  const handleToggleSave = () => {
    if (!worker) return;
    toggleSave(worker.profileId).catch((cause: unknown) =>
      Alert.alert('Could not save', cause instanceof Error ? cause.message : 'Please try again.')
    );
  };

  if (loading) {
    return (
      <Screen bg={colors.bg} edges={[]}>
        <View style={[styles.notFound, { paddingTop: insets.top + spacing.xxxl }]}>
          <ActivityIndicator color={colors.primary} size="large" />
        </View>
      </Screen>
    );
  }

  if (error || !worker) {
    return (
      <Screen bg={colors.bg} edges={[]}>
        <View style={[styles.notFound, { paddingTop: insets.top + spacing.xxxl }]}>
          <EmptyState
            icon={{ lib: 'Ionicons', name: 'person-outline' }}
            title={error ? 'Could not load worker' : 'Worker not found'}
            message={error?.message ?? 'This profile is not available right now.'}
            actionLabel={error ? 'Try again' : 'Go back'}
            onAction={() => (error ? refetch() : goBack())}
          />
          {!error ? <SecondaryButton label="Go back" onPress={goBack} style={styles.notFoundBtn} /> : null}
        </View>
      </Screen>
    );
  }

  const name = worker.fullName || 'Worker';
  const phone = worker.phone;

  return (
    <Screen bg={colors.bg} edges={[]}>
      <HeroStatusBar />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {/* Gradient hero */}
        <Animated.View entering={enter.fadeUp()}>
          <LinearGradient
            colors={[colors.navy, colors.primaryDark]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.hero, { paddingTop: insets.top + spacing.sm }]}
          >
            <TextilePattern color={colors.white} opacity={0.08} count={14} />

            <View style={styles.heroTop}>
              <Pressable
                onPress={goBack}
                accessibilityRole="button"
                accessibilityLabel="Go back"
                hitSlop={8}
                style={({ pressed }) => [styles.backBtn, pressed && { opacity: 0.7 }]}
              >
                <Ionicons name="chevron-back" size={22} color={colors.white} />
              </Pressable>
            </View>

            <View style={styles.heroBody}>
              <Animated.View entering={enter.fadeUp()}>
                <View style={styles.heroAvatar}>
                  <Text style={styles.heroInitials}>{initialsOf(name)}</Text>
                </View>
              </Animated.View>

              <Text style={styles.heroName} accessibilityRole="header">
                {name}
              </Text>

              <View style={styles.badgeRow}>
                <StatusBadge
                  label={worker.isAvailable ? 'AVAILABLE' : 'BUSY'}
                  variant={worker.isAvailable ? 'success' : 'muted'}
                />
              </View>

              <View style={styles.chipRow}>
                <View style={styles.heroChip}>
                  <Ionicons name="location-outline" size={14} color={colors.white} />
                  <Text style={styles.heroChipText}>{worker.location || 'Location not set'}</Text>
                </View>
                <View style={styles.heroChip}>
                  <Ionicons name="time-outline" size={14} color={colors.white} />
                  <Text style={styles.heroChipText}>
                    {worker.availabilityWindow === 'today' ? 'Available today' : 'Available this week'}
                  </Text>
                </View>
              </View>
            </View>
          </LinearGradient>
        </Animated.View>

        {/* Skills */}
        <Animated.View entering={enter.fadeUp(120)} style={styles.section}>
          <SectionHeader title="Skills" />
          {worker.skillIds.length === 0 ? (
            <Text style={styles.emptyLine}>No skills listed yet.</Text>
          ) : (
            <View style={styles.skillGrid}>
              {worker.skillIds.map((skillId) => {
                const skill = skillById[skillId];
                if (!skill) return null;
                return (
                  <View
                    key={skillId}
                    style={[
                      styles.skillCell,
                      { backgroundColor: `${skill.color}12`, borderColor: `${skill.color}33` },
                    ]}
                  >
                    <View style={[styles.skillIcon, { backgroundColor: `${skill.color}1F` }]}>
                      <AppIcon lib={skill.icon.lib} name={skill.icon.name} size={24} color={skill.color} />
                    </View>
                    <Text style={styles.skillLabel} numberOfLines={2}>
                      {skill.label}
                    </Text>
                  </View>
                );
              })}
            </View>
          )}
        </Animated.View>

        {/* Info grid */}
        <Animated.View entering={enter.fadeUp(200)} style={styles.section}>
          <SectionHeader title="About this worker" />
          <View style={styles.infoGrid}>
            <View style={styles.infoCell}>
              <View style={styles.infoHead}>
                <Ionicons name="briefcase-outline" size={16} color={colors.primary} />
                <Text style={styles.infoLabel}>Experience</Text>
              </View>
              <Text style={styles.infoValue}>{worker.yearsExperience} years</Text>
            </View>

            <View style={styles.infoCell}>
              <View style={styles.infoHead}>
                <Ionicons name="location-outline" size={16} color={colors.primary} />
                <Text style={styles.infoLabel}>Location</Text>
              </View>
              <Text style={styles.infoValue}>{worker.location || 'Not set'}</Text>
            </View>

            <View style={styles.infoCell}>
              <View style={styles.infoHead}>
                <Ionicons name="calendar-outline" size={16} color={colors.primary} />
                <Text style={styles.infoLabel}>Availability</Text>
              </View>
              <View
                style={[
                  styles.availPill,
                  { backgroundColor: worker.isAvailable ? colors.successSoft : colors.chipBg },
                ]}
              >
                <View
                  style={[styles.availDot, { backgroundColor: worker.isAvailable ? colors.success : colors.muted }]}
                />
                <Text
                  style={[styles.availText, { color: worker.isAvailable ? colors.success : colors.muted }]}
                >
                  {worker.isAvailable ? 'Available' : 'Not available'}
                </Text>
              </View>
            </View>

            <View style={styles.infoCell}>
              <View style={styles.infoHead}>
                <Ionicons name="business-outline" size={16} color={colors.primary} />
                <Text style={styles.infoLabel}>Preferred work</Text>
              </View>
              <Text style={styles.infoValue}>{worker.preferredShift || 'Not set'}</Text>
            </View>
          </View>

          {worker.bio ? (
            <View style={styles.bioBox}>
              <Text style={styles.bioText}>{worker.bio}</Text>
            </View>
          ) : null}

          {phone ? (
            <View style={styles.contactBox}>
              <Ionicons name="call-outline" size={16} color={colors.primary} />
              <Text style={styles.contactText}>{phone}</Text>
            </View>
          ) : (
            <Text style={styles.contactHint}>Apply to your job to see contact details.</Text>
          )}
        </Animated.View>
      </ScrollView>

      {/* Sticky report / save bar */}
      <GlassSurface
        tone="light"
        emphasis="strong"
        intensity={glass.intensityHigh}
        style={[styles.ctaBar, { paddingBottom: insets.bottom > 0 ? insets.bottom + spacing.sm : spacing.lg }]}
      >
        <SecondaryButton
          label="REPORT"
          onPress={handleReport}
          icon={<Ionicons name="flag-outline" size={18} color={colors.primary} />}
          style={styles.reportAction}
        />
        {role === 'employer' ? (
          <PrimaryButton
            label={saved ? 'SAVED' : 'SAVE'}
            onPress={handleToggleSave}
            icon={
              <Ionicons
                name={saved ? 'bookmark' : 'bookmark-outline'}
                size={18}
                color={colors.white}
              />
            }
            style={styles.saveAction}
          />
        ) : (
          <PrimaryButton
            label={phone ? 'CALL' : 'NO CONTACT'}
            disabled={!phone}
            onPress={() => {
              if (!phone) return;
              const tel = `tel:${phone.replace(/\s+/g, '')}`;
              import('expo-linking')
                .then(({ openURL }) => openURL(tel))
                .catch(() => Alert.alert('Call', `Dial ${phone} from your phone app.`));
            }}
            icon={<Ionicons name="call" size={18} color={colors.white} />}
            style={styles.saveAction}
          />
        )}
      </GlassSurface>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: spacing.xxl },
  hero: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
    borderBottomLeftRadius: radius.xl,
    borderBottomRightRadius: radius.xl,
    overflow: 'hidden',
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  heroBody: { alignItems: 'center', gap: spacing.sm, paddingTop: spacing.sm },
  heroAvatar: {
    width: 116,
    height: 116,
    borderRadius: 58,
    borderWidth: 4,
    borderColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroInitials: { ...typography.display, fontSize: 42, lineHeight: 48, color: colors.white },
  heroName: { ...typography.h1, color: colors.white, textAlign: 'center', marginTop: spacing.xs },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  heroChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderColor: 'rgba(255,255,255,0.28)',
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  heroChipText: { ...typography.caption, color: colors.white, fontWeight: '700' },
  section: { paddingHorizontal: spacing.lg, marginTop: spacing.xl },
  emptyLine: { ...typography.caption, color: colors.muted },
  skillGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.md,
  },
  skillCell: {
    width: '48%',
    minHeight: 96,
    borderRadius: radius.md,
    borderWidth: 1.5,
    padding: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  skillIcon: {
    width: 46,
    height: 46,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skillLabel: { ...typography.label, color: colors.dark, textAlign: 'center' },
  infoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.md,
  },
  infoCell: {
    width: '48%',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  infoHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  infoLabel: { ...typography.caption, color: colors.muted },
  infoValue: { ...typography.bodyBold, fontSize: 15, color: colors.dark },
  availPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
  },
  availDot: { width: 8, height: 8, borderRadius: 4 },
  availText: { ...typography.caption, fontWeight: '800' },
  bioBox: {
    marginTop: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  bioText: { ...typography.body, color: colors.dark },
  contactBox: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  contactText: { ...typography.bodyBold, color: colors.primaryDark },
  contactHint: { ...typography.caption, color: colors.muted, marginTop: spacing.md, textAlign: 'center' },
  ctaBar: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    ...shadows.elevated,
  },
  reportAction: { flex: 1, paddingHorizontal: spacing.md, minHeight: 56 },
  saveAction: { flex: 1, paddingHorizontal: spacing.md, minHeight: 56 },
  notFound: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xl, gap: spacing.md },
  notFoundBtn: { marginTop: spacing.sm, paddingHorizontal: spacing.xxl },
});
