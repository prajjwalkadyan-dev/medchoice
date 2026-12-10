import { Check, ChevronDown, Plus, ShieldCheck, UserRound, Users, X } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  FormField,
  PrimaryButton,
  SurfaceCard,
  THEME_COLORS,
} from '@/components/carevault-ui';
import { useAuth } from '@/context/auth-context';
import { useFamily } from '@/context/family-context';
import { formatReadableDate, savePatientProfile } from '@/lib/health-locker';

export function FamilySwitcherPill() {
  const { user } = useAuth();
  const {
    members,
    activeMember,
    selectMember,
    addMember,
    updateMemberConsent,
    seniorMode,
  } = useFamily();

  const [modalVisible, setModalVisible] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);

  const [label, setLabel] = useState('');
  const [fullName, setFullName] = useState('');
  const [relation, setRelation] = useState('');
  const [age, setAge] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [chronicConditionsText, setChronicConditionsText] = useState('');
  const [allergiesText, setAllergiesText] = useState('');
  const [consentGranted, setConsentGranted] = useState(false);
  const [sharedWithDoctors, setSharedWithDoctors] = useState(false);

  async function handleAddMember() {
    if (!label.trim() || !fullName.trim()) {
      Alert.alert(
        'Member Details Needed',
        'Please enter a short label (e.g., Spouse, Uncle) and full name.'
      );
      return;
    }

    const parsedAge = Number.parseInt(age, 10);
    const created = await addMember({
      label: label.trim(),
      fullName: fullName.trim(),
      relation: relation.trim() || label.trim(),
      age: Number.isFinite(parsedAge) && parsedAge > 0 ? parsedAge : 0,
      bloodGroup: bloodGroup.trim(),
      emergencyContactName: emergencyContactName.trim(),
      emergencyPhone: emergencyPhone.trim(),
      chronicConditionsText,
      consentGranted,
      sharedWithDoctors: consentGranted && sharedWithDoctors,
    });

    const initialAllergies = allergiesText
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean);

    const emergencySummary = [created.emergencyContactName, created.emergencyPhone]
      .filter(Boolean)
      .join(' • ');

    await savePatientProfile(
      {
        name: created.fullName,
        phone: created.emergencyPhone,
        bloodGroup: created.bloodGroup,
        emergencyContact: emergencySummary,
        allergies: initialAllergies,
      },
      created.id,
      user?.id ?? null
    );

    setLabel('');
    setFullName('');
    setRelation('');
    setAge('');
    setBloodGroup('');
    setEmergencyContactName('');
    setEmergencyPhone('');
    setChronicConditionsText('');
    setAllergiesText('');
    setConsentGranted(false);
    setSharedWithDoctors(false);
    setShowAddForm(false);
    setModalVisible(false);
  }

  return (
    <>
      <Pressable
        onPress={() => setModalVisible(true)}
        accessibilityRole="button"
        accessibilityLabel={`Switch family member, currently ${activeMember.label}`}
        className={`${
          seniorMode ? 'min-h-[48px]' : 'min-h-[42px]'
        } bg-mint border border-primary-border rounded-full px-3 flex-row items-center gap-1.5`}
      >
        <Users size={16} color={THEME_COLORS.primaryDark} />
        <Text
          className={`${
            seniorMode ? 'text-[18px]' : 'text-base'
          } font-bold text-navy`}
        >
          {activeMember.label}
        </Text>
        <ChevronDown size={16} color={THEME_COLORS.navy} />
      </Pressable>

      <Modal
        visible={modalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setModalVisible(false)}
      >
        <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-canvas">
          <View className="px-4 pt-3 pb-3 flex-row items-center justify-between border-b border-surface-border bg-surface">
            <Text className="text-xl font-bold text-navy">
              Family Profiles
            </Text>
            <Pressable
              onPress={() => {
                setShowAddForm(false);
                setModalVisible(false);
              }}
              className="w-11 h-11 rounded-full bg-slate-100 items-center justify-center"
            >
              <X size={22} color={THEME_COLORS.navy} />
            </Pressable>
          </View>

          <ScrollView
            contentContainerClassName="p-4 gap-3"
            keyboardShouldPersistTaps="handled"
          >
            {!showAddForm ? (
              <>
                <Text className="text-base text-slate-600 leading-6">
                  Select a family member to view their own Health Vault, allergies, prescriptions, and Emergency Card.
                </Text>

                {members.map((member) => {
                  const isActive = member.id === activeMember.id;
                  return (
                    <View
                      key={member.id}
                      className={`rounded-2xl p-4 gap-3 border ${
                        isActive
                          ? 'bg-mint border-primary'
                          : 'bg-surface border-surface-border'
                      }`}
                    >
                      <Pressable
                        onPress={async () => {
                          await selectMember(member.id);
                          setModalVisible(false);
                        }}
                        className="flex-row items-center justify-between gap-3"
                      >
                        <View className="flex-row items-center gap-3 flex-1">
                          <View className="w-12 h-12 rounded-2xl bg-navy items-center justify-center">
                            <UserRound size={22} color="#16C6B1" />
                          </View>
                          <View className="flex-1">
                            <Text className="text-lg font-bold text-navy">
                              {member.label} —{' '}
                              {member.fullName.trim() || 'Name not provided'}
                            </Text>
                            <Text className="text-base text-slate-600">
                              {member.relation} • Age{' '}
                              {member.age > 0 ? member.age : 'Not provided'} •
                              Blood {member.bloodGroup || 'Not provided'}
                            </Text>
                          </View>
                        </View>
                        {isActive ? (
                          <Check size={22} color={THEME_COLORS.primaryDark} />
                        ) : null}
                      </Pressable>

                      {/* Per-member privacy & Doctor PIN sharing toggles */}
                      <View className="bg-white/80 border border-surface-border rounded-xl p-3 gap-2.5">
                        <View className="flex-row items-center justify-between gap-2">
                          <View className="flex-1">
                            <Text className="text-sm font-bold text-navy">
                              Health Vault Consent
                            </Text>
                            <Text className="text-xs text-slate-600">
                              {member.consentGranted
                                ? `Granted${
                                    member.consentGrantedAt
                                      ? ` (${formatReadableDate(
                                          member.consentGrantedAt.split('T')[0]
                                        )})`
                                      : ''
                                  }`
                                : 'Not consented yet'}
                            </Text>
                          </View>
                          <Switch
                            value={member.consentGranted}
                            onValueChange={(val) =>
                              void updateMemberConsent(member.id, {
                                consentGranted: val,
                              })
                            }
                            trackColor={{ false: '#CBD5E1', true: '#16C6B1' }}
                            thumbColor="#FFFFFF"
                          />
                        </View>

                        <View className="flex-row items-center justify-between gap-2">
                          <View className="flex-1">
                            <Text className="text-sm font-bold text-navy">
                              Allow Doctor PIN Sharing
                            </Text>
                            <Text className="text-xs text-slate-600">
                              Off by default — enable for clinic visits
                            </Text>
                          </View>
                          <Switch
                            value={member.sharedWithDoctors}
                            disabled={!member.consentGranted}
                            onValueChange={(val) =>
                              void updateMemberConsent(member.id, {
                                sharedWithDoctors: val,
                              })
                            }
                            trackColor={{ false: '#CBD5E1', true: '#0D9488' }}
                            thumbColor="#FFFFFF"
                          />
                        </View>
                      </View>
                    </View>
                  );
                })}

                <PrimaryButton
                  label="+ Add Member"
                  icon={<Plus size={20} color={THEME_COLORS.navy} />}
                  onPress={() => setShowAddForm(true)}
                />
              </>
            ) : (
              <SurfaceCard className="gap-3.5">
                <Text className="text-lg font-bold text-navy">
                  Add New Family Member
                </Text>

                <FormField
                  label="Short Label *"
                  placeholder="e.g., Spouse, Grandpa, Aunt"
                  value={label}
                  onChangeText={setLabel}
                />
                <FormField
                  label="Full Name *"
                  placeholder="Enter full name"
                  value={fullName}
                  onChangeText={setFullName}
                />
                <FormField
                  label="Relation"
                  placeholder="e.g., Spouse, Parent, Child"
                  value={relation}
                  onChangeText={setRelation}
                />
                <View className="flex-row gap-3">
                  <View className="flex-1">
                    <FormField
                      label="Age (Optional)"
                      keyboardType="numeric"
                      placeholder="e.g., 45"
                      value={age}
                      onChangeText={setAge}
                    />
                  </View>
                  <View className="flex-1">
                    <FormField
                      label="Blood Group (Optional)"
                      placeholder="e.g., A+, B+, O-"
                      value={bloodGroup}
                      onChangeText={setBloodGroup}
                    />
                  </View>
                </View>
                <FormField
                  label="Emergency Contact Name (Optional)"
                  placeholder="e.g., Primary Caregiver"
                  value={emergencyContactName}
                  onChangeText={setEmergencyContactName}
                />
                <FormField
                  label="Emergency Contact Phone (Optional)"
                  keyboardType="phone-pad"
                  placeholder="+91 ..."
                  value={emergencyPhone}
                  onChangeText={setEmergencyPhone}
                />
                <FormField
                  label="Known Allergies (comma separated)"
                  placeholder="e.g., Penicillin, Peanuts"
                  value={allergiesText}
                  onChangeText={setAllergiesText}
                />
                <FormField
                  label="Chronic Conditions (comma separated)"
                  placeholder="e.g., Diabetes, Blood Pressure"
                  value={chronicConditionsText}
                  onChangeText={setChronicConditionsText}
                />

                <View className="bg-canvas border border-surface-border rounded-xl p-3 gap-2.5">
                  <View className="flex-row items-center gap-2">
                    <ShieldCheck size={18} color={THEME_COLORS.primaryDark} />
                    <Text className="text-base font-bold text-navy">
                      Member Consent &amp; Sharing Permissions
                    </Text>
                  </View>
                  <View className="flex-row items-center justify-between gap-2">
                    <Text className="text-sm text-slate-700 flex-1">
                      Grant consent to store &amp; manage this member&apos;s health records
                    </Text>
                    <Switch
                      value={consentGranted}
                      onValueChange={(val) => {
                        setConsentGranted(val);
                        if (!val) setSharedWithDoctors(false);
                      }}
                      trackColor={{ false: '#CBD5E1', true: '#16C6B1' }}
                      thumbColor="#FFFFFF"
                    />
                  </View>
                  <View className="flex-row items-center justify-between gap-2">
                    <Text className="text-sm text-slate-700 flex-1">
                      Allow sharing via 6-Digit Doctor PIN (off by default)
                    </Text>
                    <Switch
                      value={sharedWithDoctors}
                      disabled={!consentGranted}
                      onValueChange={setSharedWithDoctors}
                      trackColor={{ false: '#CBD5E1', true: '#0D9488' }}
                      thumbColor="#FFFFFF"
                    />
                  </View>
                </View>

                <View className="flex-row gap-3 pt-1">
                  <PrimaryButton
                    label="Cancel"
                    variant="outline"
                    onPress={() => setShowAddForm(false)}
                    className="flex-1"
                  />
                  <PrimaryButton
                    label="Save Member"
                    onPress={() => void handleAddMember()}
                    className="flex-1"
                  />
                </View>
              </SurfaceCard>
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </>
  );
}
