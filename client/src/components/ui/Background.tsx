/**
 * Sky layers.
 *
 * The login uses the real Vanta NET background from the mockup (WebView).
 * The app keeps the native day sky and, for the dark theme, a static star
 * field. Clouds drift with native-driver Animated loops, and their layout is
 * regenerated only after a resize settles, so dragging the window does not
 * restart the animations on every frame.
 */
import {memo, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {Animated, Easing, StyleSheet, View} from 'react-native';
import {useAppActive} from '../../hooks/useAppActive';
import {useDebouncedSize} from '../../hooks/useDebouncedSize';
import {useWindowSize} from '../../hooks/useWindowSize';
import {useTheme, type Theme} from '../../theme';

/** Timers never start under Jest: they would keep the test process alive. */
const ANIMATIONS_ENABLED = process.env.NODE_ENV !== 'test';
const BAND_COUNT = 24;
const STAR_COUNT = 28;
const STAR_TICK_MS = 120;
const STAR_FADE_MS = 900;

function parseHex(hex: string): [number, number, number] {
  const value = hex.replace('#', '');
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ];
}

function mixHex(from: string, to: string, t: number): string {
  const a = parseHex(from);
  const b = parseHex(to);
  const channel = (index: number) =>
    Math.round(a[index] + (b[index] - a[index]) * t)
      .toString(16)
      .padStart(2, '0');
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}

function skyColor(theme: Theme, t: number): string {
  return t < 0.5
    ? mixHex(theme.colors.skyTop, theme.colors.skyMid, t * 2)
    : mixHex(theme.colors.skyMid, theme.colors.skyBottom, (t - 0.5) * 2);
}

function Sky({theme, height}: {theme: Theme; height: number}) {
  const bands = useMemo(
    () =>
      Array.from({length: BAND_COUNT}, (_, index) => ({
        key: index,
        color: skyColor(theme, index / (BAND_COUNT - 1)),
      })),
    [theme],
  );

  return (
    <View style={StyleSheet.absoluteFill}>
      {bands.map((band, index) => (
        <View
          key={band.key}
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: (index / BAND_COUNT) * height,
            height: height / BAND_COUNT + 1,
            backgroundColor: band.color,
          }}
        />
      ))}
    </View>
  );
}

function Celestial({theme}: {theme: Theme}) {
  const size = 150;

  if (theme.mode === 'dark') {
    return (
      <View
        style={{
          position: 'absolute',
          top: 54,
          right: '18%',
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: theme.colors.moon,
          shadowColor: '#96beff',
          shadowOpacity: 0.22,
          shadowRadius: 45,
          shadowOffset: {width: 0, height: 0},
        }}>
        <View
          style={{
            position: 'absolute',
            top: -12,
            left: 24,
            width: size * 0.9,
            height: size * 0.9,
            borderRadius: (size * 0.9) / 2,
            backgroundColor: theme.colors.skyMid,
          }}
        />
      </View>
    );
  }

  return (
    <View
      style={{
        position: 'absolute',
        top: 58,
        right: '18%',
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: theme.colors.sun,
        opacity: 0.9,
        shadowColor: theme.colors.sun,
        shadowOpacity: 0.8,
        shadowRadius: 40,
        shadowOffset: {width: 0, height: 0},
      }}
    />
  );
}

interface HomeStar {
  key: number;
  x: number;
  y: number;
  size: number;
  baseOpacity: number;
  phase: number;
  twinkleSpeed: number;
  age: number;
  life: number;
  respawnAt: number;
}

function createStar(key: number, width: number, height: number): HomeStar {
  return {
    key,
    x: Math.random() * width,
    y: Math.random() * height * 0.9,
    size: 1 + Math.random() * 1.8,
    baseOpacity: 0.25 + Math.random() * 0.6,
    phase: Math.random() * Math.PI * 2,
    twinkleSpeed: 0.6 + Math.random() * 1.2,
    age: 0,
    life: 5_000 + Math.random() * 9_000,
    respawnAt: 0,
  };
}

