import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Animated from 'react-native-reanimated';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import {
  AppIcon,
  FilterChip,
  Screen,
  SectionHeader,
  SecondaryButton,
  SpeakerButton,
} from '../../components';
import { EmployerMark } from '../../components/EmployerFlowBits';
import { colors, radius, shadows, spacing, typography } from '../../theme';
import { enter } from '../../theme/motion';
import { LANGUAGES } from '../../lib/constants';
import { useAppState } from '../../state/AppContext';
import { useAuth } from '../../state/AuthProvider';
import { useProfile } from '../../hooks/useProfile';

/** Keeps the last card clear of the floating tab bar (64 + inset). */
const TAB_BAR_CLEARANCE = 112;

export default function EmployerAccountScreen() {
  const { language, setLanguage } = useAppState();
  const { session, signOut } = useAuth();
  const { profile, loading, error, refresh } = useProfile();

  const employer = profile?.employer;
  const companyName = employer?.companyName?.trim() || profile?.fullName || 'Your company';
  const initials = companyName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  const handleSignOut = () => {
    signOut()
      .catch(() => undefined)
      .then(() => router.replace('/'));
  };

  return (
    <Screen bg={colors.bg} edges={['top']}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {/* Employer identity */}
        <Animated.View entering={enter.fadeUp()} style={styles.identity}>
          <EmployerMark size={84} initials={initials || 'EC'} />
          <Text style={styles.name} accessibilityRole="header">
            {companyName}
          </Text>
          <Text style={styles.role}>Employer Account</Text>
          {profile?.location ? <Text style={styles.meta}>{profile.location}</Text> : null}
          {session?.user?.email ? <Text style={styles.meta}>{session.user.email}</Text> : null}
        </Animated.View>

        {loading ? (
          <View style={styles.stateBox}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : error ? (
          <Text style={styles.errorText}>{error.message}</Text>
        ) : null}

        {/* Account actions */}
        <Animated.View entering={enter.fadeUp(100)} style={[styles.card, shadows.card]}>
          <View style={styles.headRow}>
            <View style={styles.headFlex}>
              <SectionHeader title="Account" />
            </View>
            <SpeakerButton label="Account options" />
          </View>
          <SecondaryButton
            label="EDIT COMPANY"
            onPress={() => router.push('/company')}
            icon={<AppIcon lib="Ionicons" name="business-outline" size={18} color={colors.primary} />}
            style={styles.fullBtn}
          />
          <SecondaryButton
            label="POST A JOB"
            onPress={() => router.push('/job-edit/new')}
            icon={<AppIcon lib="Ionicons" name="add-circle-outline" size={18} color={colors.primary} />}
            style={styles.fullBtn}
          />
          <SecondaryButton
            label="MY JOBS"
            onPress={() => router.push('/employer-tabs/jobs')}
            icon={<AppIcon lib="Ionicons" name="briefcase-outline" size={18} color={colors.primary} />}
            style={styles.fullBtn}
          />
          <SecondaryButton
            label="NOTIFICATIONS"
            onPress={() => router.push('/notifications')}
            icon={<AppIcon lib="Ionicons" name="notifications-outline" size={18} color={colors.primary} />}
            style={styles.fullBtn}
          />
          <SecondaryButton
            label="SIGN OUT"
            onPress={handleSignOut}
            icon={<AppIcon lib="Ionicons" name="log-out-outline" size={18} color={colors.primary} />}
            style={styles.fullBtn}
          />
        </Animated.View>

        {/* Language */}
        <Animated.View entering={enter.fadeUp(180)} style={[styles.card, shadows.card]}>
          <View style={styles.headRow}>
            <View style={styles.headFlex}>
              <SectionHeader title="Language" />
            </View>
            <SpeakerButton label="Language options" />
          </View>
          <View style={styles.chipRow}>
            {LANGUAGES.map((lang) => (
              <View key={lang.id} style={styles.chipHit}>
                <FilterChip
                  label={lang.label}
                  active={language === lang.id}
                  onPress={() => setLanguage(lang.id)}
                />
              </View>
            ))}
          </View>
        </Animated.View>

        {/* About */}
        <Animated.View entering={enter.fadeUp(260)} style={[styles.card, shadows.card]}>
          <View style={styles.roleRow}>
            <View style={styles.roleIcon}>
              <MaterialCommunityIcons name="factory" size={26} color={colors.primary} />
            </View>
            <View style={styles.roleCopy}>
              <Text style={styles.roleTitle}>Worker Connect</Text>
              <Text style={styles.roleSub}>Find the right worker. Find work faster.</Text>
            </View>
          </View>
          <SecondaryButton
            label="Refresh profile"
            onPress={() => {
              refresh().catch(() => undefined);
            }}
            icon={<AppIcon lib="Ionicons" name="refresh-outline" size={18} color={colors.primary} />}
            style={styles.fullBtn}
          />
          <Text style={styles.aboutTiny}>Prototype for societal impact project (SDG 8)</Text>
        </Animated.View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: spacing.lg, paddingTop: spacing.xl, paddingBottom: TAB_BAR_CLEARANCE, gap: spacing.xl },
  identity: { alignItems: 'center', gap: spacing.xs },
  name: { ...typography.h2, color: colors.dark, marginTop: spacing.sm, textAlign: 'center' },
  role: { ...typography.label, color: colors.primary, fontWeight: '700' },
  meta: { ...typography.caption, color: colors.muted },
  stateBox: { alignItems: 'center', paddingVertical: spacing.md },
  errorText: { ...typography.caption, color: colors.danger, textAlign: 'center' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  headFlex: { flex: 1 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chipHit: { paddingVertical: 4 },
  roleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  roleIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.lg,
    backgroundColor: colors.chipBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleCopy: { flex: 1, gap: 2 },
  roleTitle: { ...typography.bodyBold, color: colors.dark },
  roleSub: { ...typography.caption, color: colors.muted },
  fullBtn: { width: '100%' },
  aboutTiny: { ...typography.caption, fontSize: 11, color: colors.muted, marginTop: spacing.xs, textAlign: 'center' },
});
