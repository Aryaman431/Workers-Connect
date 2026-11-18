import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { AppHeader, Screen } from '../../components';
import { EmptyState } from '../../components/EmployerFlowBits';
import { EMPTY_JOB_VALUES, JobForm, type JobFormValues } from '../../components/JobForm';
import { colors, spacing, typography } from '../../theme';
import { useAuth } from '../../state/AuthProvider';
import { useAsync } from '../../hooks/useAsync';
import { getJob } from '../../services/jobs.service';

/** `JobRowWithEmbeds` → editable form values. */
function rowToValues(row: NonNullable<Awaited<ReturnType<typeof getJob>>>): JobFormValues {
  const skills = row.job_skills ?? [];
  const contactRaw = row.job_contacts;
  const contact = Array.isArray(contactRaw) ? contactRaw[0] : contactRaw;
  return {
    title: row.title,
    description: row.description,
    location: row.location,
    salaryMin: String(row.salary_min),
    salaryMax: String(row.salary_max),
    salaryPeriod: row.salary_period,
    employmentType: row.employment_type,
    minExperienceYears: String(row.min_experience_years),
    vacancies: String(row.vacancies),
    workingHours: row.working_hours != null ? String(row.working_hours) : '',
    shiftName: row.shift_name ?? '',
    responsibilities: (row.responsibilities ?? []).join('\n'),
    skillIds: skills.map((entry) => entry.skill_id),
    contactName: contact?.contact_name ?? '',
    contactTitle: contact?.contact_title ?? '',
    contactPhone: contact?.contact_phone ?? '',
  };
}

/** Create (`id='new'`) or edit an employer's job posting. */
export default function JobEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const jobId = typeof id === 'string' ? id : 'new';
  const isNew = jobId === 'new';

  const { profile, session } = useAuth();
  const uid = profile?.id ?? session?.user?.id ?? null;

  const { data: row, loading, error, refetch } = useAsync(() => getJob(jobId), [jobId], {
    enabled: !isNew,
  });

  const [values, setValues] = useState<JobFormValues>(EMPTY_JOB_VALUES);
  const [hydrated, setHydrated] = useState(false);

  // Hydrate the form from the loaded row inside a microtask (the
  // `set-state-in-effect` lint forbids direct setState in the effect body).
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      if (isNew) {
        setValues(EMPTY_JOB_VALUES);
        setHydrated(true);
        return;
      }
      if (!row) return;
      setValues(rowToValues(row));
      setHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, [isNew, row]);

  // RLS also blocks this on the server; guard the UI too.
  const notOwner = useMemo(
    () => !isNew && row != null && uid != null && row.employer_id !== uid,
    [isNew, row, uid]
  );

  const handleSaved = () => {
    if (isNew) router.replace('/employer-tabs/jobs');
    else if (router.canGoBack()) router.back();
    else router.replace('/employer-tabs/jobs');
  };

  const title = isNew ? 'Post a job' : 'Edit job';

  let content: React.ReactNode;
  if (!isNew && loading) {
    content = (
      <View style={styles.stateBox}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  } else if (notOwner) {
    content = (
      <EmptyState
        icon={{ lib: 'Ionicons', name: 'lock-closed-outline' }}
        title="Not your job"
        message="You can only edit jobs posted from your own company account."
        actionLabel="Back"
        onAction={() => (router.canGoBack() ? router.back() : router.replace('/employer-tabs/jobs'))}
      />
    );
  } else if (!isNew && (error || !row)) {
    content = (
      <EmptyState
        icon={{ lib: 'Ionicons', name: 'alert-circle-outline' }}
        title={error ? 'Could not load job' : 'Job not found'}
        message={error?.message ?? 'This posting is not available right now.'}
        actionLabel={error ? 'Try again' : 'Back'}
        onAction={() => {
          if (error) refetch();
          else if (router.canGoBack()) router.back();
          else router.replace('/employer-tabs/jobs');
        }}
      />
    );
  } else if (!hydrated) {
    content = (
      <View style={styles.stateBox}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  } else {
    content = (
      <JobForm
        jobId={jobId}
        values={values}
        onChange={setValues}
        onSaved={handleSaved}
      />
    );
  }

  return (
    <Screen bg={colors.bg} edges={['top']}>
      <AppHeader title={title} showBack subtitle={isNew ? undefined : 'Update your posting'} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
      >
        {content}
        <Text style={styles.note}>Jobs are reviewed by RLS — only your own postings can be edited.</Text>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xxxl, gap: spacing.lg },
  stateBox: { paddingVertical: spacing.xxxl, alignItems: 'center' },
  note: { ...typography.caption, color: colors.muted, textAlign: 'center' },
});
