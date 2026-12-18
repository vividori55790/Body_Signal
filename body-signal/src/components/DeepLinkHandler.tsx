import React, { useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { App as CapApp, URLOpenListenerEvent } from '@capacitor/app';
import { useAcutePain } from '../context/AcutePainContext';

const ALLOWED_DEEP_LINK_HOSTS = new Set(['localhost', '127.0.0.1']);
const ALLOWED_EXACT_ROUTES = new Set([
  '/',
  '/acute',
  '/entry',
  '/calendar',
  '/history',
  '/diagnostics',
  '/settings',
]);
const SAFE_CONDITION_ROUTE_RE = /^\/condition\/[a-zA-Z0-9_-]{1,80}$/;

export type DeepLinkAction =
  | { kind: 'acute' }
  | { kind: 'navigate'; to: string }
  | { kind: 'ignore' };

/**
 * Strictly validates incoming deep links so external apps cannot drive arbitrary
 * navigation or inject non-local origins (e.g. https://evil.com, javascript:, file://).
 */
export function resolveSafeDeepLinkTarget(urlString: string): DeepLinkAction {
  if (typeof urlString !== 'string') return { kind: 'ignore' };
  const trimmed = urlString.trim();
  if (!trimmed || trimmed.length > 512) return { kind: 'ignore' };

  let parsed: URL;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    try {
      parsed = new URL(trimmed, 'https://localhost');
    } catch {
      return { kind: 'ignore' };
    }
  } else {
    try {
      parsed = new URL(trimmed);
    } catch {
      return { kind: 'ignore' };
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { kind: 'ignore' };
    }
    if (!ALLOWED_DEEP_LINK_HOSTS.has(parsed.hostname.toLowerCase())) {
      return { kind: 'ignore' };
    }
  }

  const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
  if (parsed.searchParams.get('mode') === 'acute' || pathname === '/acute') {
    return { kind: 'acute' };
  }

  if (pathname === '/entry') {
    return { kind: 'navigate', to: '/entry' };
  }

  if (ALLOWED_EXACT_ROUTES.has(pathname) && pathname !== '/') {
    return { kind: 'navigate', to: pathname };
  }

  if (SAFE_CONDITION_ROUTE_RE.test(pathname)) {
    return { kind: 'navigate', to: pathname };
  }

  return { kind: 'ignore' };
}

let consumedColdStartLaunchUrl: string | null = null;

export const DeepLinkHandler: React.FC = () => {
  const navigate = useNavigate();
  const { openAcute } = useAcutePain();

  const handleDeepLink = useCallback(
    (urlString: string) => {
      const action = resolveSafeDeepLinkTarget(urlString);
      if (action.kind === 'acute') {
        openAcute();
      } else if (action.kind === 'navigate') {
        navigate(action.to);
      }
    },
    [navigate, openAcute]
  );

  useEffect(() => {
    // 1. Cold start launch URL check (consume at most once per app process so re-unlock does not replay)
    CapApp.getLaunchUrl()
      .then((launchUrl) => {
        if (launchUrl?.url && consumedColdStartLaunchUrl !== launchUrl.url) {
          consumedColdStartLaunchUrl = launchUrl.url;
          handleDeepLink(launchUrl.url);
        }
      })
      .catch((err) => {
        console.debug('DeepLink getLaunchUrl error or web environment:', err);
      });

    // 2. Warm start listener (app open while in background)
    let listenerHandle: { remove: () => Promise<void> } | null = null;
    CapApp.addListener('appUrlOpen', (data: URLOpenListenerEvent) => {
      if (data?.url) {
        handleDeepLink(data.url);
      }
    })
      .then((handle) => {
        listenerHandle = handle;
      })
      .catch((err) => {
        console.debug('DeepLink addListener error or web environment:', err);
      });

    return () => {
      if (listenerHandle) {
        listenerHandle.remove().catch(() => {});
      }
    };
  }, [handleDeepLink]);

  return null;
};

export default DeepLinkHandler;
