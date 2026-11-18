/**
 * Pure matching-engine tests — the weights table in matching.ts IS the
 * algorithm, so these tests pin down scoring, reason shape/order, hard
 * filters, and ranking determinism.
 */

import {
  EMPTY_WORKER,
  MATCH_WEIGHTS,
  matchJobForWorker,
  matchWorkerForJob,
  rankJobs,
  rankWorkers,
  type JobForMatch,
  type WorkerForMatch,
} from '../matching';

function makeJob(overrides: Partial<JobForMatch> & { id: string }): JobForMatch {
  return {
    location: 'Deoghar',
    minExperienceYears: 2,
    skillIds: [],
    salaryMax: 20000,
    salaryMin: 10000,
    employmentType: 'full_time',
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'open',
    title: 'Machine Operator',
    description: 'Operate and monitor the packing line machines.',
    ...overrides,
  };
}

function makeWorker(overrides: Partial<WorkerForMatch> & { profileId: string }): WorkerForMatch {
  return {
    location: 'Deoghar',
    yearsExperience: 3,
    skillIds: [],
    isAvailable: true,
    availabilityWindow: 'week',
    ...overrides,
  };
}

describe('matchJobForWorker — scoring', () => {
  test('a perfect match earns 100 with all four reasons ok', () => {
    const job = makeJob({ id: 'j1', skillIds: ['a', 'b'], location: 'Deoghar, Jharkhand' });
    const worker = makeWorker({ profileId: 'p1', location: 'Deoghar, Jharkhand', skillIds: ['a', 'b'] });

    const match = matchJobForWorker(job, worker);

    expect(match.score).toBe(100);
    expect(match.reasons.map((reason) => reason.code)).toEqual([
      'skills',
      'experience',
      'location',
      'availability',
    ]);
    expect(match.reasons.every((reason) => reason.ok)).toBe(true);
    expect(match.matchedSkillIds).toEqual(['a', 'b']);
    expect(match.requiredSkillIds).toEqual(['a', 'b']);
  });

  test('skills earn round(40 × matched / required)', () => {
    const job = makeJob({ id: 'j1', skillIds: ['a', 'b', 'c', 'd'] });
    const worker = makeWorker({ profileId: 'p1', skillIds: ['a', 'b'] });

    const match = matchJobForWorker(job, worker);

    expect(match.reasons[0].earned).toBe(20);
    expect(match.reasons[0].detail).toBe('2 of 4 skills matched');
    expect(match.matchedSkillIds).toEqual(['a', 'b']);
  });

  test('skills round to the nearest integer', () => {
    const job = makeJob({ id: 'j1', skillIds: ['a', 'b', 'c'] });
    const worker = makeWorker({ profileId: 'p1', skillIds: ['a'] });

    expect(matchJobForWorker(job, worker).reasons[0].earned).toBe(13); // round(40/3)
  });

  test('a job with no required skills awards the full 40', () => {
    const match = matchJobForWorker(makeJob({ id: 'j1' }), makeWorker({ profileId: 'p1' }));

    expect(match.reasons[0]).toMatchObject({
      earned: MATCH_WEIGHTS.skills,
      ok: true,
      detail: 'No skills required',
    });
  });

  test('experience passes when equal to the minimum', () => {
    const job = makeJob({ id: 'j1', minExperienceYears: 3 });
    const worker = makeWorker({ profileId: 'p1', yearsExperience: 3 });

    const match = matchJobForWorker(job, worker);

    expect(match.reasons[1]).toMatchObject({ earned: 25, ok: true });
    expect(match.reasons[1].detail).toBe('3 yrs meets 3+ required');
  });

  test('experience fails below the minimum', () => {
    const job = makeJob({ id: 'j1', minExperienceYears: 5 });
    const worker = makeWorker({ profileId: 'p1', yearsExperience: 2 });

    const match = matchJobForWorker(job, worker);

    expect(match.reasons[1]).toMatchObject({ earned: 0, ok: false });
    expect(match.reasons[1].detail).toBe('2 yrs does not meet 5+ required');
  });

  test('location: exact (case/whitespace-insensitive) → 20, same first segment → 10, else 0', () => {
    const job = makeJob({ id: 'j1', location: 'Deoghar, Jharkhand' });

    const exact = matchJobForWorker(job, makeWorker({ profileId: 'p1', location: ' deoghar, JHARKHAND ' }));
    expect(exact.reasons[2]).toMatchObject({ earned: 20, ok: true });
    expect(exact.reasons[2].detail).toBe('Same city (Deoghar)');

    const district = matchJobForWorker(job, makeWorker({ profileId: 'p2', location: 'Deoghar' }));
    expect(district.reasons[2]).toMatchObject({ earned: 10, ok: true });
    expect(district.reasons[2].detail).toBe('Same district (Deoghar)');

    const elsewhere = matchJobForWorker(job, makeWorker({ profileId: 'p3', location: 'Pune, Maharashtra' }));
    expect(elsewhere.reasons[2]).toMatchObject({ earned: 0, ok: false });
    expect(elsewhere.reasons[2].detail).toContain('Different area');
  });

  test('location: an empty job location earns 0', () => {
    const match = matchJobForWorker(
      makeJob({ id: 'j1', location: '' }),
      makeWorker({ profileId: 'p1', location: 'Deoghar' })
    );
    expect(match.reasons[2]).toMatchObject({ earned: 0, ok: false });
  });

  test('availability earns 15 only when available', () => {
    const job = makeJob({ id: 'j1' });
    const available = matchJobForWorker(job, makeWorker({ profileId: 'p1', isAvailable: true }));
    const busy = matchJobForWorker(job, makeWorker({ profileId: 'p2', isAvailable: false }));

    expect(available.reasons[3]).toMatchObject({ earned: 15, ok: true, detail: 'Available now' });
    expect(busy.reasons[3]).toMatchObject({ earned: 0, ok: false, detail: 'Not available' });
  });

  test('reasons always hold all four entries in fixed order with ok = earned > 0', () => {
    const job = makeJob({ id: 'j1', skillIds: ['a'], minExperienceYears: 50 });
    const worker = makeWorker({ profileId: 'p1', location: 'Pune', isAvailable: false });

    const match = matchJobForWorker(job, worker);

    expect(match.reasons).toHaveLength(4);
    expect(match.reasons.map((reason) => reason.code)).toEqual([
      'skills',
      'experience',
      'location',
      'availability',
    ]);
    for (const reason of match.reasons) {
      expect(reason.ok).toBe(reason.earned > 0);
      expect(reason.detail.length).toBeGreaterThan(0);
    }
    expect(match.score).toBe(match.reasons.reduce((sum, reason) => sum + reason.earned, 0));
  });

  test('matchWorkerForJob is the same engine with flipped arguments', () => {
    const job = makeJob({ id: 'j1', skillIds: ['a'] });
    const worker = makeWorker({ profileId: 'p1', skillIds: ['a'] });

    expect(matchWorkerForJob(worker, job)).toEqual(matchJobForWorker(job, worker));
  });
});

