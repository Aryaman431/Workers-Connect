/**
 * Global Jest setup — runs after the test framework is installed, once per
 * test file. Wired up in package.json under
 * `jest.setupFilesAfterEnv` -> `<rootDir>/jest.setup.ts`.
 *
 * Kept intentionally minimal for Phase 0. Later testing phases can extend it
 * (for example with a mock of `src/lib/supabase.ts` once that file exists).
 *
 * Note: jest.mock() calls below are hoisted above imports by babel-jest, so
 * the worklets mock is registered before react-native-reanimated loads.
 */
import { setUpTests } from 'react-native-reanimated';

/**
 * react-native-worklets is a native library, so Jest needs either this mock
 * or the web-implementation resolver. Per the worklets testing guide
 * (https://docs.swmansion.com/react-native-worklets/docs/guides/testing)
 * the complete mock implementation is the recommended option (for
 * TypeScript sources it lives at `src/mock`).
 *
 * Note: jest-expo does NOT mock worklets/reanimated for us — verified against
 * jest-expo@57's `src/preset/setup.js`, which contains no such handling.
 */
jest.mock('react-native-worklets', () => jest.requireActual('react-native-worklets/src/mock'));

/**
 * react-native-reanimated: registers Jest matchers such as
 * `toHaveAnimatedStyle()`. Its testing guide
 * (https://docs.swmansion.com/react-native-reanimated/docs/guides/testing/)
 * also asks for `resolver: 'react-native-reanimated/jest/resolver'`, but that
 * file is NOT shipped in react-native-reanimated 4.5.1 (it only exists in
 * later 4.x releases), so we skip the resolver override and rely on the
 * worklets mock above instead.
 *
 * `setUpTests()` only extends `expect()` with animated-style matchers — it
 * does NOT enable fake timers globally (verified in its source).
 */
setUpTests();

/**
 * Intentionally NOT set up yet (extend here when tests need them):
 * - `src/lib/supabase.ts` doesn't exist yet (created in a later phase), so
 *   there is nothing to mock.
 * - `expo-router` / `react-native-safe-area-context`: add mocks only when a
 *   test renders navigation or reads safe-area insets.
 * - React Native Testing Library v14 auto-registers its cleanup after each
 *   test — no explicit `cleanup` call is required in this file.
 */
