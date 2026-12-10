import { useFocusEffect, useRouter } from 'expo-router';
import {
  AlertOctagon,
  Droplets,
  Eye,
  LogOut,
  Phone,
  Plus,
  ShieldCheck,
  Trash2,
  UserRound,
  Volume2,
  X,
} from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { Alert, Pressable, Switch, Text, TextInput, View } from 'react-native';

import {
  PrimaryButton,
  ScreenContainer,
  StatusBadge,
  SurfaceCard,
  THEME_COLORS,
} from '@/components/carevault-ui';
import { FamilySwitcherPill } from '@/components/family-switcher';
import { useAuth } from '@/context/auth-context';
import { useFamily } from '@/context/family-context';
import {
  type BookedDoctorAccess,
  formatReadableDate,
  loadBookedDoctorAccess,
  loadPatientProfile,
  type PatientProfileData,
  saveBookedDoctorAccess,
  savePatientProfile,
  updateBookedDoctorAccessPreference,
} from '@/lib/health-locker';

export default function PatientProfileScreen() {
  const router = useRouter();
  const {
    user,
    displayName,
    profile: authProfile,
    updateUserProfile,
    isSuperAdmin,
    setAdminPreviewRole,
    signOut,
    deleteAccount,
  } = useAuth();
  const [deletingAccount, setDeletingAccount] = useState(false);
  const {
    activeMember,
    activeMemberId,
    updateMemberConsent,
    seniorMode,
    toggleSeniorMode,
    speechLanguage,
    setSpeechLanguage,
    bodyTextClass,
  } = useFamily();
  const activeUserId = user?.id ?? authProfile?.id ?? null;

  const [profile, setProfile] = useState<PatientProfileData>(() => ({
    name:
      activeMemberId === 'self'
        ? displayName?.trim() || authProfile?.email || 'Patient'
        : activeMember.fullName || activeMember.label,
    phone: activeMemberId === 'self' ? authProfile?.email || '' : '',
    bloodGroup:
      activeMemberId === 'self'
        ? authProfile?.blood_group || ''
        : activeMember.bloodGroup || '',
    emergencyContact: '',
    allergies:
      activeMemberId === 'self' ? authProfile?.allergies ?? [] : [],
  }));
  const [newAllergy, setNewAllergy] = useState('');
  const [consents, setConsents] = useState<BookedDoctorAccess[]>([]);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      async function bootstrap() {
        const [loadedProfile, loadedDoctors] = await Promise.all([
          loadPatientProfile(
            activeMemberId === 'self' ? displayName : activeMember.fullName,
            activeMemberId,
            activeUserId
          ),
          loadBookedDoctorAccess(activeUserId),
        ]);
        if (!active) return;
        setProfile(loadedProfile);
        setConsents(loadedDoctors);
      }

      void bootstrap();
      return () => {
        active = false;
      };
    }, [displayName, activeMemberId, activeMember.fullName, activeUserId])
  );

  function handleAddAllergy() {
    const trimmed = newAllergy.trim();
    if (!trimmed) return;

    const exists = profile.allergies.some(
      (item) => item.toLowerCase() === trimmed.toLowerCase()
    );
    if (exists) {
      setNewAllergy('');
      return;
    }

    const updated: PatientProfileData = {
      ...profile,
      allergies: [...profile.allergies, trimmed],
    };
    setProfile(updated);
    setNewAllergy('');
    void savePatientProfile(updated, activeMemberId, activeUserId);
    if (activeMemberId === 'self') {
      void updateUserProfile({ allergies: updated.allergies });
    }
  }

  function handleRemoveAllergy(allergyName: string) {
    const updated: PatientProfileData = {
      ...profile,
      allergies: profile.allergies.filter((item) => item !== allergyName),
    };
    setProfile(updated);
    void savePatientProfile(updated, activeMemberId, activeUserId);
    if (activeMemberId === 'self') {
      void updateUserProfile({ allergies: updated.allergies });
    }
  }

  function toggleConsent(id: string) {
    setConsents((prev) => {
      const target = prev.find((item) => item.id === id);
      const updated = prev.map((item) =>
        item.id === id ? { ...item, hasAccess: !item.hasAccess } : item
      );
      void saveBookedDoctorAccess(updated, authProfile?.id ?? null);
      if (target) {
        void updateBookedDoctorAccessPreference(
          id,
          !target.hasAccess,
          authProfile?.id ?? null
        );
      }
      return updated;
    });
  }

  async function handleSignOut() {
    await signOut();
    router.replace('/(auth)/welcome');
  }

  function confirmDeleteAccount() {
    Alert.alert(
      'Delete Account & Erase My Data?',
      'This will permanently delete your profile, family members, Health Vault files, prescriptions, appointments, and login account. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Yes, Erase Everything',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setDeletingAccount(true);
              const res = await deleteAccount();
              setDeletingAccount(false);
              if (!res.ok) {
                Alert.alert(
                  'Could Not Delete Account',
                  res.error || 'Please try again when online.'
                );
                return;
              }
              Alert.alert(
                'Account Deleted',
                'Your MEDCHOICE account and all stored medical data have been permanently erased.'
              );
              router.replace('/(auth)/welcome');
            })();
          },
        },
      ]
    );
  }

  return (
    <ScreenContainer>
      {/* MEDCHOICE Header + Family Switcher */}
      <View className="flex-row items-start justify-between gap-2 pb-1">
        <View className="flex-1">
          <Text className="text-base font-bold text-accent tracking-wide">
            MEDCHOICE
          </Text>
          <Text className="text-2xl font-bold text-royal mt-0.5 tracking-tight">
            Profile &amp; Accessibility
          </Text>
          <Text className={`mt-1 ${bodyTextClass}`}>
            Viewing {activeMember.label} ({activeMember.relation})
          </Text>
        </View>
        <View className="items-end gap-2">
          <FamilySwitcherPill />
          {isSuperAdmin ? (
            <Pressable
              onPress={async () => {
                await setAdminPreviewRole(null);
                router.replace('/(admin)/dashboard');
              }}
              className="bg-navy px-3 py-1.5 rounded-full"
            >
              <Text className="text-base font-bold text-white">
                Back to Admin
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Senior-Friendly Accessibility Controls */}
      <SurfaceCard className="bg-mint border-primary-border gap-3">
        <View className="flex-row items-center justify-between gap-3">
          <View className="flex-row items-start gap-2.5 flex-1">
            <Eye size={22} color={THEME_COLORS.navy} />
            <View className="flex-1">
              <Text className="text-lg font-bold text-navy">
                Large Text / Senior Mode
              </Text>
              <Text className={bodyTextClass}>
                Scales text to 20px, boosts contrast, and enlarges buttons to 56px across all screens.
              </Text>
            </View>
          </View>
          <Switch
            value={seniorMode}
            onValueChange={() => void toggleSeniorMode()}
            trackColor={{ false: '#CBD5E1', true: '#16C6B1' }}
            thumbColor="#FFFFFF"
            accessibilityLabel="Toggle Large Text Senior Mode"
          />
        </View>

        <View className="bg-surface border border-primary-border rounded-xl p-3 flex-row items-center justify-between gap-2">
          <View className="flex-row items-center gap-2 flex-1">
            <Volume2 size={19} color={THEME_COLORS.primaryDark} />
            <Text className="text-base font-bold text-navy">
              Voice Read-Aloud Language
            </Text>
          </View>
          <View className="flex-row bg-canvas border border-surface-border rounded-full p-1 gap-1">
            <Pressable
              onPress={() => void setSpeechLanguage('en-IN')}
              className={`px-3 py-1 rounded-full ${
                speechLanguage === 'en-IN' ? 'bg-navy' : 'bg-transparent'
              }`}
            >
              <Text
                className={`text-base font-bold ${
                  speechLanguage === 'en-IN' ? 'text-white' : 'text-navy'
                }`}
              >
                EN
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void setSpeechLanguage('hi-IN')}
              className={`px-3 py-1 rounded-full ${
                speechLanguage === 'hi-IN' ? 'bg-navy' : 'bg-transparent'
              }`}
            >
              <Text
                className={`text-base font-bold ${
                  speechLanguage === 'hi-IN' ? 'text-white' : 'text-navy'
                }`}
              >
                हिंदी
              </Text>
            </Pressable>
          </View>
        </View>
      </SurfaceCard>

      {/* Personal Details Card */}
      <SurfaceCard className="gap-3.5">
        <View className="flex-row items-center gap-3.5">
          <View className="w-16 h-16 rounded-2xl bg-accent-soft border border-accent-border items-center justify-center">
            <UserRound size={30} color={THEME_COLORS.royal} />
          </View>
          <View className="flex-1 gap-1">
            <Text className="text-xl font-bold text-royal">
              {(activeMemberId === 'self'
                ? authProfile?.full_name || profile.name
                : profile.name
              ).trim() || 'Name not provided'}
            </Text>
            <View className="flex-row items-center gap-2">
              <Phone size={16} color={THEME_COLORS.textMuted} />
              <Text className="text-base text-slate-700">
                {(activeMemberId === 'self'
                  ? authProfile?.email || profile.phone
                  : profile.phone
                ).trim() || 'Not provided'}
              </Text>
            </View>
          </View>
          <View className="bg-allergy-bg border border-allergy-border px-3 py-1.5 rounded-xl items-center">
            <View className="flex-row items-center gap-1">
              <Droplets size={15} color={THEME_COLORS.warningText} />
              <Text className="text-base font-bold text-allergy-text">
                {(activeMemberId === 'self'
                  ? authProfile?.blood_group || profile.bloodGroup
                  : profile.bloodGroup
                ).trim() || 'Not provided'}
              </Text>
            </View>
          </View>
        </View>

        <View className="bg-canvas border border-surface-border rounded-xl p-3.5 gap-1">
          <Text className="text-base font-semibold text-royal">
            Emergency Contact
          </Text>
          <Text className="text-base text-slate-600">
            {profile.emergencyContact.trim() || 'Not provided'}
          </Text>
        </View>
      </SurfaceCard>

      {/* Known Medicine & Food Allergies Warning Card (#FEF2F2) */}
      <SurfaceCard className="bg-allergy-bg border-allergy-border gap-3">
        <View className="flex-row items-center gap-2">
          <AlertOctagon size={22} color={THEME_COLORS.warningText} />
          <Text className="text-xl font-bold text-allergy-text flex-1">
            Known Medicine &amp; Food Allergies
          </Text>
        </View>

        <Text className="text-base text-allergy-text leading-6">
          Shown immediately to approved doctors before they prescribe any medicine.
        </Text>

        {/* Interactive Allergy Pills */}
        <View className="flex-row flex-wrap gap-2">
          {profile.allergies.map((allergy) => (
            <View
              key={allergy}
              className="min-h-[42px] bg-surface border border-allergy-border rounded-full pl-3.5 pr-2 flex-row items-center gap-2"
            >
              <Text className="text-base font-semibold text-allergy-text">
                {allergy}
              </Text>
              <Pressable
                onPress={() => handleRemoveAllergy(allergy)}
                accessibilityRole="button"
                accessibilityLabel={`Remove allergy ${allergy}`}
                className="w-8 h-8 rounded-full bg-allergy-bg items-center justify-center"
              >
                <X size={16} color={THEME_COLORS.warningText} />
              </Pressable>
            </View>
          ))}

          {profile.allergies.length === 0 ? (
            <Text className="text-base text-allergy-text italic">
              No allergies listed yet. Add any below.
            </Text>
          ) : null}
        </View>

        {/* Add Allergy Input Row */}
        <View className="flex-row items-center gap-2 pt-1">
          <TextInput
            value={newAllergy}
            onChangeText={setNewAllergy}
            placeholder="Add allergy (e.g., Penicillin, Sulfa)"
            placeholderTextColor="#991B1B"
            returnKeyType="done"
            onSubmitEditing={handleAddAllergy}
            className="flex-1 min-h-[48px] bg-surface border border-allergy-border rounded-xl px-3.5 text-base text-slate-900"
          />
          <Pressable
            onPress={handleAddAllergy}
            accessibilityRole="button"
            accessibilityLabel="Add allergy"
            className="min-h-[48px] px-4 rounded-xl bg-allergy-text flex-row items-center justify-center gap-1.5"
          >
            <Plus size={18} color="#FFFFFF" />
            <Text className="text-base font-semibold text-white">Add</Text>
          </Pressable>
        </View>
      </SurfaceCard>

      {/* Per-Member Consent & Access Control */}
      <SurfaceCard className="gap-3">
        <View className="flex-row items-center gap-2">
          <ShieldCheck size={22} color={THEME_COLORS.primaryDark} />
          <Text className="text-xl font-bold text-royal">
            {activeMember.label} Privacy &amp; Consent
          </Text>
        </View>
        <Text className="text-base text-slate-600 leading-6">
          Explicitly control record consent and Doctor PIN sharing for{' '}
          {activeMember.fullName.trim() || activeMember.label}.
        </Text>

        <View className="bg-canvas border border-surface-border rounded-xl p-3.5 flex-row items-center justify-between gap-3">
          <View className="flex-1">
            <Text className="text-base font-bold text-royal">
              Health Vault Record Consent
            </Text>
            <Text className="text-sm text-slate-600">
              {activeMember.consentGranted
                ? `Consented${
                    activeMember.consentGrantedAt
                      ? ` on ${formatReadableDate(
                          activeMember.consentGrantedAt.split('T')[0]
                        )}`
                      : ''
                  }`
                : 'Off by default — turn on to store records'}
            </Text>
          </View>
          <Switch
            value={activeMember.consentGranted}
            onValueChange={(val) =>
              void updateMemberConsent(activeMember.id, {
                consentGranted: val,
              })
            }
            trackColor={{ false: '#CBD5E1', true: '#16C6B1' }}
            thumbColor="#FFFFFF"
            accessibilityLabel={`Toggle Health Vault consent for ${activeMember.label}`}
          />
        </View>

        <View className="bg-canvas border border-surface-border rounded-xl p-3.5 flex-row items-center justify-between gap-3">
          <View className="flex-1">
            <Text className="text-base font-bold text-royal">
              Allow Doctor PIN Sharing
            </Text>
            <Text className="text-sm text-slate-600">
              {activeMember.sharedWithDoctors
                ? 'Authorized doctors with 6-digit PIN can view records'
                : 'Off by default — Doctor PIN sharing blocked'}
            </Text>
          </View>
          <Switch
            value={activeMember.sharedWithDoctors}
            disabled={!activeMember.consentGranted}
            onValueChange={(val) =>
              void updateMemberConsent(activeMember.id, {
                sharedWithDoctors: val,
              })
            }
            trackColor={{ false: '#CBD5E1', true: '#0D9488' }}
            thumbColor="#FFFFFF"
            accessibilityLabel={`Toggle Doctor PIN sharing for ${activeMember.label}`}
          />
        </View>
      </SurfaceCard>

      {/* Doctor Access Control */}
      <SurfaceCard className="gap-3">
        <View className="flex-row items-center gap-2">
          <ShieldCheck size={22} color={THEME_COLORS.primary} />
          <Text className="text-xl font-bold text-royal">
            Doctor Access Permissions
          </Text>
        </View>
        <Text className="text-base text-slate-600 leading-6">
          Control which booked doctors can view your Health Locker records.
        </Text>

        {consents.length === 0 ? (
          <View className="bg-canvas border border-surface-border rounded-xl p-4 items-center">
            <Text className="text-base font-medium text-slate-600 text-center">
              No booked doctors yet
            </Text>
          </View>
        ) : (
          consents.map((item) => (
            <View
              key={item.id}
              className="flex-row items-center justify-between gap-3 bg-canvas border border-surface-border rounded-xl p-3.5"
            >
              <View className="flex-1">
                <Text className="text-base font-bold text-royal">
                  {item.doctorName}
                </Text>
                <Text className="text-base text-slate-600">
                  {item.clinicName} • {item.appointmentLabel}
                </Text>
              </View>
              <Switch
                value={item.hasAccess}
                onValueChange={() => toggleConsent(item.id)}
                trackColor={{ false: '#CBD5E1', true: '#0D9488' }}
                thumbColor="#FFFFFF"
                accessibilityLabel={`Toggle access for ${item.doctorName}`}
              />
            </View>
          ))
        )}
      </SurfaceCard>

      <PrimaryButton
        label="Sign Out / Switch Role"
        variant="subtle-danger"
        icon={<LogOut size={20} color={THEME_COLORS.warningText} />}
        onPress={() => void handleSignOut()}
      />

      <SurfaceCard className="bg-allergy-bg border-allergy-border gap-3">
        <Text className="text-lg font-bold text-allergy-text">
          Account &amp; Data Erasure
        </Text>
        <Text className="text-base text-allergy-text leading-6">
          Permanently remove your MEDCHOICE account, uploaded medical records,
          family profiles, and offline device cache.
        </Text>
        <PrimaryButton
          label="Delete Account & Erase My Data"
          variant="subtle-danger"
          loading={deletingAccount}
          icon={<Trash2 size={20} color={THEME_COLORS.warningText} />}
          onPress={confirmDeleteAccount}
        />
      </SurfaceCard>
    </ScreenContainer>
  );
}
