import React from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Animated from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';

import { AppHeader, Screen, SecondaryButton } from '../components';
import { EmptyState } from '../components/EmployerFlowBits';
import { formatSalary } from '../lib/format';
import type { SavedJob } from '../lib/types';
import { colors, radius, shadows, spacing, typography } from '../theme';
import { enter } from '../theme/motion';
import { useSavedJobs } from '../hooks/useSaved';

export default function SavedJobsScreen() {
  const { jobs, loading, error, refetch, toggle } = useSavedJobs();

  const handleUnsave = (jobId: string, title: string) => {
    Alert.alert('Remove saved job?', `Remove "${title}" from your saved jobs?`, [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          toggle(jobId).catch((cause: unknown) => {
            const msg = cause instanceof Error ? cause.message : 'Please try again.';
            Alert.alert('Could not remove job', msg);
          });
        },
      },
    ]);
  };

  return (
    <Screen bg={colors.bg} edges={['top']}>
      <AppHeader
        title="Saved jobs"
        showBack
        subtitle={`${jobs.length} ${jobs.length === 1 ? 'saved job' : 'saved jobs'}`}
      />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {loading ? (
          <View style={styles.stateBox}>
            <ActivityIndicator color={colors.primary} size="large" />
          </View>
        ) : error ? (
          <EmptyState
            icon={{ lib: 'Ionicons', name: 'cloud-offline-outline' }}
            title="Could not load saved jobs"
            message={error.message}
            actionLabel="Try again"
            onAction={refetch}
          />
        ) : jobs.length === 0 ? (
          <EmptyState
            icon={{ lib: 'Ionicons', name: 'bookmark-outline' }}
            title="No saved jobs"
            message="Jobs you bookmark for later will appear here."
            actionLabel="Browse jobs"
            onAction={() => router.replace('/worker-tabs/home')}
          />
        ) : (
          <Animated.View entering={enter.fadeUp(60)} style={styles.list}>
            {jobs.map((item, index) => (
              <SavedJobCard
                key={item.jobId}
                savedJob={item}
                index={index}
                onRemove={() => handleUnsave(item.jobId, item.job?.title || 'Job')}
              />
            ))}
          </Animated.View>
        )}
      </ScrollView>
    </Screen>
  );
}

function SavedJobCard({
  savedJob,
  index,
  onRemove,
}: {
  savedJob: SavedJob;
  index: number;
  onRemove: () => void;
}) {
  const job = savedJob.job;
  const title = job?.title || 'Textile Job';
  const factory = job?.factory || 'Textile Mills';

  return (
    <Animated.View entering={enter.listRow(index)} style={[styles.card, shadows.card]}>
      <Pressable
        onPress={() => (job?.id ? router.push(`/job/${job.id}`) : undefined)}
        accessibilityRole="button"
        accessibilityLabel={`View job details for ${title}`}
        style={styles.cardTop}
      >
        <View style={styles.identity}>
          <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
            {title}
          </Text>
          <Text style={styles.factory} numberOfLines={1}>
            {factory}
          </Text>
        </View>
        <Pressable
          onPress={onRemove}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Remove from saved"
        >
          <Ionicons name="bookmark" size={22} color={colors.accent} />
        </Pressable>
      </Pressable>

      {job ? (
        <View style={styles.metaRow}>
          <Text style={styles.metaText}>{job.location}</Text>
          <Text style={styles.salary}>{formatSalary(job.salaryMin, job.salaryMax, job.salaryPeriod)}</Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        {job?.id ? (
          <SecondaryButton
            label="VIEW DETAILS"
            onPress={() => router.push(`/job/${job.id}`)}
            style={styles.actionBtn}
          />
        ) : null}
        <SecondaryButton
          label="REMOVE"
          onPress={onRemove}
          style={styles.actionBtn}
        />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xxxl },
  stateBox: { paddingVertical: spacing.xxxl, alignItems: 'center' },
  list: { gap: spacing.lg },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.sm },
  identity: { flex: 1, gap: 2 },
  title: { ...typography.h3, fontSize: 17, color: colors.dark },
  factory: { ...typography.body, color: colors.primaryDark, fontWeight: '600' },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  metaText: { ...typography.caption, color: colors.muted },
  salary: { ...typography.label, color: colors.dark },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  actionBtn: { flex: 1, minHeight: 44, paddingHorizontal: spacing.sm },
});
