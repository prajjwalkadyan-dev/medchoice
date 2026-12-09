import type { Session, User } from '@supabase/supabase-js';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';

import { savePatientProfile } from '@/lib/health-locker';
import { readJsonStore, writeJsonStore } from '@/lib/local-store';
import {
  ExpoSecureStoreAdapter,
  isSuperAdminEmail,
  isSupabaseConfigured,
  registerSupabaseAppStateListener,
  supabase,
  SUPER_ADMIN_EMAIL,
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
  role?: UserRole;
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
  requestEmailOtp: (
    email: string,
    intendedRole?: 'patient' | 'doctor' | 'clinic'
  ) => Promise<{ ok: boolean; message: string }>;
  verifyEmailOtp: (
    email: string,
    token: string,
    intendedRole?: 'patient' | 'doctor' | 'clinic'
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
}

const ADMIN_PREVIEW_KEY = 'medchoice_admin_preview_role';
const CACHED_PROFILE_KEY = 'medchoice_cached_profile_v1';
export const EMERGENCY_SOS_ASYNC_KEY = 'medchoice_emergency_sos_v1';

export interface OfflineEmergencySosSnapshot {
  fullName: string;
  age: number | null;
  bloodGroup: string;
  allergies: string[];
  chronicConditions: string[];
  emergencyContact: string;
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

async function cacheEmergencyProfileOffline(profile: UserProfile): Promise<void> {
  try {
    await savePatientProfile(
      {
        name: profile.full_name || profile.email,
        phone: profile.email,
        bloodGroup: profile.blood_group || 'O+',
        emergencyContact:
          profile.emergency_contact || 'Add emergency contact in Profile',
        allergies: profile.allergies ?? [],
      },
      'self'
    );
    await Promise.all([
      ExpoSecureStoreAdapter.setItem(
        CACHED_PROFILE_KEY,
        JSON.stringify(profile)
      ),
      writeJsonStore<OfflineEmergencySosSnapshot>(EMERGENCY_SOS_ASYNC_KEY, {
        fullName: profile.full_name || profile.email,
        age: profile.age ?? null,
        bloodGroup: profile.blood_group || 'O+',
        allergies: profile.allergies ?? [],
        chronicConditions: profile.chronic_conditions ?? [],
        emergencyContact: profile.emergency_contact || '',
        cachedAt: new Date().toISOString(),
      }),
    ]);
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

  const syncUserRecords = useCallback(
    async (
      activeSession: Session | null,
      intendedRole?: 'patient' | 'doctor' | 'clinic'
    ): Promise<{
      profile: UserProfile | null;
      doctorApplication: DoctorApplicationRow | null;
    }> => {
      if (!activeSession?.user || !isSupabaseConfigured) {
        setProfile(null);
        setDoctorApplication(null);
        return { profile: null, doctorApplication: null };
      }

      const authUser = activeSession.user;
      const cleanEmail = (authUser.email ?? '').trim().toLowerCase();
      const superAdmin = isSuperAdminEmail(cleanEmail);

      // Load or create row in `profiles`
      const { data: existingRow } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', authUser.id)
        .maybeSingle();

      let resolvedProfile: UserProfile;

      if (existingRow) {
        const targetRole: UserRole = superAdmin
          ? 'admin'
          : intendedRole &&
              existingRow.role === 'patient' &&
              (intendedRole === 'doctor' || intendedRole === 'clinic')
            ? intendedRole
            : normalizeRole(existingRow.role);

        if (targetRole !== existingRow.role) {
          await supabase
            .from('profiles')
            .update({
              role: targetRole,
              updated_at: new Date().toISOString(),
            })
            .eq('id', authUser.id);
        }

        resolvedProfile = {
          id: String(existingRow.id),
          email: String(existingRow.email ?? cleanEmail),
          full_name: String(existingRow.full_name ?? ''),
          role: targetRole,
          age:
            typeof existingRow.age === 'number' ? existingRow.age : null,
          blood_group: existingRow.blood_group
            ? String(existingRow.blood_group)
            : 'O+',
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
        const initialRole: UserRole = superAdmin
          ? 'admin'
          : intendedRole ??
            normalizeRole(authUser.user_metadata?.intended_role);

        const defaultProfile: UserProfile = {
          id: authUser.id,
          email: cleanEmail,
          full_name: superAdmin ? 'Prajjwal Kadyan (Super-Admin)' : '',
          role: initialRole,
          age: null,
          blood_group: 'O+',
          allergies: [],
          chronic_conditions: [],
          emergency_contact: '',
        };

        await supabase.from('profiles').upsert(
          {
            id: defaultProfile.id,
            email: defaultProfile.email,
            full_name: defaultProfile.full_name,
            role: defaultProfile.role,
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

      const resolvedApp = (appRow as DoctorApplicationRow | null) ?? null;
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
          const [{ data }, storedPreview] = await Promise.all([
            supabase.auth.getSession(),
            ExpoSecureStoreAdapter.getItem(ADMIN_PREVIEW_KEY),
          ]);
          if (!mounted) return;

          setSession(data.session);

          if (data.session) {
            try {
              await syncUserRecords(data.session);
            } catch {
              const cachedRaw = await ExpoSecureStoreAdapter.getItem(
                CACHED_PROFILE_KEY
              );
              if (cachedRaw && mounted) {
                try {
                  setProfile(JSON.parse(cachedRaw) as UserProfile);
                } catch {
                  // Ignore malformed cached JSON
                }
              }
            }
            if (
              isSuperAdminEmail(data.session.user?.email) &&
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
          setProfile(null);
          setDoctorApplication(null);
          setAdminPreviewRoleState(null);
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
    email: string,
    intendedRole: 'patient' | 'doctor' | 'clinic' = 'patient'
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
          data: {
            intended_role:
              cleanEmail === SUPER_ADMIN_EMAIL ? 'admin' : intendedRole,
          },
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
    token: string,
    intendedRole?: 'patient' | 'doctor' | 'clinic'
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
      const synced = await syncUserRecords(data.session, intendedRole);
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
    const nextRole: UserRole = isSuperAdminEmail(email)
      ? 'admin'
      : patch.role ?? profile?.role ?? 'patient';

    const payload = {
      id: session.user.id,
      email,
      full_name: patch.full_name ?? profile?.full_name ?? '',
      role: nextRole,
      age: patch.age !== undefined ? patch.age : profile?.age ?? null,
      blood_group: patch.blood_group ?? profile?.blood_group ?? 'O+',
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
      blood_group: data.blood_group ? String(data.blood_group) : 'O+',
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
    if (!isSuperAdminEmail(session?.user?.email)) {
      return;
    }
    setAdminPreviewRoleState(next);
    if (next) {
      await ExpoSecureStoreAdapter.setItem(ADMIN_PREVIEW_KEY, next);
    } else {
      await ExpoSecureStoreAdapter.removeItem(ADMIN_PREVIEW_KEY);
    }
  }

  async function signOut(): Promise<void> {
    if (isSupabaseConfigured) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setProfile(null);
    setDoctorApplication(null);
    setAdminPreviewRoleState(null);
    await Promise.all([
      ExpoSecureStoreAdapter.removeItem(ADMIN_PREVIEW_KEY),
      ExpoSecureStoreAdapter.removeItem(CACHED_PROFILE_KEY),
    ]);
  }

  const isSuperAdmin = isSuperAdminEmail(session?.user?.email);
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
