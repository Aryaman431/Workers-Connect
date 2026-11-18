/**
 * Phase 0 smoke test — proves the jest-expo harness (preset, transform,
 * setup file) runs end to end. Real tests live alongside the code they cover.
 */
describe('Jest harness', () => {
  test('runs assertions', () => {
    expect(1 + 1).toBe(2);
  });
});
