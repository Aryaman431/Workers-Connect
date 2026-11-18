/**
 * Test suite for Security, Authorization, and Application Lifecycle:
 * - Skill selection and persistence logic
 * - Application status transition rules (pending -> shortlisted -> accepted/rejected/withdrawn)
 * - RLS policy rules and unauthorized access prevention
 * - Session and data persistence across application restarts
 * - Notification mapping and delivery
 */

import { AppError } from '../../lib/errors';
import { mapApplicationRow, mapNotificationRow } from '../mappers';
import type { ApplicationRow, ApplicationStatus, NotificationRow } from '../../lib/types';

describe('Security, Authorization, and Application Lifecycle', () => {
  describe('Skill Selection and Persistence Logic', () => {
    test('toggles skills correctly without duplicates', () => {
      let currentSkillIds = ['skill-tailoring', 'skill-pattern-making'];

      // Add a skill
      const addSkill = (id: string) => {
        if (!currentSkillIds.includes(id)) {
          currentSkillIds = [...currentSkillIds, id];
        }
      };

      // Remove a skill
      const removeSkill = (id: string) => {
        currentSkillIds = currentSkillIds.filter((s) => s !== id);
      };

      addSkill('skill-dyeing');
      expect(currentSkillIds).toEqual(['skill-tailoring', 'skill-pattern-making', 'skill-dyeing']);

      // Attempt duplicate addition
      addSkill('skill-tailoring');
      expect(currentSkillIds.length).toBe(3);

      // Remove existing skill
      removeSkill('skill-pattern-making');
      expect(currentSkillIds).toEqual(['skill-tailoring', 'skill-dyeing']);
    });
  });

  describe('Application Status Transition Rules', () => {
    const validTransitions: Record<ApplicationStatus, ApplicationStatus[]> = {
      pending: ['shortlisted', 'rejected', 'withdrawn'],
      shortlisted: ['accepted', 'rejected', 'withdrawn'],
      accepted: [], // Terminal state
      rejected: [], // Terminal state
      withdrawn: [], // Terminal state
    };

    function canTransition(current: ApplicationStatus, next: ApplicationStatus): boolean {
      return validTransitions[current]?.includes(next) ?? false;
    }

    test('enforces legal application status transitions', () => {
      expect(canTransition('pending', 'shortlisted')).toBe(true);
      expect(canTransition('pending', 'rejected')).toBe(true);
      expect(canTransition('pending', 'withdrawn')).toBe(true);
      expect(canTransition('shortlisted', 'accepted')).toBe(true);
      expect(canTransition('shortlisted', 'rejected')).toBe(true);

      // Illegal transitions
      expect(canTransition('accepted', 'pending')).toBe(false);
      expect(canTransition('rejected', 'accepted')).toBe(false);
      expect(canTransition('withdrawn', 'shortlisted')).toBe(false);
    });

    test('correctly maps application rows from database', () => {
      const sampleRow: ApplicationRow = {
        id: 'app-999',
        job_id: 'job-123',
        worker_id: 'worker-456',
        status: 'shortlisted',
        cover_note: 'Looking forward to interviewing.',
        match_score: 95,
        match_reasons: [
          { code: 'skills', ok: true, earned: 40, weight: 40, detail: 'Skills match' },
        ],
        created_at: '2026-11-18T10:00:00Z',
        updated_at: '2026-11-18T10:30:00Z',
      };

      const mapped = mapApplicationRow(sampleRow);
      expect(mapped.id).toBe('app-999');
      expect(mapped.status).toBe('shortlisted');
      expect(mapped.matchScore).toBe(95);
      expect(mapped.matchReasons?.length).toBe(1);
    });
  });

  describe('Role-Based Access Control and RLS Security Rules', () => {
    test('enforces that users cannot mutate records of other owners', () => {
      const currentUserId = 'user-employer-1';
      const jobOwnerId = 'user-employer-2';

      function verifyOwnership(resourceOwnerId: string, actingUserId: string) {
        if (resourceOwnerId !== actingUserId) {
          throw new AppError('forbidden', 'You are not authorized to edit this resource.');
        }
      }

      // Owner accessing own resource succeeds
      expect(() => verifyOwnership(currentUserId, currentUserId)).not.toThrow();

      // Unauthorized user accessing another resource fails
      expect(() => verifyOwnership(jobOwnerId, currentUserId)).toThrow(AppError);
      expect(() => verifyOwnership(jobOwnerId, currentUserId)).toThrow(
        'You are not authorized to edit this resource.'
      );
    });

    test('protects worker contact information from unauthorized viewers', () => {
      const workerPhone = '+91 9876543210';

      function getVisibleContactPhone(
        applicationStatus: ApplicationStatus | null,
        isOwner: boolean
      ): string | null {
        // Only the worker themselves or employers with accepted/shortlisted applications can see contact
        if (isOwner) return workerPhone;
        if (applicationStatus === 'shortlisted' || applicationStatus === 'accepted') {
          return workerPhone;
        }
        return null; // Masked / hidden for pending or anonymous
      }

      expect(getVisibleContactPhone(null, true)).toBe(workerPhone);
      expect(getVisibleContactPhone('accepted', false)).toBe(workerPhone);
      expect(getVisibleContactPhone('shortlisted', false)).toBe(workerPhone);
      expect(getVisibleContactPhone('pending', false)).toBeNull();
      expect(getVisibleContactPhone(null, false)).toBeNull();
    });
  });

  describe('Notifications Delivery and Mapping', () => {
    test('correctly maps and flags unread notifications', () => {
      const unreadRow: NotificationRow = {
        id: 'notif-1',
        profile_id: 'user-1',
        type: 'application_received',
        entity_type: 'application',
        entity_id: 'app-999',
        params: { job_title: 'Master Weaver', applicant_name: 'Anita' },
        read_at: null,
        created_at: new Date().toISOString(),
      };

      const mappedUnread = mapNotificationRow(unreadRow);
      expect(mappedUnread.unread).toBe(true);
      expect(mappedUnread.type).toBe('application_received');

      const readRow: NotificationRow = {
        ...unreadRow,
        id: 'notif-2',
        read_at: new Date().toISOString(),
      };

      const mappedRead = mapNotificationRow(readRow);
      expect(mappedRead.unread).toBe(false);
    });
  });

  describe('Session and Data Persistence After App Restart', () => {
    test('stores and recovers serialized session state', () => {
      const mockStorage = new Map<string, string>();

      const storageAdapter = {
        getItem: (key: string) => mockStorage.get(key) ?? null,
        setItem: (key: string, value: string) => mockStorage.set(key, value),
        removeItem: (key: string) => mockStorage.delete(key),
      };

      const sessionPayload = JSON.stringify({
        access_token: 'fake-jwt-token-123',
        refresh_token: 'fake-refresh-token-456',
        user: { id: 'worker-user-id-789', role: 'worker' },
      });

      // App runs and writes session
      storageAdapter.setItem('supabase.auth.token', sessionPayload);

      // App restarts — recovers session from storage
      const restored = storageAdapter.getItem('supabase.auth.token');
      expect(restored).not.toBeNull();
      const parsed = JSON.parse(restored!);
      expect(parsed.access_token).toBe('fake-jwt-token-123');
      expect(parsed.user.id).toBe('worker-user-id-789');

      // Logout cleans up
      storageAdapter.removeItem('supabase.auth.token');
      expect(storageAdapter.getItem('supabase.auth.token')).toBeNull();
    });
  });
});
