import { useEffect, useRef, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { getGoogleAuthConfig } from '../api/authApi';
import {
  createThemedStyles,
  fonts,
  fontSizes,
  lineHeights,
  radii,
  spacing,
  useTheme,
} from '../theme';

interface GoogleAccountsId {
  initialize: (config: {
    client_id: string;
    callback: (response: { credential?: string }) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      theme?: 'outline' | 'filled_blue' | 'filled_black';
      size?: 'large' | 'medium' | 'small';
      text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
      shape?: 'rectangular' | 'pill' | 'circle' | 'square';
      logo_alignment?: 'left' | 'center';
      width?: number;
    },
  ) => void;
}

function getGoogleIdApi(): GoogleAccountsId | undefined {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as {
    google?: { accounts?: { id?: GoogleAccountsId } };
  };
  return w.google?.accounts?.id;
}

let gisLoadPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Sign-In requires a web browser.'));
  }
  if (getGoogleIdApi()) return Promise.resolve();
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]',
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Failed to load Google Sign-In.')),
        { once: true },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Could not load Google Sign-In script.'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

const TARGET_BUTTON_HEIGHT = 48;
const GIS_LARGE_BUTTON_HEIGHT = 40;
const GIS_MIN_WIDTH = 200;
const GIS_MAX_WIDTH = 400;

interface GoogleSignInButtonProps {
  disabled?: boolean;
  labelHint?: string;
  onCredential: (idToken: string) => void;
  onError?: (message: string) => void;
}

