import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

interface AnimatedLaunchScreenProps {
  isAuthReady: boolean;
}

const ECG_WIDTH = 220;

export function AnimatedLaunchScreen({
  isAuthReady,
}: AnimatedLaunchScreenProps) {
  const [timelineReady, setTimelineReady] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const exitStartedRef = useRef(false);

  // Stage 1: Emblem entrance (0.0s - 0.5s)
  const [emblemOpacity] = useState(() => new Animated.Value(0));
  const [emblemScale] = useState(() => new Animated.Value(0.75));

  // Stage 2: Heartbeat pulse rings & ECG line sweep (0.4s - 1.2s)
  const [ring1Scale] = useState(() => new Animated.Value(0.85));
  const [ring1Opacity] = useState(() => new Animated.Value(0));
  const [ring2Scale] = useState(() => new Animated.Value(0.85));
  const [ring2Opacity] = useState(() => new Animated.Value(0));
  const [ecgOpacity] = useState(() => new Animated.Value(0));
  const [ecgMaskX] = useState(() => new Animated.Value(0));

  // Stage 3: Brand & Tagline reveal (0.7s - 1.3s)
  const [brandOpacity] = useState(() => new Animated.Value(0));
  const [brandTranslateY] = useState(() => new Animated.Value(14));
  const [taglineOpacity] = useState(() => new Animated.Value(0));
  const [taglineTranslateY] = useState(() => new Animated.Value(10));

  // Stage 4: Smooth exit (1.5s - 1.8s)
  const [containerOpacity] = useState(() => new Animated.Value(1));
  const [containerScale] = useState(() => new Animated.Value(1));

  useEffect(() => {
    const hapticTimer = setTimeout(() => {
      if (Platform.OS !== 'web') {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
          () => {}
        );
      }
    }, 450);

    // 1. Emblem Entrance (0.0s -> 0.5s)
    const stage1 = Animated.parallel([
      Animated.timing(emblemOpacity, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(emblemScale, {
        toValue: 1,
        friction: 6,
        tension: 68,
        useNativeDriver: true,
      }),
    ]);

    // 2. Heartbeat Pulse Rings & ECG Line (starts at 400ms, 800ms duration)
    const ring1Anim = Animated.sequence([
      Animated.delay(400),
      Animated.parallel([
        Animated.timing(ring1Opacity, {
          toValue: 0.45,
          duration: 140,
          useNativeDriver: true,
        }),
        Animated.timing(ring1Scale, {
          toValue: 1.75,
          duration: 780,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.sequence([
          Animated.delay(220),
          Animated.timing(ring1Opacity, {
            toValue: 0,
            duration: 560,
            useNativeDriver: true,
          }),
        ]),
      ]),
    ]);

    const ring2Anim = Animated.sequence([
      Animated.delay(580),
      Animated.parallel([
        Animated.timing(ring2Opacity, {
          toValue: 0.32,
          duration: 140,
          useNativeDriver: true,
        }),
        Animated.timing(ring2Scale, {
          toValue: 1.95,
          duration: 720,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.sequence([
          Animated.delay(200),
          Animated.timing(ring2Opacity, {
            toValue: 0,
            duration: 520,
            useNativeDriver: true,
          }),
        ]),
      ]),
    ]);

    const ecgAnim = Animated.sequence([
      Animated.delay(420),
      Animated.parallel([
        Animated.timing(ecgOpacity, {
          toValue: 1,
          duration: 160,
          useNativeDriver: true,
        }),
        Animated.timing(ecgMaskX, {
          toValue: ECG_WIDTH + 12,
          duration: 780,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    ]);

    // 3. Brand Wordmark & Tagline Reveal (700ms + 150ms stagger -> ~1.3s)
    const brandAnim = Animated.sequence([
      Animated.delay(700),
      Animated.parallel([
        Animated.timing(brandOpacity, {
          toValue: 1,
          duration: 420,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(brandTranslateY, {
          toValue: 0,
          duration: 450,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    ]);

    const taglineAnim = Animated.sequence([
      Animated.delay(850),
      Animated.parallel([
        Animated.timing(taglineOpacity, {
          toValue: 1,
          duration: 420,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(taglineTranslateY, {
          toValue: 0,
          duration: 420,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    ]);

    Animated.parallel([
      stage1,
      ring1Anim,
      ring2Anim,
      ecgAnim,
      brandAnim,
      taglineAnim,
    ]).start();

    const minTimer = setTimeout(() => {
      setTimelineReady(true);
    }, 1500);

    return () => {
      clearTimeout(hapticTimer);
      clearTimeout(minTimer);
    };
  }, [
    brandOpacity,
    brandTranslateY,
    ecgMaskX,
    ecgOpacity,
    emblemOpacity,
    emblemScale,
    ring1Opacity,
    ring1Scale,
    ring2Opacity,
    ring2Scale,
    taglineOpacity,
    taglineTranslateY,
  ]);

  useEffect(() => {
    if (!timelineReady || !isAuthReady || exitStartedRef.current) return;
    exitStartedRef.current = true;

    // 4. Smooth Exit (1.5s -> 1.8s)
    Animated.parallel([
      Animated.timing(containerScale, {
        toValue: 1.05,
        duration: 300,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(containerOpacity, {
        toValue: 0,
        duration: 300,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        setDismissed(true);
      }
    });
  }, [timelineReady, isAuthReady, containerOpacity, containerScale]);

  if (dismissed) return null;

  return (
    <Animated.View
      pointerEvents="auto"
      style={[
        StyleSheet.absoluteFill,
        styles.overlay,
        {
          opacity: containerOpacity,
          transform: [{ scale: containerScale }],
        },
      ]}
    >
      {/* Subtle Medical Teal Radial Glow */}
      <View style={styles.outerGlow} />
      <View style={styles.innerGlow} />

      <View style={styles.centerCluster}>
        {/* Expanding Heartbeat Pulse Rings + Emblem */}
        <View style={styles.emblemWrapper}>
          <Animated.View
            style={[
              styles.pulseRing,
              {
                opacity: ring1Opacity,
                transform: [{ scale: ring1Scale }],
              },
            ]}
          />
          <Animated.View
            style={[
              styles.pulseRing,
              {
                opacity: ring2Opacity,
                transform: [{ scale: ring2Scale }],
              },
            ]}
          />

          <Animated.View
            style={[
              styles.shieldCard,
              {
                opacity: emblemOpacity,
                transform: [{ scale: emblemScale }],
              },
            ]}
          >
            <Svg width={66} height={66} viewBox="0 0 24 24" fill="none">
              <Path
                d="M12 2.2L4.2 5.4V11.3C4.2 16.4 7.5 20.9 12 22.3C16.5 20.9 19.8 16.4 19.8 11.3V5.4L12 2.2Z"
                fill="#16C6B1"
                fillOpacity={0.16}
                stroke="#16C6B1"
                strokeWidth="1.4"
              />
              <Rect
                x="10.2"
                y="6.4"
                width="3.6"
                height="11.2"
                rx="1.2"
                fill="#16C6B1"
              />
              <Rect
                x="6.4"
                y="10.2"
                width="11.2"
                height="3.6"
                rx="1.2"
                fill="#16C6B1"
              />
              <Path
                d="M7.5 12H10L11 9.6L12.9 14.4L13.9 12H16.5"
                stroke="#FFFFFF"
                strokeWidth="1.3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </Animated.View>
        </View>

        {/* Animated ECG Waveform Reveal */}
        <Animated.View style={[styles.ecgContainer, { opacity: ecgOpacity }]}>
          <Svg width={ECG_WIDTH} height={36} viewBox={`0 0 ${ECG_WIDTH} 36`}>
            <Path
              d="M0 20 H66 L76 20 L83 10 L90 27 L98 4 L106 32 L113 15 L120 20 H220"
              stroke="#16C6B1"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </Svg>
          <Animated.View
            style={[
              styles.ecgRevealMask,
              {
                transform: [{ translateX: ecgMaskX }],
              },
            ]}
          />
        </Animated.View>

        {/* Wordmark & Tagline */}
        <Animated.View
          style={{
            opacity: brandOpacity,
            transform: [{ translateY: brandTranslateY }],
          }}
        >
          <Text style={styles.wordmark}>
            MED<Text style={styles.wordmarkTeal}>CHOICE</Text>
          </Text>
        </Animated.View>

        <Animated.View
          style={{
            opacity: taglineOpacity,
            transform: [{ translateY: taglineTranslateY }],
          }}
        >
          <Text style={styles.tagline}>
            Smarter Healthcare. Better Choices.
          </Text>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    zIndex: 999,
    elevation: 24,
    backgroundColor: '#102A56',
    alignItems: 'center',
    justifyContent: 'center',
  },
  outerGlow: {
    position: 'absolute',
    width: 340,
    height: 340,
    borderRadius: 170,
    backgroundColor: 'rgba(22, 198, 177, 0.08)',
  },
  innerGlow: {
    position: 'absolute',
    width: 210,
    height: 210,
    borderRadius: 105,
    backgroundColor: 'rgba(22, 198, 177, 0.14)',
  },
  centerCluster: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  emblemWrapper: {
    width: 120,
    height: 120,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseRing: {
    position: 'absolute',
    width: 104,
    height: 104,
    borderRadius: 52,
    borderWidth: 2.5,
    borderColor: '#16C6B1',
    backgroundColor: 'rgba(22, 198, 177, 0.08)',
  },
  shieldCard: {
    width: 96,
    height: 96,
    borderRadius: 28,
    backgroundColor: '#133369',
    borderWidth: 1.5,
    borderColor: 'rgba(22, 198, 177, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ecgContainer: {
    width: ECG_WIDTH,
    height: 36,
    marginTop: 14,
    overflow: 'hidden',
    position: 'relative',
  },
  ecgRevealMask: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: ECG_WIDTH + 12,
    height: 36,
    backgroundColor: '#102A56',
  },
  wordmark: {
    marginTop: 14,
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  wordmarkTeal: {
    color: '#16C6B1',
  },
  tagline: {
    marginTop: 8,
    fontSize: 16,
    fontWeight: '600',
    color: '#E9F8F6',
    textAlign: 'center',
    letterSpacing: 0.3,
  },
});
