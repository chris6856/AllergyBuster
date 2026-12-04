import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import {TipCard} from '../components/TipCard';
import {useDailyTip} from '../hooks/useDailyTip';
import {useNetworkStatus} from '../hooks/useNetworkStatus';
import {NoNetworkBanner} from '../components/NoNetworkBanner';
import {RatingPromptModal} from '../components/RatingPromptModal';
import {borderRadius, colors, fontSizes, spacing} from '../constants/theme';
import {MainTabNavigationProp} from '../navigation/navigationTypes';
import {useAllergyProfile} from '../providers/AllergyProfileProvider';
import {profileLabel} from '../utils/allergenMatching';
import {APP_VERSION, BUILD_NUMBER} from '../constants/version';

type QuickAction = {
  icon: string;
  label: string;
  description: string;
  hint: string;
  onPress: (nav: MainTabNavigationProp) => void;
};

const QUICK_ACTIONS: QuickAction[] = [
  {
    icon: '📷',
    label: 'Scan Barcode',
    description: 'Instant allergen lookup from a product barcode',
    hint: 'Opens the barcode scanner',
    onPress: nav => nav.navigate('ScanTab', {screen: 'BarcodeScan'}),
  },
  {
    icon: '🔍',
    label: 'Scan Label',
    description: 'Photograph an ingredient list and extract allergens',
    hint: 'Opens the camera to photograph a product label',
    onPress: nav => nav.navigate('ScanTab', {screen: 'PhotoCapture'}),
  },
  {
    icon: '🍽️',
    label: 'Find Restaurants Near Me',
    description: 'Search for restaurants and see allergen safety ratings',
    hint: 'Opens restaurant search with location',
    onPress: nav => nav.navigate('ScanTab', {screen: 'TextSearch', params: {initialMode: 'restaurants'}}),
  },
  {
    icon: '🛒',
    label: 'Search Products',
    description: 'Look up packaged foods, brands or ingredients',
    hint: 'Opens product search',
    onPress: nav => nav.navigate('ScanTab', {screen: 'TextSearch', params: {initialMode: 'products'}}),
  },
];