describe('rankJobs — hard filters (before scoring)', () => {
  test('location filter is a case-insensitive substring match', () => {
    const jobs = [
      makeJob({ id: 'deoghar', location: 'Deoghar, Jharkhand' }),
      makeJob({ id: 'pune', location: 'Pune, Maharashtra' }),
    ];

    const ranked = rankJobs(jobs, makeWorker({ profileId: 'p1' }), { location: 'deoghar' });

    expect(ranked.map((entry) => entry.id)).toEqual(['deoghar']);
  });

  test('skillIds filter is AND — every listed skill must be required', () => {
    const jobs = [
      makeJob({ id: 'both', skillIds: ['a', 'b'] }),
      makeJob({ id: 'one', skillIds: ['a'] }),
      makeJob({ id: 'three', skillIds: ['a', 'b', 'c'] }),
    ];

    const ranked = rankJobs(jobs, makeWorker({ profileId: 'p1' }), { skillIds: ['a', 'b'] });

    expect(ranked.map((entry) => entry.id)).toEqual(['both', 'three']);
  });

  test('minSalary keeps jobs whose salaryMax >= the filter', () => {
    const jobs = [
      makeJob({ id: 'at', salaryMax: 15000 }),
      makeJob({ id: 'below', salaryMax: 14999 }),
      makeJob({ id: 'above', salaryMax: 18000 }),
    ];

    const ranked = rankJobs(jobs, makeWorker({ profileId: 'p1' }), { minSalary: 15000 });

    expect(ranked.map((entry) => entry.id)).toEqual(['at', 'above']);
  });

  test('employmentType matches the raw enum exactly', () => {
    const jobs = [
      makeJob({ id: 'full', employmentType: 'full_time' }),
      makeJob({ id: 'part', employmentType: 'part_time' }),
    ];

    const ranked = rankJobs(jobs, makeWorker({ profileId: 'p1' }), { employmentType: 'full_time' });

    expect(ranked.map((entry) => entry.id)).toEqual(['full']);
  });

  test('query searches title, description and location case-insensitively', () => {
    const jobs = [
      makeJob({ id: 'title', title: 'Machine Operator', description: 'Something else entirely.' }),
      makeJob({ id: 'desc', title: 'Helper', description: 'Watch the packing line closely.' }),
      makeJob({ id: 'loc', title: 'Helper', description: 'Something else.', location: 'Pune' }),
      makeJob({ id: 'miss', title: 'Helper', description: 'Something else entirely.', location: 'Delhi' }),
    ];

    expect(rankJobs(jobs, makeWorker({ profileId: 'p1' }), { query: 'MACHINE' }).map((e) => e.id)).toEqual(['title']);
    expect(rankJobs(jobs, makeWorker({ profileId: 'p1' }), { query: 'packing' }).map((e) => e.id)).toEqual(['desc']);
    expect(rankJobs(jobs, makeWorker({ profileId: 'p1' }), { query: 'pune' }).map((e) => e.id)).toEqual(['loc']);
  });

  test('excludeJobIds drops those jobs unless excludeApplied is false', () => {
    const jobs = [makeJob({ id: 'seen' }), makeJob({ id: 'fresh' })];
    const worker = makeWorker({ profileId: 'p1' });

    const excluded = rankJobs(jobs, worker, { excludeJobIds: ['seen'] });
    expect(excluded.map((entry) => entry.id)).toEqual(['fresh']);

    const notExcluded = rankJobs(jobs, worker, { excludeJobIds: ['seen'], excludeApplied: false });
    expect(notExcluded.map((entry) => entry.id)).toEqual(['seen', 'fresh']);
  });

  test('hard filters never alter the match reasons of kept jobs', () => {
    const job = makeJob({ id: 'j1', skillIds: ['a'], minExperienceYears: 1 });
    const worker = makeWorker({ profileId: 'p1', skillIds: ['a'] });

    const unfiltered = rankJobs([job], worker)[0];
    const filtered = rankJobs([job], worker, { location: 'deoghar', query: 'machine', minSalary: 12000 })[0];

    expect(filtered.match.reasons).toEqual(unfiltered.match.reasons);
    expect(filtered.match.score).toBe(unfiltered.match.score);
  });
});

