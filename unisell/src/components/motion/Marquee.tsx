import { Text, View, type ViewStyle } from 'react-native';
import {
  createThemedStyles,
  fonts,
  radii,
  spacing,
  useTheme,
} from '../../theme';

export interface PromoMarqueeProps {
  items: string[];
  /** Retained for backwards compatibility with callers. */
  duration?: number;
  /** Retained for backwards compatibility with callers. */
  active?: boolean;
  style?: ViewStyle;
}

const FALLBACK_ITEMS = [
  'Every reused item keeps money and materials on campus',
  'Verified DOrSU students only',
  'New finds posted today',
];

/**
 * High-contrast campus informational strip rendered beneath the marketplace
 * search bar. Wraps gracefully across mobile, tablet, and desktop viewports
 * so every message stays readable and properly aligned without clipping.
 */
export function PromoMarquee({ items, style }: PromoMarqueeProps) {
  useTheme();
  const styles = useStyles();
  const messages = items.length > 0 ? items : FALLBACK_ITEMS;

  return (
    <View style={[styles.container, style]} accessibilityRole="text">
      <View style={styles.list}>
        {messages.map((item, index) => (
          <View key={`${index}-${item}`} style={styles.item}>
            <View style={styles.dot} />
            <Text style={styles.text}>{item}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  container: {
    width: '100%',
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceElevated,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
  },
  list: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: spacing.lg,
    rowGap: spacing.xs + 2,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    flexShrink: 1,
    maxWidth: '100%',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primary,
    marginRight: spacing.sm,
    marginTop: 6.5,
    flexShrink: 0,
  },
  text: {
    flexShrink: 1,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 19,
    color: colors.text,
  },
}));
