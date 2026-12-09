import {
  AlertOctagon,
  Droplets,
  HeartPulse,
  PhoneCall,
  ShieldAlert,
  UserRound,
  X,
} from 'lucide-react-native';
import React from 'react';
import { Linking, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SurfaceCard, THEME_COLORS } from '@/components/carevault-ui';
import type { FamilyMember } from '@/context/family-context';

interface EmergencyCardModalProps {
  visible: boolean;
  onClose: () => void;
  member: FamilyMember;
  allergies: string[];
}

export function EmergencyCardModal({
  visible,
  onClose,
  member,
  allergies,
}: EmergencyCardModalProps) {
  function callNumber(phone: string) {
    void Linking.openURL(`tel:${phone.replace(/\s+/g, '')}`);
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-navy">
        <View className="px-4 pt-3 pb-3 flex-row items-center justify-between border-b border-white/15">
          <View className="flex-row items-center gap-2">
            <ShieldAlert size={24} color="#FFB86B" />
            <Text className="text-xl font-extrabold text-white">
              EMERGENCY MEDICAL CARD
            </Text>
          </View>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close Emergency Card"
            className="w-11 h-11 rounded-full bg-white/15 items-center justify-center"
          >
            <X size={22} color="#FFFFFF" />
          </Pressable>
        </View>

        <ScrollView contentContainerClassName="p-4 gap-3.5">
          {/* Offline Availability Indicator */}
          <View className="bg-white/10 border border-white/20 rounded-xl px-3.5 py-2 flex-row items-center justify-between">
            <Text className="text-sm font-bold text-mint">
              Offline Cached • Zero-Network Emergency Access Ready
            </Text>
          </View>

          {/* Active Member Identity + Blood Group */}
          <SurfaceCard className="gap-3">
            <View className="flex-row items-center justify-between gap-3">
              <View className="flex-row items-center gap-3 flex-1">
                <View className="w-14 h-14 rounded-2xl bg-navy items-center justify-center">
                  <UserRound size={28} color="#16C6B1" />
                </View>
                <View className="flex-1">
                  <Text className="text-2xl font-extrabold text-navy">
                    {member.fullName}
                  </Text>
                  <Text className="text-lg font-medium text-slate-700">
                    {member.relation} • Age {member.age}
                  </Text>
                </View>
              </View>

              <View className="bg-allergy-bg border-2 border-allergy-border rounded-2xl px-4 py-2 items-center">
                <View className="flex-row items-center gap-1">
                  <Droplets size={18} color={THEME_COLORS.warningText} />
                  <Text className="text-2xl font-extrabold text-allergy-text">
                    {member.bloodGroup}
                  </Text>
                </View>
                <Text className="text-base font-semibold text-allergy-text">
                  Blood
                </Text>
              </View>
            </View>
          </SurfaceCard>

          {/* Critical Drug Allergies */}
          <View className="bg-allergy-bg border-2 border-allergy-border rounded-2xl p-4 gap-2">
            <View className="flex-row items-center gap-2">
              <AlertOctagon size={24} color={THEME_COLORS.warningText} />
              <Text className="text-xl font-extrabold text-allergy-text">
                CRITICAL DRUG &amp; FOOD ALLERGIES
              </Text>
            </View>
            <Text className="text-[20px] font-bold text-allergy-text leading-7">
              {allergies.length > 0
                ? allergies.join('  •  ')
                : 'No allergies recorded'}
            </Text>
          </View>

          {/* Chronic Conditions */}
          <View className="bg-soft-orange-bg border-2 border-soft-orange-border rounded-2xl p-4 gap-2">
            <View className="flex-row items-center gap-2">
              <HeartPulse size={22} color={THEME_COLORS.softOrangeText} />
              <Text className="text-xl font-bold text-soft-orange-text">
                CHRONIC CONDITIONS
              </Text>
            </View>
            <Text className="text-[20px] font-semibold text-soft-orange-text leading-7">
              {member.chronicConditions.length > 0
                ? member.chronicConditions.join('  •  ')
                : 'None listed'}
            </Text>
          </View>

          {/* Emergency Contact Card */}
          <SurfaceCard className="gap-3">
            <Text className="text-lg font-bold text-navy">
              Emergency Contact
            </Text>
            <Text className="text-[20px] font-bold text-navy">
              {member.emergencyContactName}
            </Text>
            <Text className="text-lg text-slate-700">
              {member.emergencyPhone}
            </Text>

            <Pressable
              onPress={() => callNumber(member.emergencyPhone)}
              className="min-h-[58px] bg-primary rounded-2xl px-5 flex-row items-center justify-center gap-3 active:opacity-90"
            >
              <PhoneCall size={22} color="#102A56" />
              <Text className="text-[19px] font-extrabold text-navy">
                Call Emergency Contact
              </Text>
            </Pressable>

            <Pressable
              onPress={() => callNumber('112')}
              className="min-h-[56px] bg-allergy-text rounded-2xl px-5 flex-row items-center justify-center gap-3 active:opacity-90"
            >
              <PhoneCall size={22} color="#FFFFFF" />
              <Text className="text-[19px] font-extrabold text-white">
                Call Ambulance (112)
              </Text>
            </Pressable>
          </SurfaceCard>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