/**
 * Home night sky: static stars on the dashboard. The animated login night is
 * handled by Vanta.
 */
const HomeStars = memo(function HomeStars({
  width,
  height,
  color,
  animated,
}: {
  width: number;
  height: number;
  color: string;
  animated: boolean;
}) {
  const [stars, setStars] = useState<HomeStar[]>(() =>
    Array.from({length: STAR_COUNT}, (_, index) =>
      createStar(index, width, height),
    ),
  );

  useEffect(() => {
    if (!ANIMATIONS_ENABLED || animated) {
      return;
    }

    // Static stars: the animation was what faded them in from age 0.
    setStars(
      Array.from({length: STAR_COUNT}, (_, index) =>
        createStar(index, width, height),
      ),
    );
  }, [animated, width, height]);

  useEffect(() => {
    if (!ANIMATIONS_ENABLED || !animated) {
      return;
    }

    let raf = 0;
    let last = Date.now();

    const step = () => {
      const now = Date.now();
      const elapsed = now - last;

      if (elapsed >= STAR_TICK_MS) {
        const dt = Math.min(0.05, elapsed / 1000);
        last = now;

        setStars(current =>
          current.map(star => {
            if (star.respawnAt > 0) {
              if (now < star.respawnAt) {
                return star;
              }
              return createStar(star.key, width, height);
            }

            const age = star.age + dt * 1000;
            if (age >= star.life) {
              return {
                ...star,
                age: star.life,
                respawnAt: now + 300 + Math.random() * 1_200,
              };
            }

            return {...star, age};
          }),
        );
      }

      raf = requestAnimationFrame(step);
    };

    raf = requestAnimationFrame(step);

    return () => cancelAnimationFrame(raf);
  }, [width, height, animated]);

  return (
    <>
      {stars.map(star => {
        const twinkle =
          0.75 + 0.25 * Math.sin(star.phase + star.age * 0.001 * star.twinkleSpeed);
        const fadeIn = Math.min(1, star.age / STAR_FADE_MS);
        const fadeOut = Math.min(1, (star.life - star.age) / STAR_FADE_MS);
        const envelope = animated
          ? Math.max(0, Math.min(fadeIn, fadeOut))
          : 1;
        const opacity =
          star.respawnAt > 0 ? 0 : star.baseOpacity * twinkle * envelope;

        return (
          <View
            key={star.key}
            style={{
              position: 'absolute',
              left: star.x,
              top: star.y,
              width: star.size,
              height: star.size,
              borderRadius: star.size / 2,
              backgroundColor: color,
              opacity,
            }}
          />
        );
      })}
    </>
  );
});

interface CloudParticle {
  x: number;
  y: number;
  size: number;
  cloudHeight: number;
  speed: number;
  bob: number;
  bobSpeed: number;
  bobAmount: number;
  opacity: number;
}

function createClouds(
  width: number,
  height: number,
  variant: 'login' | 'home',
): CloudParticle[] {
  const mobile = width < 640;
  const login = variant === 'login';
  const count = mobile ? (login ? 7 : 8) : 12;
  const yMax = login ? 0.5 : 0.3;
  const opacityMin = login ? 0.6 : 0.55;
  const opacityMax = login ? 1 : 0.95;
  const sizeMin = login ? 140 : 120;
  const sizeMax = login ? 340 : 330;

  return Array.from({length: count}, () => {
    const size = sizeMin + Math.random() * (sizeMax - sizeMin);

    return {
      x: Math.random() * width,
      y: height * (0.03 + Math.random() * (yMax - 0.03)),
      size,
      cloudHeight: size * (0.26 + Math.random() * 0.1),
      speed: 6 + Math.random() * 14,
      bob: Math.random() * Math.PI * 2,
      bobSpeed: 0.15 + Math.random() * 0.3,
      bobAmount: 4 + Math.random() * 7,
      opacity: opacityMin + Math.random() * (opacityMax - opacityMin),
    };
  });
}

