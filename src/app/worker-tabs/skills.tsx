import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Animated from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';

import { PrimaryButton, Screen, SpeakerButton, StatusBadge, TextilePattern } from '../../components';
import { BigSkillCard } from '../../components/WorkerFlowBits';
import { colors, radius, spacing, typography } from '../../theme';
import { enter } from '../../theme/motion';
import { useAuth } from '../../state/AuthProvider';
import { useProfile } from '../../hooks/useProfile';
import { useSkills } from '../../hooks/useSkills';
import { setWorkerSkillIds } from '../../services/skills.service';
import { toAppError } from '../../lib/errors';

const HINT = 'Tap the skills you know';
/** Keeps the sticky save bar clear of the floating glass tab bar (64 + inset). */
const TAB_CLEARANCE = 112;

export default function WorkerSkillsScreen() {
  const { refreshProfile } = useAuth();
  const { profile, refresh } = useProfile();
  const { skills, loading, error, refetch } = useSkills();

  const [selected, setSelected] = useState<string[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      refresh().catch(() => undefined);
    }, [refresh])
  );

  // Hydrate selection once `profile` has loaded.
  const hydratedRef = useRef(false);
  useEffect(() => {
    if (hydratedRef.current || !profile) return;
    hydratedRef.current = true;
    const stored = profile.worker?.skillIds ?? [];
    queueMicrotask(() => {
      setSelected(stored);
      setHydrated(true);
    });
  }, [profile]);

  const count = selected.length;

  // Brief local success feedback after saving.
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 2200);
    return () => clearTimeout(timer);
  }, [saved]);

  const handleToggle = (id: string) => {
    if (saving) return;
    if (saved) setSaved(false);
    setSaveError(null);
    setSelected((prev) => (prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]));
  };

  const handleSave = () => {
    if (count === 0 || saving || !profile) return;
    setSaving(true);
    setSaveError(null);
    setWorkerSkillIds(profile.id, selected)
      .then(() => Promise.all([refresh(), refreshProfile()]))
      .then(() => {
        setSaved(true);
      })
      .catch((cause: unknown) => setSaveError(toAppError(cause).message))
      .finally(() => setSaving(false));
  };

  return (
    <Screen bg={colors.bg}>
      {/* Very low-opacity weave watermark behind the grid. */}
      <TextilePattern color={colors.navy} opacity={0.04} count={10} />

      <Animated.View entering={enter.fadeUp()} style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          What work can you do?
        </Text>
        <View style={styles.subRow}>
          <Text style={styles.subtitle}>{HINT}</Text>
          <SpeakerButton label={HINT} size={44} />
        </View>
      </Animated.View>

      <ScrollView
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {loading && !hydrated ? (
          <View style={styles.stateBox}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.stateText}>Loading skills…</Text>
          </View>
        ) : error && skills.length === 0 ? (
          <View style={styles.stateBox}>
            <Ionicons name="cloud-offline-outline" size={26} color={colors.muted} />
            <Text style={styles.stateText}>{error.message}</Text>
            <PrimaryButton label="TRY AGAIN" onPress={refetch} style={styles.retryBtn} />
          </View>
        ) : (
          <View style={styles.grid}>
            {skills.map((skill, i) => (
              <Animated.View key={skill.id} entering={enter.listRow(i)} style={styles.cell}>
                <BigSkillCard
                  skill={skill}
                  selected={selected.includes(skill.id)}
                  onPress={() => handleToggle(skill.id)}
                />
              </Animated.View>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Sticky count + save bar. */}
      <View style={styles.saveBar}>
        <View style={styles.countRow}>
          <Text style={styles.countText}>
            {count} skill{count === 1 ? '' : 's'} selected
          </Text>
          {saved ? <StatusBadge label="SKILLS SAVED" variant="success" /> : null}
        </View>
        {saveError ? (
          <Text style={styles.saveError} accessibilityRole="alert">
            {saveError}
          </Text>
        ) : null}
        <PrimaryButton
          label={saving ? 'SAVING…' : saved ? 'SKILLS SAVED' : 'SAVE SKILLS'}
          onPress={handleSave}
          disabled={count === 0 || saving}
          icon={
            saving ? (
              <ActivityIndicator color={colors.white} />
            ) : saved ? (
              <Ionicons name="checkmark-circle" size={20} color={colors.white} />
            ) : undefined
          }
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    gap: spacing.sm,
  },
  title: { ...typography.h1, color: colors.dark },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  subtitle: { ...typography.body, color: colors.muted, flex: 1 },

  scroll: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  cell: { flexBasis: '47.5%', flexGrow: 1 },

  stateBox: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 180,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
  },
  stateText: { ...typography.body, color: colors.muted, textAlign: 'center' },
  retryBtn: { marginTop: spacing.sm, paddingHorizontal: spacing.xxl },

  saveBar: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: TAB_CLEARANCE,
    gap: spacing.md,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
  countRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  countText: { ...typography.label, color: colors.dark },
  saveError: { ...typography.caption, color: colors.danger },
});