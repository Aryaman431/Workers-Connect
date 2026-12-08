import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Animated from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';

import { AppHeader, Screen, SecondaryButton } from '../components';
import { EmptyState } from '../components/EmployerFlowBits';
import { timeAgo } from '../lib/format';
import type { NotificationItem, NotificationType } from '../lib/types';
import { colors, radius, shadows, spacing, typography } from '../theme';
import { enter } from '../theme/motion';
import { useNotifications } from '../hooks/useNotifications';

const TYPE_ICONS: Record<NotificationType, keyof typeof Ionicons.glyphMap> = {
  application_received: 'document-text-outline',
  application_status: 'checkmark-circle-outline',
  job_closed: 'close-circle-outline',
  job_updated: 'briefcase-outline',
};

const TYPE_COLORS: Record<NotificationType, string> = {
  application_received: colors.primary,
  application_status: colors.success,
  job_closed: colors.danger,
  job_updated: colors.accent,
};

function notificationText(item: NotificationItem): { title: string; body: string } {
  const p = item.params ?? {};
  switch (item.type) {
    case 'application_received':
      return {
        title: 'New application received',
        body: `${(p['applicant_name'] as string) || 'A worker'} applied for "${(p['job_title'] as string) || 'your job'}".`,
      };
    case 'application_status':
      return {
        title: 'Application status update',
        body: `Your application for "${(p['job_title'] as string) || 'the job'}" was updated to ${(p['new_status'] as string) || 'updated'}.`,
      };
    case 'job_closed':
      return {
        title: 'Job position closed',
        body: `The position "${(p['job_title'] as string) || 'Textile Job'}" has been closed.`,
      };
    case 'job_updated':
      return {
        title: 'Job updated',
        body: `The position "${(p['job_title'] as string) || 'Textile Job'}" has been updated.`,
      };
    default:
      return {
        title: 'Notification',
        body: 'You have a new update.',
      };
  }
}

export default function NotificationsScreen() {
  const { notifications, loading, error, refetch, markRead, markAllRead } = useNotifications();

  const unreadCount = notifications.filter((n) => n.unread).length;

  const handleTap = (item: NotificationItem) => {
    if (item.unread) {
      void markRead(item.id);
    }

    if (item.type === 'application_received') {
      router.push('/employer-tabs/jobs');
      return;
    }

    if (item.entityType === 'application' && item.entityId) {
      router.push('/applications');
    } else if (item.entityType === 'job' && item.entityId) {
      router.push(`/job/${item.entityId}`);
    }
  };

  return (
    <Screen bg={colors.bg} edges={['top']}>
      <AppHeader
        title="Notifications"
        showBack
        subtitle={unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
      />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {unreadCount > 0 ? (
          <View style={styles.topActions}>
            <SecondaryButton
              label="MARK ALL AS READ"
              onPress={() => {
                void markAllRead();
              }}
              style={styles.markAllBtn}
            />
          </View>
        ) : null}

        {loading && notifications.length === 0 ? (
          <View style={styles.stateBox}>
            <ActivityIndicator color={colors.primary} size="large" />
          </View>
        ) : error && notifications.length === 0 ? (
          <EmptyState
            icon={{ lib: 'Ionicons', name: 'cloud-offline-outline' }}
            title="Could not load notifications"
            message={error.message}
            actionLabel="Try again"
            onAction={refetch}
          />
        ) : notifications.length === 0 ? (
          <EmptyState
            icon={{ lib: 'Ionicons', name: 'notifications-outline' }}
            title="No notifications"
            message="Status updates, new applications, and alerts will appear here."
            actionLabel="Back"
            onAction={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          />
        ) : (
          <Animated.View entering={enter.fadeUp(60)} style={styles.list}>
            {notifications.map((item, index) => (
              <NotificationRowItem
                key={item.id}
                item={item}
                index={index}
                onPress={() => handleTap(item)}
              />
            ))}
          </Animated.View>
        )}
      </ScrollView>
    </Screen>
  );
}

function NotificationRowItem({
  item,
  index,
  onPress,
}: {
  item: NotificationItem;
  index: number;
  onPress: () => void;
}) {
  const { title, body } = notificationText(item);
  const icon = TYPE_ICONS[item.type] ?? 'notifications-outline';
  const color = TYPE_COLORS[item.type] ?? colors.navy;

  return (
    <Animated.View entering={enter.listRow(index)}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${item.unread ? 'Unread, ' : ''}${title}: ${body}`}
        style={({ pressed }) => [
          styles.row,
          shadows.card,
          item.unread && styles.rowUnread,
          pressed && { opacity: 0.8 },
        ]}
      >
        <View style={[styles.iconWrap, { backgroundColor: `${color}18` }]}>
          <Ionicons name={icon} size={22} color={color} />
        </View>

        <View style={styles.body}>
          <View style={styles.titleRow}>
            <Text style={[styles.title, item.unread && styles.titleUnread]} numberOfLines={1}>
              {title}
            </Text>
            {item.unread ? <View style={styles.unreadDot} /> : null}
          </View>
          <Text style={styles.content} numberOfLines={3}>
            {body}
          </Text>
          <Text style={styles.time}>{timeAgo(item.createdAt)}</Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xxxl },
  topActions: { marginBottom: spacing.md, alignItems: 'flex-end' },
  markAllBtn: { minHeight: 40, paddingHorizontal: spacing.md },
  stateBox: { paddingVertical: spacing.xxxl, alignItems: 'center' },
  list: { gap: spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  rowUnread: {
    backgroundColor: `${colors.primary}08`,
    borderColor: `${colors.primary}40`,
  },
  iconWrap: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  body: { flex: 1, gap: 4 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { ...typography.bodyBold, color: colors.dark, flex: 1 },
  titleUnread: { color: colors.ink, fontWeight: '800' },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
    marginLeft: spacing.xs,
  },
  content: { ...typography.body, fontSize: 13, color: colors.dark },
  time: { ...typography.caption, fontSize: 11, color: colors.muted, marginTop: 2 },
});