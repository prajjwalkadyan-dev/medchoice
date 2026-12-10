import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import {
  ArrowLeftRight,
  BadgeCheck,
  CheckCircle2,
  Database,
  ExternalLink,
  Eye,
  LogOut,
  MapPin,
  Navigation,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  PrimaryButton,
  ScreenContainer,
  StatusBadge,
  SurfaceCard,
  THEME_COLORS,
} from '@/components/carevault-ui';
import { MedchoiceLogo } from '@/components/medchoice-logo';
import {
  type DoctorApplicationRow,
  useAuth,
} from '@/context/auth-context';
import { buildGoogleMapsDirectionsUrl } from '@/lib/doctors';
import { resolveSignedStorageUrl } from '@/lib/health-locker';
import { FALLBACK_MEDICINES } from '@/lib/medicines';
import { DOCTOR_CREDENTIALS_BUCKET } from '@/lib/supabase';
import {
  fetchAllDoctorApplications,
  reviewDoctorApplication,
} from '../../services/ecosystem-store';

function SignedCredentialThumb({ pathOrUrl }: { pathOrUrl: string }) {
  const [uri, setUri] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void resolveSignedStorageUrl(pathOrUrl, {
      bucket: DOCTOR_CREDENTIALS_BUCKET,
      logView: false,
    }).then((signed) => {
      if (active) setUri(signed);
    });
    return () => {
      active = false;
    };
  }, [pathOrUrl]);

  if (!uri) {
    return (
      <View
        style={{ width: '100%', height: 84, borderRadius: 8 }}
        className="bg-slate-100 items-center justify-center"
      >
        <ActivityIndicator size="small" color={THEME_COLORS.navy} />
      </View>
    );
  }

  return (
    <Image
      source={{ uri }}
      style={{ width: '100%', height: 84, borderRadius: 8 }}
      resizeMode="cover"
    />
  );
}

