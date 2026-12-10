import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  EMERGENCY_CARD_SCOPE,
  type OfflineEmergencySosSnapshot,
  useAuth,
} from '@/context/auth-context';
import {
  readScopedJsonStore,
  writeScopedJsonStore,
} from '@/lib/local-store';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

export interface FamilyMember {
  id: string;
  label: string; // e.g., "Self", "Mom", "Dad", "Grandmother"
  fullName: string;
  relation: string;
  age: number;
  bloodGroup: string;
  emergencyContactName: string;
  emergencyPhone: string;
  chronicConditions: string[];
  isEmergencyVerified: boolean;
  emergencyVerifiedAt: string | null;
  consentGranted: boolean;
  consentGrantedAt: string | null;
  sharedWithDoctors: boolean;
}

export interface AddFamilyMemberInput {
  label: string;
  fullName: string;
  relation: string;
  age: number;
  bloodGroup: string;
  emergencyContactName: string;
  emergencyPhone: string;
  chronicConditionsText: string;
  consentGranted?: boolean;
  sharedWithDoctors?: boolean;
}

export type SpeechLanguage = 'en-IN' | 'hi-IN';

const FAMILY_MEMBERS_SCOPE = 'family_profiles';
const ACTIVE_MEMBER_SCOPE = 'active_family_member';
const SENIOR_MODE_SCOPE = 'senior_mode';
const SPEECH_LANG_SCOPE = 'speech_lang';

export const DEFAULT_FAMILY_MEMBERS: FamilyMember[] = [
  {
    id: 'self',
    label: 'Self',
    fullName: '',
    relation: 'Self',
    age: 0,
    bloodGroup: '',
    emergencyContactName: '',
    emergencyPhone: '',
    chronicConditions: [],
    isEmergencyVerified: false,
    emergencyVerifiedAt: null,
    consentGranted: false,
    consentGrantedAt: null,
    sharedWithDoctors: false,
  },
];

interface FamilyContextValue {
  members: FamilyMember[];
  activeMember: FamilyMember;
  activeMemberId: string;
  selectMember: (memberId: string) => Promise<void>;
  addMember: (input: AddFamilyMemberInput) => Promise<FamilyMember>;
  confirmEmergencyDetails: (memberId: string) => Promise<void>;
  updateMemberConsent: (
    memberId: string,
    patch: { consentGranted?: boolean; sharedWithDoctors?: boolean }
  ) => Promise<void>;
  seniorMode: boolean;
  toggleSeniorMode: () => Promise<void>;
  speechLanguage: SpeechLanguage;
  setSpeechLanguage: (lang: SpeechLanguage) => Promise<void>;
  bodyTextClass: string;
  buttonMinHeightClass: string;
}

const FamilyContext = createContext<FamilyContextValue | null>(null);

function normalizeMember(raw: Partial<FamilyMember>): FamilyMember {
  return {
    id: String(raw.id || 'self'),
    label: String(raw.label || 'Self'),
    fullName: String(raw.fullName || ''),
    relation: String(raw.relation || 'Self'),
    age: typeof raw.age === 'number' && Number.isFinite(raw.age) ? raw.age : 0,
    bloodGroup: String(raw.bloodGroup || ''),
    emergencyContactName: String(raw.emergencyContactName || ''),
    emergencyPhone: String(raw.emergencyPhone || ''),
    chronicConditions: Array.isArray(raw.chronicConditions)
      ? raw.chronicConditions.map(String)
      : [],
    isEmergencyVerified: Boolean(raw.isEmergencyVerified),
    emergencyVerifiedAt: raw.emergencyVerifiedAt ?? null,
    consentGranted: Boolean(raw.consentGranted),
    consentGrantedAt: raw.consentGrantedAt ?? null,
    sharedWithDoctors:
      Boolean(raw.consentGranted) && Boolean(raw.sharedWithDoctors),
  };
}

