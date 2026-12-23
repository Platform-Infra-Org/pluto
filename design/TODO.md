# Pluto Project To-Do List

> Grounded in Pluto's live codebase (Backstage `1.53.0`, default language `he`).
> Governed by [UX-UI-PLAYBOOK.md](../UX-UI-PLAYBOOK.md), [design/pluto-design-system.md](pluto-design-system.md), and [design/decisions/bilingual-he-en.md](decisions/bilingual-he-en.md).

## Locked Decisions

- **Full RTL shell:** In Hebrew, set `document.documentElement.dir="rtl"` and `lang="he"`, move the navigation sidebar to the **right**, align all UI text to the right (`text-align: start`), and mirror directional icons and portals. English-only values (names, addresses, URLs, IDs) stay in English with `<bdi>` isolation; right- vs. left-alignment for English values inside RTL is decided per surface.
- **Hebrew voice:** Neutral system copy, friendly 1st-person for user views (`המשאבים שלי`, `הבקשות שלי`), and impersonal / infinitive for instructions and actions (`יש לבחור`, `לצפייה`, `שליחה`).
- **Request states & workflow phases:** Translated to **Hebrew** (`ממתינה לאישור`, `אושרה`, `בתהליך`, `ממתינה לתשובה`, `הסתיימה בהצלחה`, `נכשלה`, `נדחתה`, `פג תוקפה`, and masculine Argo phases for `תהליך עבודה`), with exact API state strings preserved in tooltips.
- **Glossary, English units & brands:** Locked in [design/decisions/bilingual-he-en.md](decisions/bilingual-he-en.md) (Hebrew labels + English units `cores`/`GiB`, `ID`, `סוג פעולה`, `שם (A–Z)`, `Pod Logs`, `זהות ב־Pluto`, `Coordinates` = `עץ מיקומים`, target-language sidebar switcher).
- **Design system & 8px base unit:** Follows [design/pluto-design-system.md](pluto-design-system.md) (`4, 8, 16, 24, 32, 48, 64px` spacing, defined typography scale, and `40 / 32 / 48px` buttons with `8px` radius).
- **Template tags & starred templates:** Deferred for a future decision.
- **AI-assisted UI work:** Use the repository skills in `.agents/skills/pluto-ui-implementation/` and `.agents/skills/pluto-ui-review/`; keep `design/pluto-design-system.md` as the visual source of truth.

---

## 1. Fix Hebrew Text (Terminology, Grammar & RTL Fixes)

### Confirmed issues

- **Hebrew leaks into English mode:** `CleanupWarning.tsx:82-84` hardcodes `זהירות: משאבים יתומים — יש לבדוק לפני מחיקה`, and line `105` hardcodes `'משאב משנה'` (also wrapped in `<bdi dir="ltr">`).
- **Missing or bypassed translation keys:**
  - `RequestsPage.tsx:650` calls `t('resources')` (lowercase, missing in `language.tsx`).
  - `RequestPage.tsx:341,599` misses `'UPDATE'` and `'Applied on approval'`; lines `574–581, 780` bypass `t(...)` even where translations exist.
  - `RequestCatalogPage.tsx:390` hardcodes `'That resource is no longer available.'` despite it existing in `language.tsx:70`.
  - `CustomNav.tsx:221` runs `screenName(t(item.title), flavour)` in the wrong order and misses `'New Request'`, `'Dashboard'`, `'Quota'`, `'Admin settings'`, `'Catalog'`, `'Notifications'`, `'Settings'`, `'Docs'`, `'Search'`.
- **Grammar, gender & pluralization bugs in `language.tsx`:** `שחסרים בהן תגיות` → `שחסרות`, `נוצרה 3 משאבים`, masculine/feminine mismatches on `בקשה`/`משאב`, `1 בקשה`, `1 לא נקראו`, dead `{count}` placeholder, and curly `’` vs straight `'` apostrophe mismatches.
- **Voice & glossary drift:** Mixed singular (`שלך`) / plural (`בחרו`/`אתם`), inconsistent terms (`מטען המחיקה` vs `נתוני המחיקה`, `משאב שורש` vs `משאב ראשי`, `workflow` vs `תהליך עבודה`), and mismatched button/summary references (`CleanupWarning.tsx:261`).
- **RTL CSS & portal bugs:** `document.documentElement.dir`/`.lang` never set (`Dialog`, `Quickstart`, `TemplateFormReturnLink` render LTR); `.sc-table th { text-align: left }`; `.sc-table` hover `▶` on physical left; unflipped `<ChevronRightIcon>` in `RequestCatalogPage.tsx`; physical `left`/`right` in `.sc-suspend`, `.sc-cleanup-approval-notice`, `.sc-page-actions`, switch thumb `translateX(14px)`, and `RequestPage.tsx:395`; missing `<Page ltr>` on untranslated `DashboardPage` and `CatalogGraphPage`.

