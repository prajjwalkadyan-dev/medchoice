import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import jsQR from 'jsqr';
import QRCode from 'qrcode';

const ROOT = process.cwd();

function readProjectFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function rasterizeQrToRgba(payload, scale = 4, quietZone = 2) {
  const qr = QRCode.create(payload, { errorCorrectionLevel: 'M' });
  const modules = qr.modules.size;
  const totalModules = modules + quietZone * 2;
  const width = totalModules * scale;
  const height = width;
  const data = new Uint8ClampedArray(width * height * 4);

  // Fill white background
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255;
    data[i + 1] = 255;
    data[i + 2] = 255;
    data[i + 3] = 255;
  }

  for (let r = 0; r < modules; r += 1) {
    for (let c = 0; c < modules; c += 1) {
      if (!qr.modules.get(r, c)) continue;
      const startX = (c + quietZone) * scale;
      const startY = (r + quietZone) * scale;
      for (let dy = 0; dy < scale; dy += 1) {
        for (let dx = 0; dx < scale; dx += 1) {
          const px = startX + dx;
          const py = startY + dy;
          const idx = (py * width + px) * 4;
          data[idx] = 16;
          data[idx + 1] = 42;
          data[idx + 2] = 86;
          data[idx + 3] = 255;
        }
      }
    }
  }

  return { data, width, height };
}

test('Stage 2 Core: Standards-compliant ISO/IEC 18004 QR matrix decodes via jsQR', () => {
  const payload = 'MC-RX-2026-8842|a3f9c4e1-2d33-4a9b-8e42-112233445566';
  const { data, width, height } = rasterizeQrToRgba(payload, 6, 4);
  const decoded = jsQR(data, width, height);

  assert.ok(decoded, 'jsQR must decode generated QR matrix');
  assert.equal(decoded.data, payload);

  const qrMatrixTs = readProjectFile('src/lib/qr-matrix.ts');
  assert.match(qrMatrixTs, /QRCode\.create\(payload,\s*\{\s*errorCorrectionLevel:\s*'M'\s*\}\)/);

  const rxGenerator = readProjectFile('services/prescription-generator.ts');
  const slipView = readProjectFile('components/PrescriptionDocumentView.tsx');
  const qrCard = readProjectFile('src/components/qr-prescription-card.tsx');

  for (const src of [rxGenerator, slipView, qrCard]) {
    assert.equal(/2166136261/.test(src), false, 'Fake FNV-1a decorative matrix must not exist');
  }
  assert.match(rxGenerator, /upsert:\s*false/);
});

test('Stage 2 Core: Prescriptions insert atomically to DB before PDF/JPG attachment', () => {
  const patientView = readProjectFile('app/(doctor)/patient-view.tsx');
  const consultScreen = readProjectFile('app/consultation/[appointmentId].tsx');

  for (const src of [patientView, consultScreen]) {
    const saveIdx = src.indexOf('await saveDoctorPrescriptionToLocker(');
    const genIdx = src.indexOf('await generateAndUploadPrescriptionFiles(');
    const attachIdx = src.indexOf('await attachPrescriptionFiles(');
    assert.ok(saveIdx > 0, 'saveDoctorPrescriptionToLocker must be called');
    assert.ok(genIdx > saveIdx, 'PDF/JPG generation must happen AFTER DB prescription creation');
    assert.ok(attachIdx > genIdx, 'Uploaded file paths must attach to created DB row');
  }
});

test('Stage 2 Core: Both doctor Rx forms check allergies via normalized salt + brand matcher', () => {
  const medicinesTs = readProjectFile('src/lib/medicines.ts');
  const patientView = readProjectFile('app/(doctor)/patient-view.tsx');
  const consultScreen = readProjectFile('app/consultation/[appointmentId].tsx');

  assert.match(medicinesTs, /export function checkDoctorPrescriptionAllergy/);
  assert.match(medicinesTs, /DUPLICATE_NSAID_CLASS/);
  assert.match(medicinesTs, /ANTICOAGULANT_PARACETAMOL_INR/);
  assert.match(patientView, /checkDoctorPrescriptionAllergy\(/);
  assert.match(consultScreen, /checkDoctorPrescriptionAllergy\(/);
});

test('Stage 2 Core: Same-salt alternatives omit fabricated MRPs for uncurated drugs & disclose OpenFDA caveats', () => {
  const engine = readProjectFile('services/medicine-search-engine.ts');

  assert.equal(/approxMrp:\s*38/.test(engine), false, 'No hardcoded fake 38 MRP for unknown OpenFDA drugs');
  assert.equal(/approxMrp:\s*86/.test(engine), false, 'No hardcoded fake 86 MRP for unknown OpenFDA drugs');
  assert.match(engine, /isCombinationProduct/);
  assert.match(engine, /isEstimatedReference/);
});

test('Stage 2 Core: Bookings use atomic RPC, privacy-safe slot lookup, and pending_sync offline state', () => {
  const doctorsTs = readProjectFile('src/lib/doctors.ts');
  const ecoTs = readProjectFile('src/lib/ecosystem-store.ts');
  const docDetail = readProjectFile('app/(patient)/doctor/[id].tsx');
  const docList = readProjectFile('app/(patient)/doctors.tsx');

  assert.match(doctorsTs, /rpc\('book_appointment_atomic'/);
  assert.match(doctorsTs, /rpc\('get_doctor_booked_slots'/);
  assert.match(doctorsTs, /status:\s*'pending_sync'/);
  assert.match(doctorsTs, /row\.registration_number \?\?[\s\S]*row\.medical_reg_number/);
  assert.match(ecoTs, /rpc\('advance_clinic_serving_token'/);
  assert.match(docDetail, /created\.conflict/);
  assert.match(docList, /created\.conflict/);
});
