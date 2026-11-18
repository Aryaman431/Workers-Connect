import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { colors, radius, spacing, typography } from '../theme';
import type { MatchOutcome } from '../services/matching';

type Props = {
  match: MatchOutcome | null;
};

const CODE_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  skills: 'sparkles-outline',
  experience: 'hourglass-outline',
  location: 'location-outline',
  availability: 'calendar-outline',
};

const CODE_LABELS: Record<string, string> = {
  skills: 'Skills',
  experience: 'Experience',
  location: 'Location',
  availability: 'Availability',
};

/**
 * Match score badge + the four fixed reasons (skills / experience /
 * location / availability) produced by the matching engine.
 */
export function MatchReasons({ match }: Props) {
  if (!match) return null;

  const percent = Math.round(match.score);

  return (
    <View style={styles.wrap} accessibilityLabel={`Match score ${percent} percent`}>
      <View style={styles.badgeRow}>
        <View style={[styles.scoreBadge, percent >= 60 ? styles.scoreHigh : styles.scoreLow]}>
          <Text style={[styles.scoreValue, percent >= 60 ? styles.scoreValueHigh : styles.scoreValueLow]}>
            {percent}%
          </Text>
        </View>
        <View style={styles.badgeTextCol}>
          <Text style={styles.badgeTitle} accessibilityRole="header">
            YOUR MATCH
          </Text>
          <Text style={styles.badgeSub}>How well this job fits you</Text>
        </View>
      </View>

      <View style={styles.reasons}>
        {match.reasons.map((reason) => (
          <View key={reason.code} style={styles.reasonRow}>
            <View style={[styles.reasonIcon, reason.ok ? styles.reasonIconOk : styles.reasonIconMuted]}>
              <Ionicons
                name={reason.ok ? CODE_ICONS[reason.code] : 'ellipse-outline'}
                size={14}
                color={reason.ok ? colors.primary : colors.muted}
              />
            </View>
            <View style={styles.reasonBody}>
              <View style={styles.reasonHead}>
                <Text style={styles.reasonLabel}>{CODE_LABELS[reason.code] ?? reason.code}</Text>
                <Text style={[styles.reasonPoints, reason.ok ? styles.pointsOk : styles.pointsMuted]}>
                  {reason.earned}/{reason.weight}
                </Text>
              </View>
              <Text style={styles.reasonDetail} numberOfLines={2}>
                {reason.detail}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  scoreBadge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
  },
  scoreHigh: { backgroundColor: colors.successSoft, borderColor: colors.success },
  scoreLow: { backgroundColor: colors.chipBg, borderColor: colors.warning },
  scoreValue: { ...typography.stat },
  scoreValueHigh: { color: colors.success },
  scoreValueLow: { color: colors.warningInk },
  badgeTextCol: { flex: 1, gap: 2 },
  badgeTitle: { ...typography.kicker, color: colors.muted },
  badgeSub: { ...typography.caption, color: colors.muted },

  reasons: { gap: spacing.sm },
  reasonRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  reasonIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  reasonIconOk: { backgroundColor: `${colors.primary}14` },
  reasonIconMuted: { backgroundColor: colors.chipBg },
  reasonBody: { flex: 1, gap: 2 },
  reasonHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  reasonLabel: { ...typography.label, color: colors.dark },
  reasonPoints: { ...typography.caption, fontWeight: '800' },
  pointsOk: { color: colors.primary },
  pointsMuted: { color: colors.muted },
  reasonDetail: { ...typography.caption, color: colors.muted },
});

export default MatchReasons;