function Cloud({
  particle,
  width,
  color,
  animated,
}: {
  particle: CloudParticle;
  width: number;
  color: string;
  animated: boolean;
}) {
  const distance = width + particle.size * 2;
  const start = (particle.x + particle.size) / distance;
  const progress = useRef(new Animated.Value(start)).current;

  // Layout effect: its cleanup runs before the child Animated.View detaches,
  // so the native loop is stopped before the JS listener is removed. The reset
  // must happen here too: `setValue` stops any running animation, so doing it
  // in a passive effect would kill the loop right after it starts.
  useLayoutEffect(() => {
    progress.setValue(start);

    if (!ANIMATIONS_ENABLED || !animated) {
      return;
    }

    const duration = Math.max(1000, (distance / particle.speed) * 1000);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(progress, {
          toValue: 1,
          duration,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
        Animated.timing(progress, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ]),
      {resetBeforeIteration: false},
    );

    loop.start();
    return () => loop.stop();
  }, [animated, distance, particle.speed, progress, start]);

  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-particle.size, width + particle.size],
  });
  const bobY = Math.sin(particle.bob) * particle.bobAmount;

  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        opacity: particle.opacity,
        transform: [
          {translateX},
          {translateY: particle.y + bobY},
        ],
      }}>
      <View
        style={{
          width: particle.size,
          height: particle.cloudHeight,
          borderRadius: particle.cloudHeight / 2,
          backgroundColor: color,
        }}
      />
      <View
        style={{
          position: 'absolute',
          top: -particle.cloudHeight * 0.55,
          left: particle.size * 0.16,
          width: particle.cloudHeight * 1.25,
          height: particle.cloudHeight * 1.25,
          borderRadius: particle.cloudHeight * 0.625,
          backgroundColor: color,
        }}
      />
      <View
        style={{
          position: 'absolute',
          top: -particle.cloudHeight * 0.3,
          left: particle.size * 0.5,
          width: particle.cloudHeight,
          height: particle.cloudHeight,
          borderRadius: particle.cloudHeight / 2,
          backgroundColor: color,
        }}
      />
    </Animated.View>
  );
}

const Clouds = memo(function Clouds({
  width,
  height,
  color,
  variant,
  animated,
}: {
  width: number;
  height: number;
  color: string;
  variant: 'login' | 'home';
  animated: boolean;
}) {
  const particles = useMemo(
    () => createClouds(width, height, variant),
    [width, height, variant],
  );

  return (
    <>
      {particles.map((particle, index) => (
        <Cloud
          key={index}
          particle={particle}
          width={width}
          color={color}
          animated={animated}
        />
      ))}
    </>
  );
});

export function Background({variant}: {variant: 'login' | 'home'}) {
  const theme = useTheme();
  const {width, height} = useWindowSize();
  const appActive = useAppActive();
  const layout = useDebouncedSize(width, height);

  // In the dark theme the persistent VantaLayer in RootShell owns the night
  // background; in light it is the day sky below.
  if (variant === 'login' && theme.mode === 'dark') {
    return null;
  }

  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: theme.colors.skyTop,
        },
      ]}>
      <Sky theme={theme} height={height} />
      {theme.mode === 'dark' ? (
        <>
          <HomeStars
            width={layout.width}
            height={layout.height}
            color={theme.colors.star}
            animated={appActive && variant === 'login'}
          />
          <Celestial theme={theme} />
        </>
      ) : (
        <>
          <Celestial theme={theme} />
          <Clouds
            width={layout.width}
            height={layout.height}
            color={theme.colors.cloud}
            variant={variant}
            animated={appActive}
          />
        </>
      )}
    </View>
  );
}
