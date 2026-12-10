import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();

function readProjectFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Stage 3 Reliability: Hospital dashboard removes hardcoded demo metrics & empty file uploads', () => {
  const hospital = readProjectFile('app/(hospital)/dashboard.tsx');
  const eco = readProjectFile('src/lib/ecosystem-store.ts');

  assert.equal(/>18</.test(hospital), false, 'No hardcoded 18 Today Visits');
  assert.equal(/uri:\s*''/.test(hospital), false, 'No empty URI report uploads');
  assert.equal(/patientId:\s*null/.test(hospital), false, 'Report upload must require bound consented patient');
  assert.match(hospital, /redeemDoctorPinSession/);
  assert.match(hospital, /DocumentPicker\.getDocumentAsync/);
  assert.equal(
    /return readJsonStore<HospitalOrgProfile>\(\s*HOSPITAL_ORG_KEY,\s*DEFAULT_HOSPITAL_ORG/m.test(eco),
    false,
    'Hospital org must load live/scoped org state rather than hardcoded Sunrise Care default'
  );
});

test('Stage 3 Reliability: Doctor clinic setup & availability toggle sync live DB columns', () => {
  const clinicSetup = readProjectFile('app/(doctor)/clinic-setup.tsx');
  const docApts = readProjectFile('app/(doctor)/appointments.tsx');
  const authCtx = readProjectFile('services/auth-context.tsx');

  assert.match(clinicSetup, /qualifications:\s*form\.degrees\.trim\(\)/);
  assert.equal(/\bdegrees:\s*form\.degrees\.trim\(\)/.test(clinicSetup), false, 'Must write live column qualifications instead of degrees');
  assert.match(docApts, /update\(\{\s*accepting_bookings:\s*nextValue\s*\}\)/);
  assert.match(authCtx, /appRow\.registration_number \?\? appRow\.medical_reg_number/);
  assert.match(authCtx, /appRow\.qualifications \?\? appRow\.degrees/);
});

test('Stage 3 Reliability: Pill reminders schedule & cancel OS notifications and scope appointment reminders', () => {
  const reminders = readProjectFile('src/lib/pill-reminders.ts');
  const modal = readProjectFile('src/components/pill-reminder-modal.tsx');
  const eco = readProjectFile('src/lib/ecosystem-store.ts');
  const patientApts = readProjectFile('app/(patient)/appointments.tsx');

  assert.match(reminders, /scheduleNotificationAsync/);
  assert.match(reminders, /cancelScheduledNotificationAsync/);
  assert.match(reminders, /export async function updatePillReminder/);
  assert.match(reminders, /osNotificationsScheduled/);
  assert.match(modal, /updatePillReminder/);
  assert.match(modal, /result\.osNotificationsScheduled/);
  assert.match(eco, /toggleAppointmentReminder\(\s*appointmentId:\s*string,\s*patientUserId\?:\s*string \| null/);
  assert.match(patientApts, /toggleAppointmentReminder\(id,\s*user\?\.id \?\? null\)/);
});