async function upsertMemberToSupabase(
  userId: string,
  member: FamilyMember
): Promise<void> {
  if (!isSupabaseConfigured || !userId.trim()) return;
  try {
    await supabase.from('family_members').upsert(
      {
        user_id: userId,
        member_slug: member.id,
        label: member.label,
        full_name: member.fullName,
        relation: member.relation,
        age: member.age > 0 ? member.age : null,
        blood_group: member.bloodGroup || null,
        emergency_contact_name: member.emergencyContactName || null,
        emergency_phone: member.emergencyPhone || null,
        chronic_conditions: member.chronicConditions,
        is_emergency_verified: member.isEmergencyVerified,
        emergency_verified_at: member.emergencyVerifiedAt,
        consent_granted: member.consentGranted,
        consent_granted_at: member.consentGrantedAt,
        shared_with_doctors: member.sharedWithDoctors,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,member_slug' }
    );
  } catch {
    // Saved locally in user-scoped AsyncStorage
  }
}

export function FamilyProvider({ children }: { children: React.ReactNode }) {
  const { user, profile: authProfile } = useAuth();
  const userId = user?.id ?? null;

  const [members, setMembers] = useState<FamilyMember[]>(
    DEFAULT_FAMILY_MEMBERS
  );
  const [activeMemberId, setActiveMemberId] = useState<string>('self');
  const [seniorMode, setSeniorMode] = useState<boolean>(false);
  const [speechLanguage, setSpeechLanguageState] =
    useState<SpeechLanguage>('en-IN');

  useEffect(() => {
    let active = true;

    async function hydrate() {
      if (!userId) {
        if (!active) return;
        setMembers(DEFAULT_FAMILY_MEMBERS);
        setActiveMemberId('self');
        setSeniorMode(false);
        setSpeechLanguageState('en-IN');
        return;
      }

      const [
        storedMembers,
        storedActiveId,
        storedSenior,
        storedLang,
        sosCache,
        remoteRes,
      ] = await Promise.all([
        readScopedJsonStore<FamilyMember[]>(
          userId,
          FAMILY_MEMBERS_SCOPE,
          DEFAULT_FAMILY_MEMBERS
        ),
        readScopedJsonStore<string>(userId, ACTIVE_MEMBER_SCOPE, 'self'),
        readScopedJsonStore<boolean>(userId, SENIOR_MODE_SCOPE, false),
        readScopedJsonStore<SpeechLanguage>(
          userId,
          SPEECH_LANG_SCOPE,
          'en-IN'
        ),
        readScopedJsonStore<OfflineEmergencySosSnapshot | null>(
          userId,
          EMERGENCY_CARD_SCOPE,
          null,
          'self'
        ),
        isSupabaseConfigured
          ? supabase
              .from('family_members')
              .select('*')
              .eq('user_id', userId)
              .order('created_at', { ascending: true })
          : Promise.resolve({ data: null, error: null }),
      ]);

      if (!active) return;

      const remoteRows = Array.isArray(remoteRes?.data) ? remoteRes.data : [];
      let nextMembers: FamilyMember[];

      if (remoteRows.length > 0) {
        nextMembers = remoteRows.map((row: Record<string, unknown>) =>
          normalizeMember({
            id: String(row.member_slug || row.id || 'self'),
            label: String(row.label || 'Self'),
            fullName: String(row.full_name || ''),
            relation: String(row.relation || 'Self'),
            age: typeof row.age === 'number' ? row.age : 0,
            bloodGroup: row.blood_group ? String(row.blood_group) : '',
            emergencyContactName: row.emergency_contact_name
              ? String(row.emergency_contact_name)
              : '',
            emergencyPhone: row.emergency_phone
              ? String(row.emergency_phone)
              : '',
            chronicConditions: Array.isArray(row.chronic_conditions)
              ? row.chronic_conditions.map(String)
              : [],
            isEmergencyVerified: Boolean(row.is_emergency_verified),
            emergencyVerifiedAt: row.emergency_verified_at
              ? String(row.emergency_verified_at)
              : null,
            consentGranted: Boolean(row.consent_granted),
            consentGrantedAt: row.consent_granted_at
              ? String(row.consent_granted_at)
              : null,
            sharedWithDoctors: Boolean(row.shared_with_doctors),
          })
        );
      } else {
        nextMembers = (
          Array.isArray(storedMembers) && storedMembers.length > 0
            ? storedMembers
            : DEFAULT_FAMILY_MEMBERS
        ).map(normalizeMember);
      }

      if (!nextMembers.some((m) => m.id === 'self')) {
        nextMembers = [DEFAULT_FAMILY_MEMBERS[0], ...nextMembers];
      }

      if (sosCache?.isEmergencyVerified) {
        const phoneMatch = sosCache.emergencyContact.match(/\+?\d[\d\s-]{7,}/);
        const parsedPhone = phoneMatch ? phoneMatch[0].trim() : '';
        const parsedName = sosCache.emergencyContact
          .replace(parsedPhone, '')
          .replace(/[•\-()]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();

        nextMembers = nextMembers.map((m) =>
          m.id === 'self'
            ? {
                ...m,
                fullName: sosCache.fullName || m.fullName,
                age: sosCache.age && sosCache.age > 0 ? sosCache.age : m.age,
                bloodGroup: sosCache.bloodGroup || m.bloodGroup,
                chronicConditions:
                  sosCache.chronicConditions.length > 0
                    ? sosCache.chronicConditions
                    : m.chronicConditions,
                emergencyContactName: parsedName || m.emergencyContactName,
                emergencyPhone: parsedPhone || m.emergencyPhone,
                isEmergencyVerified: true,
                emergencyVerifiedAt:
                  sosCache.emergencyVerifiedAt ?? m.emergencyVerifiedAt,
              }
            : m
        );
      }

      setMembers(nextMembers);
      await writeScopedJsonStore(userId, FAMILY_MEMBERS_SCOPE, nextMembers);
      if (storedActiveId) {
        setActiveMemberId(storedActiveId);
      }
      setSeniorMode(Boolean(storedSenior));
      if (storedLang === 'en-IN' || storedLang === 'hi-IN') {
        setSpeechLanguageState(storedLang);
      }
    }

    void hydrate();
    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    if (!authProfile || !userId) return;
    const rawContact = authProfile.emergency_contact ?? '';
    const phoneMatch = rawContact.match(/\+?\d[\d\s-]{7,}/);
    const parsedPhone = phoneMatch ? phoneMatch[0].trim() : '';
    const parsedName = rawContact
      .replace(parsedPhone, '')
      .replace(/[•\-()]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setMembers((prev) => {
        const next = prev.map((m) =>
          m.id === 'self'
            ? {
                ...m,
                fullName: authProfile.full_name || authProfile.email || '',
                age: authProfile.age && authProfile.age > 0 ? authProfile.age : 0,
                bloodGroup: authProfile.blood_group?.trim() || '',
                chronicConditions: authProfile.chronic_conditions ?? [],
                emergencyContactName: parsedName,
                emergencyPhone: parsedPhone,
              }
            : m
        );
        void writeScopedJsonStore(userId, FAMILY_MEMBERS_SCOPE, next);
        const selfMember = next.find((m) => m.id === 'self');
        if (selfMember) {
          void upsertMemberToSupabase(userId, selfMember);
        }
        return next;
      });
    });
    return () => {
      active = false;
    };
  }, [authProfile, userId]);

  const activeMember = useMemo(
    () => members.find((m) => m.id === activeMemberId) ?? members[0],
    [members, activeMemberId]
  );

  async function selectMember(memberId: string) {
    setActiveMemberId(memberId);
    if (userId) {
      await writeScopedJsonStore(userId, ACTIVE_MEMBER_SCOPE, memberId);
    }
  }

  async function addMember(
    input: AddFamilyMemberInput
  ): Promise<FamilyMember> {
    const cleanId =
      input.label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || `member-${Date.now()}`;

    const uniqueId = members.some((m) => m.id === cleanId)
      ? `${cleanId}-${Date.now().toString().slice(-4)}`
      : cleanId;

    const consentGranted = Boolean(input.consentGranted);
    const created: FamilyMember = {
      id: uniqueId,
      label: input.label.trim(),
      fullName: input.fullName.trim() || input.label.trim(),
      relation: input.relation.trim() || input.label.trim(),
      age: Number.isFinite(input.age) && input.age > 0 ? input.age : 0,
      bloodGroup: input.bloodGroup.trim(),
      emergencyContactName: input.emergencyContactName.trim(),
      emergencyPhone: input.emergencyPhone.trim(),
      chronicConditions: input.chronicConditionsText
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
      isEmergencyVerified: false,
      emergencyVerifiedAt: null,
      consentGranted,
      consentGrantedAt: consentGranted ? new Date().toISOString() : null,
      sharedWithDoctors: consentGranted && Boolean(input.sharedWithDoctors),
    };

    const next = [...members, created];
    setMembers(next);
    setActiveMemberId(created.id);
    if (userId) {
      await Promise.all([
        writeScopedJsonStore(userId, FAMILY_MEMBERS_SCOPE, next),
        writeScopedJsonStore(userId, ACTIVE_MEMBER_SCOPE, created.id),
        upsertMemberToSupabase(userId, created),
      ]);
    }
    return created;
  }

  async function confirmEmergencyDetails(memberId: string) {
    if (!userId) return;
    const verifiedAt = new Date().toISOString();
    let confirmedMember: FamilyMember | undefined;

    const next = members.map((m) => {
      if (m.id !== memberId) return m;
      confirmedMember = {
        ...m,
        isEmergencyVerified: true,
        emergencyVerifiedAt: verifiedAt,
      };
      return confirmedMember;
    });

    setMembers(next);
    const writes: Promise<void>[] = [
      writeScopedJsonStore(userId, FAMILY_MEMBERS_SCOPE, next),
    ];

    if (confirmedMember) {
      const contactLine = [
        confirmedMember.emergencyContactName,
        confirmedMember.emergencyPhone,
      ]
        .filter(Boolean)
        .join(' • ');

      writes.push(
        upsertMemberToSupabase(userId, confirmedMember),
        writeScopedJsonStore<OfflineEmergencySosSnapshot>(
          userId,
          EMERGENCY_CARD_SCOPE,
          {
            fullName: confirmedMember.fullName || confirmedMember.label,
            age: confirmedMember.age > 0 ? confirmedMember.age : null,
            bloodGroup: confirmedMember.bloodGroup || '',
            allergies:
              memberId === 'self' ? authProfile?.allergies ?? [] : [],
            chronicConditions: confirmedMember.chronicConditions ?? [],
            emergencyContact: contactLine,
            isEmergencyVerified: true,
            emergencyVerifiedAt: verifiedAt,
            cachedAt: verifiedAt,
          },
          memberId
        )
      );
    }

    await Promise.all(writes);
  }

  async function updateMemberConsent(
    memberId: string,
    patch: { consentGranted?: boolean; sharedWithDoctors?: boolean }
  ) {
    if (!userId) return;
    let updatedMember: FamilyMember | undefined;

    const next = members.map((m) => {
      if (m.id !== memberId) return m;
      const nextConsent =
        patch.consentGranted !== undefined
          ? patch.consentGranted
          : m.consentGranted;
      const nextConsentAt =
        patch.consentGranted !== undefined
          ? patch.consentGranted
            ? m.consentGrantedAt || new Date().toISOString()
            : null
          : m.consentGrantedAt;
      const nextShared = nextConsent
        ? patch.sharedWithDoctors !== undefined
          ? patch.sharedWithDoctors
          : m.sharedWithDoctors
        : false;

      updatedMember = {
        ...m,
        consentGranted: nextConsent,
        consentGrantedAt: nextConsentAt,
        sharedWithDoctors: nextShared,
      };
      return updatedMember;
    });

    setMembers(next);
    const writes: Promise<void>[] = [
      writeScopedJsonStore(userId, FAMILY_MEMBERS_SCOPE, next),
    ];
    if (updatedMember) {
      writes.push(upsertMemberToSupabase(userId, updatedMember));
      if (memberId === 'self' && isSupabaseConfigured) {
        writes.push(
          Promise.resolve(
            supabase
              .from('profiles')
              .update({
                consent_granted: updatedMember.consentGranted,
                consent_granted_at: updatedMember.consentGrantedAt,
                shared_with_doctors: updatedMember.sharedWithDoctors,
                updated_at: new Date().toISOString(),
              })
              .eq('id', userId)
          ).then(() => undefined)
        );
      }
    }
    await Promise.all(writes);
  }

  async function toggleSeniorMode() {
    const next = !seniorMode;
    setSeniorMode(next);
    if (userId) {
      await writeScopedJsonStore(userId, SENIOR_MODE_SCOPE, next);
    }
  }

  async function setSpeechLanguage(lang: SpeechLanguage) {
    setSpeechLanguageState(lang);
    if (userId) {
      await writeScopedJsonStore(userId, SPEECH_LANG_SCOPE, lang);
    }
  }

  const bodyTextClass = seniorMode
    ? 'text-[20px] leading-7 text-navy'
    : 'text-base leading-6 text-ink';

  const buttonMinHeightClass = seniorMode ? 'min-h-[56px]' : 'min-h-[52px]';

  return (
    <FamilyContext.Provider
      value={{
        members,
        activeMember,
        activeMemberId: activeMember.id,
        selectMember,
        addMember,
        confirmEmergencyDetails,
        updateMemberConsent,
        seniorMode,
        toggleSeniorMode,
        speechLanguage,
        setSpeechLanguage,
        bodyTextClass,
        buttonMinHeightClass,
      }}
    >
      {children}
    </FamilyContext.Provider>
  );
}

export function useFamily(): FamilyContextValue {
  const ctx = useContext(FamilyContext);
  if (!ctx) {
    throw new Error('useFamily must be used inside a FamilyProvider');
  }
  return ctx;
}

/**
 * Safe hook for components rendered inside or outside FamilyProvider.
 */
export function useOptionalFamily(): FamilyContextValue | null {
  return useContext(FamilyContext);
}