### Sub-tasks

- [x] **1.1** Apply the locked glossary and Hebrew voice from [bilingual-he-en.md](decisions/bilingual-he-en.md) across `backstage/plugins/platform-ui/src/language.tsx`.
- [x] **1.2** Upgrade `usePlutoLanguage()` with parameter interpolation, Hebrew plural/count helpers (`formatCount`), state/phase translators (`translateRequestState`, `translateWorkflowPhase`), and explicit `locale` (`'he-IL' | 'en-US'`).
- [x] **1.3** Fix grammar/gender/key bugs across `CleanupWarning.tsx`, `QuotaRing.tsx`, `QuotaPage.tsx`, `RequestCatalogPage.tsx`, `RequestsPage.tsx`, and `RequestPage.tsx`.
- [x] **1.4** Wrap missed strings in `t(...)` across `RequestCatalogPage.tsx`, `RequestPage.tsx`, `RequestsPage.tsx`, `CustomNav.tsx` (fixing `t(screenName(...))` order and target-language switcher), `PageLayout.tsx`, `components.tsx`, and `auth.tsx`.
- [x] **1.5** Set `document.documentElement.dir` and `.lang` dynamically (including on the signed-out `auth.tsx` gate) so the full shell mirrors cleanly in Hebrew.
- [x] **1.6** Convert remaining physical `left`/`right` CSS in `styles.ts` to logical properties, fix RTL drawer/suspend/table hover/Quickstart flip/tree indentation, and mirror directional icons (`ChevronRightIcon`, `ExitToAppIcon`, `.bui-PluginHeaderBreadcrumbs`, table `▶`).
- [ ] **1.7** Visually verify the updated Hebrew & English RTL/LTR screens in a live signed-in browser (light & dark, desktop & mobile).

---

## 2. Define the English–Hebrew Design Across the Entire App

### Sub-tasks

- [x] **2.1** Document bilingual rules, full RTL shell spec, and locked glossary in [design/decisions/bilingual-he-en.md](decisions/bilingual-he-en.md) and [design/pluto-design-system.md](pluto-design-system.md).
- [x] **2.2** Add `<bdi dir="ltr">` / `<bdi dir="auto" translate="no">` isolation for `#{id}`, paths (`/api/config`, `/requests/*`), URLs (`HomeVisits.tsx`, `SidebarPage.tsx`, `FileField.tsx`), entity names, usernames, and workflow/param keys across `HomePage`, `RequestsPage`, `RequestPage`, `ResourcesPage`, `RequestCatalogPage`, `SuspendPanel`, `CatalogGraphPage`, and `CoordinatesPage`, and isolate LTR technical blocks (`WorkflowLogsPanel`, `WorkflowGraph`, `RelationsGraph`, `CatalogGraphPage`, `JsonTree`).
- [x] **2.3** Build the reusable, accessible `TermWithInfo` / `InfoTooltip` component in `backstage/plugins/platform-ui/src/components.tsx` and keep English units (`cores`/`GiB`) clean without repetitive info-icon clutter.
- [x] **2.4** Register Hebrew `TranslationResource` modules via `TranslationBlueprint` in `backstage/packages/app/src/modules/` (`scaffolder`, `scaffolder-react`, `catalog`, `catalog-react`, `core-components`, `user-settings`, `techdocs`, `search`, `org`, `api-docs`, `catalog-import`) and fix `MuiInputLabel` RTL alignment in `styles.ts`.
- [x] **2.5** Localize remaining user-facing surfaces (`auth.tsx`, `ResourceActionsCard`, `ResourceDataTab`, `WorkflowGraph`/`WorkflowLogsPanel`/`WorkflowNodeMenu`, `RelationsGraph`, `CatalogGraphPage`/`GraphDirection`/`GraphFilters`/`GrafanaFrame`, `ExperienceBar`, `QuotaPage`/`QuotaRing`/`QuotaChange`/`QuotaLimitsField`, all 4 Admin subpages, `DynamicSelect`/`DynamicSelectField`, `SecretField`, `FileField`, `CatalogIdentityField`, `JsonTree`/`JsonEditTree`) and pass explicit `locale` to date/number formatters.