describe('rankJobs — minScore and ordering', () => {
  test('minScore drops jobs below the threshold after scoring', () => {
    const perfect = makeJob({ id: 'perfect', skillIds: ['a'] });
    const poor = makeJob({ id: 'poor', skillIds: ['a', 'b', 'c'], location: 'Pune', minExperienceYears: 50 });
    const worker = makeWorker({ profileId: 'p1', skillIds: ['a'], isAvailable: false, location: 'Delhi' });

    const ranked = rankJobs([poor, perfect], worker, { minScore: 50 });

    expect(ranked.map((entry) => entry.id)).toEqual(['perfect']);
  });

  test('sorts by score desc, then createdAt desc', () => {
    const older = makeJob({ id: 'older', createdAt: '2026-01-01T00:00:00.000Z' }); // perfect = 100
    const newer = makeJob({ id: 'newer', createdAt: '2026-02-01T00:00:00.000Z' }); // perfect = 100
    const mid = makeJob({
      id: 'mid',
      createdAt: '2026-03-01T00:00:00.000Z',
      minExperienceYears: 0,
      location: 'Elsewhere',
    }); // skills 40 + exp 25 + location 0 + availability 15 = 80
    const low = makeJob({
      id: 'low',
      createdAt: '2026-04-01T00:00:00.000Z',
      skillIds: ['a', 'b'],
      minExperienceYears: 0,
      location: 'Elsewhere',
    }); // skills 20 + exp 25 + location 0 + availability 15 = 60

    const worker = makeWorker({ profileId: 'p1', skillIds: ['a'] });
    const ranked = rankJobs([older, mid, low, newer], worker);

    expect(ranked.map((entry) => entry.id)).toEqual(['newer', 'older', 'mid', 'low']);
    expect(ranked.map((entry) => entry.match.score)).toEqual([100, 100, 80, 60]);
  });

  test('is deterministic: identical input yields identical output', () => {
    const jobs = [
      makeJob({ id: 'a', skillIds: ['x'] }),
      makeJob({ id: 'b', createdAt: '2026-05-01T00:00:00.000Z' }),
      makeJob({ id: 'c', location: 'Pune' }),
    ];
    const worker = makeWorker({ profileId: 'p1', skillIds: ['x'] });

    expect(rankJobs(jobs, worker, { query: 'e' })).toEqual(rankJobs(jobs, worker, { query: 'e' }));
  });

  test('EMPTY_WORKER scores 0 against a job with required skills', () => {
    const match = matchJobForWorker(makeJob({ id: 'j1', skillIds: ['a'] }), EMPTY_WORKER);
    expect(match.score).toBe(0);
  });
});

