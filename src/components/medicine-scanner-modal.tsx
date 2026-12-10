import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import {
  Camera,
  CheckCircle2,
  Image as ImageIcon,
  Pill,
  ScanLine,
  Sparkles,
  X,
} from 'lucide-react-native';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  PrimaryButton,
  SurfaceCard,
  THEME_COLORS,
} from '@/components/carevault-ui';
import { MedicineVerdictCard } from '@/components/medicine-verdict-card';
import { useAuth } from '@/context/auth-context';
import { useFamily } from '@/context/family-context';
import { loadPatientProfile } from '@/lib/health-locker';
import { SAMPLE_STRIP_SCANS } from '../../services/gemini-scanner';
import {
  identifyMedicineFromImage,
  type MedicineVerdict,
  searchMedicineRealtime,
} from '../../services/medicineEngine';
import {
  type Medicine,
  searchMedicinesUniversal,
} from '../../services/medicines';

interface MedicineScannerModalProps {
  visible: boolean;
  onClose: () => void;
}

export function MedicineScannerModal({
  visible,
  onClose,
}: MedicineScannerModalProps) {
  const router = useRouter();
  const { user, displayName } = useAuth();
  const { activeMemberId, seniorMode } = useFamily();
  const userId = user?.id ?? null;

  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [cameraVerdict, setCameraVerdict] = useState<MedicineVerdict | null>(
    null
  );
  const [matchedMedicines, setMatchedMedicines] = useState<Medicine[]>([]);

  async function handlePickImage(useCamera: boolean) {
    try {
      let result: ImagePicker.ImagePickerResult;
      if (useCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert(
            'Camera Permission Needed',
            'Allow camera access to scan medicine strips or prescriptions.'
          );
          return;
        }
        result = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.75,
          base64: true,
        });
      } else {
        result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          quality: 0.75,
          base64: true,
        });
      }

      if (result.canceled || !result.assets[0]) return;

      const asset = result.assets[0];
      setPreviewUri(asset.uri);
      setScanError(null);
      setCameraVerdict(null);
      setMatchedMedicines([]);

      if (!asset.base64) {
        setScanError(
          'Image selected without base64 payload. Try another photo or select a sample strip below.'
        );
        return;
      }

      setScanning(true);
      const profile = await loadPatientProfile(
        displayName,
        activeMemberId,
        userId
      );
      const res = await identifyMedicineFromImage(
        asset.base64,
        asset.mimeType || 'image/jpeg',
        profile.allergies,
        'en'
      );

      if (res.verdict) {
        setCameraVerdict(res.verdict);
        if (res.verdict.found) {
          const outcome = await searchMedicinesUniversal(
            res.verdict.medicineName,
            'medicine'
          );
          setMatchedMedicines(outcome.results.slice(0, 3));
        }
      } else {
        setScanError(res.error || 'Could not identify medicine from photo.');
      }
      setScanning(false);
    } catch {
      setScanning(false);
      Alert.alert('Scan Failed', 'Could not capture or analyze the photo.');
    }
  }

  async function handleSampleSelect(sampleQuery: string) {
    setScanning(true);
    setScanError(null);
    setCameraVerdict(null);
    const profile = await loadPatientProfile(
      displayName,
      activeMemberId,
      userId
    );
    const [res, outcome] = await Promise.all([
      searchMedicineRealtime(sampleQuery, profile.allergies, 'en', userId),
      searchMedicinesUniversal(sampleQuery, 'medicine'),
    ]);
    if (res.verdict) {
      setCameraVerdict(res.verdict);
    } else {
      setScanError(res.error);
    }
    setMatchedMedicines(outcome.results.slice(0, 3));
    setScanning(false);
  }

  const textSize = seniorMode ? 'text-[20px] leading-7' : 'text-base leading-6';

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-canvas">
        <View className="px-4 pt-3 pb-3 flex-row items-center justify-between border-b border-surface-border bg-surface">
          <View className="flex-row items-center gap-2 flex-1 pr-2">
            <ScanLine size={22} color={THEME_COLORS.primaryDark} />
            <Text className="text-xl font-bold text-navy" numberOfLines={1}>
              MEDCHOICE Label Scanner
            </Text>
          </View>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close scanner"
            className="w-11 h-11 rounded-full bg-slate-100 items-center justify-center"
          >
            <X size={22} color={THEME_COLORS.navy} />
          </Pressable>
        </View>

        <ScrollView contentContainerClassName="p-4 gap-4 pb-12">
          <SurfaceCard className="gap-3">
            <View className="flex-row items-center gap-2">
              <Sparkles size={18} color={THEME_COLORS.primaryDark} />
              <Text className="text-lg font-bold text-navy">
                MEDCHOICE Label Scanner
              </Text>
            </View>
            <Text className={textSize}>
              Snap a clear photo of a medicine strip or bottle to detect its active salt, printed expiry date, uses, and allergy safety warnings.
            </Text>

            <View className="flex-row gap-3">
              <PrimaryButton
                label="Take Photo"
                icon={<Camera size={20} color={THEME_COLORS.navy} />}
                onPress={() => void handlePickImage(true)}
                className="flex-1"
              />
              <PrimaryButton
                label="Pick Photo"
                variant="outline"
                icon={<ImageIcon size={20} color={THEME_COLORS.navy} />}
                onPress={() => void handlePickImage(false)}
                className="flex-1"
              />
            </View>

            {previewUri ? (
              <Image
                source={{ uri: previewUri }}
                resizeMode="cover"
                className="w-full h-44 rounded-xl border border-surface-border mt-1"
              />
            ) : null}

            {scanning ? (
              <View className="bg-mint border border-primary-border rounded-xl p-3.5 flex-row items-center gap-3">
                <ActivityIndicator size="small" color={THEME_COLORS.navy} />
                <Text className="text-base font-bold text-navy flex-1">
                  Scanning medicine label...
                </Text>
              </View>
            ) : null}

            {scanError ? (
              <View className="bg-soft-orange-bg border border-soft-orange-border rounded-xl p-3.5">
                <Text className="text-base font-semibold text-soft-orange-text">
                  {scanError}
                </Text>
              </View>
            ) : null}
          </SurfaceCard>

          {cameraVerdict ? (
            <View className="gap-3">
              <MedicineVerdictCard
                verdict={cameraVerdict}
                sourceLabel={
                  cameraVerdict.unreadable
                    ? 'Unreadable Label'
                    : 'MEDCHOICE Clinical Verdict'
                }
                onRetryScan={() => void handlePickImage(true)}
                onFindDoctors={(condition) => {
                  onClose();
                  router.push({
                    pathname: '/(patient)/doctors',
                    params: { disease: condition },
                  });
                }}
              />

              {cameraVerdict.found ? (
                <PrimaryButton
                  label="Open Full Clinical Guide (English / हिंदी)"
                  variant="outline"
                  icon={<Sparkles size={18} color={THEME_COLORS.navy} />}
                  onPress={() => {
                    onClose();
                    router.push({
                      pathname: '/(patient)/medicines',
                      params: { q: cameraVerdict.medicineName },
                    });
                  }}
                />
              ) : null}
            </View>
          ) : null}

          {matchedMedicines.length > 0 ? (
            <SurfaceCard className="gap-2.5">
              <Text className="text-base font-bold text-navy">
                Related Catalog Guides
              </Text>
              {matchedMedicines.map((med) => (
                <Pressable
                  key={med.id}
                  onPress={() => {
                    onClose();
                    router.push({
                      pathname: '/(patient)/medicines',
                      params: { openId: med.id, q: med.brandName },
                    });
                  }}
                  className="bg-mint border border-primary-border rounded-xl p-3.5 flex-row items-center justify-between"
                >
                  <View className="flex-row items-center gap-2.5 flex-1">
                    <Pill size={18} color={THEME_COLORS.primaryDark} />
                    <View className="flex-1">
                      <Text className="text-base font-bold text-navy">
                        {med.brandName}
                      </Text>
                      <Text className="text-base text-primary-dark">
                        {med.genericSalt}
                      </Text>
                    </View>
                  </View>
                  <CheckCircle2 size={20} color={THEME_COLORS.primaryDark} />
                </Pressable>
              ))}
            </SurfaceCard>
          ) : null}

          {/* Quick Sample Selector Fallback */}
          <SurfaceCard className="gap-3">
            <Text className="text-lg font-bold text-navy">
              Quick Sample Strips
            </Text>
            <View className="flex-row flex-wrap gap-2.5">
              {SAMPLE_STRIP_SCANS.map((sample) => (
                <Pressable
                  key={sample.id}
                  onPress={() => void handleSampleSelect(sample.query)}
                  style={{ width: '48%' }}
                  className="bg-canvas border border-surface-border rounded-xl p-3 gap-1 active:bg-slate-100"
                >
                  <Text className="text-base font-bold text-navy">
                    {sample.label}
                  </Text>
                  <Text className="text-base text-slate-600" numberOfLines={1}>
                    {sample.subtitle}
                  </Text>
                </Pressable>
              ))}
            </View>
          </SurfaceCard>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
