import React, { useCallback } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Animated from 'react-native-reanimated';

import { AppHeader, PrimaryButton, Screen, SecondaryButton, StatusBadge } from '../../components';
import { EmptyState } from '../../components/EmployerFlowBits';
import { formatSalary } from '../../lib/format';
import { colors, radius, shadows, spacing, typography } from '../../theme';
import { enter } from '../../theme/motion';
import { useAsync } from '../../hooks/useAsync';
import { closeJob } from '../../services/jobs.service';
import { mapJobRow } from '../../services/mappers';
import { listMyJobs } from './jobList.helpers';

/** Keeps the last card clear of the floating tab bar (64 + inset). */
const TAB_BAR_CLEARANCE = 112;

export default function EmployerJobsScreen() {
  const { data: rows, loading, error, refetch } = useAsync(() => listMyJobs(), []);

  // Refresh whenever the tab regains focus (e.g. returning from an edit).
  // The refetch runs inside a microtask — `set-state-in-effect` forbids
  // calling state-setting functions straight from the effect body.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      queueMicrotask(() => {
        if (!cancelled) refetch();
      });
      return () => {
        cancelled = true;
      };
    }, [refetch])
  );

  const jobs = React.useMemo(() => (rows ?? []).map(mapJobRow), [rows]);

  const handleClose = useCallback(
    (id: string, title: string) => {
      Alert.alert('Close job?', `"${title}" will no longer appear to workers.`, [
        { text: 'Keep open', style: 'cancel' },
        {
          text: 'Close job',
          style: 'destructive',
          onPress: () => {
            closeJob(id)
              .then(() => refetch())
              .catch((cause: unknown) => {
                Alert.alert('Could not close job', cause instanceof Error ? cause.message : 'Please try again.');
              });
          },
        },
      ]);
    },
    [refetch]
  );

  return (
    <Screen bg={colors.bg} edges={['top']}>
      <Animated.View entering={enter.fadeUp()}>
        <AppHeader
          title="My jobs"
          subtitle={`${jobs.length} ${jobs.length === 1 ? 'post' : 'posts'}`}
        />
      </Animated.View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {loading ? (
          <View style={styles.stateBox}>
            <ActivityIndicator color={colors.primary} size="large" />
          </View>
        ) : error ? (
          <EmptyState
            icon={{ lib: 'Ionicons', name: 'cloud-offline-outline' }}
            title="Could not load your jobs"
            message={error.message}
            actionLabel="Try again"
            onAction={refetch}
          />
        ) : jobs.length === 0 ? (
          <EmptyState
            icon={{ lib: 'Ionicons', name: 'briefcase-outline' }}
            title="No jobs posted yet"
            message="Post your first job and start receiving applications."
            actionLabel="POST A JOB"
            onAction={() => router.push('/job-edit/new')}
          />
        ) : (
          <Animated.View entering={enter.fadeUp(80)} style={styles.list}>
            {jobs.map((job, index) => (
              <Animated.View
                key={job.id}
                entering={enter.listRow(index)}
                style={[styles.card, shadows.card]}
              >
                <View style={styles.cardTop}>
                  <Text style={styles.title} numberOfLines={2} accessibilityRole="header">
                    {job.title}
                  </Text>
                  <StatusBadge
                    label={job.status === 'open' ? 'OPEN' : 'CLOSED'}
                    variant={job.status === 'open' ? 'success' : 'muted'}
                  />
                </View>

                <Text style={styles.meta} numberOfLines={1}>
                  {job.location} · {job.vacancies} {job.vacancies === 1 ? 'vacancy' : 'vacancies'}
                </Text>
                <Text style={styles.salary}>
                  {formatSalary(job.salaryMin, job.salaryMax, job.salaryPeriod)}
                </Text>

                <View style={styles.actions}>
                  <SecondaryButton
                    label="EDIT"
                    onPress={() => router.push(`/job-edit/${job.id}`)}
                    style={styles.actionBtn}
                  />
                  <SecondaryButton
                    label="APPLICANTS"
                    onPress={() => router.push(`/job-applications/${job.id}`)}
                    style={styles.actionBtn}
                  />
                </View>
                {job.status === 'open' ? (
                  <SecondaryButton
                    label="CLOSE JOB"
                    onPress={() => handleClose(job.id, job.title)}
                    style={styles.fullBtn}
                  />
                ) : null}
              </Animated.View>
            ))}
            <PrimaryButton
              label="POST A JOB"
              onPress={() => router.push('/job-edit/new')}
              style={styles.cta}
            />
          </Animated.View>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: TAB_BAR_CLEARANCE, gap: spacing.lg },
  list: { gap: spacing.lg },
  stateBox: { paddingVertical: spacing.xxxl, alignItems: 'center' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  title: { ...typography.h3, fontSize: 17, color: colors.dark, flex: 1 },
  meta: { ...typography.caption, color: colors.muted },
  salary: { ...typography.bodyBold, color: colors.primaryDark },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  actionBtn: { flex: 1, minHeight: 48, paddingHorizontal: spacing.sm },
  fullBtn: { minHeight: 48, paddingHorizontal: spacing.sm },
  cta: { marginTop: spacing.sm },
});
