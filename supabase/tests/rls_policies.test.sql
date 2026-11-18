-- =============================================================================
-- Worker Connect — RLS policy tests (pgTAP)
--
-- REQUIRES A LOCAL SUPABASE STACK (Docker):  supabase test db
-- NOT VERIFIED IN THIS ENVIRONMENT — Docker was unavailable, so these tests
-- were never executed here. They are self-reviewed for SQL correctness only.
--
-- Pattern: transactional pgTAP run; setup rows are inserted as the migration
-- role (postgres), then `set local role authenticated` +
-- `set local request.jwt.claim.sub = '<uuid>'` (and the equivalent
-- `request.jwt.claims` json) to exercise RLS as a real API caller.
-- Everything is rolled back at the end.
-- =============================================================================

begin;

create extension if not exists pgtap;
select plan(13);

-- ---------------------------------------------------------------------------
-- Test users (auth.users rows; public.handle_new_user() from migration 0003
-- fires via Supabase's on_auth_user_created trigger and creates the profile
-- rows — the explicit upserts below make the setup independent of that
-- trigger existing).
-- ---------------------------------------------------------------------------
insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
                        email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                        created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111111',
   'authenticated', 'authenticated', 'rls-worker1@test.local', 'not-a-real-password-hash',
   now(), '{"provider":"email","providers":["email"]}',
   '{"role":"worker","full_name":"Worker One","phone":"+911234567890","location":"Bengaluru"}',
   now(), now()),
  ('00000000-0000-0000-0000-000000000000', '22222222-2222-2222-2222-222222222222',
   'authenticated', 'authenticated', 'rls-worker2@test.local', 'not-a-real-password-hash',
   now(), '{"provider":"email","providers":["email"]}',
   '{"role":"worker","full_name":"Worker Two","phone":"+911234567891","location":"Bengaluru"}',
   now(), now()),
  ('00000000-0000-0000-0000-000000000000', '33333333-3333-3333-3333-333333333333',
   'authenticated', 'authenticated', 'rls-employer1@test.local', 'not-a-real-password-hash',
   now(), '{"provider":"email","providers":["email"]}',
   '{"role":"employer","full_name":"Employer One","company_name":"Test Mills","location":"Bengaluru"}',
   now(), now());

insert into public.profiles (id, role, full_name, location)
values ('11111111-1111-1111-1111-111111111111', 'worker',   'Worker One',   'Bengaluru'),
       ('22222222-2222-2222-2222-222222222222', 'worker',   'Worker Two',   'Bengaluru'),
       ('33333333-3333-3333-3333-333333333333', 'employer', 'Employer One', 'Bengaluru')
on conflict do nothing;

insert into public.workers (profile_id)
values ('11111111-1111-1111-1111-111111111111'),
       ('22222222-2222-2222-2222-222222222222')
on conflict do nothing;

insert into public.employers (profile_id, company_name)
values ('33333333-3333-3333-3333-333333333333', 'Test Mills')
on conflict do nothing;

insert into public.worker_contacts (profile_id, phone)
values ('11111111-1111-1111-1111-111111111111', '+911234567890'),
       ('22222222-2222-2222-2222-222222222222', '+911234567891')
on conflict do nothing;

-- One open job, one closed job (both owned by the employer) and one existing
-- application from Worker One onto the open job.
insert into public.jobs (id, employer_id, title, description, location,
                         salary_min, salary_max, salary_period, employment_type,
                         min_experience_years, vacancies, working_hours, shift_name,
                         responsibilities, status)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', '33333333-3333-3333-3333-333333333333',
   'Senior Tailor', 'Experienced tailor needed for the stitching unit floor.', 'Bengaluru',
   14000, 18000, 'month', 'full_time', 2, 3, '8 hours a day', 'Day shift',
   array['Stitching', 'Quality checks'], 'open'),
  ('aaaaaaaa-0000-0000-0000-000000000002', '33333333-3333-3333-3333-333333333333',
   'Packing Helper', 'Helper required for packing and dispatch of goods.', 'Bengaluru',
   11000, 13000, 'month', 'part_time', 0, 1, '6 hours a day', 'Morning',
   array['Packing'], 'closed');

insert into public.applications (id, job_id, worker_id, status, cover_note)
values ('bbbbbbbb-0000-0000-0000-000000000001',
        'aaaaaaaa-0000-0000-0000-000000000001',
        '11111111-1111-1111-1111-111111111111',
        'pending', 'I have five years of stitching experience.');

-- 1. sanity: the seed application really exists (migration role bypasses RLS)
select is(
  (select count(*) from public.applications
    where id = 'bbbbbbbb-0000-0000-0000-000000000001'),
  1::bigint,
  'seed application exists'
);

-- ---------------------------------------------------------------------------
-- Identity: Worker One
-- ---------------------------------------------------------------------------
set local request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
set local request.jwt.claims =
  '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';
