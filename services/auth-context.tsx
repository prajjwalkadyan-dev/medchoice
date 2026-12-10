import type { Session, User } from '@supabase/supabase-js';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  recordSupabaseAuditLog,
  savePatientProfile,
} from '@/lib/health-locker';
import {
  clearAllUserScopedStorage,
  readScopedJsonStore,
  writeScopedJsonStore,
} from '@/lib/local-store';
import {
  ExpoSecureStoreAdapter,
  isAdminAccount,
  isSupabaseConfigured,
  registerSupabaseAppStateListener,
  supabase,
} from './supabase';

export type UserRole = 'patient' | 'doctor' | 'clinic' | 'admin';

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  age: number | null;
  blood_group: string | null;
  allergies: string[];
  chronic_conditions: string[];
  emergency_contact: string | null;
}

export interface DoctorApplicationRow {
  id: string;
  user_id: string;
  email: string | null;
  full_name: string;
  partner_role: 'doctor' | 'clinic';
  medical_reg_number: string;
  state_medical_council: string;
  year_of_registration: string | null;
  university: string | null;
  degrees: string;
  specialty: string;
  clinic_name: string;
  clinic_address: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  google_maps_url: string | null;
  phone: string | null;
  consultation_fee: number;
  timings: string | null;
  known_for: string[];
  degree_cert_url: string | null;
  gov_id_url: string | null;
  verification_status: 'pending' | 'verified' | 'rejected';
  rejection_reason: string | null;
  current_serving_token: number;
  accepting_bookings: boolean;
  created_at: string;
  reviewed_at: string | null;
}

export interface UpdateProfileInput {
  full_name?: string;
  age?: number | null;
  blood_group?: string;
  allergies?: string[];
  chronic_conditions?: string[];
  emergency_contact?: string;
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  role: UserRole | null;
  effectiveRole: UserRole | null;
  adminPreviewRole: 'patient' | 'doctor' | null;
  isSuperAdmin: boolean;
  displayName: string | null;
  doctorApplication: DoctorApplicationRow | null;
  isLoading: boolean;
  isSupabaseConfigured: boolean;
  requestEmailOtp: (email: string) => Promise<{ ok: boolean; message: string }>;
  verifyEmailOtp: (
    email: string,
    token: string
  ) => Promise<{
    ok: boolean;
    error: string | null;
    profile: UserProfile | null;
    doctorApplication: DoctorApplicationRow | null;
  }>;
  updateUserProfile: (
    patch: UpdateProfileInput
  ) => Promise<{ ok: boolean; error: string | null; profile: UserProfile | null }>;
  refreshAuthProfile: () => Promise<void>;
  setAdminPreviewRole: (next: 'patient' | 'doctor' | null) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<{ ok: boolean; error: string | null }>;
}

const LEGACY_ADMIN_PREVIEW_KEY = 'medchoice_admin_preview_role';
const LEGACY_CACHED_PROFILE_KEY = 'medchoice_cached_profile_v1';
export const EMERGENCY_CARD_SCOPE = 'emergency_card';

export function emergencySosStorageKey(
  userId: string,
  memberId = 'self'
): string {
  return `medchoice:${userId}:${memberId}:${EMERGENCY_CARD_SCOPE}`;
}

function cachedProfileSecureKey(userId: string): string {
  return `medchoice_${userId}_cached_profile`;
}

function adminPreviewSecureKey(userId: string): string {
  return `medchoice_${userId}_admin_preview`;
}