export function HomeScreen() {
  const navigation = useNavigation<MainTabNavigationProp>();
  const {isConnected} = useNetworkStatus();
  const {data: tip, isLoading: tipLoading} = useDailyTip();
  const {profile, hasProfile} = useAllergyProfile();

  const today = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}>
      <RatingPromptModal />
      {!isConnected && <NoNetworkBanner />}

      {/* Hero header */}
      <View style={styles.hero}>
        <Text style={styles.appName}>YourHealthIQ</Text>
        <Text style={styles.date}>{today}</Text>
        <Text style={styles.tagline}>
          Know what's in your food — before you eat it.
        </Text>
      </View>

      {/* My Allergies */}
      <View style={styles.section}>
        <TouchableOpacity
          style={[styles.profileCard, !hasProfile && styles.profileCardSetup]}
          onPress={() => navigation.navigate('AllergyProfile')}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel={hasProfile ? 'Edit my allergies' : 'Set up my allergies'}
          accessibilityHint="Choose which allergens YourHealthIQ alerts you about">
          <View style={styles.actionBody}>
            <Text style={styles.actionLabel}>
              {hasProfile ? 'My Allergies' : 'Set Up My Allergies'}
            </Text>
            <Text style={styles.actionDescription} numberOfLines={2}>
              {hasProfile
                ? profile.allergens.map(profileLabel).join(', ')
                : 'Get personal alerts on every scan for the allergens that matter to you.'}
            </Text>
          </View>
          <Text style={styles.profileEdit}>{hasProfile ? 'Edit' : 'Start'} ›</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.prefsLink}
          onPress={() => navigation.navigate('Preferences')}
          accessibilityRole="button"
          accessibilityLabel="My preferences"
          accessibilityHint="Choose what YourHealthIQ highlights: additives, sugar, sodium, packaging, fragrance, GMO">
          <Text style={styles.prefsLinkText}>
            My Preferences: additives, sugar, sodium, packaging, fragrance, GMO ›
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.prefsLink}
          onPress={() => navigation.navigate('MyMedicines')}
          accessibilityRole="button"
          accessibilityLabel="My medicines"
          accessibilityHint="Add your medicines so scanned medicines are checked for label warnings">
          <Text style={styles.prefsLinkText}>💊 My Medicines: check labels against what you take ›</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.prefsLink}
          onPress={() => navigation.navigate('MyStores')}
          accessibilityRole="button"
          accessibilityLabel="My stores"
          accessibilityHint="Save the stores you shop at to see prices, sales and aisles on your lists">
          <Text style={styles.prefsLinkText}>🏬 My Stores: prices, sales and aisles for your lists ›</Text>
        </TouchableOpacity>
      </View>

      {/* Daily tip */}
      <View style={styles.section}>
        <TipCard text={tip?.text} isLoading={tipLoading} />
      </View>

      {/* Quick actions */}
      <View style={styles.section}>
        <Text style={styles.sectionHeading}>Quick Actions</Text>
        {QUICK_ACTIONS.map(action => (
          <TouchableOpacity
            key={action.label}
            style={styles.actionCard}
            onPress={() => action.onPress(navigation)}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            accessibilityHint={action.hint}>
            <View style={styles.actionIcon}>
              <Text style={styles.actionIconText}>{action.icon}</Text>
            </View>
            <View style={styles.actionBody}>
              <Text style={styles.actionLabel}>{action.label}</Text>
              <Text style={styles.actionDescription}>{action.description}</Text>
            </View>
            <Text style={styles.actionChevron}>›</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Disclaimer footer */}
      <Text
        style={styles.disclaimer}
        accessibilityRole="text"
        accessibilityLabel="Medical disclaimer">
        YourHealthIQ provides general information only and is not a substitute
        for medical advice. Always verify allergen information on product
        packaging and consult a healthcare professional regarding your specific
        dietary needs.
      </Text>
      <Text style={styles.buildTag}>
        v{APP_VERSION} ({BUILD_NUMBER})
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingBottom: spacing.xxl,
  },
  hero: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xl,
    paddingBottom: spacing.lg,
  },
  appName: {
    fontSize: fontSizes.xxxl,
    fontWeight: '800',
    color: colors.white,
    letterSpacing: -0.5,
  },
  date: {
    fontSize: fontSizes.sm,
    color: 'rgba(255,255,255,0.7)',
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
  },
  tagline: {
    fontSize: fontSizes.md,
    color: 'rgba(255,255,255,0.9)',
    lineHeight: 22,
    fontStyle: 'italic',
  },
  section: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
  },
  sectionHeading: {
    fontSize: fontSizes.lg,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  actionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
    elevation: 1,
    shadowColor: colors.black,
    shadowOffset: {width: 0, height: 1},
    shadowOpacity: 0.06,
    shadowRadius: 3,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  profileCardSetup: {
    borderColor: colors.primary,
    borderWidth: 2,
  },
  prefsLink: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  prefsLinkText: {
    fontSize: fontSizes.sm,
    color: colors.primary,
    fontWeight: '600',
  },
  profileEdit: {
    fontSize: fontSizes.md,
    fontWeight: '700',
    color: colors.primary,
    marginLeft: spacing.sm,
  },
  actionIcon: {
    width: 48,
    height: 48,
    borderRadius: borderRadius.md,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  actionIconText: {
    fontSize: 26,
  },
  actionBody: {
    flex: 1,
  },
  actionLabel: {
    fontSize: fontSizes.md,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  actionDescription: {
    fontSize: fontSizes.sm,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  actionChevron: {
    fontSize: 22,
    color: colors.textDisabled,
    marginLeft: spacing.sm,
  },
  disclaimer: {
    marginHorizontal: spacing.md,
    marginTop: spacing.lg,
    fontSize: fontSizes.xs,
    color: colors.textDisabled,
    textAlign: 'center',
    lineHeight: 16,
    fontStyle: 'italic',
  },
  buildTag: {
    textAlign: 'center',
    fontSize: 10,
    color: colors.textDisabled,
    marginTop: spacing.xs,
    marginBottom: spacing.md,
  },
});
