import React, { useMemo } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';

import {
  AppHeader,
  Avatar,
  PrimaryButton,
  Screen,
  SecondaryButton,
  StatusBadge,
} from '../../components';
import { EmptyState } from '../../components/EmployerFlowBits';
import { APPLICATION_STATUS_LABELS } from '../../lib/constants';
import type { Application, ApplicationStatus } from '../../lib/types';
import { colors, radius, shadows, spacing, typography } from '../../theme';
import { enter } from '../../theme/motion';
import { useAsync } from '../../hooks/useAsync';
import { useJobApplications } from '../../hooks/useApplications';
import { useSkills } from '../../hooks/useSkills';
import { getJob } from '../../services/jobs.service';
import { fetchApplicantPhones } from './contacts.helpers';

const STATUS_VARIANT: Record<ApplicationStatus, 'success' | 'warning' | 'muted'> = {
  pending: 'warning',
  shortlisted: 'success',
  accepted: 'success',
  rejected: 'muted',
  withdrawn: 'muted',
};

export default function JobApplicationsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const jobId = typeof id === 'string' ? id : '';

  const { data: job, loading: jobLoading } = useAsync(() => getJob(jobId), [jobId], {
    enabled: Boolean(jobId),
  });
  const { data: phones } = useAsync(() => fetchApplicantPhones(jobId), [jobId], {
    enabled: Boolean(jobId),
  });
  const { applications, loading, error, refetch, setStatus } = useJobApplications(jobId);
  const { skills } = useSkills();

  const skillById = useMemo(
    () => Object.fromEntries(skills.map((skill) => [skill.id, skill])),
    [skills]
  );

  const changeStatus = (applicationId: string, status: ApplicationStatus) => {
    setStatus(applicationId, status).catch((cause: unknown) => {
      const message = cause instanceof Error ? cause.message : 'Please try again.';
      Alert.alert('Could not update', message);
    });
  };

  return (
    <Screen bg={colors.bg} edges={['top']}>
      <AppHeader
        title={job?.title ?? 'Applicants'}
        showBack
        subtitle={jobLoading ? 'Loading…' : `${applications.length} ${applications.length === 1 ? 'applicant' : 'applicants'}`}
      />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {loading ? (
          <View style={styles.stateBox}>
            <ActivityIndicator color={colors.primary} size="large" />
          </View>
        ) : error ? (
          <EmptyState
            icon={{ lib: 'Ionicons', name: 'cloud-offline-outline' }}
            title="Could not load applicants"
            message={error.message}
            actionLabel="Try again"
            onAction={refetch}
          />
        ) : applications.length === 0 ? (
          <EmptyState
            icon={{ lib: 'Ionicons', name: 'people-outline' }}
            title="No applications yet"
            message="Workers who apply to this job will appear here."
            actionLabel="Back to jobs"
            onAction={() => router.replace('/employer-tabs/jobs')}
          />
        ) : (
          <Animated.View entering={enter.fadeUp(60)} style={styles.list}>
            {applications.map((application, index) => (
              <ApplicationCard
                key={application.id}
                application={application}
                index={index}
                phone={phones?.[application.workerId]}
                skillLabel={(skillId) => skillById[skillId]?.label ?? skillId}
                skillColor={(skillId) => skillById[skillId]?.color ?? colors.primary}
                onSetStatus={changeStatus}
              />
            ))}
          </Animated.View>
        )}
      </ScrollView>
    </Screen>
  );
}

type CardProps = {
  application: Application;
  index: number;
  phone?: string;
  skillLabel: (id: string) => string;
  skillColor: (id: string) => string;
  onSetStatus: (id: string, status: ApplicationStatus) => void;
};

function ApplicationCard({
  application,
  index,
  phone,
  skillLabel,
  skillColor,
  onSetStatus,
}: CardProps) {
  const worker = application.worker;
  const name = worker?.fullName || 'Worker';
  const openProfile = () => router.push(`/worker/${application.workerId}`);
  const isWithdrawn = application.status === 'withdrawn';

  return (
    <Animated.View entering={enter.listRow(index)} style={[styles.card, shadows.card]}>
      <Pressable
        onPress={openProfile}
        accessibilityRole="button"
        accessibilityLabel={`View ${name}'s profile`}
        style={styles.cardTop}
      >
        <Avatar name={name} color={colors.primary} size="md" online={worker?.isAvailable ?? false} />
        <View style={styles.identity}>
          <Text style={styles.name} numberOfLines={1} accessibilityRole="header">
            {name}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {worker?.yearsExperience ?? 0} yrs experience · {worker?.location || 'Location not set'}
          </Text>
        </View>
        <StatusBadge
          label={APPLICATION_STATUS_LABELS[application.status].toUpperCase()}
          variant={STATUS_VARIANT[application.status]}
        />
      </Pressable>

      {/* Availability + skills */}
      <View style={styles.badgeRow}>
        <StatusBadge
          label={worker?.isAvailable ? 'AVAILABLE' : 'BUSY'}
          variant={worker?.isAvailable ? 'success' : 'muted'}
        />
        {(worker?.skillIds ?? []).map((skillId) => (
          <View key={skillId} style={[styles.chip, { backgroundColor: `${skillColor(skillId)}14` }]}>
            <Text style={[styles.chipText, { color: skillColor(skillId) }]} numberOfLines={1}>
              {skillLabel(skillId)}
            </Text>
          </View>
        ))}
      </View>

      {/* Match snapshot written at apply time */}
      {application.matchScore != null ? (
        <View style={styles.matchBox}>
          <Text style={styles.matchScore}>{application.matchScore}% match</Text>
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
        <Text style={styles.note} numberOfLines={3}>
          “{application.coverNote}”
        </Text>
      ) : null}

      {phone ? (
        <View style={styles.phoneRow}>
          <Ionicons name="call-outline" size={14} color={colors.primary} />
          <Text style={styles.phoneText}>{phone}</Text>
        </View>
      ) : !isWithdrawn ? (
        <Text style={styles.phoneHint}>Apply accepted to see contact details.</Text>
      ) : null}

      {!isWithdrawn ? (
        <View style={styles.actions}>
          <SecondaryButton
            label="SHORTLIST"
            disabled={application.status === 'shortlisted'}
            onPress={() => onSetStatus(application.id, 'shortlisted')}
            style={styles.actionBtn}
          />
          <SecondaryButton
            label="REJECT"
            disabled={application.status === 'rejected'}
            onPress={() => onSetStatus(application.id, 'rejected')}
            style={styles.actionBtn}
          />
          <PrimaryButton
            label="ACCEPT"
            disabled={application.status === 'accepted'}
            onPress={() => onSetStatus(application.id, 'accepted')}
            style={styles.actionBtn}
          />
        </View>
      ) : null}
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
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  identity: { flex: 1, gap: 2 },
  name: { ...typography.h3, fontSize: 17, color: colors.dark },
  meta: { ...typography.caption, color: colors.muted },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  chip: {
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 5,
    borderRadius: radius.sm,
  },
  chipText: { ...typography.caption, fontWeight: '800', fontSize: 12 },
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
  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  phoneText: { ...typography.label, color: colors.primary },
  phoneHint: { ...typography.caption, fontSize: 12, color: colors.muted },
  actions: { flexDirection: 'row', gap: spacing.sm },
  actionBtn: { flex: 1, minHeight: 48, paddingHorizontal: spacing.sm },
});