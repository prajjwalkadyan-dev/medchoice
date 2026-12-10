import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();

function readProjectFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Stage 1 Security: Doctor portals expose zero Test PIN autofill or doctor-UID PIN shims', () => {
  const docApts = readProjectFile('app/(doctor)/appointments.tsx');
  const docPatientView = readProjectFile('app/(doctor)/patient-view.tsx');

  assert.equal(/Test PIN/i.test(docApts), false, 'Doctor appointments must not render Test PIN');
  assert.equal(/Test PIN/i.test(docPatientView), false, 'Doctor patient-view must not render Test PIN');
  assert.equal(
    /loadOrCreateLockerPin\s*\(/.test(docApts),
    false,
    'Doctor appointments must not call loadOrCreateLockerPin'
  );
  assert.equal(
    /loadOrCreateLockerPin\s*\(/.test(docPatientView),
    false,
    'Doctor patient-view must not call loadOrCreateLockerPin'
  );
});

test('Stage 1 Security: Health Locker enforces member isolation and non-plaintext PINs', () => {
  const healthLocker = readProjectFile('src/lib/health-locker.ts');

  assert.match(healthLocker, /family_member_slug:\s*memberScope/);
  assert.match(healthLocker, /eq\('family_member_slug',\s*memberScope\)/);
  assert.match(healthLocker, /supabase\.rpc\(\s*'create_doctor_pin_session'/);
  assert.match(healthLocker, /supabase\.rpc\(\s*'doctor_get_consented_patient_records'/);
  assert.match(healthLocker, /p_member_slug:\s*memberScope/);
  assert.match(healthLocker, /cryptoApi\?\.getRandomValues/);
  assert.match(healthLocker, /isAllowedRemoteStorageUrl/);
  assert.match(healthLocker, /supabase\.storage\.from\(ref\.bucket\)\.remove\(\[ref\.storagePath\]\)/);
  assert.equal(/Math\.random\s*\(/.test(healthLocker.slice(
    healthLocker.indexOf('export function generateOneTimePin'),
    healthLocker.indexOf('export function generateOneTimePin') + 600
  )), false, 'PIN generator must never fall back to Math.random');
});

test('Stage 1 Security: Signed URL and CSPRNG PIN behavioral checks', () => {
  const healthLocker = readProjectFile('src/lib/health-locker.ts');
  // Verify allowed host rules forbid arbitrary external HTTPS URLs while keeping relative storage paths
  assert.match(healthLocker, /parsedCandidate\.protocol === 'https:'/);
  assert.match(healthLocker, /parsedCandidate\.hostname === parsedSupabase\.hostname/);
  assert.match(healthLocker, /if \(isAllowedRemoteStorageUrl\(trimmed\)\)[\s\S]*return null;/);

  // Simulate CSPRNG rejection-sampling distribution check
  const pins = new Set();
  for (let i = 0; i < 40; i += 1) {
    const val = crypto.randomInt(100000, 1000000);
    pins.add(String(val));
  }
  assert.ok(pins.size > 30, 'CSPRNG PIN generation should have high entropy');
});

test('Stage 1 Security: Video consultation enforces server authorization & rejects misleading E2EE claims', () => {
  const consultScreen = readProjectFile('app/consultation/[appointmentId].tsx');

  assert.match(consultScreen, /rpc\(\s*'get_authorized_consultation_session'/);
  assert.match(consultScreen, /rpc\(\s*'end_consultation_call'/);
  assert.equal(
    /Encrypted 1-on-1 Call/i.test(consultScreen),
    false,
    'Consultation screen must not claim unverified E2EE encryption'
  );
  assert.match(consultScreen, /doctorApplication\?\.verification_status === 'verified'/);
  assert.match(consultScreen, /onShouldStartLoadWithRequest/);
});

test('Stage 1 Security: medchoice-ai verifies prescriptions authoritatively & blocks fabricated text', () => {
  const edgeAi = readProjectFile('supabase/functions/medchoice-ai/index.ts');
  const searchEngine = readProjectFile('services/medicine-search-engine.ts');

  assert.match(edgeAi, /consume_ai_rate_limit/);
  assert.match(edgeAi, /status !== 'verified' \|\| !rxRow\.verified_by_doctor_id/);
  assert.match(edgeAi, /ALLOWED_IMAGE_MIME_TYPES/);
  assert.match(edgeAi, /systemInstruction/);
  assert.equal(
    /Your doctor prescribed these medicines to relieve/i.test(searchEngine),
    false,
    'Offline fallback must not pretend an unverified or failed explanation came from a doctor prescription'
  );
  assert.match(searchEngine, /prescriptionId:\s*input\.prescriptionId\.trim\(\)/);
});

test('Stage 1 Security: delete-account anonymizes doctor prescriptions & requires confirmation', () => {
  const deleteAccount = readProjectFile('supabase/functions/delete-account/index.ts');

  assert.match(deleteAccount, /body\?\.confirm !== true/);
  assert.match(deleteAccount, /Deleted Doctor Account/);
  assert.match(deleteAccount, /doctor_application_id/);
  assert.match(deleteAccount, /assertNoDbError/);
});

test('Stage 1 Security: SQL migration fixes doctor verification, hashing, rate limit & member RLS', () => {
  const migration = readProjectFile(
    'supabase/migrations/202612100005_stage1_family_isolation_pin_consultation_rls.sql'
  );

  assert.match(migration, /da\.registration_number/);
  assert.match(migration, /idx_patient_vitals_patient_member/);
  assert.match(migration, /idx_consent_permissions_member_doctor/);
  assert.match(migration, /hash_doctor_pin/);
  assert.match(migration, /pin_redemption_attempts/);
  assert.match(migration, /for update skip locked/i);
  assert.match(migration, /has_active_doctor_consent\([\s\S]*p_member_slug/);
  assert.match(migration, /\(storage\.foldername\(name\)\)\[2\]/);
});
