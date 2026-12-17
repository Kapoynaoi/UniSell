import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import {
  createThemedStyles,
  fonts,
  fontSizes,
  radii,
  spacing,
  useTheme,
} from '../theme';
import type { Category } from '../types';

interface FilterChipProps {
  label: string;
  active?: boolean;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  /** When set, provides the unselected icon's category identity colour. */
  category?: Category;
  /** Tighter 38px chip with a 4px hit slop (used by the Post meetup row). */
  compact?: boolean;
}

/**
 * Pill used for category and condition filters.
 *
 * Maintains identical height, vertical centering, and spacing across all
 * categories so active pills ("All" or any category) align cleanly without
 * vertical clipping.
 */
export function FilterChip({
  label,
  active = false,
  onPress,
  icon,
  category,
  compact = false,
}: FilterChipProps) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  const categoryPalette = category ? colors.categories[category] : null;
  const activeBackground = colors.primary;
  const activeContent = colors.onPrimary;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      hitSlop={4}
      style={({ pressed }) => [
        styles.base,
        compact && styles.compact,
        active && styles.active,
        active && {
          backgroundColor: activeBackground,
          borderColor: colors.primaryDark,
        },
        hovered && !active && styles.hovered,
        pressed && styles.pressed,
        focused && styles.focused,
      ]}
    >
      {hovered && active ? (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.hoverSheen }]}
        />
      ) : null}

      {icon ? (
        <View style={styles.iconWrap}>
          <Ionicons
            name={icon}
            size={compact ? 15 : 16}
            color={
              active
                ? activeContent
                : (categoryPalette?.color ?? colors.label)
            }
          />
        </View>
      ) : null}
      <Text
        numberOfLines={1}
        style={[styles.label, compact && styles.labelCompact, active && { color: activeContent }]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const useStyles = createThemedStyles((colors, shadows) => ({
  base: {
    height: 42,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.chipBorder,
    backgroundColor: colors.surfaceElevated,
    paddingHorizontal: spacing.lg + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    flexShrink: 0,
    overflow: 'hidden',
  },
  compact: {
    height: 38,
    paddingHorizontal: spacing.md,
    gap: spacing.xs + 2,
  },
  active: {
    ...shadows.card,
  },
  hovered: {
    backgroundColor: colors.surface,
    borderColor: colors.borderStrong,
  },
  pressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.92,
  },
  focused: Platform.select({
    web: {
      boxShadow: `0 0 0 3px ${colors.focusRing}`,
    } as unknown as ViewStyle,
    default: {
      borderColor: colors.focusRing,
      borderWidth: 2,
    },
  }) as ViewStyle,
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 16,
    height: 16,
  },
  label: {
    fontFamily: fonts.semibold,
    fontSize: fontSizes.sm,
    lineHeight: 18,
    includeFontPadding: false,
    textAlignVertical: 'center',
    color: colors.text,
  },
  labelCompact: {
    fontSize: fontSizes.xs,
    lineHeight: 17,
  },
}));
