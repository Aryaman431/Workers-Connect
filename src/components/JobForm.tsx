import React, { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, radius, spacing, typography } from '../theme';
import { AppError, isAppError, toAppError } from '../lib/errors';
import { jobSchema, parseOrThrow, type JobInput } from '../lib/validation';
import type { EmploymentType, SalaryPeriod } from '../lib/types';
import { EMPLOYMENT_TYPE_LABELS } from '../lib/constants';
import { useSkills } from '../hooks/useSkills';
import { createJob, updateJob } from '../services/jobs.service';
import { FilterChip } from './FilterChip';
import { PrimaryButton } from './PrimaryButton';
import { SectionHeader } from './SectionHeader';
import { SkillCard } from './SkillCard';

/** Editable form values — numbers stay strings until submit (RN inputs). */
export type JobFormValues = {
  title: string;
  description: string;
  location: string;
  salaryMin: string;
  salaryMax: string;
  salaryPeriod: SalaryPeriod;
  employmentType: EmploymentType;
  minExperienceYears: string;
  vacancies: string;
  workingHours: string;
  shiftName: string;
  /** One responsibility per line. */
  responsibilities: string;
  skillIds: string[];
  contactName: string;
  contactTitle: string;
  contactPhone: string;
};

export const EMPTY_JOB_VALUES: JobFormValues = {
  title: '',
  description: '',
  location: '',
  salaryMin: '',
  salaryMax: '',
  salaryPeriod: 'month',
  employmentType: 'full_time',
  minExperienceYears: '0',
  vacancies: '1',
  workingHours: '',
  shiftName: '',
  responsibilities: '',
  skillIds: [],
  contactName: '',
  contactTitle: '',
  contactPhone: '',
};

const PERIODS: SalaryPeriod[] = ['month', 'day'];
const EMPLOYMENT_TYPES: EmploymentType[] = ['full_time', 'part_time', 'contract', 'daily'];

type Props = {
  /** `'new'` creates a job; any other id updates it. */
  jobId: string;
  values: JobFormValues;
  onChange: (next: JobFormValues) => void;
  onSaved: () => void;
  submitting?: boolean;
  onSubmittingChange?: (busy: boolean) => void;
};

function toNumber(raw: string, fallback = 0): number {
  const parsed = Number(raw.trim());
  return Number.isFinite(parsed) ? parsed : fallback;
}

function buildInput(values: JobFormValues): JobInput {
  const responsibilities = values.responsibilities
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  return {
    title: values.title,
    description: values.description,
    location: values.location,
    salaryMin: toNumber(values.salaryMin, 1),
    salaryMax: toNumber(values.salaryMax, 1),
    salaryPeriod: values.salaryPeriod,
    employmentType: values.employmentType,
    minExperienceYears: toNumber(values.minExperienceYears, 0),
    vacancies: toNumber(values.vacancies, 1),
    workingHours: values.workingHours.trim() ? toNumber(values.workingHours) : undefined,
    shiftName: values.shiftName.trim() ? values.shiftName.trim() : undefined,
    responsibilities,
    skillIds: values.skillIds,
    contactName: values.contactName,
    contactPhone: values.contactPhone,
    contactTitle: values.contactTitle.trim() ? values.contactTitle.trim() : undefined,
  };
}

/**
 * Post/edit-a-job form. Validates with the shared `jobSchema`, maps
 * `AppError.fields` onto inline inputs, and calls `createJob`/`updateJob`.
 */
