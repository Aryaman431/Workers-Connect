import React, { useMemo } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Animated from 'react-native-reanimated';

import { AppHeader, Screen } from '../../components';
import { EmptyState, EmployerWorkerCard } from '../../components/EmployerFlowBits';
import { colors, spacing } from '../../theme';
import { enter } from '../../theme/motion';
import { useSavedWorkers } from '../../hooks/useSaved';

/** Keeps the last card clear of the floating tab bar (64 + inset). */
const TAB_BAR_CLEARANCE = 112;

export default function EmployerSavedScreen() {
  const { workers, loading, error, toggle, refetch } = useSavedWorkers();
  const savedIds = useMemo(() => new Set(workers.map((worker) => worker.id)), [workers]);

  const handleToggle = (workerId: string) => {
    toggle(workerId).catch(() => undefined);
  };

  return (
    <Screen bg={colors.bg} edges={['top']}>
      <Animated.View entering={enter.fadeUp()}>
        <AppHeader
          title="Saved workers"
          subtitle={`${workers.length} ${workers.length === 1 ? 'worker' : 'workers'} saved`}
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
            title="Could not load saved workers"
            message={error.message}
            actionLabel="Try again"
            onAction={refetch}
          />
        ) : workers.length === 0 ? (
          <EmptyState
            icon={{ lib: 'Ionicons', name: 'bookmark' }}
            title="No saved workers yet"
            message="Workers you save from search will appear here."
            actionLabel="Browse workers"
            onAction={() => router.push('/employer-tabs/search')}
          />
        ) : (
          <Animated.View entering={enter.fadeUp(80)} style={styles.list}>
            {workers.map((worker, index) => (
              <EmployerWorkerCard
                key={worker.id}
                worker={worker}
                index={index}
                saved={savedIds.has(worker.id)}
                onToggleSave={() => handleToggle(worker.id)}
                onView={() => router.push(`/worker/${worker.id}`)}
              />
            ))}
          </Animated.View>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: TAB_BAR_CLEARANCE },
  list: { gap: spacing.lg },
  stateBox: { paddingVertical: spacing.xxxl, alignItems: 'center' },
});
