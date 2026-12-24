import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  configApiRef,
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import { navItemVisible, NavOverrides } from '../navVisibility';
import { isGrafanaConfigured } from '../grafana';
import { isQuotaEnabled } from '../quota';
import { useIsAdmin } from '../useIsAdmin';
import { appTreeApiRef } from '@backstage/frontend-plugin-api';
import { enabledSteps, QUICKSTART_STEPS, QuickstartStep } from './steps';
import { needsFlip } from './placement';
import { usePlutoLanguage } from '../language';

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

/** Where the highlighted element is, or null if it is not on the page. */
function rectOf(selector: string): Box | null {
  const el = document.querySelector(selector);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return { top: r.top, left: r.left, width: r.width, height: r.height };
}

/**
 * How long to wait for a step's element before giving up on it.
 *
 * Filtering the list once at mount was the first attempt and it dropped a step
 * every time: the tour is hosted at the app root and starts before the routed
 * page has rendered its own markup. Elements are resolved when their step is
 * shown, with a short grace period for the page to catch up.
 */
const RESOLVE_TRIES = 12;
const RESOLVE_INTERVAL_MS = 120;

/**
 * The guided tour.
 *
 * A dialogue box in the corner rather than a modal per step: the point is to
 * show people the app, and a modal hides the app.
 */
export function Quickstart({ onClose }: { onClose: () => void }) {
  const { isHebrew, t } = usePlutoLanguage();
  const appTree = useApi(appTreeApiRef);
  const discovery = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const config = useApi(configApiRef);
  const isAdmin = useIsAdmin();
  const [steps, setSteps] = useState<QuickstartStep[] | null>(null);
  const [index, setIndex] = useState(0);

  // Leave out what this deployment has turned off. A route counts when a page
  // is mounted there (a disabled extension mounts nothing) AND the sidebar
  // offers it to this user: an admin can hide an item in Admin settings ›
  // Sidebar visibility, and the step points at that item. Same rule as
  // CustomNav, same outage behaviour (no overrides → built-in defaults). The
  // assistant asks the ai-chat backend, the same answer that decides whether
  // its launcher renders; no ai-chat plugin or an error means off.
  useEffect(() => {
    if (isAdmin === undefined) return undefined;
    let live = true;
    void (async () => {
      let overrides: NavOverrides = {};
      try {
        const base = await discovery.getBaseUrl('platform-requests');
        const r = await fetchApi.fetch(`${base}/nav-visibility`);
        if (r.ok) overrides = (await r.json()).overrides ?? {};
      } catch {
        /* defaults */
      }
      const features = {
        grafana: isGrafanaConfigured(config),
        quota: isQuotaEnabled(config),
      };
      const route = (path: string) =>
        appTree.getNodesByRoutePath(path).nodes.length > 0 &&
        navItemVisible(path, isAdmin, features, overrides);
      let assistant = false;
      try {
        const base = await discovery.getBaseUrl('ai-chat');
        const r = await fetchApi.fetch(`${base}/availability`);
        const a = r.ok ? await r.json() : null;
        assistant = a?.enabled === true && a?.configured === true;
      } catch {
        /* off */
      }
      if (live) setSteps(enabledSteps(QUICKSTART_STEPS, { route, assistant }));
    })();
    return () => {
      live = false;
    };
  }, [appTree, discovery, fetchApi, config, isAdmin]);
  const [box, setBox] = useState<Box | null>(null);
  const [flipped, setFlipped] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  const step = steps?.[index];
  const count = steps?.length ?? 0;

  // Measured when the step is shown, then re-measured whenever the layout
  // moves: the sidebar is drag-resizable and the page scrolls, so a fixed
  // offset drifts within seconds of anyone touching it.
  useEffect(() => {
    if (!step) return undefined;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    // The resize and scroll listeners each start a retry chain while the
    // element is missing, and clearTimeout below only reaches the latest. A
    // chain outliving its step used to advance the NEXT step, skipping it.
    let live = true;

    const measure = () => {
      if (!live) return;
      const found = rectOf(step.selector);
      if (found) {
        setBox(found);
        return;
      }
      setBox(null);
      tries += 1;
      if (tries < RESOLVE_TRIES) {
        timer = setTimeout(measure, RESOLVE_INTERVAL_MS);
        return;
      }
      // Never framed empty space: a step whose element never appears is
      // skipped, and said so in development where the selector can be fixed.
      if (process.env.NODE_ENV !== 'production') {
        // eslint-disable-next-line no-console
        console.warn(
          `quickstart: no element for "${step.selector}" (${step.id})`,
        );
      }
      setIndex(i => (i + 1 < count ? i + 1 : i));
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    window.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);
    return () => {
      live = false;
      clearTimeout(timer);
      ro.disconnect();
      window.removeEventListener('scroll', measure, true);
      window.removeEventListener('resize', measure);
    };
  }, [step, count]);

  // Move the dialogue out of the way when the thing it is pointing at is
  // underneath it. The picker is draggable, so it can be parked exactly where
  // the dialogue parks — a fixed offset in CSS cannot cover that, and a step
  // that covers the element it is describing is worse than no step.
  useLayoutEffect(() => {
    if (!box) {
      setFlipped(false);
      return;
    }
    const el = boxRef.current;
    if (!el) return;
    // Where the box sits when not flipped: 18px from the bottom (styles.ts,
    // .sc-qs-box), on whichever side inline-end is. Flipping only moves it
    // vertically, so the measured left edge holds in both positions.
    const rect = el.getBoundingClientRect();
    setFlipped(
      needsFlip(
        box,
        { w: window.innerWidth, h: window.innerHeight },
        rect.height,
        18,
        rect.left,
      ),
    );
  }, [box, isHebrew]);

  const finish = useCallback(() => onClose(), [onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [finish]);

  if (!step) return null;

  const last = index === count - 1;

  return (
    <div className="sc sc-qs" role="dialog" aria-label={t('Quickstart tour')}>
      {box && (
        <div
          className="sc-qs-ring"
          style={{
            top: box.top - 4,
            left: box.left - 4,
            width: box.width + 8,
            height: box.height + 8,
          }}
          aria-hidden="true"
        />
      )}
      <div
        ref={boxRef}
        className={`sc-qs-box${flipped ? ' sc-qs-box-top' : ''}`}
      >
        <div className="sc-qs-count">
          <bdi dir="ltr">
            {index + 1}/{count}
          </bdi>
        </div>
        <h2 className="sc-qs-title">{t(step.title)}</h2>
        <p className="sc-qs-body">{t(step.body)}</p>
        <div className="sc-row sc-qs-actions">
          <button
            type="button"
            className="sc-btn sc-btn-ghost"
            onClick={finish}
          >
            {t('Skip')}
          </button>
          <button
            type="button"
            className="sc-btn sc-btn-outline"
            disabled={index === 0}
            onClick={() => setIndex(i => Math.max(0, i - 1))}
          >
            {t('Back')}
          </button>
          <button
            type="button"
            className="sc-btn"
            onClick={() => (last ? finish() : setIndex(i => i + 1))}
          >
            {t(last ? 'Done' : 'Next')}
          </button>
        </div>
      </div>
    </div>
  );
}
