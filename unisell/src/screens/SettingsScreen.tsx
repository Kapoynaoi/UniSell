import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  Text,
  View,
} from 'react-native';
import { AppButton } from '../components/AppButton';
import { ErrorBanner } from '../components/ErrorBanner';
import { FormField } from '../components/FormField';
import { RoundIconButton } from '../components/RoundIconButton';
import { ScreenContainer } from '../components/ScreenContainer';
import { SelectField } from '../components/SelectField';
import { useAuth } from '../context/AuthContext';
import { useListings } from '../context/ListingsContext';
import { useToast } from '../context/ToastContext';
import type { RootStackScreenProps } from '../navigation/types';
import {
  createThemedStyles,
  fonts,
  fontSizes,
  layout,
  lineHeights,
  radii,
  spacing,
  useBreakpoint,
  useTheme,
} from '../theme';
import { COURSES, YEAR_LEVELS } from '../types';
import { getInitials } from '../utils/formatters';
import { validateFullName, validateNewPassword } from '../utils/validators';

type PasswordField = 'currentPassword' | 'newPassword' | 'confirmPassword';
type PasswordErrors = Partial<Record<PasswordField, string>>;

const EMPTY_PASSWORDS = {
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
};

const PROFILE_PHOTO_WIDTH = 400;

/**
 * Settings screen housing full Edit Profile controls (profile picture,
 * full name, course, year level, student ID, and read-only school email),
 * Change Password for email/password accounts, and the Design System link.
 */