---

## 3. Design System Implementation (Titles, Text, Fonts, Sizes, Margins, Layout, Buttons)

### Confirmed issues

- Button API cleanup remains: consistent destructive states, shared link-button primitive, and replacement of raw `<button className="sc-btn">` and BUI `<ButtonLink>` outliers.

### Sub-tasks

- [x] **3.1** Complete the shared foundation tokens in `styles.ts` and `theme.tsx` per [design/pluto-design-system.md](pluto-design-system.md), including the [shared layer scale](decisions/shared-layering-scale.md).
  - [x] Add the 8px unit, spacing values used by page insets and layout gutters, the 640px form cap, and 2px keyboard focus ring with 2px offset.
  - [x] Define reusable title, body, label, caption, and monospace tokens, including `--sc-font-mono`, and apply the documented 48/56, 32/40, 24/32, 16/24, 14/24, and 12/16px typography scale.
  - [x] Define the shared `--sc-z-*` layering tokens and use them for shared overlays and fixed controls; keep Backstage/MUI portal layers on the same scale.
- [x] **3.2** Remove broad global bare `h1`–`h6` styling, consolidate repeated `.sc-card-title` / `.sc-badge` and switch/shortcut declarations, and align headings and body text with the documented type scale. Sentence case and normal Hebrew tracking are applied to shared controls and the RTL page typography rule.
- [x] **3.3** Complete the shared Button API and its call sites. Verified rendered on 15 routes (home, requests, request details, quota, admin, settings, catalog graph, request catalog and its steps, a template form, resources and a resource page) in English/Hebrew, light/dark, wide/narrow: every button, tab and icon control measures 24/32/40/48px, the destructive variant has a visible boundary, and keyboard focus uses the 2px ring. Card links and Backstage's icon-over-label links are navigation, not buttons.
- [x] **3.4** Record the shared typography, spacing, layout, and button decisions in [design/decisions/shared-ui-foundations.md](decisions/shared-ui-foundations.md), with before-and-after evidence linked from the record.
- [x] **3.5** Align authored UI typography declarations across Pluto plugins, shared theme styles, graph labels, and the standalone style guide to the design-system roles; keep decorative palette effects and remove mode-specific font and hierarchy drift.
- [x] **3.6** Add implementation and review skills for future AI-assisted UI work, document their source-of-truth and review workflows, and point `AGENTS.md` to them.
- [x] **3.7** Implement shared styles for headers, selects, theme controls, navigation, and Home actions. See [cross-page-ui-consistency.md](decisions/cross-page-ui-consistency.md).
- [x] Verify shared titles and responsive layouts on the available signed-in Pluto and Backstage routes, across both languages and themes. See [UI audit](decisions/ui-verification-audit.md).
- [ ] Extend signed-in verification to populated request details, graphs, and remaining data or permission states.
- [x] **3.8** Define the Atomic Design review model across the design system, working agreement, and implementation/review skills; map Pluto's shared atoms, molecules, organisms, templates, and page families without imposing a folder migration.
- [x] **3.9** Align shared page/card spacing to the 8 px scale, standardize field/button/badge geometry, make card headings semantic, and prevent shared Input/Select primitives from losing their base class when consumers add a class.
- [x] **3.10** Show an accessible loading status in Quota instead of a blank page body while project or quota data is pending.
- [x] **3.11** Align the floating AI chat with the shared type roles, fonts, radii, 8px spacing, button heights, focus ring, stepped motion, logical direction, and Hebrew copy. Verified rendered at 390px and 1440px in both languages and themes, including a conversation with a verified result table. See [ai-chat-design-alignment.md](decisions/ai-chat-design-alignment.md).
- [x] **3.12** Show request states in AI chat result tables and request tracking with the shared state badge, move the chat's colours onto theme tokens, and verify the draft review, submit confirmation and post-submit tracking states in both languages. See [ai-chat-design-alignment.md](decisions/ai-chat-design-alignment.md).

---

## 4. Define Hierarchy Inside Each Page

- [x] Apply the same page-title metrics to Home, Requests, Resources, Catalog, Quota, Settings, and Admin, including nested title text.

### Confirmed issues

