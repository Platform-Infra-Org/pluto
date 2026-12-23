/**
 * One stop on the tour.
 *
 * `selector` must name something that exists in the app today. A step whose
 * element is missing is skipped rather than shown framing empty space — see
 * `Quickstart.tsx` — but the right time to catch a stale selector is here,
 * where the test can see it.
 */
export interface QuickstartStep {
  id: string;
  /** What to highlight. Missing element = the step is skipped. */
  selector: string;
  title: string;
  body: string;
  /** Shown only when a page is mounted at this path, i.e. its extension is
   *  not disabled in app.extensions. */
  route?: string;
  /** Shown only when this feature is on (resolved in Quickstart.tsx). */
  feature?: 'assistant';
}

/**
 * The steps to show, given what this deployment has turned on. Decided up
 * front, from config and the backend rather than the DOM, so the count is
 * right ("3/7", not "3/9" with gaps) and a disabled feature costs no wait.
 */
export function enabledSteps(
  steps: QuickstartStep[],
  has: { route: (path: string) => boolean; assistant: boolean },
): QuickstartStep[] {
  return steps.filter(
    s =>
      (!s.route || has.route(s.route)) &&
      (s.feature !== 'assistant' || has.assistant),
  );
}

/**
 * The tour, in order.
 *
 * Bumped when the tour changes materially enough to be worth re-offering to
 * people who have already taken it. Stored per user, so raising this shows it
 * again exactly once.
 */
export const QUICKSTART_VERSION = 2;

export const QUICKSTART_STEPS: QuickstartStep[] = [
  {
    id: 'nav',
    selector: '.sc-nav',
    title: 'Find your request work',
    body: 'Home gives you a summary of your work. Open Requests to create a request, track progress, or review work that needs your input.',
  },
  {
    id: 'create',
    selector: '.sc-home-create-request',
    title: 'Start a request',
    body: 'From Requests, choose Create a request and select the template you need. You can follow its progress in Requests.',
  },
  {
    id: 'requests',
    selector: '.sc-nav-item[href="/requests"]',
    title: 'Follow a request',
    body: 'See your request status, review work that needs your input, and open any request to follow its decisions and workflow.',
  },
  {
    id: 'home-cards',
    selector: '.sc-home-grid',
    title: 'Pick up where you left off',
    body: 'Home shows your open requests and work ready for review. Find starred request templates under My requests.',
  },
  {
    id: 'resources',
    selector: '.sc-nav-item[href="/resources"]',
    route: '/resources',
    title: 'See what you own',
    body: 'Resources lists what you and your teams have provisioned. Open one to see its details, what it connects to, and the changes you can request.',
  },
  {
    id: 'quota',
    selector: '.sc-nav-item[href="/quota"]',
    route: '/quota',
    title: 'Check your quota',
    body: "Quota shows each project's limits per location and how much is in use. If you need more, request a change from there.",
  },
  {
    // From the ai-chat plugin: shown only when a model is configured and an
    // admin has the chat turned on.
    id: 'assistant',
    selector: '.platform-ai-launcher',
    feature: 'assistant',
    title: 'Ask the assistant',
    body: 'Ask in plain words: find the right template, check why a request is waiting, or fill in a request together. It sees only what you can see, and nothing is submitted or changed until you confirm it yourself.',
  },
  {
    id: 'language',
    selector: '.sc-nav-language',
    title: 'Switch language',
    body: 'Switch between Hebrew and English here. Names, references and catalog content stay in the language they were written in.',
  },
  {
    id: 'picker',
    selector: '.sc-picker-float',
    title: 'Pick your potion',
    body: 'Each potion is a colour scheme. Drag the shelf if it ever covers something — your colour and where you put it are remembered in this browser.',
  },
];
