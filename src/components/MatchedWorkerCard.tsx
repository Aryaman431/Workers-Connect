import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing, typography } from '../theme';
import type { RankedWorker } from '../services/search';
import { EmployerWorkerCard } from './EmployerFlowBits';

type Props = {
  worker: RankedWorker;
  index?: number;
  saved?: boolean;
  onToggleSave?: () => void;
  onView?: () => void;
};

/**
 * `EmployerWorkerCard` wrapper that appends the deterministic match score
 * computed by `useWorkerSearch` (the card itself has no `match` prop).
 */
export function MatchedWorkerCard({ worker, index = 0, saved, onToggleSave, onView }: Props) {
  const top = worker.match.reasons.find((reason) => reason.ok);
  return (
    <View style={styles.wrap}>
      <EmployerWorkerCard
        worker={worker}
        index={index}
        saved={saved}
        onToggleSave={onToggleSave}
        onView={onView ?? (() => undefined)}
      />
      <View style={styles.scoreRow}>
        <View style={styles.scorePill}>
          <Text style={styles.scoreText}>{worker.match.score}% match</Text>
        </View>
        {top ? (
          <Text style={styles.scoreReason} numberOfLines={1}>
            {top.detail}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xs },
  scorePill: {
    backgroundColor: colors.primarySoft,
    borderColor: `${colors.primary}40`,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
  },
  scoreText: { ...typography.caption, fontSize: 12, fontWeight: '800', color: colors.primaryDark },
  scoreReason: { ...typography.caption, fontSize: 12, color: colors.muted, flex: 1 },
});

export default MatchedWorkerCard;