- `RequestPage` and `DashboardPage` used to omit `noHeader: true` in `plugin.tsx`, creating duplicate page headings. Both are now fixed.
- `RequestPage` already has a shared responsive grid that collapses to one column. Review the remaining inline spacing and the placement of cleanup approval actions.
- `QuotaPage` and `AdminChrome` use native BUI `PluginHeader` organisms while Pluto pages use `PageHeader`; shared type roles are aligned, but their page anatomy and spacing still need route-level review. `QuotasPage` card has no header; `HomePage` has remaining section hierarchy/layout questions.

### Sub-tasks

- [ ] **4.1** Standardize page anatomy (consistent back/breadcrumb bar → `<PageHeader>` → status/tabs strip → responsive primary content → cards with semantic `CardHeader` `as?: 'h2' | 'h3'`).
- [x] **4.2** Add `noHeader: true` to `RequestPage` and `DashboardPage` blueprints in `plugin.tsx`.
- [x] **4.3** Group cleanup `Approve DELETE`/`Reject cleanup` in the approvals card, as on any request (verified rendered at 390px and 1440px, English and Hebrew; cleanup is off by default, `platform.cleanup.enabled`).
- [x] **4.4** Align per-page hierarchy: verified rendered on Home, Request catalog, Resources, Quota, Admin subpages and the catalog graph (one visible page title on the type scale). The resource page keeps Backstage's visible `h2` header under the layout's hidden `h1`.
- [x] **4.5** Give the Scaffolder template form a visible page title: the template's title is the page's one h1 (32/40px, 24/32px on phones) above the tabs, its card title is hidden, and the page layout drops its hidden h1 and duplicate `‹ Templates` link there so "Back to previous page" is the one way back.

---

## 5. Fixes for Bugs and Broken Links

### Sub-tasks

- [ ] **5.1** Fix infinite redirect loop on **"Back to previous page"** from template forms (`AppLayoutContent.tsx:42-52` + `RequestCatalogPage.tsx:395-396`).
- [ ] **5.2** Fix `replayTemplate`/`replayForRequest` in `RequestsPage.tsx:277-323` (`kind`, `resourceNamesPath`, `internalAction.params` for `change-quota`) so **Start over** opens the right template (e.g. `bulk-delete-resources`), and add **Start over** to `RequestPage.tsx`.
- [ ] **5.3** Add a `location.hash` scroll-into-view effect on `RequestPage.tsx` for `#cleanup-review` and `#cleanup-target-...`, parse `resultRef` with `parseEntityRef` (`RequestPage.tsx:266-280`, `useResourceTitles.ts:45`), and replace hardcoded `default` namespace in `QuotaPage.tsx:13` with `useCatalogNamespace()`.
- [ ] **5.4** Scope `SuspendPanel` `answers` and `note` per `node.id` and sync on node changes; add `AWAITING_INPUT` & `EXPIRED` to `RequestsPage` `STATES` filter; guard `AwaitingCleanup` 15s polling when `platform.cleanup.enabled` is false; deduplicate concurrent workflow polling on `RequestPage`.
- [ ] **5.5** Clean up dead `quickActions`/`favouriteTemplates` config branches (`HomePage.tsx`, `app-config.yaml`, `values.yaml`), fix boilerplate `mcpActions.name` in `app-config.yaml:501`, and update `docs/how-to/customise-the-home-page.md`. _(Starred templates decision deferred.)_

---

## 6. Definition of Visualization for Field Validation

### Confirmed issues

- Scaffolder standard inputs have no `.Mui-error` border; outlined pickers actively suppress `.Mui-error` via `!important`; focused invalid labels turn primary color instead of error color.
- `MuiFormHelperText`, `MuiFormLabel-asterisk`, `MuiSvgIcon-colorError`, and form-level `ErrorListTemplate` are unstyled (leaking `#f44336`); `.sc-field-error` uses `--sc-destructive` (~4.35:1, fails AA) instead of `--sc-on-destructive`; `.sc-req` uses `--sc-warning` (~2.9:1); focus treatment mixes outline and glow; `.Mui-disabled` and `[readonly]` inputs are unstyled.
- All 5 custom Scaffolder fields (`DynamicSelectField`, `SecretField`, `FileField`, `CatalogIdentityField`, `QuotaLimitsField`) ignore `rawErrors`; `JsonEditTree` omits `aria-invalid`; `SuspendPanel` & `MaintenancePage` render errors in `.sc-muted` gray without `role="alert"`.

### Sub-tasks