describe('rankWorkers', () => {
  test('job-less mode: survivors score 40 with neutral details', () => {
    const workers = [makeWorker({ profileId: 'p1' }), makeWorker({ profileId: 'p2' })];

    const ranked = rankWorkers(workers, null);

    expect(ranked).toHaveLength(2);
    for (const entry of ranked) {
      expect(entry.match.score).toBe(40);
      expect(entry.match.reasons[0]).toMatchObject({ earned: 40, ok: true, detail: 'No skills required' });
      expect(entry.match.reasons[1].detail).toBe('No job selected — experience not evaluated');
      expect(entry.match.reasons[2].detail).toBe('No job selected — location not evaluated');
      expect(entry.match.reasons[3].detail).toBe('No job selected — availability not evaluated');
    }
    // Stable sort keeps input order for equal scores.
    expect(ranked.map((entry) => entry.profileId)).toEqual(['p1', 'p2']);
  });

  test('job-less mode: the skillIds filter is a hard AND filter', () => {
    const workers = [
      makeWorker({ profileId: 'both', skillIds: ['a', 'b'] }),
      makeWorker({ profileId: 'one', skillIds: ['a'] }),
    ];

    const ranked = rankWorkers(workers, null, { skillIds: ['a', 'b'] });

    expect(ranked.map((entry) => entry.profileId)).toEqual(['both']);
    expect(ranked[0].match.score).toBe(40);
    expect(ranked[0].match.matchedSkillIds).toEqual(['a', 'b']);
  });

  test('with a job: scores equal matchWorkerForJob and minScore applies', () => {
    const job = makeJob({ id: 'j1', skillIds: ['a'], minExperienceYears: 2 });
    const strong = makeWorker({ profileId: 'strong', skillIds: ['a'] });
    const weak = makeWorker({ profileId: 'weak', skillIds: [], isAvailable: false, yearsExperience: 0, location: 'Pune' });

    const all = rankWorkers([weak, strong], job);
    expect(all.map((entry) => entry.profileId)).toEqual(['strong', 'weak']);
    expect(all[0].match).toEqual(matchWorkerForJob(strong, job));

    const highBar = rankWorkers([weak, strong], job, { minScore: 90 });
    expect(highBar.map((entry) => entry.profileId)).toEqual(['strong']);
  });

  test('hard filters drop workers before scoring', () => {
    const job = makeJob({ id: 'j1' });
    const workers = [
      makeWorker({ profileId: 'deoghar', location: 'Deoghar, Jharkhand', yearsExperience: 4, isAvailable: true }),
      makeWorker({ profileId: 'pune', location: 'Pune', yearsExperience: 4, isAvailable: true }),
      makeWorker({ profileId: 'junior', location: 'Deoghar, Jharkhand', yearsExperience: 1, isAvailable: true }),
      makeWorker({ profileId: 'busy', location: 'Deoghar, Jharkhand', yearsExperience: 4, isAvailable: false }),
      makeWorker({ profileId: 'named', name: 'Ravi Kumar', location: 'Delhi' }),
    ];

    const byLocation = rankWorkers(workers, job, { location: 'deoghar' });
    expect(byLocation.map((entry) => entry.profileId)).toContain('deoghar');
    expect(byLocation.map((entry) => entry.profileId)).not.toContain('pune');

    const byExperience = rankWorkers(workers, job, { minExperience: 4 });
    expect(byExperience.map((entry) => entry.profileId)).not.toContain('junior');

    const byAvailability = rankWorkers(workers, job, { availableOnly: true });
    expect(byAvailability.map((entry) => entry.profileId)).not.toContain('busy');

    const byQuery = rankWorkers(workers, job, { query: 'rav' });
    expect(byQuery.map((entry) => entry.profileId)).toEqual(['named']);
  });

  test('worker query searches name and location case-insensitively', () => {
    const workers = [
      makeWorker({ profileId: 'p1', name: 'Pooja Sharma', location: 'Deoghar' }),
      makeWorker({ profileId: 'p2', name: 'Ravi Kumar', location: 'Pune' }),
    ];

    expect(rankWorkers(workers, null, { query: 'POOJA' }).map((e) => e.profileId)).toEqual(['p1']);
    expect(rankWorkers(workers, null, { query: 'pun' }).map((e) => e.profileId)).toEqual(['p2']);
  });
});
