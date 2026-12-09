import { Check, ChevronDown, Plus, UserRound, Users, X } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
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
import { useFamily } from '@/context/family-context';
import { savePatientProfile } from '@/lib/health-locker';

export function FamilySwitcherPill() {
  const { members, activeMember, selectMember, addMember, seniorMode } =
    useFamily();

  const [modalVisible, setModalVisible] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);

  const [label, setLabel] = useState('');
  const [fullName, setFullName] = useState('');
  const [relation, setRelation] = useState('');
  const [age, setAge] = useState('');
  const [bloodGroup, setBloodGroup] = useState('O+');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [chronicConditionsText, setChronicConditionsText] = useState('');
  const [allergiesText, setAllergiesText] = useState('');

  async function handleAddMember() {
    if (!label.trim() || !fullName.trim()) {
      Alert.alert(
        'Member Details Needed',
        'Please enter a short label (e.g., Spouse, Uncle) and full name.'
      );
      return;
    }

    const created = await addMember({
      label: label.trim(),
      fullName: fullName.trim(),
      relation: relation.trim() || label.trim(),
      age: Number.parseInt(age, 10) || 60,
      bloodGroup: bloodGroup.trim() || 'O+',
      emergencyContactName: 'Aarav Sharma (Family)',
      emergencyPhone: emergencyPhone.trim() || '+919876543210',
      chronicConditionsText,
    });

    const initialAllergies = allergiesText
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean);

    await savePatientProfile(
      {
        name: created.fullName,
        phone: created.emergencyPhone,
        bloodGroup: created.bloodGroup,
        emergencyContact: `${created.emergencyContactName} • ${created.emergencyPhone}`,
        allergies: initialAllergies,
      },
      created.id
    );

    setLabel('');
    setFullName('');
    setRelation('');
    setAge('');
    setEmergencyPhone('');
    setChronicConditionsText('');
    setAllergiesText('');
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
                    <Pressable
                      key={member.id}
                      onPress={async () => {
                        await selectMember(member.id);
                        setModalVisible(false);
                      }}
                      className={`rounded-2xl p-4 flex-row items-center justify-between gap-3 border ${
                        isActive
                          ? 'bg-mint border-primary'
                          : 'bg-surface border-surface-border'
                      }`}
                    >
                      <View className="flex-row items-center gap-3 flex-1">
                        <View className="w-12 h-12 rounded-2xl bg-navy items-center justify-center">
                          <UserRound size={22} color="#16C6B1" />
                        </View>
                        <View className="flex-1">
                          <Text className="text-lg font-bold text-navy">
                            {member.label} — {member.fullName}
                          </Text>
                          <Text className="text-base text-slate-600">
                            {member.relation} • Age {member.age} • Blood{' '}
                            {member.bloodGroup}
                          </Text>
                        </View>
                      </View>
                      {isActive ? (
                        <Check size={22} color={THEME_COLORS.primaryDark} />
                      ) : null}
                    </Pressable>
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
                  placeholder="e.g., Meena Sharma"
                  value={fullName}
                  onChangeText={setFullName}
                />
                <FormField
                  label="Relation"
                  placeholder="e.g., Wife, Grandfather"
                  value={relation}
                  onChangeText={setRelation}
                />
                <View className="flex-row gap-3">
                  <View className="flex-1">
                    <FormField
                      label="Age"
                      keyboardType="numeric"
                      placeholder="65"
                      value={age}
                      onChangeText={setAge}
                    />
                  </View>
                  <View className="flex-1">
                    <FormField
                      label="Blood Group"
                      placeholder="O+"
                      value={bloodGroup}
                      onChangeText={setBloodGroup}
                    />
                  </View>
                </View>
                <FormField
                  label="Emergency Contact Phone"
                  keyboardType="phone-pad"
                  placeholder="+91 98765 43210"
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