- [ ] **6.1** Define the field state matrix (Default, Hover, Focus, Valid, Warning, Error, Focused+Error, Disabled, Read-only, Required `*`) using `--sc-destructive` borders/icons + `--sc-on-destructive` text + non-color error icon cue + `role="alert"`.
- [x] **6.2** Implement Scaffolder/MUI & `.sc-*` validation, disabled, read-only, focus, and `ErrorListTemplate` alert-banner styles in `styles.ts` & `theme.tsx`, and pin them in `styles.test.ts`.
- [ ] **6.3** Wire `rawErrors`, `required`, `disabled`, `readonly`, `id`/`htmlFor`, `aria-invalid`, `aria-describedby`, and `role="alert"` across all 5 custom Scaffolder fields plus `JsonEditTree`, `SuspendPanel`, `RequestPage`, and `MaintenancePage`. _(Done for `SecretField`, `FileField`, `DynamicSelectField`, `CatalogIdentityField`, `JsonEditTree`, `SuspendPanel`, `RequestPage`, `MaintenancePage`; `QuotaLimitsField` still needs `rawErrors` cleared-field wiring.)_

---

## 7. Fixes for Flows and Tags

### Sub-tasks

- [ ] **7.1** _(Deferred — decide later)_ Revisit template tag classification strategy (positional `tags[0..2]` vs. order-independent tags/annotations), seed template tag fixes (`change-quota`, `child-workflow-demo`, `os-cluster-demo`, `git-resource` collisions), and starred templates in `RequestCatalogPage`.
- [ ] **7.2** Streamline `RequestCatalogPage` navigation flows: avoid redundant dead clicks on `Other` templates, avoid redirect loops on single-template flows, and handle invalid query parameters cleanly.
- [ ] **7.3** Close failure-recovery dead ends on `RequestPage`: expose **Start over** for terminal requests and surface admin **Retry workflow** cleanly alongside **Re-check status**.

---

## 8. Definition of Fixed Values for Fields (Min, Max, Patterns, Defaults)

### Sub-tasks

- [ ] **8.1** Define a standard field-constraints catalog (DNS/resource names `minLength`/`maxLength`/`pattern`, numeric bounds for replicas/count/retention/VM specs/quotas, IPv4/CIDR/path patterns, array `minItems`/`uniqueItems`, shared `MAX_LIMIT = 2147483647`).
- [ ] **8.2** Apply constraints, `ui:placeholder`, and human-readable `ajv-errors` `errorMessage` across all seed templates in `deploy/dev/seed/software-templates/templates/` (including documenting/validating `provision-postgres` `apiKey` pattern).
- [ ] **8.3** Fix `QuotaLimitsField`, `admin/QuotasPage` (`max={MAX_LIMIT}` + accurate error message), `wholeNumber.ts` (Firefox/Safari input hardening), `SecretField` (client-side plaintext validation before masking), and `FileField` (client-side size/empty check + file input ref reset).
- [ ] **8.4** Expand `ui-test-bench/template.yaml` Step 4 with required & constrained custom fields for end-to-end verification.

---

## 9. Improvement of the Forms

### Sub-tasks