export default function AdminDashboardScreen() {
  const router = useRouter();
  const {
    session,
    isLoading,
    isSuperAdmin,
    setAdminPreviewRole,
    signOut,
  } = useAuth();

  const [applications, setApplications] = useState<DoctorApplicationRow[]>([]);
  const [loadingApps, setLoadingApps] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    url: string;
  } | null>(null);

  const loadApplications = useCallback(async () => {
    setLoadingApps(true);
    setFetchError(null);
    const { applications: rows, error } = await fetchAllDoctorApplications();
    setApplications(rows);
    if (error) setFetchError(error);
    setLoadingApps(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (isSuperAdmin) {
        void loadApplications();
      }
    }, [isSuperAdmin, loadApplications])
  );

  if (isLoading) {
    return (
      <ScreenContainer>
        <View className="py-12 items-center justify-center">
          <ActivityIndicator size="large" color={THEME_COLORS.primary} />
        </View>
      </ScreenContainer>
    );
  }

  // Strictly block access from any non-admin email
  if (!session || !isSuperAdmin) {
    return <Redirect href="/(auth)/welcome" />;
  }

  async function handleReview(
    app: DoctorApplicationRow,
    status: 'verified' | 'rejected'
  ) {
    setUpdatingId(app.id);
    const res = await reviewDoctorApplication(
      app.id,
      status,
      status === 'rejected'
        ? 'Medical Council credentials or document upload could not be verified.'
        : undefined
    );
    setUpdatingId(null);

    if (!res.ok) {
      Alert.alert(
        'Update Failed',
        res.error || 'Could not update application status.'
      );
      return;
    }

    await loadApplications();
  }

  return (
    <ScreenContainer>
      <View className="flex-row items-center justify-between pb-1">
        <MedchoiceLogo size="sm" />
        <StatusBadge
          label="Super-Admin"
          variant="info"
          icon={<ShieldCheck size={16} color={THEME_COLORS.navy} />}
        />
      </View>

      <View className="bg-navy rounded-2xl p-4 gap-1.5">
        <Text className="text-2xl font-bold text-white">
          MEDCHOICE Governance &amp; Partner Approval
        </Text>
        <Text className="text-base text-slate-200 leading-6">
          Signed in as {session.user.email}. Inspect uploaded Medical Council credentials before approving doctors onto Patient Search.
        </Text>
      </View>

      {/* Live Partner Applications Queue */}
      <SurfaceCard className="gap-3.5">
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-row items-center gap-2 flex-1">
            <BadgeCheck size={20} color={THEME_COLORS.primaryDark} />
            <Text className="text-lg font-bold text-navy">
              Live Partner Applications ({applications.length})
            </Text>
          </View>
          <Pressable
            onPress={() => void loadApplications()}
            className="w-10 h-10 rounded-full bg-canvas border border-surface-border items-center justify-center"
          >
            <RefreshCw size={18} color={THEME_COLORS.navy} />
          </Pressable>
        </View>

        {fetchError ? (
          <View className="bg-allergy-bg border border-allergy-border rounded-xl p-3">
            <Text className="text-base font-medium text-allergy-text">
              {fetchError}
            </Text>
          </View>
        ) : null}

        {loadingApps ? (
          <View className="py-6 items-center">
            <ActivityIndicator color={THEME_COLORS.primary} />
          </View>
        ) : applications.length === 0 ? (
          <View className="bg-canvas border border-surface-border rounded-xl p-4">
            <Text className="text-base text-slate-600">
              No doctor or clinic applications submitted yet in Supabase (`doctor_applications`).
            </Text>
          </View>
        ) : (
          applications.map((app) => {
            const isVerified = app.verification_status === 'verified';
            const isRejected = app.verification_status === 'rejected';
            const busy = updatingId === app.id;

            return (
              <View
                key={app.id}
                className="bg-canvas border border-surface-border rounded-2xl p-4 gap-3"
              >
                <View className="flex-row items-start justify-between gap-2">
                  <View className="flex-1 gap-0.5">
                    <Text className="text-lg font-bold text-navy">
                      {app.full_name}
                    </Text>
                    <Text className="text-base font-medium text-slate-700">
                      {app.degrees} • {app.specialty}
                    </Text>
                    <Text className="text-base text-slate-600">
                      {app.partner_role === 'clinic'
                        ? 'Clinic / Hospital'
                        : 'Doctor'}{' '}
                      • {app.clinic_name}
                    </Text>
                  </View>
                  <StatusBadge
                    label={
                      isVerified
                        ? 'Verified'
                        : isRejected
                          ? 'Rejected'
                          : 'Pending'
                    }
                    variant={
                      isVerified ? 'benefit' : isRejected ? 'allergy' : 'warning'
                    }
                  />
                </View>

                <View className="bg-surface border border-surface-border rounded-xl p-3 gap-1">
                  <Text className="text-base font-bold text-navy">
                    Reg No: {app.medical_reg_number} ({app.year_of_registration || 'N/A'})
                  </Text>
                  <Text className="text-base text-slate-600">
                    Council: {app.state_medical_council}
                  </Text>
                  {app.email ? (
                    <Text className="text-base text-slate-600">
                      Email: {app.email}
                    </Text>
                  ) : null}
                </View>

                {/* Clinic Address & Admin Map Pin Verification */}
                <View className="bg-mint border border-primary-border rounded-xl p-3 gap-2">
                  <View className="flex-row items-start gap-2">
                    <MapPin size={18} color={THEME_COLORS.primaryDark} />
                    <View className="flex-1">
                      <Text className="text-base font-bold text-navy">
                        Clinic Address
                      </Text>
                      <Text className="text-base text-ink leading-6">
                        {app.clinic_address || 'Address not provided'}
                        {app.city ? `, ${app.city}` : ''}
                      </Text>
                      {typeof app.latitude === 'number' &&
                      typeof app.longitude === 'number' ? (
                        <Text className="text-base font-semibold text-primary-dark mt-0.5">
                          GPS Pinned: {app.latitude.toFixed(4)},{' '}
                          {app.longitude.toFixed(4)}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                  <Pressable
                    onPress={() =>
                      void Linking.openURL(
                        buildGoogleMapsDirectionsUrl({
                          googleMapsUrl: app.google_maps_url,
                          latitude: app.latitude,
                          longitude: app.longitude,
                          clinicName: app.clinic_name,
                          clinicAddress: app.clinic_address,
                          city: app.city,
                        })
                      )
                    }
                    className="min-h-[42px] bg-surface border border-primary-border rounded-xl px-3 flex-row items-center justify-center gap-2"
                  >
                    <Navigation size={16} color={THEME_COLORS.navy} />
                    <Text className="text-base font-bold text-navy">
                      Verify Pin on Google Maps
                    </Text>
                  </Pressable>
                </View>

                {/* Credential Image Previews */}
                <View className="flex-row gap-2.5">
                  {app.degree_cert_url ? (
                    <Pressable
                      onPress={async () => {
                        const signed = await resolveSignedStorageUrl(
                          app.degree_cert_url,
                          {
                            bucket: DOCTOR_CREDENTIALS_BUCKET,
                            recordId: app.id,
                            patientId: app.user_id,
                            actorId: session?.user?.id ?? null,
                            logView: true,
                          }
                        );
                        if (signed) {
                          setPreviewDoc({
                            title: `${app.full_name} — Degree Certificate`,
                            url: signed,
                          });
                        } else {
                          Alert.alert(
                            'Unavailable',
                            'Could not generate temporary view link for this credential.'
                          );
                        }
                      }}
                      className="flex-1 bg-surface border border-surface-border rounded-xl p-2 gap-1.5"
                    >
                      <SignedCredentialThumb pathOrUrl={app.degree_cert_url} />
                      <View className="flex-row items-center justify-center gap-1">
                        <Eye size={15} color={THEME_COLORS.primaryDark} />
                        <Text className="text-base font-semibold text-primary-dark">
                          Degree
                        </Text>
                      </View>
                    </Pressable>
                  ) : null}

                  {app.gov_id_url ? (
                    <Pressable
                      onPress={async () => {
                        const signed = await resolveSignedStorageUrl(
                          app.gov_id_url,
                          {
                            bucket: DOCTOR_CREDENTIALS_BUCKET,
                            recordId: app.id,
                            patientId: app.user_id,
                            actorId: session?.user?.id ?? null,
                            logView: true,
                          }
                        );
                        if (signed) {
                          setPreviewDoc({
                            title: `${app.full_name} — Government ID`,
                            url: signed,
                          });
                        } else {
                          Alert.alert(
                            'Unavailable',
                            'Could not generate temporary view link for this document.'
                          );
                        }
                      }}
                      className="flex-1 bg-surface border border-surface-border rounded-xl p-2 gap-1.5"
                    >
                      <SignedCredentialThumb pathOrUrl={app.gov_id_url} />
                      <View className="flex-row items-center justify-center gap-1">
                        <Eye size={15} color={THEME_COLORS.primaryDark} />
                        <Text className="text-base font-semibold text-primary-dark">
                          Govt ID
                        </Text>
                      </View>
                    </Pressable>
                  ) : null}
                </View>

                <View className="flex-row gap-2.5">
                  <PrimaryButton
                    label={isVerified ? 'Approved' : 'Approve'}
                    variant="primary"
                    loading={busy}
                    disabled={isVerified || busy}
                    icon={<CheckCircle2 size={18} color={THEME_COLORS.navy} />}
                    onPress={() => void handleReview(app, 'verified')}
                    className="flex-1"
                  />
                  <PrimaryButton
                    label="Reject"
                    variant="subtle-danger"
                    loading={busy}
                    disabled={isRejected || busy}
                    icon={<XCircle size={18} color={THEME_COLORS.warningText} />}
                    onPress={() => void handleReview(app, 'rejected')}
                    className="flex-1"
                  />
                </View>
              </View>
            );
          })
        )}
      </SurfaceCard>

      {/* Medicine Database Quality Status */}
      <SurfaceCard className="gap-2.5">
        <View className="flex-row items-center gap-2">
          <Database size={20} color={THEME_COLORS.navy} />
          <Text className="text-lg font-bold text-navy">
            Medicine Database Quality
          </Text>
        </View>
        <Text className="text-base text-ink leading-6">
          {FALLBACK_MEDICINES.length} core medicine monographs + live OpenFDA/RxNorm lookup active. Unverified fields explicitly display &ldquo;Information not verified&rdquo;.
        </Text>
      </SurfaceCard>

      {/* Super-Admin Only Role Switcher */}
      <SurfaceCard className="gap-3 bg-mint border-primary-border">
        <View className="flex-row items-center gap-2">
          <ShieldAlert size={20} color={THEME_COLORS.navy} />
          <Text className="text-lg font-bold text-navy">
            Super-Admin View Switcher
          </Text>
        </View>
        <View className="flex-row gap-2.5">
          <PrimaryButton
            label="Patient View"
            variant="outline"
            icon={<ArrowLeftRight size={18} color={THEME_COLORS.navy} />}
            onPress={async () => {
              await setAdminPreviewRole('patient');
              router.replace('/(patient)/home');
            }}
            className="flex-1"
          />
          <PrimaryButton
            label="Doctor View"
            variant="outline"
            icon={<ArrowLeftRight size={18} color={THEME_COLORS.navy} />}
            onPress={async () => {
              await setAdminPreviewRole('doctor');
              router.replace('/(doctor)/appointments');
            }}
            className="flex-1"
          />
        </View>
      </SurfaceCard>

      <PrimaryButton
        label="Sign Out"
        variant="subtle-danger"
        icon={<LogOut size={19} color={THEME_COLORS.warningText} />}
        onPress={async () => {
          await signOut();
          router.replace('/(auth)/welcome');
        }}
      />

      {/* Full-Screen Credential Document Viewer */}
      <Modal
        visible={Boolean(previewDoc)}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setPreviewDoc(null)}
      >
        <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-canvas">
          <View className="px-4 py-3 flex-row items-center justify-between border-b border-surface-border bg-surface">
            <Text className="text-lg font-bold text-navy flex-1 pr-3" numberOfLines={1}>
              {previewDoc?.title}
            </Text>
            <Pressable
              onPress={() => setPreviewDoc(null)}
              className="w-10 h-10 rounded-full bg-slate-100 items-center justify-center"
            >
              <X size={20} color={THEME_COLORS.navy} />
            </Pressable>
          </View>
          <ScrollView contentContainerClassName="p-4 gap-4">
            {previewDoc ? (
              <>
                <Image
                  source={{ uri: previewDoc.url }}
                  style={{ width: '100%', height: 480, borderRadius: 16 }}
                  resizeMode="contain"
                />
                <PrimaryButton
                  label="Open Document in Browser"
                  variant="outline"
                  icon={<ExternalLink size={18} color={THEME_COLORS.navy} />}
                  onPress={() => void Linking.openURL(previewDoc.url)}
                />
              </>
            ) : null}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </ScreenContainer>
  );
}
