import React from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Animated from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';

import { AppHeader, Screen, SecondaryButton, StatusBadge } from '../components';
import { EmptyState } from '../components/EmployerFlowBits';
import { APPLICATION_STATUS_LABELS } from '../lib/constants';
import { formatSalary } from '../lib/format';
import type { Application, ApplicationStatus } from '../lib/types';
import { colors, radius, shadows, spacing, typography } from '../theme';
import { enter } from '../theme/motion';
import { useMyApplications } from '../hooks/useApplications';

const STATUS_VARIANT: Record<ApplicationStatus, 'success' | 'warning' | 'muted'> = {
  pending: 'warning',
  shortlisted: 'success',
  accepted: 'success',
  rejected: 'muted',
  withdrawn: 'muted',
};

export default function WorkerApplicationsScreen() {
  const { applications, loading, error, refetch, withdraw } = useMyApplications();

  const handleWithdraw = (applicationId: string, jobTitle: string) => {
    Alert.alert('Withdraw application?', `Are you sure you want to withdraw your application for "${jobTitle}"?`, [
      { text: 'Keep application', style: 'cancel' },
      {
        text: 'Withdraw',
        style: 'destructive',
        onPress: () => {
          withdraw(applicationId).catch((cause: unknown) => {
            const msg = cause instanceof Error ? cause.message : 'Please try again.';
            Alert.alert('Could not withdraw', msg);
          });
        },
      },
    ]);
  };

  return (
    <Screen bg={colors.bg} edges={['top']}>
      <AppHeader
        title="My applications"
        showBack
        subtitle={`${applications.length} ${applications.length === 1 ? 'application' : 'applications'}`}
      />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {loading ? (
          <View style={styles.stateBox}>
            <ActivityIndicator color={colors.primary} size="large" />
          </View>
        ) : error ? (
          <EmptyState
            icon={{ lib: 'Ionicons', name: 'cloud-offline-outline' }}
            title="Could not load applications"
            message={error.message}
            actionLabel="Try again"
            onAction={refetch}
          />
        ) : applications.length === 0 ? (
          <EmptyState
            icon={{ lib: 'Ionicons', name: 'briefcase-outline' }}
            title="No applications yet"
            message="When you apply to jobs, track your status here."
            actionLabel="Find jobs"
            onAction={() => router.replace('/worker-tabs/home')}
          />
        ) : (
          <Animated.View entering={enter.fadeUp(60)} style={styles.list}>
            {applications.map((app, index) => (
              <ApplicationItem
                key={app.id}
                application={app}
                index={index}
                onWithdraw={() => handleWithdraw(app.id, app.job?.title || 'Job')}
              />
            ))}
          </Animated.View>
        )}
      </ScrollView>
    </Screen>
  );
}

function ApplicationItem({
  application,
  index,
  onWithdraw,
}: {
  application: Application;
  index: number;
  onWithdraw: () => void;
}) {
  const job = application.job;
  const title = job?.title || 'Textile Operator';
  const company = job?.factory || 'Factory';
  const canWithdraw = application.status === 'pending' || application.status === 'shortlisted';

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
          <Text style={styles.company} numberOfLines={1}>
            {company}
          </Text>
        </View>
        <StatusBadge
          label={APPLICATION_STATUS_LABELS[application.status].toUpperCase()}
          variant={STATUS_VARIANT[application.status]}
        />
      </Pressable>

      {job ? (
        <View style={styles.metaRow}>
          <Text style={styles.metaText}>{job.location}</Text>
          <Text style={styles.salaryText}>{formatSalary(job.salaryMin, job.salaryMax, job.salaryPeriod)}</Text>
        </View>
      ) : null}

      {application.matchScore != null ? (
        <View style={styles.matchBox}>
          <Text style={styles.matchScore}>{application.matchScore}% Match</Text>
          <View style={styles.reasonList}>
            {(application.matchReasons ?? [])
              .filter((reason) => reason.ok)
              .slice(0, 2)
              .map((reason) => (
                <Text key={reason.code} style={styles.reason} numberOfLines={1}>
                  · {reason.detail}
                </Text>
              ))}
          </View>
        </View>
      ) : null}

      {application.coverNote ? (
        <Text style={styles.note} numberOfLines={2}>
          “{application.coverNote}”
        </Text>
      ) : null}

      <View style={styles.actionsRow}>
        {job?.id ? (
          <SecondaryButton
            label="VIEW JOB"
            onPress={() => router.push(`/job/${job.id}`)}
            style={styles.actionBtn}
          />
        ) : null}
        {canWithdraw ? (
          <SecondaryButton
            label="WITHDRAW"
            onPress={onWithdraw}
            icon={<Ionicons name="close-circle-outline" size={16} color={colors.danger} />}
            style={styles.actionBtn}
          />
        ) : null}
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
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  identity: { flex: 1, gap: 2 },
  title: { ...typography.h3, fontSize: 17, color: colors.dark },
  company: { ...typography.body, color: colors.primaryDark, fontWeight: '600' },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  metaText: { ...typography.caption, color: colors.muted },
  salaryText: { ...typography.label, color: colors.dark },
  matchBox: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: 2,
  },
  matchScore: { ...typography.label, color: colors.primaryDark, fontWeight: '800' },
  reasonList: { gap: 0 },
  reason: { ...typography.caption, fontSize: 12, color: colors.primaryDark },
  note: { ...typography.caption, color: colors.muted, fontStyle: 'italic' },
  actionsRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  actionBtn: { flex: 1, minHeight: 44, paddingHorizontal: spacing.sm },
});
