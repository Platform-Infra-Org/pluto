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
| Language | "Platform Assistant", "PLATFORM WORKSPACE", "REQUEST DETAILS", "REQUEST ASSISTANT", "Demo" untranslated, some in capitals | Sentence case, with Hebrew strings for all of them |

The 38px empty-state glyph is decoration rather than text and keeps its size. The chat's `--ai-*` aliases stay; each one already resolves to an `--sc-*` token.

## Behavior contract

Visual only. No chat behaviour, state label, route or API changes. Status colours still come from the shared status tokens and ignore the picked scheme.

## Before and after

Screenshots of the open drawer on `/requests` were taken in English and Hebrew, light and dark, before and after the change. The drawer mirrors in RTL, every label is localised, and type, corners and spacing match the surrounding page.

The rendered drawer was also measured at 390px and 1440px in English and Hebrew: no visible text under 12px, no horizontal overflow, every button on a button-height token, and a 2px focus ring with a 2px offset on keyboard focus. A conversation was then driven through a local stand-in model that calls `list_my_requests` and answers with a table: the verified result table renders on the tokens in both languages, and in Hebrew its English values (IDs, names, states) stay isolated left-to-right while aligning to the start edge like the requests table. Not inspected: the draft-review and submission states, which need a real model choosing a template (tracked in `design/TODO.md` 3.12).

## Validation and ownership

`yarn tsc`, `yarn lint:all`, `yarn test` and `yarn build:all` pass. A frontend maintainer owns the chat styles (`backstage/plugins/ai-chat/src/chat.css`, `DraftWorkspaceV302.css`); the designer reviews the type-role and radius mapping.
