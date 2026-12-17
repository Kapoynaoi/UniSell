import { useEffect, useRef, useState } from 'react';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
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
        };
      };
    };
  }
}

let gisLoadPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Browser required.'));
  if (window.google?.accounts?.id) return Promise.resolve();
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]',
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Sign-In.')), {
        once: true,
      });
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

const TARGET_BUTTON_HEIGHT = 44;
const GIS_LARGE_BUTTON_HEIGHT = 40;
const GIS_MIN_WIDTH = 200;
const GIS_MAX_WIDTH = 400;

interface GoogleSignInButtonProps {
  clientId: string;
  disabled?: boolean;
  onCredential: (idToken: string) => void;
  onError?: (message: string) => void;
}

export function GoogleSignInButton({
  clientId,
  disabled = false,
  onCredential,
  onError,
}: GoogleSignInButtonProps) {
  const shellRef = useRef<HTMLDivElement | null>(null);
  const buttonHostRef = useRef<HTMLDivElement | null>(null);
  const callbackRef = useRef(onCredential);
  const errorRef = useRef(onError);

  const [scriptLoaded, setScriptLoaded] = useState(false);
  const [buttonRendered, setButtonRendered] = useState(false);
  const [scriptError, setScriptError] = useState<string | null>(null);
  const [hostWidth, setHostWidth] = useState<number>(0);
  const [hovered, setHovered] = useState(false);

  callbackRef.current = onCredential;
  errorRef.current = onError;

  useEffect(() => {
    let cancelled = false;

    loadGoogleIdentityScript()
      .then(() => {
        if (!cancelled) setScriptLoaded(true);
      })
      .catch((err) => {
        if (cancelled) return;
        setScriptError(err instanceof Error ? err.message : 'Unable to load Google Sign-In.');
      });

    return () => {
      cancelled = true;
    };
  }, [clientId]);

  useEffect(() => {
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
  }, []);

  const effectiveWidth = hostWidth > 0 ? hostWidth : 340;
  const desiredScale = TARGET_BUTTON_HEIGHT / GIS_LARGE_BUTTON_HEIGHT;
  const gisWidth = Math.min(
    GIS_MAX_WIDTH,
    Math.max(GIS_MIN_WIDTH, Math.round(effectiveWidth / desiredScale)),
  );
  const scale = Math.min(1.25, Math.max(1, effectiveWidth / gisWidth));
  const scaledHeight = Math.round(GIS_LARGE_BUTTON_HEIGHT * scale);

  useEffect(() => {
    if (!clientId || !scriptLoaded || effectiveWidth <= 0) return;

    const gsi = window.google?.accounts?.id;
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
          callbackRef.current(response.credential);
        } else {
          errorRef.current?.('Google Sign-In did not return an ID token.');
        }
      },
      auto_select: false,
      cancel_on_tap_outside: true,
    });

    gsi.renderButton(host, {
      theme: 'outline',
      size: 'large',
      text: 'continue_with',
      shape: 'pill',
      logo_alignment: 'center',
      width: gisWidth,
    });

    setButtonRendered(true);
  }, [clientId, scriptLoaded, gisWidth, effectiveWidth]);

  if (scriptError) {
    return (
      <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
        {scriptError}
      </div>
    );
  }

  return (
    <div className="w-full">
      <div
        ref={shellRef}
        onMouseEnter={() => {
          if (!disabled) setHovered(true);
        }}
        onMouseLeave={() => setHovered(false)}
        className={`relative w-full rounded-full flex items-center justify-center bg-white transition-all duration-200 ${
          disabled ? 'opacity-60 pointer-events-none cursor-not-allowed' : 'cursor-pointer'
        }`}
        style={{
          height: scaledHeight,
          boxShadow:
            hovered && !disabled
              ? '0 8px 18px rgba(15, 23, 42, 0.09), 0 0 0 3px rgba(14, 106, 95, 0.14)'
              : '0 1px 3px rgba(15, 23, 42, 0.06)',
          transform: hovered && !disabled ? 'translateY(-1px)' : 'translateY(0px)',
        }}
      >
        {!buttonRendered ? (
          <div className="absolute inset-0 rounded-full border border-slate-300 bg-white flex items-center justify-center pointer-events-none">
            <span className="text-xs font-medium text-slate-500">Loading Google Sign-In…</span>
          </div>
        ) : null}

        <div
          ref={buttonHostRef}
          className="flex items-center justify-center"
          style={{
            width: gisWidth,
            height: GIS_LARGE_BUTTON_HEIGHT,
            transform: `scale(${scale})`,
            transformOrigin: 'center center',
          }}
        />
      </div>
    </div>
  );
}