export function GoogleSignInButton({
  disabled = false,
  labelHint = 'Continue with your verified @dorsu.edu.ph Google account',
  onCredential,
  onError,
}: GoogleSignInButtonProps) {
  const { colors, isDark } = useTheme();
  const styles = useStyles();
  const shellRef = useRef<HTMLDivElement | null>(null);
  const buttonHostRef = useRef<HTMLDivElement | null>(null);
  const credentialRef = useRef(onCredential);
  const errorRef = useRef(onError);

  const [clientId, setClientId] = useState<string | null>(null);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [scriptLoaded, setScriptLoaded] = useState(false);
  const [buttonRendered, setButtonRendered] = useState(false);
  const [scriptError, setScriptError] = useState<string | null>(null);
  const [hostWidth, setHostWidth] = useState<number>(0);
  const [hovered, setHovered] = useState(false);

  credentialRef.current = onCredential;
  errorRef.current = onError;

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    let active = true;

    getGoogleAuthConfig()
      .then((cfg) => {
        if (!active) return;
        setClientId(cfg.enabled && cfg.clientId ? cfg.clientId : null);
        setConfigLoaded(true);
      })
      .catch(() => {
        if (!active) return;
        setClientId(null);
        setConfigLoaded(true);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || !clientId) return;
    let cancelled = false;

    loadGoogleIdentityScript()
      .then(() => {
        if (!cancelled) setScriptLoaded(true);
      })
      .catch((err) => {
        if (cancelled) return;
        setScriptError(
          err instanceof Error ? err.message : 'Unable to load Google Sign-In.',
        );
      });

    return () => {
      cancelled = true;
    };
  }, [clientId]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const shell = shellRef.current;
    if (!shell) return;

    const updateWidth = () => {
      const next = Math.round(shell.getBoundingClientRect().width);
      if (next > 0) {
        setHostWidth((prev) => (Math.abs(prev - next) >= 2 ? next : prev));
      }
    };

    updateWidth();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateWidth);
      return () => window.removeEventListener('resize', updateWidth);
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    const observer = new ResizeObserver(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(updateWidth, 60);
    });
    observer.observe(shell);

    return () => {
      if (timer) clearTimeout(timer);
      observer.disconnect();
    };
  }, [configLoaded, clientId]);

  const effectiveWidth = hostWidth > 0 ? hostWidth : 340;
  const desiredScale = TARGET_BUTTON_HEIGHT / GIS_LARGE_BUTTON_HEIGHT;
  const gisWidth = Math.min(
    GIS_MAX_WIDTH,
    Math.max(GIS_MIN_WIDTH, Math.round(effectiveWidth / desiredScale)),
  );
  const scale = Math.min(1.3, Math.max(1, effectiveWidth / gisWidth));
  const scaledHeight = Math.round(GIS_LARGE_BUTTON_HEIGHT * scale);

  useEffect(() => {
    if (Platform.OS !== 'web' || !clientId || !scriptLoaded || effectiveWidth <= 0) {
      return;
    }

    const gsi = getGoogleIdApi();
    const host = buttonHostRef.current;
    if (!gsi || !host) {
      setScriptError('Google Sign-In failed to initialize.');
      return;
    }

    host.innerHTML = '';
    gsi.initialize({
      client_id: clientId,
      callback: (response) => {
        if (response?.credential) {
          credentialRef.current(response.credential);
        } else {
          errorRef.current?.('Google Sign-In did not return a credential.');
        }
      },
      auto_select: false,
      cancel_on_tap_outside: true,
    });

    gsi.renderButton(host, {
      theme: isDark ? 'filled_black' : 'outline',
      size: 'large',
      text: 'continue_with',
      shape: 'pill',
      logo_alignment: 'center',
      width: gisWidth,
    });

    setButtonRendered(true);
  }, [clientId, scriptLoaded, isDark, gisWidth, effectiveWidth]);

  if (Platform.OS !== 'web') {
    return null;
  }

  const restingShadow = isDark
    ? '0 3px 10px rgba(3, 6, 24, 0.32)'
    : '0 2px 8px rgba(31, 82, 99, 0.08)';
  const hoverShadow = isDark
    ? `0 8px 20px rgba(3, 6, 24, 0.48), 0 0 0 3px ${colors.primaryLight}`
    : `0 8px 20px rgba(31, 82, 99, 0.14), 0 0 0 3px ${colors.primaryLight}`;

  return (
    <View style={styles.wrapper}>
      {configLoaded && !clientId ? (
        <View style={styles.noticeBox}>
          <Text style={styles.noticeText}>
            Google Sign-In (@dorsu.edu.ph) is ready once GOOGLE_CLIENT_ID is configured on the server.
          </Text>
        </View>
      ) : scriptError ? (
        <View style={styles.noticeBox}>
          <Text style={styles.noticeText}>{scriptError}</Text>
        </View>
      ) : (
        <div
          ref={shellRef}
          onMouseEnter={() => {
            if (!disabled) setHovered(true);
          }}
          onMouseLeave={() => setHovered(false)}
          style={{
            position: 'relative',
            width: '100%',
            height: scaledHeight,
            borderRadius: radii.pill,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: hovered && !disabled ? hoverShadow : restingShadow,
            transform: hovered && !disabled ? 'translateY(-1px)' : 'translateY(0px)',
            opacity: disabled ? 0.58 : 1,
            pointerEvents: disabled ? 'none' : 'auto',
            cursor: disabled ? 'not-allowed' : 'pointer',
            transition:
              'transform 180ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms ease, opacity 180ms ease',
            backgroundColor: isDark ? '#131314' : '#FFFFFF',
          }}
        >
          {!buttonRendered ? (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                borderRadius: radii.pill,
                border: `1px solid ${colors.inputBorder}`,
                backgroundColor: isDark ? '#131314' : '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
                pointerEvents: 'none',
              }}
            >
              <span
                style={{
                  fontFamily: fonts.medium,
                  fontSize: fontSizes.sm,
                  color: colors.textMuted,
                }}
              >
                Loading Google Sign-In…
              </span>
            </div>
          ) : null}

          <div
            ref={buttonHostRef}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: gisWidth,
              height: GIS_LARGE_BUTTON_HEIGHT,
              transform: `scale(${scale})`,
              transformOrigin: 'center center',
            }}
          />
        </div>
      )}
      <Text style={styles.hint}>{labelHint}</Text>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  wrapper: {
    width: '100%',
    marginBottom: spacing.xs,
  },
  noticeBox: {
    width: '100%',
    minHeight: TARGET_BUTTON_HEIGHT,
    justifyContent: 'center',
    backgroundColor: colors.primaryLight,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  noticeText: {
    fontFamily: fonts.medium,
    fontSize: fontSizes.xs,
    lineHeight: lineHeights.xs,
    color: colors.primary,
    textAlign: 'center',
  },
  hint: {
    marginTop: spacing.sm,
    fontFamily: fonts.regular,
    fontSize: fontSizes.xs,
    lineHeight: lineHeights.xs,
    color: colors.textMuted,
    textAlign: 'center',
  },
}));
