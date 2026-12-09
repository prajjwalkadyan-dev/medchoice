import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

interface MedchoiceLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  lightText?: boolean;
}

export function MedchoiceLogo({
  size = 'md',
  showTagline = false,
  lightText = false,
}: MedchoiceLogoProps) {
  const iconSize = size === 'sm' ? 28 : size === 'lg' ? 48 : 34;
  const titleClass =
    size === 'sm'
      ? 'text-lg font-extrabold tracking-tight'
      : size === 'lg'
        ? 'text-3xl font-extrabold tracking-tight'
        : 'text-xl font-extrabold tracking-tight';

  return (
    <View className="flex-row items-center gap-2.5">
      <View
        style={{ width: iconSize, height: iconSize }}
        className="rounded-xl bg-navy items-center justify-center"
      >
        <Svg
          width={iconSize * 0.68}
          height={iconSize * 0.68}
          viewBox="0 0 24 24"
          fill="none"
        >
          <Rect x="9.5" y="3" width="5" height="18" rx="1.8" fill="#16C6B1" />
          <Rect x="3" y="9.5" width="18" height="5" rx="1.8" fill="#16C6B1" />
          <Path
            d="M4.5 12H8.5L10.2 8.5L13.5 15.5L15.4 12H19.5"
            stroke="#FFFFFF"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </View>

      <View>
        <Text
          className={`${titleClass} ${
            lightText ? 'text-white' : 'text-navy'
          }`}
        >
          MED<Text className="text-primary">CHOICE</Text>
        </Text>
        {showTagline ? (
          <Text
            className={`text-base ${
              lightText ? 'text-teal-100' : 'text-ink opacity-75'
            }`}
          >
            Smarter Healthcare. Better Choices.
          </Text>
        ) : null}
      </View>
    </View>
  );
}