export function SettingsScreen({
  navigation,
}: RootStackScreenProps<'Settings'>) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { isMobile } = useBreakpoint();
  const { user, updateProfile, changePassword } = useAuth();
  const { refresh } = useListings();
  const { showToast } = useToast();

  const [name, setName] = useState(user?.name ?? '');
  const [course, setCourse] = useState(user?.course ?? '');
  const [yearLevel, setYearLevel] = useState(user?.yearLevel ?? '');
  const [studentId, setStudentId] = useState(user?.studentId ?? '');
  const [photo, setPhoto] = useState<string | null>(user?.photo ?? null);

  const [nameError, setNameError] = useState<string | null>(null);
  const [studentIdError, setStudentIdError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState<'camera' | 'gallery' | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwords, setPasswords] = useState(EMPTY_PASSWORDS);
  const [passwordErrors, setPasswordErrors] = useState<PasswordErrors>({});
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  if (!user) return null;

  const currentUser = user;
  const isGoogleOnlyAccount = currentUser.authProvider === 'google';

  const hasChanges =
    name.trim() !== currentUser.name.trim() ||
    course !== currentUser.course ||
    yearLevel !== currentUser.yearLevel ||
    studentId.trim() !== (currentUser.studentId ?? '').trim() ||
    (photo ?? null) !== (currentUser.photo ?? null);

  function updateName(value: string) {
    setName(value);
    setNameError(null);
    setSaveError(null);
    setSaved(false);
  }

  function updateCourse(value: string) {
    setCourse(value);
    setSaveError(null);
    setSaved(false);
  }

  function updateYearLevel(value: string) {
    setYearLevel(value);
    setSaveError(null);
    setSaved(false);
  }

  function updateStudentId(value: string) {
    setStudentId(value);
    setStudentIdError(null);
    setSaveError(null);
    setSaved(false);
  }

  function updatePhoto(nextPhoto: string | null) {
    setPhoto(nextPhoto);
    setSaveError(null);
    setSaved(false);
  }

  async function requestPermission(
    source: 'camera' | 'gallery',
  ): Promise<boolean> {
    if (
      source === 'gallery' &&
      (Platform.OS === 'web' ||
        (Platform.OS === 'android' && Number(Platform.Version) >= 33))
    ) {
      return true;
    }

    const permission =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (permission.granted) return true;

    Alert.alert(
      source === 'camera' ? 'Camera access needed' : 'Photo access needed',
      source === 'camera'
        ? 'UniSell uses the camera only for your profile photo. Enable it in Settings or choose a gallery photo instead.'
        : 'UniSell needs access to your photo library only when you choose a profile photo.',
      [
        { text: 'Not now', style: 'cancel' },
        {
          text: 'Open settings',
          onPress: () => {
            void Linking.openSettings();
          },
        },
      ],
    );
    return false;
  }

  async function handlePickPhoto(source: 'camera' | 'gallery') {
    if (photoBusy) return;

    setPhotoError(null);

    try {
      const allowed = await requestPermission(source);
      if (!allowed) return;

      setPhotoBusy(source);

      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({
              mediaTypes: ['images'],
              allowsEditing: true,
              aspect: [1, 1],
              quality: 1,
              exif: false,
              cameraType: ImagePicker.CameraType.front,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ['images'],
              allowsEditing: true,
              aspect: [1, 1],
              quality: 1,
              exif: false,
            });

      if (result.canceled || !result.assets[0]) return;

      const asset = result.assets[0];
      const actions =
        asset.width && asset.width > PROFILE_PHOTO_WIDTH
          ? [{ resize: { width: PROFILE_PHOTO_WIDTH } }]
          : [];

      const prepared = await manipulateAsync(asset.uri, actions, {
        compress: 0.6,
        format: SaveFormat.JPEG,
        base64: true,
      });

      if (!prepared.base64) {
        throw new Error('The photo did not return image data.');
      }

      updatePhoto(`data:image/jpeg;base64,${prepared.base64}`);
    } catch (error) {
      setPhotoError(
        error instanceof Error
          ? error.message
          : 'Could not use that photo. Try another one.',
      );
    } finally {
      setPhotoBusy(null);
    }
  }

  function removePhoto() {
    updatePhoto(null);
    setPhotoError(null);
  }

  async function handleSave() {
    if (isSaving || !hasChanges) return;

    const nextNameError = validateFullName(name);
    setNameError(nextNameError);
    if (nextNameError) return;

    const trimmedStudentId = studentId.trim();
    if (trimmedStudentId.length > 30) {
      setStudentIdError('Student ID must be 30 characters or fewer.');
      return;
    }

    if (!course) {
      setSaveError('Choose your course.');
      return;
    }
    if (!yearLevel) {
      setSaveError('Choose your year level.');
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    setSaved(false);

    try {
      const updated = await updateProfile({
        name: name.trim(),
        course,
        yearLevel,
        studentId: trimmedStudentId || null,
        photo,
      });

      await refresh({ silent: true }).catch(() => undefined);

      setName(updated.name);
      setCourse(updated.course);
      setYearLevel(updated.yearLevel);
      setStudentId(updated.studentId ?? '');
      setPhoto(updated.photo ?? null);
      setSaved(true);
      showToast('Profile updated');
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : 'Could not save your profile. Please try again.',
      );
    } finally {
      setIsSaving(false);
    }
  }

  function updatePasswordField(field: PasswordField, value: string) {
    setPasswords((current) => ({ ...current, [field]: value }));
    if (passwordErrors[field]) {
      setPasswordErrors((current) => ({ ...current, [field]: undefined }));
    }
    if (passwordError) setPasswordError(null);
    if (passwordSaved) setPasswordSaved(false);
  }

  function validatePasswords(): PasswordErrors {
    return {
      currentPassword: passwords.currentPassword
        ? undefined
        : 'Enter your current password.',
      newPassword:
        validateNewPassword(
          passwords.newPassword,
          passwords.currentPassword,
        ) ?? undefined,
      confirmPassword:
        passwords.confirmPassword === passwords.newPassword
          ? undefined
          : 'Passwords do not match.',
    };
  }

  async function handleChangePassword() {
    if (isChangingPassword) return;

    const nextErrors = validatePasswords();
    setPasswordErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setIsChangingPassword(true);
    setPasswordError(null);
    setPasswordSaved(false);

    try {
      await changePassword({
        currentPassword: passwords.currentPassword,
        newPassword: passwords.newPassword,
      });
      setPasswords(EMPTY_PASSWORDS);
      setPasswordErrors({});
      setPasswordSaved(true);
      setPasswordOpen(false);
      showToast('Password changed');
    } catch (error) {
      setPasswordError(
        error instanceof Error
          ? error.message
          : 'Could not change your password. Please try again.',
      );
    } finally {
      setIsChangingPassword(false);
    }
  }

  return (
    <ScreenContainer
      scroll
      padded={false}
      maxWidth={layout.maxFormWidth}
      avoidKeyboard
    >
      <View style={styles.page}>
        <View style={styles.topBar}>
          <RoundIconButton
            icon="arrow-back"
            size={48}
            accessibilityLabel="Go back"
            onPress={() => navigation.goBack()}
          />
          <View style={styles.topBarText}>
            <Text accessibilityRole="header" style={styles.title}>
              Settings
            </Text>
            <Text style={styles.subtitle}>
              Manage your profile details and account security
            </Text>
          </View>
          <RoundIconButton
            icon="notifications-outline"
            size={44}
            accessibilityLabel="Open notifications"
            onPress={() => navigation.navigate('Notifications')}
          />
        </View>

        <View style={styles.card}>
          <View style={[styles.sectionHeader, styles.editHeaderSpacing]}>
            <View style={styles.sectionIcon}>
              <Ionicons name="person-circle-outline" size={19} color={colors.primary} />
            </View>
            <View style={styles.sectionHeaderText}>
              <Text style={styles.cardTitle}>Edit Profile</Text>
              <Text style={styles.cardHint}>
                Update your photo, full name, and student details.
              </Text>
            </View>
          </View>

          {saveError ? <ErrorBanner message={saveError} /> : null}

          <View style={styles.photoSection}>
            <View style={styles.photoWrap}>
              {photo ? (
                <Image
                  source={{ uri: photo }}
                  contentFit="cover"
                  transition={150}
                  style={styles.photo}
                  accessibilityLabel="Your profile photo"
                />
              ) : (
                <View style={styles.photoFallback}>
                  <Text style={styles.photoInitials}>
                    {getInitials(name || currentUser.name)}
                  </Text>
                </View>
              )}
              {photoBusy ? (
                <View style={styles.photoBusy}>
                  <ActivityIndicator
                    size="small"
                    color={colors.textOnPrimary}
                    accessibilityLabel="Preparing photo"
                  />
                </View>
              ) : null}
            </View>

            <View style={styles.photoActions}>
              {Platform.OS !== 'web' ? (
                <AppButton
                  label="Take photo"
                  icon="camera-outline"
                  variant="secondary"
                  disabled={photoBusy !== null}
                  loading={photoBusy === 'camera'}
                  onPress={() => void handlePickPhoto('camera')}
                  style={styles.photoButton}
                />
              ) : null}
              <AppButton
                label="Change profile picture"
                icon="images-outline"
                variant="secondary"
                disabled={photoBusy !== null}
                loading={photoBusy === 'gallery'}
                onPress={() => void handlePickPhoto('gallery')}
                style={styles.photoButton}
              />
              {photo ? (
                <AppButton
                  label="Remove photo"
                  icon="trash-outline"
                  variant="dangerOutline"
                  disabled={photoBusy !== null}
                  onPress={removePhoto}
                  style={styles.photoButton}
                />
              ) : null}
            </View>

            <Text style={styles.photoHint}>
              Photos are resized to {PROFILE_PHOTO_WIDTH}px and compressed.
            </Text>
            {photoError ? (
              <Text style={styles.photoError} accessibilityLiveRegion="polite">
                {photoError}
              </Text>
            ) : null}
          </View>

          <FormField
            compact
            label="Full name"
            icon="person-outline"
            placeholder="e.g. Mika Santos"
            value={name}
            onChangeText={updateName}
            error={nameError ?? undefined}
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
            maxLength={60}
            returnKeyType="next"
          />

          <View style={[styles.fieldRow, isMobile && styles.fieldRowStack]}>
            <View style={styles.fieldColumn}>
              <SelectField
                compact
                icon="school-outline"
                label="Course"
                value={course}
                placeholder="Choose your course"
                options={COURSES}
                onChange={updateCourse}
              />
            </View>
            <View style={styles.fieldColumn}>
              <SelectField
                compact
                icon="calendar-outline"
                label="Year level"
                value={yearLevel}
                placeholder="Choose your year level"
                options={YEAR_LEVELS}
                onChange={updateYearLevel}
              />
            </View>
          </View>

          <FormField
            compact
            label="Student ID"
            icon="id-card-outline"
            placeholder="e.g. 2022-0417"
            value={studentId}
            onChangeText={updateStudentId}
            error={studentIdError ?? undefined}
            maxLength={30}
            returnKeyType="done"
          />

          <View style={styles.lockedRow}>
            <View style={styles.lockedIcon}>
              <Ionicons name="mail-outline" size={17} color={colors.textMuted} />
            </View>
            <View style={styles.lockedText}>
              <Text style={styles.lockedLabel}>School email</Text>
              <Text style={styles.lockedValue} numberOfLines={1}>
                {currentUser.email}
              </Text>
            </View>
            <Ionicons name="lock-closed" size={15} color={colors.textMuted} />
          </View>

          <View style={styles.saveAction}>
            <AppButton
              label={isSaving ? 'Saving…' : 'Save profile'}
              icon="save-outline"
              onPress={() => void handleSave()}
              loading={isSaving}
              disabled={!hasChanges || isSaving}
              fullWidth
            />
          </View>

          {saved ? (
            <Text accessibilityLiveRegion="polite" style={styles.success}>
              Profile updated everywhere.
            </Text>
          ) : null}
        </View>

        <View style={styles.card}>
          {isGoogleOnlyAccount ? (
            <View style={styles.sectionHeader}>
              <View style={styles.sectionIcon}>
                <Ionicons name="key-outline" size={19} color={colors.primary} />
              </View>
              <View style={styles.sectionHeaderText}>
                <Text style={styles.cardTitle}>Change Password</Text>
                <Text style={styles.cardBody}>
                  Available for email and password accounts. You signed in with
                  Google, so password security is managed in your Google account.
                </Text>
              </View>
            </View>
          ) : (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: passwordOpen }}
                onPress={() => setPasswordOpen((current) => !current)}
                style={({ pressed }) => [
                  styles.passwordHeader,
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.sectionIcon}>
                  <Ionicons name="key-outline" size={19} color={colors.primary} />
                </View>
                <View style={styles.sectionHeaderText}>
                  <Text style={styles.cardTitle}>Change Password</Text>
                  <Text style={styles.cardHint}>
                    For email/password accounts
                  </Text>
                </View>
                <Ionicons
                  name={passwordOpen ? 'chevron-up' : 'chevron-down'}
                  size={20}
                  color={colors.textMuted}
                />
              </Pressable>

              {passwordSaved && !passwordOpen ? (
                <Text accessibilityLiveRegion="polite" style={styles.success}>
                  Password updated successfully.
                </Text>
              ) : null}

              {passwordOpen ? (
                <View style={styles.passwordBody}>
                  <FormField
                    compact
                    label="Current password"
                    icon="lock-closed-outline"
                    placeholder="Enter your current password"
                    value={passwords.currentPassword}
                    onChangeText={(value) =>
                      updatePasswordField('currentPassword', value)
                    }
                    error={passwordErrors.currentPassword}
                    secureTextEntry
                    autoCapitalize="none"
                    returnKeyType="next"
                  />
                  <FormField
                    compact
                    label="New password"
                    icon="key-outline"
                    placeholder="At least 8 characters"
                    value={passwords.newPassword}
                    onChangeText={(value) =>
                      updatePasswordField('newPassword', value)
                    }
                    error={passwordErrors.newPassword}
                    secureTextEntry
                    autoCapitalize="none"
                    returnKeyType="next"
                  />
                  <FormField
                    compact
                    label="Confirm new password"
                    icon="checkmark-circle-outline"
                    placeholder="Repeat the new password"
                    value={passwords.confirmPassword}
                    onChangeText={(value) =>
                      updatePasswordField('confirmPassword', value)
                    }
                    error={passwordErrors.confirmPassword}
                    secureTextEntry
                    autoCapitalize="none"
                    returnKeyType="done"
                  />

                  {passwordError ? <ErrorBanner message={passwordError} /> : null}

                  <AppButton
                    label={
                      isChangingPassword
                        ? 'Updating password…'
                        : 'Update password'
                    }
                    icon="shield-checkmark-outline"
                    variant="secondary"
                    loading={isChangingPassword}
                    disabled={isChangingPassword}
                    onPress={() => void handleChangePassword()}
                    fullWidth
                  />
                </View>
              ) : null}
            </>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Reference</Text>
          <Text style={styles.cardBody}>
            The visual foundations used by UniSell.
          </Text>
          <View style={styles.cardAction}>
            <AppButton
              label="Design System"
              icon="color-palette-outline"
              variant="secondary"
              fullWidth
              onPress={() => navigation.navigate('DesignSystem')}
            />
          </View>
        </View>
      </View>
    </ScreenContainer>
  );
}