set local role authenticated;

-- 2. skills writes denied (INSERT)
select throws_ok(
  $sql$insert into public.skills (id, label, icon_lib, icon_name, color, sort_order)
       values ('test_skill', 'Test Skill', 'Ionicons', 'sparkles', '#123456', 99)$sql$,
  '42501',
  null,
  'skills INSERT is denied for authenticated'
);

-- 3. skills writes denied (UPDATE)
select throws_ok(
  $sql$update public.skills set label = 'Hacked' where id = 'sewing'$sql$,
  '42501',
  null,
  'skills UPDATE is denied for authenticated'
);

-- 4. skills writes denied (DELETE)
select throws_ok(
  $sql$delete from public.skills where id = 'sewing'$sql$,
  '42501',
  null,
  'skills DELETE is denied for authenticated'
);

-- 5. a worker can update their own profile
update public.profiles
   set full_name = 'Worker One Updated'
 where id = '11111111-1111-1111-1111-111111111111';

select is(
  (select full_name from public.profiles
    where id = '11111111-1111-1111-1111-111111111111'),
  'Worker One Updated',
  'worker can update their own profile'
);

-- 6. a worker cannot update another profile
update public.profiles
   set full_name = 'Hacked Name'
 where id = '22222222-2222-2222-2222-222222222222';

select is(
  (select full_name from public.profiles
    where id = '22222222-2222-2222-2222-222222222222'),
  'Worker Two',
  'worker cannot update another profile'
);

-- 7. job insert denied for a non-employer (employer_id points at a real
--    employers row so the failure is RLS, not the foreign key)
select throws_ok(
  $sql$insert into public.jobs (employer_id, title, description, location, salary_min, salary_max)
       values ('33333333-3333-3333-3333-333333333333', 'Sneaky Job',
               'This job should not be insertable by a worker.', 'Bengaluru', 10000, 15000)$sql$,
  '42501',
  null,
  'non-employer cannot insert jobs'
);

-- ---------------------------------------------------------------------------
-- Identity: Employer One
-- ---------------------------------------------------------------------------
reset role;
set local request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
set local request.jwt.claims =
  '{"sub": "33333333-3333-3333-3333-333333333333", "role": "authenticated"}';
set local role authenticated;

-- 8. an employer can insert a job for their own company (positive control)
select lives_ok(
  $sql$insert into public.jobs (employer_id, title, description, location, salary_min, salary_max)
       values ('33333333-3333-3333-3333-333333333333', 'Second Job',
               'Another valid description for a job posting.', 'Mysuru', 9000, 12000)$sql$,
  'employer can insert a job for their own company'
);

-- ---------------------------------------------------------------------------
-- Identity: Worker One (again)
-- ---------------------------------------------------------------------------
reset role;
set local request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
set local request.jwt.claims =
  '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';
set local role authenticated;

-- 9. application insert denied on a closed job
select throws_ok(
  $sql$insert into public.applications (job_id, worker_id, status, cover_note)
       values ('aaaaaaaa-0000-0000-0000-000000000002',
               '11111111-1111-1111-1111-111111111111',
               'pending', 'Please consider my candidature for this role.')$sql$,
  '42501',
  null,
  'application insert is denied on a closed job'
);

-- 10. notifications INSERT denied for authenticated
select throws_ok(
  $sql$insert into public.notifications (profile_id, type, entity_type, entity_id)
       values ('11111111-1111-1111-1111-111111111111', 'job_closed', 'job',
               'aaaaaaaa-0000-0000-0000-000000000001')$sql$,
  '42501',
  null,
  'notifications INSERT is denied for authenticated'
);

-- 11. role immutability raises once a role has been chosen
select throws_ok(
  $sql$update public.profiles set role = 'employer'
        where id = '11111111-1111-1111-1111-111111111111'$sql$,
  'P0001',
  null,
  'profile role cannot be changed after it is set'
);

-- ---------------------------------------------------------------------------
-- Identity: Worker Two (third party)
-- ---------------------------------------------------------------------------
reset role;
set local request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
set local request.jwt.claims =
  '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}';
set local role authenticated;

-- 12. a third party cannot SELECT someone else's application
select is(
  (select count(*) from public.applications
    where id = 'bbbbbbbb-0000-0000-0000-000000000001'),
  0::bigint,
  'third party cannot select an application they are not part of'
);

-- 13. a worker can apply to an open job (positive control)
select lives_ok(
  $sql$insert into public.applications (job_id, worker_id, status, cover_note)
       values ('aaaaaaaa-0000-0000-0000-000000000001',
               '22222222-2222-2222-2222-222222222222',
               'pending', 'I would like to apply for this opening.')$sql$,
  'worker can insert an application on an open job'
);

-- ---------------------------------------------------------------------------
reset role;
select * from finish();
rollback;
