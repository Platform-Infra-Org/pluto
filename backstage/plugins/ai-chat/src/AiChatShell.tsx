/* eslint-disable jsx-a11y/no-noninteractive-element-interactions,
                  jsx-a11y/no-noninteractive-tabindex --
   The resize handle is an ARIA window splitter (role="separator", focusable,
   arrow keys), the same documented pattern as the sidebar's in CustomNav.tsx;
   jsx-a11y cannot tell a splitter from a plain separator. */
import { useAiLanguage } from './language';
import {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import { AiChatPage } from './AiChatPage';
import { continueToReview } from './createForm';
import { PlatformBrandTile } from './PlatformBrandTile';
import './chat.css';

/** Drawer width bounds in px; the maximum is also capped at 60% of the viewport. */
export const DRAWER_MIN = 360;
export const DRAWER_DEFAULT = 472;
const DRAWER_MAX = 960;
const WIDTH_KEY = 'platform-ai-w';
/** Per tab: opening the creation page is a full page load. */
const OPEN_KEY = 'platform-ai-open';

export function clampDrawerWidth(px: number, viewport: number) {
  const max = Math.max(DRAWER_MIN, Math.min(DRAWER_MAX, viewport * 0.6));
  return Math.round(Math.min(max, Math.max(DRAWER_MIN, px)));
}

export interface ChatAvailability {
  enabled: boolean;
  configured: boolean;
  canManage: boolean;
}

/** Mounted once at app-root level, so SPA navigation does not remount the chat. */
export function AiChatShell() {
  const { copy, isHebrew } = useAiLanguage();
  const discovery = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(() => {
    try {
      return sessionStorage.getItem(OPEN_KEY) === '1';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(OPEN_KEY, open ? '1' : '');
    } catch {
      /* storage disabled: it just opens closed */
    }
  }, [open]);
  const [width, setWidth] = useState(() => {
    try {
      const stored = Number(localStorage.getItem(WIDTH_KEY));
      return stored > 0 ? stored : DRAWER_DEFAULT;
    } catch {
      return DRAWER_DEFAULT;
    }
  });
  const [dragging, setDragging] = useState(false);
  const resize = (px: number) =>
    setWidth(clampDrawerWidth(px, window.innerWidth));
  useEffect(() => {
    try {
      localStorage.setItem(WIDTH_KEY, String(width));
    } catch {
      /* storage disabled: the width just isn't remembered */
    }
  }, [width]);
  // The drawer sits on the inline-end edge, so its handle is on the
  // inline-start one: dragging toward the page widens it.
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragging) resize(isHebrew ? e.clientX : window.innerWidth - e.clientX);
  };
  const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    e.currentTarget.releasePointerCapture(e.pointerId);
    setDragging(false);
  };
  const onResizeKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 32 : 8;
    // Arrow toward the page widens the drawer: left in English, right in Hebrew.
    const widen = isHebrew ? 'ArrowRight' : 'ArrowLeft';
    const narrow = isHebrew ? 'ArrowLeft' : 'ArrowRight';
    if (e.key === widen) resize(width + step);
    else if (e.key === narrow) resize(width - step);
    else if (e.key === 'Home') resize(DRAWER_MIN);
    else if (e.key === 'End') resize(Number.MAX_SAFE_INTEGER);
    else return;
    e.preventDefault();
  };
  const refresh = useCallback(async () => {
    try {
      const base = await discovery.getBaseUrl('ai-chat');
      const response = await fetchApi.fetch(`${base}/availability`, {
        cache: 'no-store',
      });
      if (!response.ok) throw new Error('Availability not accessible');
      const data = (await response.json()) as ChatAvailability;
      setEnabled(data.enabled === true);
    } catch {
      // Hidden, not closed: one failed check must not lose the user's place.
      setEnabled(false);
    }
  }, [discovery, fetchApi]);
  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => void refresh(), 10000);
    const onFocus = () => void refresh();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('platform-ai-availability-changed', onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('platform-ai-availability-changed', onFocus);
    };
  }, [refresh]);
  useEffect(() => continueToReview(), []);
  const drawer = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    // Escape on the page belongs to the page (a dropdown, a dialog). The body
    // is the target when nothing has focus, as right after opening the chat.
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as Node;
      if (
        event.key === 'Escape' &&
        !event.defaultPrevented &&
        (target === document.body || drawer.current?.contains(target))
      )
        setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  // On the root, so the page can make room for the open drawer (chat.css).
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--ai-drawer-w', `${width}px`);
    root.classList.toggle('platform-ai-open', open && enabled);
    return () => root.classList.remove('platform-ai-open');
  }, [open, enabled, width]);
  if (!enabled) return null;
  return (
    <div className="platform-ai-widget">
      {!open && (
        <button
          type="button"
          className="platform-ai-launcher"
          aria-label={copy('Open platform assistant', 'פתח עוזר פלטפורמה')}
          title={copy('Open platform assistant', 'פתח עוזר פלטפורמה')}
          onClick={() => {
            void refresh();
            setOpen(true);
          }}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M5 18.4 3 21v-5.1A8 8 0 0 1 2 12a9 9 0 0 1 9-9h2a9 9 0 0 1 9 9v1a9 9 0 0 1-9 9H9.2A8.4 8.4 0 0 1 5 20.8" />
            <path d="M8 12h8M8 16h5" />
          </svg>
          <span>{copy('Assistant', 'עוזר AI')}</span>
          <span className="platform-ai-launcher-indicator" aria-hidden="true" />
        </button>
      )}
      <aside
        ref={drawer}
        className={`platform-ai-drawer${open ? ' is-open' : ''}${
          dragging ? ' is-resizing' : ''
        }`}
        aria-label={copy('Platform assistant', 'עוזר הפלטפורמה')}
        aria-hidden={!open}
      >
        <div
          className="platform-ai-resize"
          role="separator"
          aria-orientation="vertical"
          aria-label={copy('Resize assistant', 'שינוי רוחב העוזר')}
          aria-valuenow={width}
          aria-valuemin={DRAWER_MIN}
          tabIndex={open ? 0 : -1}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={onResizeKey}
          onDoubleClick={() => resize(DRAWER_DEFAULT)}
          title={copy(
            'Drag to resize — double-click to reset',
            'גרירה לשינוי הרוחב, לחיצה כפולה לאיפוס',
          )}
        />
        <header className="platform-ai-drawer-top">
          <PlatformBrandTile size="header" />
          <div className="platform-ai-brand-copy">
            <strong>{copy('Platform Assistant', 'עוזר הפלטפורמה')}</strong>
            <span>
              <i className="platform-ai-status-dot" />
              {` ${copy('Available', 'זמין לעזרה')} `}
            </span>
          </div>
          <button
            type="button"
            className="platform-ai-icon-button platform-ai-close"
            aria-label={copy('Close chat', "סגור צ'אט")}
            title={copy('Close', 'סגור')}
            onClick={() => setOpen(false)}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </header>
        {/* Keep the component mounted while the drawer is closed or route changes.
          Unmounting after admin disable intentionally drops all in-browser context. */}
        <AiChatPage compact />
      </aside>
    </div>
  );
}
