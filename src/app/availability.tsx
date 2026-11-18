import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Animated from 'react-native-reanimated';

import {
  AppHeader,
  AvailabilityToggle,
  FilterChip,
  Screen,
  StatusBadge,
  TextilePattern,
} from '../components';
import { AvailabilityRing } from '../components/WorkerFlowBits';
import { colors, radius, spacing, typography } from '../theme';
import { enter } from '../theme/motion';
import { useProfile } from '../hooks/useProfile';
import { toAppError } from '../lib/errors';
import type { AvailabilityWindow } from '../lib/types';

type Range = AvailabilityWindow;

/** Worker availability — pushed from worker home on the root stack. */
export default function AvailabilityScreen() {
  const { profile, loading, setAvailability } = useProfile();
  const worker = profile?.worker;

  const [available, setAvailable] = useState(true);
  const [range, setRange] = useState<Range>('today');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // One-time hydration from the loaded profile; updates live in a microtask
  // (`react-hooks/set-state-in-effect` bans direct setState on the effect path).
  const hydratedRef = useRef(false);
  useEffect(() => {
    if (hydratedRef.current || loading) return;
    hydratedRef.current = true;
    const nextAvailable = worker?.isAvailable ?? true;
    const nextWindow = worker?.availabilityWindow ?? 'today';
    queueMicrotask(() => {
      setAvailable(nextAvailable);
      setRange(nextWindow);
    });
  }, [loading, worker]);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/worker-tabs/home');
  };

  const persist = (nextAvailable: boolean, nextRange: Range) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setAvailability(nextAvailable, nextRange)
      .catch((cause: unknown) => setError(toAppError(cause).message))
      .finally(() => setBusy(false));
  };

  const handleToggle = () => {
    const next = !available;
    setAvailable(next); // optimistic — reconciled by the refresh inside setAvailability
    persist(next, range);
  };

  const handleRange = (next: Range) => {
    if (next === range) return;
    setRange(next);
    persist(available, next);
  };

  return (
    <Screen bg={colors.bg}>
      <TextilePattern color={colors.navy} opacity={0.05} count={10} />
      <AppHeader title="Availability" showBack onBack={goBack} />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {/* Big centered availability visual. */}
        <Animated.View entering={enter.fadeUp()} style={styles.center}>
          <Animated.View entering={enter.fadeUp(60)}>
            <AvailabilityRing available={available} />
          </Animated.View>

          <Text
            style={[styles.status, { color: available ? colors.success : colors.dark }]}
            accessibilityRole="header"
          >
            {available ? 'AVAILABLE FOR WORK' : 'NOT AVAILABLE'}
          </Text>

          <StatusBadge
            label={available ? 'AVAILABLE TODAY' : 'NOT AVAILABLE TODAY'}
            variant={available ? 'success' : 'muted'}
          />

          <Text style={styles.explain}>Employers can see you when you are available.</Text>
        </Animated.View>

        {/* Primary toggle. */}
        <Animated.View entering={enter.fadeUp(120)}>
          <AvailabilityToggle available={available} onToggle={handleToggle} />
          {busy ? <ActivityIndicator style={styles.spin} color={colors.primary} /> : null}
          {error ? (
            <Text style={styles.error} accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
        </Animated.View>

        {/* Quick range chips — persisted as the worker's availability window. */}
        <Animated.View entering={enter.fadeUp(200)} style={styles.rangeBlock}>
          <Text style={styles.rangeLabel}>HOW LONG?</Text>
          <View style={styles.rangeRow}>
            <FilterChip label="Available today" active={range === 'today'} onPress={() => handleRange('today')} />
            <FilterChip label="This week" active={range === 'week'} onPress={() => handleRange('week')} />
          </View>
        </Animated.View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xxxl,
    gap: spacing.xl,
  },
  center: { alignItems: 'center', gap: spacing.md, paddingTop: spacing.lg },
  status: { ...typography.display, fontSize: 32, lineHeight: 38, textAlign: 'center' },
  explain: {
    ...typography.body,
    color: colors.muted,
    textAlign: 'center',
    maxWidth: 300,
    marginTop: spacing.xs,
  },
  spin: { marginTop: spacing.sm, alignSelf: 'center' },
  error: { ...typography.caption, color: colors.danger, textAlign: 'center', marginTop: spacing.xs },

  rangeBlock: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  rangeLabel: {
    ...typography.caption,
    color: colors.muted,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  rangeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