export interface OfflineEmergencySosSnapshot {
  fullName: string;
  age: number | null;
  bloodGroup: string;
  allergies: string[];
  chronicConditions: string[];
  emergencyContact: string;
  isEmergencyVerified?: boolean;
  emergencyVerifiedAt?: string | null;
  cachedAt: string;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function normalizeRole(value: unknown): UserRole {
  if (
    value === 'patient' ||
    value === 'doctor' ||
    value === 'clinic' ||
    value === 'admin'
  ) {
    return value;
  }
  return 'patient';
}

async function clearSecureAuthCaches(userId?: string | null): Promise<void> {
  const keys = [LEGACY_ADMIN_PREVIEW_KEY, LEGACY_CACHED_PROFILE_KEY];
  if (userId?.trim()) {
    keys.push(
      cachedProfileSecureKey(userId.trim()),
      adminPreviewSecureKey(userId.trim())
    );
  }
  await Promise.all(keys.map((k) => ExpoSecureStoreAdapter.removeItem(k)));
}

async function cacheEmergencyProfileOffline(profile: UserProfile): Promise<void> {
  if (!profile.id?.trim()) return;
  try {
    const existingSos =
      await readScopedJsonStore<OfflineEmergencySosSnapshot | null>(
        profile.id,
        EMERGENCY_CARD_SCOPE,
        null,
        'self'
      );
    await savePatientProfile(
      {
        name: profile.full_name || profile.email,
        phone: profile.email,
        bloodGroup: profile.blood_group || '',
        emergencyContact: profile.emergency_contact || '',
        allergies: profile.allergies ?? [],
      },
      'self',
      profile.id
    );
    const promises: Promise<void>[] = [
      ExpoSecureStoreAdapter.setItem(
        cachedProfileSecureKey(profile.id),
        JSON.stringify(profile)
      ),
    ];
    // Offline Emergency Card only caches explicitly user-confirmed emergency details
    if (existingSos?.isEmergencyVerified) {
      promises.push(
        writeScopedJsonStore<OfflineEmergencySosSnapshot>(
          profile.id,
          EMERGENCY_CARD_SCOPE,
          {
            fullName: profile.full_name || profile.email,
            age: profile.age ?? null,
            bloodGroup: profile.blood_group || '',
            allergies: profile.allergies ?? [],
            chronicConditions: profile.chronic_conditions ?? [],
            emergencyContact: profile.emergency_contact || '',
            isEmergencyVerified: true,
            emergencyVerifiedAt: existingSos.emergencyVerifiedAt ?? null,
            cachedAt: new Date().toISOString(),
          },
          'self'
        )
      );
    }
    await Promise.all(promises);
  } catch {
    // Best-effort offline SOS cache
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [doctorApplication, setDoctorApplication] =
    useState<DoctorApplicationRow | null>(null);
  const [adminPreviewRole, setAdminPreviewRoleState] = useState<
    'patient' | 'doctor' | null
  >(null);
  const [isLoading, setIsLoading] = useState(true);
  const lastActiveUserIdRef = useRef<string | null>(null);

  const syncUserRecords = useCallback(
    async (
      activeSession: Session | null
    ): Promise<{
      profile: UserProfile | null;
      doctorApplication: DoctorApplicationRow | null;
    }> => {
      if (!activeSession?.user || !isSupabaseConfigured) {
        const prevUserId = lastActiveUserIdRef.current;
        if (prevUserId) {
          lastActiveUserIdRef.current = null;
          await Promise.all([
            clearAllUserScopedStorage(prevUserId),
            clearSecureAuthCaches(prevUserId),
          ]);
        }
        setProfile(null);
        setDoctorApplication(null);
        return { profile: null, doctorApplication: null };
      }

      const authUser = activeSession.user;
      if (
        lastActiveUserIdRef.current &&
        lastActiveUserIdRef.current !== authUser.id
      ) {
        const previousId = lastActiveUserIdRef.current;
        await Promise.all([
          clearAllUserScopedStorage(previousId),
          clearSecureAuthCaches(previousId),
        ]);
      }
      lastActiveUserIdRef.current = authUser.id;
      const cleanEmail = (authUser.email ?? '').trim().toLowerCase();
      const hasJwtAdminClaim =
        authUser.app_metadata && authUser.app_metadata.role === 'admin';

      // Load or create row in `profiles`
      const { data: existingRow } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', authUser.id)
        .maybeSingle();

      let resolvedProfile: UserProfile;

      if (existingRow) {
        const dbRole: UserRole = hasJwtAdminClaim
          ? 'admin'
          : normalizeRole(existingRow.role);

        resolvedProfile = {
          id: String(existingRow.id),
          email: String(existingRow.email ?? cleanEmail),
          full_name: String(existingRow.full_name ?? ''),
          role: dbRole,
          age:
            typeof existingRow.age === 'number' ? existingRow.age : null,
          blood_group: existingRow.blood_group
            ? String(existingRow.blood_group)
            : null,
          allergies: Array.isArray(existingRow.allergies)
            ? existingRow.allergies.map(String)
            : [],
          chronic_conditions: Array.isArray(existingRow.chronic_conditions)
            ? existingRow.chronic_conditions.map(String)
            : [],
          emergency_contact: existingRow.emergency_contact
            ? String(existingRow.emergency_contact)
            : '',
        };
      } else {
        // New users strictly default to 'patient'; doctor/clinic/admin elevation occurs server-side only
        const defaultProfile: UserProfile = {
          id: authUser.id,
          email: cleanEmail,
          full_name: '',
          role: hasJwtAdminClaim ? 'admin' : 'patient',
          age: null,
          blood_group: null,
          allergies: [],
          chronic_conditions: [],
          emergency_contact: '',
        };

        await supabase.from('profiles').upsert(
          {
            id: defaultProfile.id,
            email: defaultProfile.email,
            full_name: defaultProfile.full_name,
            role: 'patient',
            blood_group: defaultProfile.blood_group,
            allergies: defaultProfile.allergies,
            chronic_conditions: defaultProfile.chronic_conditions,
            emergency_contact: defaultProfile.emergency_contact,
          },
          { onConflict: 'id' }
        );

        resolvedProfile = defaultProfile;
      }

      setProfile(resolvedProfile);
      await cacheEmergencyProfileOffline(resolvedProfile);

      // Load partner application status for doctors / clinics
      const { data: appRow } = await supabase
        .from('doctor_applications')
        .select('*')
        .eq('user_id', authUser.id)
        .maybeSingle();

      const resolvedApp: DoctorApplicationRow | null = appRow
        ? {
            id: String(appRow.id),
            user_id: String(appRow.user_id),
            email: appRow.email ? String(appRow.email) : null,
            full_name: String(appRow.full_name ?? ''),
            partner_role:
              appRow.entity_type === 'clinic' || appRow.partner_role === 'clinic'
                ? 'clinic'
                : 'doctor',
            medical_reg_number: String(
              appRow.registration_number ?? appRow.medical_reg_number ?? ''
            ),
            state_medical_council: String(
              appRow.medical_council ?? appRow.state_medical_council ?? ''
            ),
            year_of_registration: appRow.registration_year
              ? String(appRow.registration_year)
              : appRow.year_of_registration
                ? String(appRow.year_of_registration)
                : null,
            university: appRow.university ? String(appRow.university) : null,
            degrees: String(appRow.qualifications ?? appRow.degrees ?? ''),
            specialty: String(appRow.specialty ?? ''),
            clinic_name: String(appRow.clinic_name ?? ''),
            clinic_address: appRow.clinic_address
              ? String(appRow.clinic_address)
              : null,
            city: appRow.city ? String(appRow.city) : null,
            latitude:
              typeof appRow.latitude === 'number' ? appRow.latitude : null,
            longitude:
              typeof appRow.longitude === 'number' ? appRow.longitude : null,
            google_maps_url: appRow.google_maps_url
              ? String(appRow.google_maps_url)
              : null,
            phone: appRow.phone ? String(appRow.phone) : null,
            consultation_fee: Number(appRow.consultation_fee ?? 500),
            timings: appRow.timings ? String(appRow.timings) : null,
            known_for: Array.isArray(appRow.known_for)
              ? appRow.known_for.map((item: unknown) => String(item))
              : [],
            degree_cert_url: appRow.degree_doc_url
              ? String(appRow.degree_doc_url)
              : appRow.degree_cert_url
                ? String(appRow.degree_cert_url)
                : null,
            gov_id_url: appRow.gov_id_doc_url
              ? String(appRow.gov_id_doc_url)
              : appRow.gov_id_url
                ? String(appRow.gov_id_url)
                : null,
            verification_status:
              appRow.verification_status === 'verified' ||
              appRow.verification_status === 'rejected'
                ? appRow.verification_status
                : 'pending',
            rejection_reason: appRow.admin_notes
              ? String(appRow.admin_notes)
              : appRow.rejection_reason
                ? String(appRow.rejection_reason)
                : null,
            current_serving_token: Number(appRow.current_serving_token ?? 1),
            accepting_bookings:
              typeof appRow.accepting_bookings === 'boolean'
                ? appRow.accepting_bookings
                : true,
            created_at: String(
              appRow.submitted_at ?? appRow.created_at ?? new Date().toISOString()
            ),
            reviewed_at: appRow.reviewed_at ? String(appRow.reviewed_at) : null,
          }
        : null;
      setDoctorApplication(resolvedApp);

      return {
        profile: resolvedProfile,
        doctorApplication: resolvedApp,
      };
    },
    []
  );

  useEffect(() => {
    let mounted = true;

    async function bootstrap() {
      try {
        if (isSupabaseConfigured) {
          const { data } = await supabase.auth.getSession();
          if (!mounted) return;

          setSession(data.session);

          if (data.session?.user) {
            const activeUserId = data.session.user.id;
            const storedPreview = await ExpoSecureStoreAdapter.getItem(
              adminPreviewSecureKey(activeUserId)
            );
            const synced = await (async () => {
              try {
                return await syncUserRecords(data.session);
              } catch {
                const cachedRaw = await ExpoSecureStoreAdapter.getItem(
                  cachedProfileSecureKey(activeUserId)
                );
                if (cachedRaw && mounted) {
                  try {
                    const parsed = JSON.parse(cachedRaw) as UserProfile;
                    setProfile(parsed);
                    return { profile: parsed, doctorApplication: null };
                  } catch {
                    // Ignore malformed cached JSON
                  }
                }
                return { profile: null, doctorApplication: null };
              }
            })();
            if (
              isAdminAccount(
                synced.profile?.role,
                data.session.user?.app_metadata
              ) &&
              (storedPreview === 'patient' || storedPreview === 'doctor')
            ) {
              setAdminPreviewRoleState(storedPreview);
            }
          }
        }
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    }

    void bootstrap();

    const cleanupAppState = registerSupabaseAppStateListener();
    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        setSession(nextSession);
        if (nextSession) {
          void syncUserRecords(nextSession);
        } else {
          const prevUserId = lastActiveUserIdRef.current;
          lastActiveUserIdRef.current = null;
          setProfile(null);
          setDoctorApplication(null);
          setAdminPreviewRoleState(null);
          void clearAllUserScopedStorage(prevUserId);
          void clearSecureAuthCaches(prevUserId);
        }
      }
    );

    return () => {
      mounted = false;
      cleanupAppState();
      authListener.subscription.unsubscribe();
    };
  }, [syncUserRecords]);

  async function requestEmailOtp(
    email: string
  ): Promise<{ ok: boolean; message: string }> {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail.includes('@')) {
      return { ok: false, message: 'Enter a valid email address.' };
    }

    if (!isSupabaseConfigured) {
      return {
        ok: false,
        message:
          'Live Supabase Auth is not configured yet. Add your real EXPO_PUBLIC_SUPABASE_ANON_KEY in .env and restart Expo.',
      };
    }

    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser: true,
        },
      });

      if (error) {
        return { ok: false, message: error.message };
      }

      return {
        ok: true,
        message: `6-digit Supabase verification code sent to ${cleanEmail}. Check your inbox (and spam folder).`,
      };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Network error while sending OTP email. Please check your connection.',
      };
    }
  }

  async function verifyEmailOtp(
    email: string,
    token: string
  ): Promise<{
    ok: boolean;
    error: string | null;
    profile: UserProfile | null;
    doctorApplication: DoctorApplicationRow | null;
  }> {
    const cleanEmail = email.trim().toLowerCase();
    const cleanToken = token.trim();

    if (!cleanEmail.includes('@')) {
      return {
        ok: false,
        error: 'Enter a valid email address.',
        profile: null,
        doctorApplication: null,
      };
    }

    if (!/^\d{6}$/.test(cleanToken)) {
      return {
        ok: false,
        error: 'Please enter the exact 6-digit OTP from your email.',
        profile: null,
        doctorApplication: null,
      };
    }

    if (!isSupabaseConfigured) {
      return {
        ok: false,
        error:
          'Supabase Auth requires EXPO_PUBLIC_SUPABASE_ANON_KEY in .env to verify OTP.',
        profile: null,
        doctorApplication: null,
      };
    }

    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanToken,
        type: 'email',
      });

      if (error || !data.session) {
        return {
          ok: false,
          error: error?.message || 'OTP verification failed. Please retry.',
          profile: null,
          doctorApplication: null,
        };
      }

      setSession(data.session);
      const synced = await syncUserRecords(data.session);
      return {
        ok: true,
        error: null,
        profile: synced.profile,
        doctorApplication: synced.doctorApplication,
      };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Network error verifying OTP. Please retry.',
        profile: null,
        doctorApplication: null,
      };
    }
  }

  async function updateUserProfile(patch: UpdateProfileInput): Promise<{
    ok: boolean;
    error: string | null;
    profile: UserProfile | null;
  }> {
    if (!session?.user || !isSupabaseConfigured) {
      return {
        ok: false,
        error: 'You must be signed in with Supabase to update your profile.',
        profile: null,
      };
    }

    const email = (session.user.email ?? '').trim().toLowerCase();

    const payload = {
      id: session.user.id,
      email,
      full_name: patch.full_name ?? profile?.full_name ?? '',
      age: patch.age !== undefined ? patch.age : profile?.age ?? null,
      blood_group:
        patch.blood_group !== undefined
          ? patch.blood_group.trim() || null
          : profile?.blood_group ?? null,
      allergies: patch.allergies ?? profile?.allergies ?? [],
      chronic_conditions:
        patch.chronic_conditions ?? profile?.chronic_conditions ?? [],
      emergency_contact:
        patch.emergency_contact ?? profile?.emergency_contact ?? '',
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('profiles')
      .upsert(payload, { onConflict: 'id' })
      .select('*')
      .single();

    if (error) {
      return { ok: false, error: error.message, profile: null };
    }

    const updated: UserProfile = {
      id: String(data.id),
      email: String(data.email ?? email),
      full_name: String(data.full_name ?? ''),
      role: normalizeRole(data.role),
      age: typeof data.age === 'number' ? data.age : null,
      blood_group: data.blood_group ? String(data.blood_group) : null,
      allergies: Array.isArray(data.allergies)
        ? data.allergies.map(String)
        : [],
      chronic_conditions: Array.isArray(data.chronic_conditions)
        ? data.chronic_conditions.map(String)
        : [],
      emergency_contact: data.emergency_contact
        ? String(data.emergency_contact)
        : '',
    };

    setProfile(updated);
    await cacheEmergencyProfileOffline(updated);
    void recordSupabaseAuditLog({
      userId: session.user.id,
      recordId: session.user.id,
      action: 'profile_update',
      actorId: session.user.id,
      metadata: { fields: Object.keys(patch) },
    });
    return { ok: true, error: null, profile: updated };
  }

  const refreshAuthProfile = useCallback(async () => {
    if (session) {
      await syncUserRecords(session);
    }
  }, [session, syncUserRecords]);

  async function setAdminPreviewRole(
    next: 'patient' | 'doctor' | null
  ): Promise<void> {
    if (
      !isAdminAccount(profile?.role, session?.user?.app_metadata) ||
      !session?.user?.id
    ) {
      return;
    }
    setAdminPreviewRoleState(next);
    const key = adminPreviewSecureKey(session.user.id);
    if (next) {
      await ExpoSecureStoreAdapter.setItem(key, next);
    } else {
      await ExpoSecureStoreAdapter.removeItem(key);
    }
  }

  async function signOut(): Promise<void> {
    const prevUserId = session?.user?.id ?? lastActiveUserIdRef.current;
    lastActiveUserIdRef.current = null;
    if (isSupabaseConfigured) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Proceed with full local cleanup even if network is offline
      }
    }
    setSession(null);
    setProfile(null);
    setDoctorApplication(null);
    setAdminPreviewRoleState(null);
    await Promise.all([
      clearAllUserScopedStorage(prevUserId),
      clearSecureAuthCaches(prevUserId),
    ]);
  }

  async function deleteAccount(): Promise<{
    ok: boolean;
    error: string | null;
  }> {
    if (!session?.user || !isSupabaseConfigured) {
      return {
        ok: false,
        error: 'You must be signed in to delete your account.',
      };
    }

    const activeUid = session.user.id;
    try {
      const { data, error } = await supabase.functions.invoke('delete-account', {
        body: { confirm: true },
      });

      if (error) {
        return { ok: false, error: error.message || 'Account deletion failed.' };
      }

      if (data && typeof data === 'object' && 'error' in data && data.error) {
        return { ok: false, error: String(data.error) };
      }

      lastActiveUserIdRef.current = null;
      try {
        await supabase.auth.signOut();
      } catch {
        // Account already deleted server-side; clear local session state below
      }
      setSession(null);
      setProfile(null);
      setDoctorApplication(null);
      setAdminPreviewRoleState(null);
      await Promise.all([
        clearAllUserScopedStorage(activeUid),
        clearSecureAuthCaches(activeUid),
      ]);
      return { ok: true, error: null };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Unable to delete account right now.',
      };
    }
  }

  const isSuperAdmin = isAdminAccount(
    profile?.role,
    session?.user?.app_metadata
  );
  const role: UserRole | null = session
    ? isSuperAdmin
      ? 'admin'
      : profile?.role ?? 'patient'
    : null;

  const effectiveRole: UserRole | null =
    isSuperAdmin && adminPreviewRole ? adminPreviewRole : role;

  const displayName =
    profile?.full_name?.trim() ||
    doctorApplication?.full_name?.trim() ||
    session?.user?.email ||
    null;

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        role,
        effectiveRole,
        adminPreviewRole,
        isSuperAdmin,
        displayName,
        doctorApplication,
        isLoading,
        isSupabaseConfigured,
        requestEmailOtp,
        verifyEmailOtp,
        updateUserProfile,
        refreshAuthProfile,
        setAdminPreviewRole,
        signOut,
        deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