export function JobForm({ jobId, values, onChange, onSaved, submitting = false, onSubmittingChange }: Props) {
  const { skills, loading: skillsLoading } = useSkills();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isSubmitting = busy || submitting;

  const set = <K extends keyof JobFormValues>(key: K, value: JobFormValues[K]) => {
    onChange({ ...values, [key]: value });
    if (errors[key as string]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key as string];
        return next;
      });
    }
  };

  const toggleSkill = (skillId: string) => {
    const next = values.skillIds.includes(skillId)
      ? values.skillIds.filter((id) => id !== skillId)
      : [...values.skillIds, skillId];
    set('skillIds', next);
  };

  const handleSubmit = async () => {
    if (isSubmitting) return;
    setFormError(null);
    setBusy(true);
    onSubmittingChange?.(true);
    try {
      const input = buildInput(values);
      parseOrThrow(jobSchema, input); // throws AppError('validation', {fields})
      if (jobId === 'new') {
        await createJob(input);
      } else {
        const { skillIds, contactName, contactPhone, contactTitle, ...patch } = input;
        await updateJob(
          jobId,
          {
            ...patch,
            workingHours: patch.workingHours,
            shiftName: patch.shiftName,
          },
          skillIds,
          { name: contactName, phone: contactPhone, title: contactTitle }
        );
      }
      setErrors({});
      onSaved();
    } catch (cause) {
      const appError: AppError = isAppError(cause) ? cause : toAppError(cause);
      if (appError.code === 'validation' && appError.fields) {
        setErrors(appError.fields);
        setFormError(appError.fields['_'] ?? null);
      } else {
        setFormError(appError.message);
      }
    } finally {
      setBusy(false);
      onSubmittingChange?.(false);
    }
  };

  const skillError = errors['skillIds'];

  const numericProps = useMemo(
    () => ({
      keyboardType: 'numeric' as const,
      autoCapitalize: 'none' as const,
    }),
    []
  );

  return (
    <View style={styles.wrap}>
      {formError ? (
        <View style={styles.formErrorBox}>
          <Text style={styles.formErrorText}>{formError}</Text>
        </View>
      ) : null}

      {/* Title */}
      <Field label="Job title" error={errors['title']}>
        <TextInput
          value={values.title}
          onChangeText={(text) => set('title', text)}
          placeholder="e.g. Sewing machine operator"
          placeholderTextColor={colors.muted}
          style={styles.input}
          accessibilityLabel="Job title"
        />
      </Field>

      {/* Description */}
      <Field label="Description" error={errors['description']}>
        <TextInput
          value={values.description}
          onChangeText={(text) => set('description', text)}
          placeholder="Describe the work, shift timings and who you are looking for."
          placeholderTextColor={colors.muted}
          style={[styles.input, styles.multiline]}
          multiline
          textAlignVertical="top"
          accessibilityLabel="Description"
        />
      </Field>

      {/* Location */}
      <Field label="Location" error={errors['location']}>
        <TextInput
          value={values.location}
          onChangeText={(text) => set('location', text)}
          placeholder="e.g. Deoghar, Jharkhand"
          placeholderTextColor={colors.muted}
          style={styles.input}
          accessibilityLabel="Location"
        />
      </Field>

      {/* Salary */}
      <View style={styles.row}>
        <View style={styles.rowFlex}>
          <Field label="Salary min (₹)" error={errors['salaryMin']}>
            <TextInput
              value={values.salaryMin}
              onChangeText={(text) => set('salaryMin', text)}
              placeholder="9000"
              placeholderTextColor={colors.muted}
              style={styles.input}
              {...numericProps}
              accessibilityLabel="Minimum salary"
            />
          </Field>
        </View>
        <View style={styles.rowFlex}>
          <Field label="Salary max (₹)" error={errors['salaryMax']}>
            <TextInput
              value={values.salaryMax}
              onChangeText={(text) => set('salaryMax', text)}
              placeholder="15000"
              placeholderTextColor={colors.muted}
              style={styles.input}
              {...numericProps}
              accessibilityLabel="Maximum salary"
            />
          </Field>
        </View>
      </View>

      <Field label="Salary period" error={errors['salaryPeriod']}>
        <View style={styles.chipRow}>
          {PERIODS.map((period) => (
            <FilterChip
              key={period}
              label={period === 'month' ? 'Per month' : 'Per day'}
              active={values.salaryPeriod === period}
              onPress={() => set('salaryPeriod', period)}
            />
          ))}
        </View>
      </Field>

      {/* Employment type */}
      <Field label="Employment type" error={errors['employmentType']}>
        <View style={styles.chipRow}>
          {EMPLOYMENT_TYPES.map((type) => (
            <FilterChip
              key={type}
              label={EMPLOYMENT_TYPE_LABELS[type]}
              active={values.employmentType === type}
              onPress={() => set('employmentType', type)}
            />
          ))}
        </View>
      </Field>

      {/* Experience + vacancies */}
      <View style={styles.row}>
        <View style={styles.rowFlex}>
          <Field label="Min experience (yrs)" error={errors['minExperienceYears']}>
            <TextInput
              value={values.minExperienceYears}
              onChangeText={(text) => set('minExperienceYears', text)}
              placeholder="0"
              placeholderTextColor={colors.muted}
              style={styles.input}
              {...numericProps}
              accessibilityLabel="Minimum experience in years"
            />
          </Field>
        </View>
        <View style={styles.rowFlex}>
          <Field label="Vacancies" error={errors['vacancies']}>
            <TextInput
              value={values.vacancies}
              onChangeText={(text) => set('vacancies', text)}
              placeholder="1"
              placeholderTextColor={colors.muted}
              style={styles.input}
              {...numericProps}
              accessibilityLabel="Number of vacancies"
            />
          </Field>
        </View>
      </View>

      {/* Working hours + shift */}
      <View style={styles.row}>
        <View style={styles.rowFlex}>
          <Field label="Working hours / day" error={errors['workingHours']}>
            <TextInput
              value={values.workingHours}
              onChangeText={(text) => set('workingHours', text)}
              placeholder="8"
              placeholderTextColor={colors.muted}
              style={styles.input}
              {...numericProps}
              accessibilityLabel="Working hours per day"
            />
          </Field>
        </View>
        <View style={styles.rowFlex}>
          <Field label="Shift name" error={errors['shiftName']}>
            <TextInput
              value={values.shiftName}
              onChangeText={(text) => set('shiftName', text)}
              placeholder="Morning"
              placeholderTextColor={colors.muted}
              style={styles.input}
              accessibilityLabel="Shift name"
            />
          </Field>
        </View>
      </View>

      {/* Responsibilities */}
      <Field label="Responsibilities (one per line)" error={errors['responsibilities']}>
        <TextInput
          value={values.responsibilities}
          onChangeText={(text) => set('responsibilities', text)}
          placeholder={'Operate sewing machine\nCheck finished pieces'}
          placeholderTextColor={colors.muted}
          style={[styles.input, styles.multiline]}
          multiline
          textAlignVertical="top"
          accessibilityLabel="Responsibilities, one per line"
        />
      </Field>

      {/* Skills */}
      <View style={styles.block}>
        <SectionHeader title="Required skills" />
        {skillError ? <Text style={styles.errorText}>{skillError}</Text> : null}
        {skillsLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginVertical: spacing.md }} />
        ) : (
          <View style={styles.skillGrid}>
            {skills.map((skill) => (
              <View key={skill.id} style={styles.skillGridItem}>
                <SkillCard
                  skill={skill}
                  selected={values.skillIds.includes(skill.id)}
                  onPress={() => toggleSkill(skill.id)}
                />
              </View>
            ))}
          </View>
        )}
      </View>

      {/* Contact */}
      <Field label="Contact name" error={errors['contactName']}>
        <TextInput
          value={values.contactName}
          onChangeText={(text) => set('contactName', text)}
          placeholder="Who workers should ask for"
          placeholderTextColor={colors.muted}
          style={styles.input}
          accessibilityLabel="Contact name"
        />
      </Field>
      <Field label="Contact title (optional)" error={errors['contactTitle']}>
        <TextInput
          value={values.contactTitle}
          onChangeText={(text) => set('contactTitle', text)}
          placeholder="Hiring manager"
          placeholderTextColor={colors.muted}
          style={styles.input}
          accessibilityLabel="Contact title"
        />
      </Field>
      <Field label="Contact phone" error={errors['contactPhone']}>
        <TextInput
          value={values.contactPhone}
          onChangeText={(text) => set('contactPhone', text)}
          placeholder="+91 98765 43210"
          placeholderTextColor={colors.muted}
          style={styles.input}
          keyboardType="phone-pad"
          accessibilityLabel="Contact phone"
        />
      </Field>

      <PrimaryButton
        label={jobId === 'new' ? 'POST JOB' : 'SAVE CHANGES'}
        onPress={() => {
          void handleSubmit();
        }}
        disabled={isSubmitting}
        style={styles.submit}
      />
      {isSubmitting ? (
        <View style={styles.busyRow}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : null}
    </View>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <View style={styles.block}>
      <Text style={styles.label}>{label}</Text>
      {children}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.lg },
  block: { gap: spacing.sm },
  label: { ...typography.label, color: colors.dark },
  input: {
    ...typography.body,
    color: colors.dark,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    minHeight: 52,
  },
  multiline: { minHeight: 120 },
  row: { flexDirection: 'row', gap: spacing.md },
  rowFlex: { flex: 1 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  skillGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.md,
  },
  skillGridItem: { width: '48%' },
  errorText: { ...typography.caption, color: colors.danger },
  formErrorBox: {
    backgroundColor: `${colors.danger}14`,
    borderColor: `${colors.danger}59`,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  formErrorText: { ...typography.caption, color: colors.danger },
  submit: { width: '100%', marginTop: spacing.sm },
  busyRow: { alignItems: 'center' },
});

export default JobForm;