const useStyles = createThemedStyles((colors, shadows) => ({
  page: {
    width: '100%',
    paddingHorizontal: 18,
    paddingBottom: spacing.xxxl,
  },
  topBar: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: spacing.sm,
    marginBottom: 2,
  },
  topBarText: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 20,
    lineHeight: 26,
    color: colors.text,
  },
  subtitle: {
    marginTop: 2,
    fontFamily: fonts.regular,
    fontSize: fontSizes.sm,
    lineHeight: lineHeights.sm,
    color: colors.textMuted,
  },
  card: {
    marginTop: 12,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.surface,
    padding: 16,
    ...shadows.card,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  editHeaderSpacing: {
    marginBottom: spacing.md,
  },
  sectionIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  sectionHeaderText: {
    flex: 1,
    minWidth: 0,
  },
  cardTitle: {
    fontFamily: fonts.semibold,
    fontSize: fontSizes.md,
    lineHeight: lineHeights.md,
    color: colors.text,
  },
  cardHint: {
    marginTop: 2,
    fontFamily: fonts.regular,
    fontSize: fontSizes.xs,
    lineHeight: lineHeights.xs,
    color: colors.textMuted,
  },
  cardBody: {
    marginTop: 4,
    fontFamily: fonts.regular,
    fontSize: fontSizes.sm,
    lineHeight: 21,
    color: colors.textMuted,
  },
  photoSection: {
    alignItems: 'center',
    marginBottom: spacing.lg,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  photoWrap: {
    width: 96,
    height: 96,
    borderRadius: 48,
    overflow: 'hidden',
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.cardBorder,
    ...shadows.card,
  },
  photo: {
    width: '100%',
    height: '100%',
  },
  photoFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoInitials: {
    fontFamily: fonts.bold,
    fontSize: fontSizes.xxl,
    color: colors.primary,
  },
  photoBusy: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.overlay,
  },
  photoActions: {
    marginTop: spacing.md,
    width: '100%',
    gap: spacing.sm,
  },
  photoButton: {
    width: '100%',
  },
  photoHint: {
    marginTop: spacing.sm,
    fontFamily: fonts.regular,
    fontSize: fontSizes.xs,
    lineHeight: lineHeights.xs,
    color: colors.textMuted,
    textAlign: 'center',
  },
  photoError: {
    marginTop: spacing.xs,
    fontFamily: fonts.medium,
    fontSize: fontSizes.xs,
    lineHeight: lineHeights.xs,
    color: colors.danger,
    textAlign: 'center',
  },
  fieldRow: {
    flexDirection: 'row',
    gap: 10,
  },
  fieldRowStack: {
    flexDirection: 'column',
    gap: 0,
  },
  fieldColumn: {
    flex: 1,
    minWidth: 0,
  },
  lockedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginTop: spacing.xs,
  },
  lockedIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockedText: {
    flex: 1,
    minWidth: 0,
  },
  lockedLabel: {
    fontFamily: fonts.medium,
    fontSize: fontSizes.xs,
    lineHeight: lineHeights.xs,
    color: colors.textMuted,
  },
  lockedValue: {
    fontFamily: fonts.regular,
    fontSize: fontSizes.sm,
    lineHeight: lineHeights.sm,
    color: colors.text,
  },
  saveAction: {
    marginTop: spacing.md,
  },
  success: {
    marginTop: 9,
    marginHorizontal: 4,
    fontFamily: fonts.semibold,
    fontSize: fontSizes.sm,
    lineHeight: lineHeights.sm,
    color: colors.success,
  },
  passwordHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  passwordBody: {
    marginTop: spacing.md,
    gap: spacing.xs,
  },
  pressed: {
    opacity: 0.78,
  },
  cardAction: {
    marginTop: spacing.md,
  },
}));
