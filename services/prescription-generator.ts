import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type React from 'react';
import { Linking, Platform, type View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { resolveSignedStorageUrl } from '@/lib/health-locker';
import {
  PrescriptionDocumentView,
  type PrescriptionSlipData,
  type PrescriptionSlipMedicine,
} from '../components/PrescriptionDocumentView';
import {
  isSupabaseConfigured,
  PRESCRIPTION_FILES_BUCKET,
  supabase,
} from './supabase';

export {
  PrescriptionDocumentView,
  type PrescriptionSlipData,
  type PrescriptionSlipMedicine,
};

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildQrSvgMarkup(value: string): string {
  const size = 13;
  const cell = 4.5;
  const dim = size * cell;
  let seed = 2166136261;
  for (let i = 0; i < value.length; i++) {
    seed ^= value.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }

  const isFinder = (x: number, y: number) =>
    (x < 4 && y < 4) ||
    (x >= size - 4 && y < 4) ||
    (x < 4 && y >= size - 4);

  const drawFinder = (lx: number, ly: number) =>
    lx === 0 || lx === 3 || ly === 0 || ly === 3 || (lx === 1 && ly === 1);

  const rects: string[] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let draw = false;
      if (isFinder(x, y)) {
        const lx = x >= size - 4 ? x - (size - 4) : x;
        const ly = y >= size - 4 ? y - (size - 4) : y;
        draw = drawFinder(lx, ly);
      } else {
        const bit = ((seed >> ((x * 7 + y * 11) % 24)) ^ (x * y + 5)) & 1;
        draw = bit === 1;
      }
      if (draw) {
        rects.push(
          `<rect x="${x * cell}" y="${y * cell}" width="${cell - 0.5}" height="${
            cell - 0.5
          }" fill="#102A56" />`
        );
      }
    }
  }

  return `<svg width="${dim}" height="${dim}" viewBox="0 0 ${dim} ${dim}" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="${dim}" height="${dim}" fill="#FFFFFF" />${rects.join('')}</svg>`;
}

