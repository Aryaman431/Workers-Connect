import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';
import Animated from 'react-native-reanimated';

import { RoleCard, Screen, TextilePattern } from '../components';
import { colors, spacing, typography } from '../theme';
import { enter } from '../theme/motion';
import { useAppState, type Role } from '../state/AppContext';
import { useAuth } from '../state/AuthProvider';
import { setRole as setRoleService } from '../services/profiles.service';
import { toAppError } from '../lib/errors';

export default function RoleScreen() {
  const { setRole } = useAppState();
  const { session, setPendingRole, refreshProfile } = useAuth();
  const [selected, setSelected] = useState<Role | null>(null);
  const [error, setError] = useState<string | null>(null);

  const choose = (role: Role) => {
    if (selected) return;
    setSelected(role);
    setPendingRole(role);
    setRole(role);

    if (session) {
      // Signed in: persist the role on the profile, refresh, then route.
      setRoleService(role)
        .then(() => refreshProfile())
        .then(() => {
          router.replace(role === 'worker' ? '/worker-tabs/home' : '/employer-tabs/search');
        })
        .catch((cause: unknown) => {
          setError(toAppError(cause).message);
          setSelected(null);
        });
      return;
    }

    // No session yet: carry the choice into signup as metadata.
    setTimeout(() => {
      router.replace('/signup');
    }, 300);
  };

  return (
    <Screen bg={colors.bg} edges={['top', 'bottom']}>
      <TextilePattern color={colors.navy} opacity={0.05} count={10} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Animated.View entering={enter.fadeUp()} style={styles.header}>
          <Text style={styles.kicker}>GET STARTED</Text>
          <Text style={styles.title} accessibilityRole="header">
            How will you use Worker Connect?
          </Text>
          <Text style={styles.subtitle}>Choose one. You can explore the other side any time.</Text>
        </Animated.View>

        <Animated.View entering={enter.fadeUp(120)} style={styles.cards}>
          <RoleCard
            role="worker"
            title="WORKER"
            subtitle="Find work using your skills"
            primaryIcon={{ lib: 'Ionicons', name: 'person' }}
            secondaryIcon={{ lib: 'MaterialCommunityIcons', name: 'needle' }}
            selected={selected === 'worker'}
            onPress={() => choose('worker')}
          />

          <RoleCard
            role="employer"
            title="EMPLOYER"
            subtitle="Find workers by skill"
            primaryIcon={{ lib: 'MaterialCommunityIcons', name: 'factory' }}
            secondaryIcon={{ lib: 'MaterialCommunityIcons', name: 'account-group' }}
            selected={selected === 'employer'}
            onPress={() => choose('employer')}
          />
        </Animated.View>

        {error ? (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.xl, paddingBottom: spacing.xxxl },
  header: { gap: spacing.sm, marginTop: spacing.lg },
  kicker: { ...typography.caption, color: colors.accent, fontWeight: '800', letterSpacing: 2 },
  title: { ...typography.h1, color: colors.dark },
  subtitle: { ...typography.body, color: colors.muted },
  cards: { gap: spacing.lg },
  error: { ...typography.label, color: colors.danger, textAlign: 'center' },
});
