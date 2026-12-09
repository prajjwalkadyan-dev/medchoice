import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  EMERGENCY_SOS_ASYNC_KEY,
  type OfflineEmergencySosSnapshot,
  useAuth,
} from '@/context/auth-context';
import { readJsonStore, writeJsonStore } from '@/lib/local-store';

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
}

export type SpeechLanguage = 'en-IN' | 'hi-IN';

const FAMILY_MEMBERS_KEY = 'medchoice_family_members_v1';
const ACTIVE_MEMBER_KEY = 'medchoice_active_family_member_v1';
const SENIOR_MODE_KEY = 'medchoice_senior_mode_v1';
const SPEECH_LANG_KEY = 'medchoice_speech_lang_v1';

export const DEFAULT_FAMILY_MEMBERS: FamilyMember[] = [
  {
    id: 'self',
    label: 'Self',
    fullName: 'Aarav Sharma',
    relation: 'Self',
    age: 58,
    bloodGroup: 'O+',
    emergencyContactName: 'Ananya Sharma (Daughter)',
    emergencyPhone: '+919820011223',
    chronicConditions: ['Mild Hypertension'],
  },
  {
    id: 'mom',
    label: 'Mom',
    fullName: 'Sunita Sharma',
    relation: 'Mother',
    age: 74,
    bloodGroup: 'B+',
    emergencyContactName: 'Aarav Sharma (Son)',
    emergencyPhone: '+919876543210',
    chronicConditions: ['Type 2 Diabetes', 'Osteopenia'],
  },
  {
    id: 'dad',
    label: 'Dad',
    fullName: 'Rajesh Sharma',
    relation: 'Father',
    age: 78,
    bloodGroup: 'A+',
    emergencyContactName: 'Aarav Sharma (Son)',
    emergencyPhone: '+919876543210',
    chronicConditions: ['Hypertension', 'Acid Reflux (GERD)'],
  },
  {
    id: 'grandmother',
    label: 'Grandmother',
    fullName: 'Kamala Devi',
    relation: 'Grandmother',
    age: 86,
    bloodGroup: 'O+',
    emergencyContactName: 'Aarav Sharma (Grandson)',
    emergencyPhone: '+919876543210',
    chronicConditions: ['Joint Arthritis', 'Dust Sensitivity'],
  },
];

interface FamilyContextValue {
  members: FamilyMember[];
  activeMember: FamilyMember;
  activeMemberId: string;
  selectMember: (memberId: string) => Promise<void>;
  addMember: (input: AddFamilyMemberInput) => Promise<FamilyMember>;
  seniorMode: boolean;
  toggleSeniorMode: () => Promise<void>;
  speechLanguage: SpeechLanguage;
  setSpeechLanguage: (lang: SpeechLanguage) => Promise<void>;
  bodyTextClass: string;
  buttonMinHeightClass: string;
}

const FamilyContext = createContext<FamilyContextValue | null>(null);

export function FamilyProvider({ children }: { children: React.ReactNode }) {
  const { profile: authProfile } = useAuth();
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
      const [storedMembers, storedActiveId, storedSenior, storedLang, sosCache] =
        await Promise.all([
          readJsonStore<FamilyMember[]>(
            FAMILY_MEMBERS_KEY,
            DEFAULT_FAMILY_MEMBERS
          ),
          readJsonStore<string>(ACTIVE_MEMBER_KEY, 'self'),
          readJsonStore<boolean>(SENIOR_MODE_KEY, false),
          readJsonStore<SpeechLanguage>(SPEECH_LANG_KEY, 'en-IN'),
          readJsonStore<OfflineEmergencySosSnapshot | null>(
            EMERGENCY_SOS_ASYNC_KEY,
            null
          ),
        ]);

      if (!active) return;
      let nextMembers =
        Array.isArray(storedMembers) && storedMembers.length > 0
          ? storedMembers
          : DEFAULT_FAMILY_MEMBERS;

      if (sosCache) {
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
              }
            : m
        );
      }

      setMembers(nextMembers);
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
  }, []);

  useEffect(() => {
    if (!authProfile) return;
    const rawContact = authProfile.emergency_contact ?? '';
    const phoneMatch = rawContact.match(/\+?\d[\d\s-]{7,}/);
    const parsedPhone = phoneMatch ? phoneMatch[0].trim() : '';
    const parsedName = rawContact
      .replace(parsedPhone, '')
      .replace(/[•\-()]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    setMembers((prev) => {
      const next = prev.map((m) =>
        m.id === 'self'
          ? {
              ...m,
              fullName: authProfile.full_name || m.fullName,
              age:
                authProfile.age && authProfile.age > 0 ? authProfile.age : m.age,
              bloodGroup: authProfile.blood_group || m.bloodGroup,
              chronicConditions:
                authProfile.chronic_conditions.length > 0
                  ? authProfile.chronic_conditions
                  : m.chronicConditions,
              emergencyContactName: parsedName || m.emergencyContactName,
              emergencyPhone: parsedPhone || m.emergencyPhone,
            }
          : m
      );
      void writeJsonStore(FAMILY_MEMBERS_KEY, next);
      return next;
    });
  }, [authProfile]);

  const activeMember = useMemo(
    () => members.find((m) => m.id === activeMemberId) ?? members[0],
    [members, activeMemberId]
  );

  async function selectMember(memberId: string) {
    setActiveMemberId(memberId);
    await writeJsonStore(ACTIVE_MEMBER_KEY, memberId);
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

    const created: FamilyMember = {
      id: uniqueId,
      label: input.label.trim(),
      fullName: input.fullName.trim() || input.label.trim(),
      relation: input.relation.trim() || input.label.trim(),
      age: Number.isFinite(input.age) && input.age > 0 ? input.age : 60,
      bloodGroup: input.bloodGroup.trim() || 'O+',
      emergencyContactName:
        input.emergencyContactName.trim() || 'Aarav Sharma (Family)',
      emergencyPhone: input.emergencyPhone.trim() || '+919876543210',
      chronicConditions: input.chronicConditionsText
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
    };

    const next = [...members, created];
    setMembers(next);
    setActiveMemberId(created.id);
    await Promise.all([
      writeJsonStore(FAMILY_MEMBERS_KEY, next),
      writeJsonStore(ACTIVE_MEMBER_KEY, created.id),
    ]);
    return created;
  }

  async function toggleSeniorMode() {
    const next = !seniorMode;
    setSeniorMode(next);
    await writeJsonStore(SENIOR_MODE_KEY, next);
  }

  async function setSpeechLanguage(lang: SpeechLanguage) {
    setSpeechLanguageState(lang);
    await writeJsonStore(SPEECH_LANG_KEY, lang);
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