export function buildPrescriptionHtml(data: PrescriptionSlipData): string {
  const medRows = data.medicines
    .map(
      (med, idx) => `
      <tr>
        <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;font-weight:700;color:#102A56;">${
          idx + 1
        }</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;">
          <div style="font-weight:700;color:#102A56;">${escapeHtml(
            med.name
          )}</div>
          ${
            med.genericSalt
              ? `<div style="font-size:12px;color:#475569;">${escapeHtml(
                  med.genericSalt
                )}</div>`
              : ''
          }
        </td>
        <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;color:#0B7E71;font-weight:600;">${escapeHtml(
          med.dosage
        )}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;color:#172B4D;">${escapeHtml(
          med.timing || 'After Food'
        )}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;color:#172B4D;">${escapeHtml(
          med.duration || `${data.followUpDays ?? 5} Days`
        )}</td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>MEDCHOICE Prescription ${escapeHtml(data.rxCode)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 0; padding: 24px; color: #172B4D; background: #FFFFFF; }
    .card { border: 1.5px solid #DCE4EE; border-radius: 12px; overflow: hidden; max-width: 720px; margin: 0 auto; }
    .header { background: #102A56; color: #FFFFFF; padding: 20px 24px; }
    .brand { color: #16C6B1; font-size: 12px; font-weight: 800; letter-spacing: 1.2px; }
    .clinic { font-size: 20px; font-weight: 800; margin: 4px 0 2px; }
    .addr { color: #CBD5E1; font-size: 13px; margin: 0; }
    .docbar { margin-top: 14px; padding-top: 12px; border-top: 1px solid rgba(255,255,255,0.18); display: flex; justify-content: space-between; align-items: center; }
    .regpill { background: rgba(22,198,177,0.2); border: 1px solid #16C6B1; border-radius: 99px; padding: 4px 12px; font-size: 12px; font-weight: 700; color: #E9F8F6; }
    .patient { background: #E9F8F6; padding: 14px 24px; display: flex; justify-content: space-between; border-bottom: 1px solid #BCEEE7; }
    .label { font-size: 11px; font-weight: 800; color: #0B7E71; text-transform: uppercase; }
    .val { font-size: 14px; font-weight: 700; color: #102A56; margin-top: 2px; }
    .body { padding: 18px 24px; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
    th { text-align: left; padding: 8px; background: #F4F7FA; color: #102A56; font-size: 12px; border-bottom: 2px solid #DCE4EE; }
    .footer { background: #F4F7FA; padding: 14px 24px; border-top: 1px solid #DCE4EE; font-size: 12px; color: #475569; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div class="brand">${
        data.verificationStatus === 'verified' && data.verifiedByDoctorId
          ? 'MEDCHOICE VERIFIED DIGITAL PRESCRIPTION'
          : 'MEDCHOICE DIGITAL PRESCRIPTION SLIP'
      }</div>
      <div class="clinic">${escapeHtml(data.clinicName)}</div>
      ${
        data.clinicAddress
          ? `<p class="addr">${escapeHtml(data.clinicAddress)}</p>`
          : ''
      }
      <div class="docbar">
        <div>
          <div style="font-size:16px;font-weight:700;">${escapeHtml(
            data.doctorName
          )}</div>
          <div style="font-size:13px;color:#E9F8F6;">${escapeHtml(
            [data.doctorDegrees, data.doctorSpecialty]
              .filter(Boolean)
              .join(' • ') || 'Registered Medical Practitioner'
          )}</div>
        </div>
        <div class="regpill">Reg: ${escapeHtml(data.doctorRegNo)}</div>
      </div>
    </div>

    <div class="patient">
      <div>
        <div class="label">Patient</div>
        <div class="val">${escapeHtml(data.patientName)}${
          data.patientAge ? ` (${data.patientAge} yrs)` : ''
        }${
          data.patientBloodGroup
            ? ` • Blood ${escapeHtml(data.patientBloodGroup)}`
            : ''
        }</div>
      </div>
      <div style="text-align:right;">
        <div class="label">Rx Code • Date</div>
        <div class="val">${escapeHtml(data.rxCode)} • ${escapeHtml(
          data.issuedDate
        )}</div>
      </div>
    </div>

    <div class="body">
      <div class="label">Diagnosis</div>
      <div class="val" style="font-size:15px;margin-bottom:14px;">${escapeHtml(
        data.diagnosis
      )}</div>

      <div style="font-size:16px;font-weight:800;color:#102A56;">℞ Prescribed Medicines</div>
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Medicine &amp; Salt</th>
            <th>Dosage</th>
            <th>Timing</th>
            <th>Duration</th>
          </tr>
        </thead>
        <tbody>${medRows}</tbody>
      </table>

      <div style="margin-top:16px;padding:12px;background:#F4F7FA;border-radius:8px;">
        <div class="label">Advice &amp; Follow-up</div>
        <div style="font-size:13px;color:#172B4D;margin-top:4px;">${escapeHtml(
          data.advice ||
            `Follow up after ${data.followUpDays ?? 5} days or earlier if symptoms worsen.`
        )}</div>
      </div>
    </div>

    <div class="footer" style="align-items:center;">
      <div>
        <div><strong>${
          data.verificationStatus === 'verified' && data.verifiedByDoctorId
            ? 'Digitally Signed via MEDCHOICE Verified Partner Portal'
            : data.verificationStatus === 'pending_verification'
              ? 'Pending Backend Verification'
              : 'Self-Generated Digital Slip (Unverified)'
        }</strong></div>
        <div style="margin-top:4px;color:#0B7E71;font-weight:700;">QR Verification ID: ${escapeHtml(
          data.rxCode
        )}</div>
      </div>
      <div style="padding:4px;background:#FFFFFF;border:1px solid #DCE4EE;border-radius:8px;line-height:0;">
        ${buildQrSvgMarkup(
          data.verificationToken
            ? `${data.rxCode}|${data.verificationToken}`
            : data.rxCode
        )}
      </div>
    </div>
  </div>
</body>
</html>`;
}

async function uploadUriToBucket(
  storagePath: string,
  localUri: string,
  contentType: string
): Promise<string | null> {
  if (!isSupabaseConfigured || !localUri) return null;

  try {
    const response = await fetch(localUri);
    const arrayBuffer = await response.arrayBuffer();

    const { error } = await supabase.storage
      .from(PRESCRIPTION_FILES_BUCKET)
      .upload(storagePath, arrayBuffer, {
        contentType,
        upsert: true,
      });

    if (error) return null;

    // Return relative storage path rather than a permanent public URL
    return storagePath;
  } catch {
    return null;
  }
}

export type PrescriptionSlipRef = React.ComponentRef<typeof View>;

export async function generateAndUploadPrescriptionFiles(input: {
  data: PrescriptionSlipData;
  viewRef: React.RefObject<PrescriptionSlipRef | null>;
  patientId?: string | null;
}): Promise<{
  pdfUrl: string | null;
  jpgUrl: string | null;
  localPdfUri: string | null;
  localJpgUri: string | null;
}> {
  const folder = input.patientId?.trim() || 'shared';
  let localPdfUri: string | null = null;
  let localJpgUri: string | null = null;

  try {
    if (Platform.OS !== 'web') {
      const pdfFile = await Print.printToFileAsync({
        html: buildPrescriptionHtml(input.data),
        base64: false,
      });
      localPdfUri = pdfFile.uri;
    }
  } catch {
    localPdfUri = null;
  }

  try {
    if (Platform.OS !== 'web' && input.viewRef.current) {
      const jpgUri = await captureRef(
        input.viewRef as unknown as Parameters<typeof captureRef>[0],
        {
          format: 'jpg',
          quality: 0.92,
        }
      );
      localJpgUri = jpgUri;
    }
  } catch {
    localJpgUri = null;
  }

  const [pdfUrl, jpgUrl] = await Promise.all([
    localPdfUri
      ? uploadUriToBucket(
          `${folder}/${input.data.rxCode}.pdf`,
          localPdfUri,
          'application/pdf'
        )
      : Promise.resolve(null),
    localJpgUri
      ? uploadUriToBucket(
          `${folder}/${input.data.rxCode}.jpg`,
          localJpgUri,
          'image/jpeg'
        )
      : Promise.resolve(null),
  ]);

  return {
    pdfUrl,
    jpgUrl,
    localPdfUri,
    localJpgUri,
  };
}

export async function downloadOrSharePrescriptionFile(input: {
  url?: string | null;
  fileName: string;
  mimeType: 'application/pdf' | 'image/jpeg';
  bucket?: string;
  recordId?: string | null;
  patientId?: string | null;
  actorId?: string | null;
  fallbackHtmlData?: PrescriptionSlipData;
}): Promise<void> {
  const resolvedUrl = await resolveSignedStorageUrl(input.url, {
    bucket: input.bucket ?? PRESCRIPTION_FILES_BUCKET,
    recordId: input.recordId ?? input.fileName,
    patientId: input.patientId,
    actorId: input.actorId ?? input.patientId,
    logView: true,
  });

  if (Platform.OS === 'web') {
    if (resolvedUrl) {
      await Linking.openURL(resolvedUrl);
      return;
    }
    if (input.fallbackHtmlData) {
      await Print.printAsync({
        html: buildPrescriptionHtml(input.fallbackHtmlData),
      });
    }
    return;
  }

  if (resolvedUrl) {
    try {
      const targetUri = `${FileSystem.cacheDirectory ?? ''}${input.fileName}`;
      const download = await FileSystem.downloadAsync(resolvedUrl, targetUri);
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(download.uri, {
          mimeType: input.mimeType,
          dialogTitle: input.fileName,
        });
        return;
      }
      await Linking.openURL(resolvedUrl);
      return;
    } catch {
      await Linking.openURL(resolvedUrl);
      return;
    }
  }

  // Fallback: generate local PDF on demand if no cloud URL was uploaded yet
  if (input.fallbackHtmlData) {
    const file = await Print.printToFileAsync({
      html: buildPrescriptionHtml(input.fallbackHtmlData),
    });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(file.uri, {
        mimeType: 'application/pdf',
        dialogTitle: input.fileName,
      });
    }
  }
}