- [x] **9.1** Upgrade shared `Field`, `Input`, `Select`, and `Textarea` in `components.tsx` (`htmlFor`, `required`, `hint`, `error`, safe `className` merging).
- [ ] **9.2** Polish custom Scaffolder fields: styled dropzone/button + clear-ref reset for `FileField`; `ui:placeholder` for `SecretField`; live current+delta display, cleared-field error visibility, and no-op guard for `QuotaLimitsField`; label-preserving loading/error UX for `DynamicSelectField`. _(Remaining: cleared-field error visibility and no-op guard for `QuotaLimitsField`.)_
- [x] **9.3** Improve custom page forms: boolean selector + clear-on-edit + Space-key `preventDefault()` in `JsonEditTree`/`ResourceActionsCard`; accessible Note labels in `SuspendPanel`/`RequestPage`.
- [ ] **9.4** Improve Scaffolder form scannability (640px max-width cap for simple forms + documented 800px/848px exception for structured/array forms in [forms-redesign.md](decisions/forms-redesign.md), 8px spacing rhythm, collapsible array items with first/new/errored open by default, helper text & placeholders, structured review step readability, and localized Hebrew stepper/buttons). _(Code + unit tests done; live rendered browser verification in EN/HE light/dark still pending.)_
- [ ] **9.5** _(Deferred — design decision pending)_ Revisit the desktop layout of **Create a request**.
  - The form sits at the start of the content area. Some reviewers found the empty space beside it distracting. At a 1440 px viewport with the sidebar open, Chromium measured 1200 px of content space. The simple form card was 704 px wide with 592 px for fields, and the VM demo card was 848 px wide with 752 px for fields.
  - Compare a centered, constrained form with a centered two-column layout for longer requests. In the two-column option, keep the form wider and use the smaller column for a live **Request summary / סיכום הבקשה** showing VM count, CPU, storage, and the selected IP mode. Keep the full Review step for the configuration that will be submitted. [GOV.UK layout guidance](https://design-system.service.gov.uk/styles/layout/) · [AWS EC2 Summary panel](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-launch-instance-wizard.html) · [Azure Review + create](https://learn.microsoft.com/en-us/azure/virtual-machines/windows/quick-create-portal)
  - Evaluate both options in English and Hebrew at wide and narrow widths. In the two-column option, the form comes first in reading order and the summary moves below the fields on narrow screens. Keep short inputs compact. Use the verified VM network fields from 9.6 if the summary includes IP assignment.
- [ ] **9.6** Clarify IP address assignment in the production VM request.
  - Infrastructure described two modes. In automatic mode, the requester provides a network segment and Argo Workflows asks the network team's API for an available IP in that segment during provisioning. In manual mode, the requester enters an available IP address and the default gateway.
  - Proposed copy uses **IP address assignment / הקצאת כתובת IP**, with **Automatic from a network segment / הקצאה אוטומטית מסגמנט רשת** and **Enter an IP address manually / הזנת כתובת IP ידנית**. Use **Network segment / סגמנט רשת** for the automatic mode if that is what the active template expects. Infrastructure recalled a section title similar to **VMs to create / מכונות וירטואליות להקמה**.
  - Verify the segment's expected format, the role of the prefix length, and the exact labels against the active closed-network template. When switching from manual to automatic, the expected result is that the previously entered IP address and gateway disappear from Review and the payload sent to Argo, and the segment is used instead. Infrastructure confirmed the intended behavior and flagged that it still needs an end-to-end check.
  - The [local comparison demo](decisions/forms-redesign.md#6-vm-network-settings-demo) now previews the bilingual controls and verifies field cleanup in Review and in the request sent to Scaffolder.

---

## 10. Improvement of the Guide in the Home Page

### Sub-tasks

- [ ] **10.1** Redesign the Home page inline guide in `HomePage.tsx`: clearer, interactive/scannable steps aligned with `/request-catalog`, collapsible/dismissible for returning users, fixed Hebrew hero subtitle, and working zero-project onboarding links.
- [ ] **10.2** Fix and modernize the Quickstart tour (`steps.ts`, `Quickstart.tsx`, `placement.ts`, `steps.test.ts`):
  - Fix broken Step 2 selector (`.sc-home-request-link` → `.sc-home-create-request`) and rewrite outdated steps (remove false "drag the shelf" and stale `"My requests"` claims).
  - Fix Back-button skip trap, final-step missing-target close, primary button class (`sc-btn-primary`), `scrollIntoView`, focus management, RTL positioning, and stale `78px` offset.
  - Replace the tautological assertion in `steps.test.ts` with real selector verification and bump `QUICKSTART_VERSION`.

---

## Suggested PR Sequence

| Phase       | Focus                                                                                                                                                                                         | Covers Items      |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| **Phase 1** | High-impact bug & copy wins (redirect loop, Quickstart selector/Back trap, Start Over `kind`, hash scroll, `resultRef`, `SuspendPanel`, `CleanupWarning` EN leak, filter states)              | #5, #1 (critical) |
| **Phase 2** | Full RTL shell (right-side sidebar), Hebrew glossary + impersonal voice, `TermWithInfo` info-icon component, `<bdi>` isolation, Scaffolder Hebrew translations                                | #1, #2            |
| **Phase 3** | Design system tokens (`8px` grid, typography scale, buttons per `pluto-design-system.md`), remove `h1..h6 !important`, `CardHeader` semantics, responsive `RequestPage`, unified page headers | #3, #4            |
| **Phase 4** | Field validation visuals, custom field `rawErrors` parity, shared form primitives, fixed min/max/pattern constraints + `errorMessage` across templates                                        | #6, #8, #9        |
| **Phase 5** | Catalog/RequestPage flow polish, RequestPage Start Over/Retry, redesigned Home page guide & Quickstart v2 _(+ deferred template tags/starring once decided)_                                  | #7, #10           |
