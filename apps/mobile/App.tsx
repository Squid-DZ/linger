import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';

import { colors, spacing, typography } from './src/theme/tokens';

export default function App() {
  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <View style={styles.mark}>
        <Text style={styles.markText}>L</Text>
      </View>
      <Text style={styles.title}>Linger</Text>
      <Text style={styles.subtitle}>私人日记与记忆</Text>
      <View style={styles.status}>
        <View style={styles.statusDot} />
        <Text style={styles.statusText}>工程基座准备就绪</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    alignItems: 'center',
    backgroundColor: colors.background,
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  mark: {
    alignItems: 'center',
    backgroundColor: colors.accent,
    borderRadius: 24,
    height: 88,
    justifyContent: 'center',
    marginBottom: spacing.lg,
    transform: [{ rotate: '-4deg' }],
    width: 88,
  },
  markText: {
    color: colors.surface,
    fontSize: 48,
    fontWeight: '700',
    lineHeight: 54,
  },
  title: {
    color: colors.ink,
    fontSize: typography.display,
    fontWeight: '700',
    letterSpacing: -1.5,
  },
  subtitle: {
    color: colors.muted,
    fontSize: typography.body,
    marginTop: spacing.xs,
  },
  status: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.accentSoft,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    marginTop: spacing.xl,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  statusDot: {
    backgroundColor: colors.accent,
    borderRadius: 4,
    height: 8,
    marginRight: spacing.xs,
    width: 8,
  },
  statusText: {
    color: colors.ink,
    fontSize: typography.caption,
    fontWeight: '600',
  },
});
