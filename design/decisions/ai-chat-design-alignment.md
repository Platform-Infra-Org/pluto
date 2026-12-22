# AI chat on the shared design foundations

## User problem

The floating AI chat was built apart from the rest of Pluto and kept its own visual values. Type ran from 9px to 38px outside the type roles, corners mixed 5, 10, 11, 13, 20 and 999px, spacing used 26 different values (most off the 8px grid), motion used `ease` curves, and several labels stayed in English in the Hebrew interface. Next to the Requests, Catalog and Settings pages, the chat read as a different product.

## Decision and scope

The chat keeps its layout and behaviour and takes its values from the shared tokens in `backstage/plugins/platform-ui/src/styles.ts`:

| Concern | Before | After |
| --- | --- | --- |
| Type | 9, 10, 19, 20, 21, 27px and `em` steps | Section, component, control and supporting roles; nothing under 12px |
| Fonts | `ui-monospace` for eyebrows and labels | `--sc-font-ui` for labels, `--sc-font-mono` for code, IDs and paths only |
| Corners | 5, 10, 11, 13, 20, 999px | `--sc-radius` (12px) for cards, fields and the composer; `--sc-radius-sm` (8px) for buttons, chips and badges |
| Spacing | 26 values, 17 off-grid | 4px steps on the 8px base (166 values moved to the nearest step) |
| Controls | Close and new-chat 34px, send 37px, suggestion rows 47px | `--sc-button-compact-height` (32px), `--sc-button-height` (40px), 48px rows; both tokens become 48px on coarse pointers |
| Focus | 1px accent outline; composer border only | Shared 2px `--sc-ring` outline with a 2px offset |
| Motion | `ease`, `cubic-bezier` | `steps(4)`; reduced motion now covers every chat element, not four selectors |
| Direction | Physical `left` inset and alignment; forced LTR on labels now in Hebrew; LTR table values pinned to the left edge in RTL | Logical inset and `start` alignment; labels follow the page direction; values keep LTR isolation but align to the start edge |
| Colour | 31 hard-coded `rgba` greys, reds, greens and ambers; hex fallbacks | `--sc-border`, `--sc-muted`, `--sc-destructive`, `--sc-success`, `--sc-warning`; black elevation shadows kept, the drawer's shadow centred so it falls on the page in both directions |
| States | Plain-text state names in result tables; a chat-only pill in request tracking | The shared `Badge` with the same tones as the requests table (`StateBadge.tsx`) |
| Language | "Platform Assistant", "PLATFORM WORKSPACE", "REQUEST DETAILS", "REQUEST ASSISTANT", "Demo" untranslated, some in capitals | Sentence case, with Hebrew strings for all of them |

The 38px empty-state glyph is decoration rather than text and keeps its size. The chat's `--ai-*` aliases stay; each one already resolves to an `--sc-*` token.

## Behavior contract

Visual only. No chat behaviour, state label, route or API changes. Status colours still come from the shared status tokens and ignore the picked scheme.

## Before and after

Screenshots of the open drawer on `/requests` were taken in English and Hebrew, light and dark, before and after the change. The drawer mirrors in RTL, every label is localised, and type, corners and spacing match the surrounding page.

The rendered drawer was also measured at 390px and 1440px in English and Hebrew: no visible text under 12px, no horizontal overflow, every button on a button-height token, and a 2px focus ring with a 2px offset on keyboard focus. A conversation and a full draft were then driven through a local stand-in model (it calls `list_my_requests`, or `update_request_draft` for a named template): the result table, draft review, "Continue to confirmation", the submit confirmation and post-submit tracking all render on the tokens in both languages and themes, with buttons at 32 or 40px, no text under 12px, and no overflow at 390px. In Hebrew, English values (IDs, names, states) stay isolated left-to-right while aligning to the start edge like the requests table. A template with a list field correctly sends the user to the original form instead of submitting from chat.

Finally the chat ran against a real model (`nvidia/nemotron-3.5-super-vl:free` via OpenRouter, behind a capped local proxy). It used the tools, answered from live request data and saved a draft. It also exposed two problems the stand-in could not: the system prompt's "usually Hebrew" made the model answer English questions in Hebrew, and the model translated state names, which then could not render as badges. The prompt now requires the language of the latest message and exact English state names; a re-run confirmed English answers with `FAILED`/`PENDING_APPROVAL` badges, and Hebrew answers with the state names unchanged.

The same three turns then ran on Cloudflare Workers AI (`@cf/qwen/qwen3.8-27b`, through its OpenAI-compatible endpoint, no code change): it listed the requests with state badges, answered the Hebrew question in Hebrew, and saved the draft.

The rest of the branch's UI (home, requests, request details, quota, admin quotas and maintenance, settings) was rendered at 1440px English/light and 390px Hebrew/dark on this branch and on `ui/bilingual-design-system`, measured, and pixel-compared: the pages match the target apart from the spacing-token change on the request page, and the design-rule findings that the target shares (off-scale buttons, untranslated admin and request-detail strings) were then fixed here, so all 16 page and mode combinations, chat open, measure clean: no text under 12px, every control 24/32/40/48px, no English left on Hebrew pages, no horizontal overflow.

A final review followed the `pluto-ui-review` matrix: nine routes in English/light and Hebrew/dark at 1440px, and English/dark and Hebrew/light at 390px, checking font family, title role, text size, control size, accessible names, contrast, keyboard focus, untranslated text and overflow. It fixed light-mode JSON value colours (3.3–3.9:1 → 4.6–4.8:1), the home step numbers (4.17:1 → text colour), and missing focus rings on MUI Select and Switch. At the product owner's request the review then also fixed the gaps it found outside the branch's own surfaces, all shared with the target branch:

- Admin subpages: Backstage's PluginHeader hid its h1 whenever it showed breadcrumbs, so they had no visible title. They now use the request page's pattern: a back link, then one visible `PageHeader` title.
- `/catalog-graph`: one h1 (the layout's hidden one is dropped with `noHeader`), translated title, filters, messages and the entity page's "Explore graph" link, and the filters are no longer a card inside a card.
- Tabs: `.sc-tab` and Backstage's `.bui-Tab` take the control type role and the standard 40px height (48px on coarse pointers).
- Cleanup: `Approve DELETE` moved from the page header into the approvals card beside `Reject cleanup`; red-on-red warning text now uses ink with the red kept in border, tint and icons; the destructive button variant gained a visible boundary.
- Focus: a zero-specificity default 2px ring for anything focusable without its own rule, including Chrome's focusable scroll containers and the sidebar resize handle.
- Details lists stack label over value at 639px and below, so values such as `PENDING_APPROVAL` no longer break mid-word.

The final run, 10 routes (including a cleanup request) in all four modes, found nothing.

A last pass added the request catalog and its steps, a template form, the resources page and a resource page, and corrected the harness: it now sets the real theme ids (`platform-light`/`platform-dark`; a bare `dark` left MUI on its light palette under the dark Pluto layer), checks `#platform-page-content` rather than `<main>`, blends translucent text over its background, and ignores hidden `h1`s. Fixed there: the catalog back button, scaffolder stepper buttons, page-bar back link and tabs (one scrolling row, no page overflow on phones), React Flow zoom controls, entity header tabs, the About card's 10px labels (12px supporting role), a wrapping "Explore graph", non-actionable graph edges taking focus, and the untranslated resource actions and relations cards. Remaining by design: card links and Backstage's icon-over-label links are navigation rather than buttons, catalog descriptions stay in their source language, and the template form's missing visible title is TODO 4.5.

Both were then closed. The template form shows the template's title as its h1 with one way back (TODO 4.5), and the remaining components were translated with locale-aware formatters (TODO 2.5). Rendering those exposed two more fixes: the scaffolder's text fields used a faint 3px glow for focus and now use the standard 2px ring, and English author text inside the Hebrew form now sets its own direction so punctuation stays at the end.

Final check: the target's tip (`d9d9014`, read from GitHub because the SSH fetch is refused) is the commit this branch was compared against, and it is an ancestor of this branch, so the merge is a fast-forward. The harness was corrected to accept a focus ring drawn on a control's own wrapper (how MUI inputs show focus) and to tab 60 stops per page, then run on 20 routes in all four modes (80 renders). Remaining findings are all known exceptions: catalog and template-author text in its source language, Backstage's icon-over-label "View Source" navigation link, and the entity page title, which `@backstage/ui`'s `Header` renders as a hard-coded `h2` (32px, visible) under the layout's hidden `h1`; replacing it means reimplementing Backstage's entity header through `EntityHeaderBlueprint`. The product owner accepted this exception rather than maintain a forked entity header across Backstage upgrades. A later HTTPS fetch of the target confirmed the same tip.

A manual pass over the review matrix's code-level rules (which renders cannot show) found three more: the chat's spacing used 12 and 20 px, off the 4/8/16/24/32/48/64 scale (now paddings round up and gaps/margins round down onto it; the MUI toggle uses the compact button's 2/8 px), and chat code blocks did not force left-to-right inside Hebrew answers. All motion already uses `steps()` and stops under reduced motion; the remaining physical properties are deliberate (left-to-right identifiers, the RTL alignment rule) or sit in the static style guide that came from `main`. The chat was re-rendered in all four modes after the change. The script's earlier false positives (a translucent card tint and a `color(srgb …)` value it misparsed) were fixed in the script, not hidden.

## Validation and ownership

`yarn tsc`, `yarn lint:all`, `yarn test` and `yarn build:all` pass. A frontend maintainer owns the chat styles (`backstage/plugins/ai-chat/src/chat.css`, `DraftWorkspaceV302.css`); the designer reviews the type-role and radius mapping.

**Conformance of the remaining items.** None is a deviation from the written rules. Catalog and template-author text keeps its source language under `bilingual-he-en.md` (names, refs and IDs keep their source text; catalog-owned content depends on its own translations). Backstage's "View Source" link is a header action, and `pluto-design-system.md` lets navigation icons and header actions "retain their own roles". The resource page has the "one visible, text-only page title" that rule asks for (32px, Backstage's `Header`); only its element level is Backstage's `h2`, which the product owner accepted.
