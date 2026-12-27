# Pluto Forms — Deep UX/UI & Technical Audit

**Status:** Research & proposal (source-verified across Backstage `1.53.0`, `@backstage/plugin-scaffolder` `1.38.1`, `@backstage/plugin-scaffolder-react` `2.0.2`, `@rjsf/material-ui` `5.24.13`)
**Scope:** Every form in Pluto — all 20 Scaffolder templates (`deploy/dev/seed/software-templates/templates/*` + `deploy/dev/cleanup-demo/catalog-info.yaml`), RJSF/MUI form rendering, all 6 custom Scaffolder fields, shared form primitives (`components.tsx`, `styles.ts`, `theme.tsx`), and all non-Scaffolder custom forms (`SuspendPanel`, `RequestPage`, `StopWorkflowButton`, `ResourceActionsCard` / `JsonEditTree`, `Admin` Quotas / Sidebar / Maintenance / Coordinates, `QuotaPage`, `RequestsPage` / `ResourcesPage` / `GraphFilters`, `/catalog-import`).

> **Verification limit:** Source-only audit. Rendered visual verification in a live browser (EN + HE RTL, light + dark, wide + narrow + coarse pointer, and live submit validation states) has not yet been executed.

---

## 1. Atomic Design Map of Pluto Forms

| Atomic Level | Pluto Implementation | Key Cross-Cutting Flaws |
| --- | --- | --- |
| **Atoms** | `--sc-input`, `--sc-border`, `--sc-destructive`, `--sc-on-destructive`, `.sc-input`, `.sc-select`, `.sc-textarea`, `.sc-btn`, `MuiInput-root`, `MuiOutlinedInput-root`, `MuiSelect-select`, `MuiCheckbox`, `MuiRadio` | 3 clashing input systems on one page; `.sc-input` is 16px vs `.sc-select` 14px; `--sc-input` border fails WCAG 3:1 (1.27:1 light / 1.33:1 dark); error text fails WCAG AA (3.72:1–3.97:1); zero `.Mui-error` borders; 3 different focus treatments; missing `color-scheme` dark `<select>` popup styling; unstyled native `<input type="file">`. |
| **Molecules** | `Field` (`components.tsx`), `ScaffolderField`, `DynamicSelectField`, `SecretField`, `FileField`, `CatalogIdentityField`, `QuotaLimitsField`, `DropHiddenField`, `AnswerField` (`SuspendPanel`) | 0 of 7 `<Field>` call sites pass `htmlFor`; 5 custom Scaffolder fields ignore `rawErrors`, `disabled`, `readonly`; `SecretField` input has no `id`/`htmlFor`; `FileField` Clear button fails to reset input ref; `DynamicSelect` fatal error deletes `<label>`; `QuotaLimitsField` drops `schema.title`/`description` and has 30px double gaps; `MuiFormLabel` (Radio/Checkboxes/Range) misses Pluto label styles. |
| **Organisms** | `ArrayFieldTemplate` / `ArrayFieldItemTemplate`, `ObjectFieldTemplate`, `ErrorListTemplate`, `ReviewState` (`StructuredMetadataTable`), `MuiStepper`, `Dialog`, `JsonEditTree`, `SuspendPanel`, `Admin/QuotasPage`, `Admin/SidebarPage`, filter bars | 4-deep `Paper elevation={2}` Russian dolls; unlabeled `+` & purple `−` remove button; auto-generated `"With PlatformDropHidden-1"` / `"tags-0 *"` titles; zero empty-state copy; bold 16px template description (`BackstageInfoCard.header '& *'`); Review step loses footer styling & renders `✅`/`❌` emojis; `Dialog` has no focus trap/restore, fixed 480px width, no `busy` close guard; `SuspendPanel` shares `note`/`answers` across concurrent nodes; `RequestPage` hides cleanup errors behind open modal. |
| **Templates** | Scaffolder `TemplateWizardPage` (`640px` form in `704px` card), `/catalog-import` stepper, `Admin` subpages, `RequestPage` detail grid | 2-column CSS grid breaks `RangeWidget`, `WrapIfAdditionalTemplate`, leaves orphan 50%-width fields, misaligns siblings with different label/helper heights, and squeezes nested arrays inside `640px`; `TemplateFormReturnLink` lacks `.sc` ancestor so button styling fails; `/catalog-import` has no reading-width cap and fails RTL outlined labels in production builds. |
| **Pages / Data** | 20 seed templates + live routes | `drop-hidden-demo` places `Disks` between `Static IP` checkbox and the IP fields it toggles; `provision-database` leaves 5 coordinate dropdowns ungrouped, unrequired, and un-auto-selected; `provision-postgres` hides its `sk-...` regex on the backend; `ui-test-bench` uses Backstage's broken unmasked `ui:widget: password`; `cleanup-demo-vm`/`dns-a` have 0 parameters and 0 steps. |

---

## 2. Complete Issue Catalog: What's Broken, Why, and Better Way

### A. Hierarchy, Titles & Text
1. **Template description renders as 16px BOLD text (same weight as the card title)**
   - *Where:* `theme.tsx:207-211` (`BackstageInfoCard.header '& *'`) + `Workflow.esm.js:65-73`.
   - *Why:* `Workflow` puts `MarkdownContent(manifest.description)` inside `InfoCard`'s `subheader` slot, and `theme.tsx` forces `fontSize: var(--sc-type-component-size) !important; fontWeight: var(--sc-font-weight-strong) !important` on every descendant (`& *`).
   - *Better way:* Target only `.MuiCardHeader-title` for component-title weight/size, and set `.MuiCardHeader-subheader` to body/control regular weight (`14/20px`, `--sc-muted-fg`).
2. **Array & nested-object heading hierarchy is flat and inverted**
   - *Where:* `styles.ts:1977-1988`, `@rjsf/core/lib/components/fields/ArrayField.js:351`, `TitleField.tsx:10-18`.
   - *Why:* `.MuiPaper-root .MuiTypography-h5` forces ALL 4 nesting levels (Array title, Item title, Nested array title, Nested item title) to identical `14px muted` text. Meanwhile RJSF auto-generates ugly item titles (`"With PlatformDropHidden-1"`, `"Disks-1"`, `"tags-0 *"`).
   - *Better way:* Give each level a clear visual step (Array section heading: `16px semibold --sc-fg`; Item badge/header: `13px semibold` pill/row e.g. `VM #1` without a full-width `<Divider />`; Nested sub-array heading: `13px semibold --sc-muted-fg`; eliminate auto-generated `"tags-0"` labels on primitive string arrays).
3. **Stepper step numbers are nearly invisible (1.27:1 contrast)**
   - *Where:* `styles.ts:1948-1954` vs `3487-3495`.
   - *Why:* Inactive circles use light grey `--sc-border` with MUI's default white `#fff` digit (1.27:1 contrast), and light-accent themes paint white digits on bright primary fills.
   - *Better way:* Apply the `--sc-muted` circle + `--sc-muted-fg` digit (inactive) and `--sc-primary-fg` digit (active/completed) rule used on `/catalog-import` across all steppers.
4. **Radio, Checkbox Group & Range labels miss Pluto label styling**
   - *Where:* `styles.ts:1906`, `CheckboxesWidget.tsx`, `RadioWidget.tsx`, `RangeWidget.tsx`.
   - *Why:* Pluto's label rule only matches `MuiInputLabel-formControl`, missing `MuiFormLabel-root`, so group labels render in MUI default 16px grey.
   - *Better way:* Apply the same control-label token (`14/24px semibold --sc-fg`) to `.sc-route-create [class*="MuiFormLabel-root"]`.
5. **Required `*` is wildly inconsistent (and false-positives on optional string arrays)**
   - *Where:* `DynamicSelectField.tsx:221`, `FileField.tsx:102`, `QuotaLimitsField.tsx:167`, `TitleField.tsx:10`, `ArrayField.js:104-112`.
   - *Why:* Custom fields don't render `*` for `required` (except `CatalogIdentityField` and `SecretField`); `TitleField` ignores `required`; RJSF marks every item inside optional string arrays (`tags`) as `required: true` (`tags-0 *`).
   - *Better way:* Centralize label + required `*` in a shared field wrapper across all custom fields, and pass `required` cleanly on section headers while avoiding misleading `*` on primitive array items.
6. **Helper text / descriptions clash in position, size, color, and Markdown support**
   - *Where:* `ScaffolderField.esm.js:46-54`, `CheckboxWidget.tsx:59-67`, `QuotaLimitsField.tsx`, `CatalogIdentityField.tsx:215,220`.
   - *Why:* Standard fields render Markdown below the input in frozen MUI `text.secondary`; `CheckboxWidget` renders description *above* the checkbox; custom fields render plain text only (no Markdown) and omit `aria-describedby`; `QuotaLimitsField` drops `schema.description` altogether.
   - *Better way:* Standardize helper text below every control at `12/16px --sc-muted-fg` (`--sc-space-1` top margin) linked via `aria-describedby`.

### B. Wrapping, Layout & Form Width
7. **2-column CSS Grid heuristic (`styles.ts:1999-2026`) breaks several field types & creates awkward gaps**
   - *Where:* `styles.ts:1999-2026`.
   - *Why:* Overriding every `.MuiGrid-container.MuiGrid-spacing-xs-2` to 2 columns: (a) squeezes `RangeWidget` (`MuiSlider`) and `PlatformSecret` into half-width; (b) breaks `WrapIfAdditionalTemplate` (`additionalProperties` 3-item row wraps Remove onto row 2); (c) leaves orphan half-width fields (`bulk-provision` `Size`, `drop-hidden-demo` `Network address`, `mounts[].path`); (d) pairs unrelated fields (`provision-database` `Size` + `Space`); (e) misaligns input boxes horizontally when one sibling's label wraps to 2 lines.
   - *Better way:* Use a clean deliberate layout system (explicit grid/row groups or 1-column default with smart compact-pair groups + full-width for sliders/secrets/additionalProperties/orphan trailing items, and `align-items: end` on simple input pairs or fixed label rhythm).
8. **Conditional fields appear disconnected from the control that toggles them**
   - *Where:* `drop-hidden-demo/template.yaml`, `ui-test-bench/template.yaml`, `@rjsf/utils/lib/schema/retrieveSchema.js:465-507`.
   - *Why:* RJSF appends `dependencies`/`oneOf` properties at the *end* of the object's property list. In `drop-hidden-demo`, toggling `Static IP` reveals `IP address` + `Default gateway` *below* the entire `Disks` nested array! And step-level conditionals (`ui-test-bench` `mode` -> `advancedSetting`) leak hidden values into Review unless `PlatformDropHidden` is applied.
   - *Better way:* Use `ui:order` in templates to keep conditional fields immediately under their controlling toggle, visually indent/group revealed conditional fields with a subtle inline-start accent border, and prune hidden branch keys automatically across steps.
9. **Review step footer loses all Pluto styling; Review table dumps unseparated lists & emojis**
   - *Where:* `styles.ts:2076`, `Stepper.esm.js:235-248`, `ReviewState.esm.js:6-56`, `StructuredMetadataTable.esm.js:18-94`.
   - *Why:* Review has no `<form>` element so `form > div:last-child` never matches; `StructuredMetadataTable` renders nested object arrays as unseparated bullet lists with `✅`/`❌` emojis, `startCase` keys (`Size Gb`), raw `oneOf` values instead of titles, and leaks `PlatformSecret` character length (`***`).
   - *Better way:* Style the Review footer via a sibling selector (not `form > div:last-child`) or provide a clean Pluto `ReviewStepComponent` showing grouped key-value cards, numbered array items (`VM #1`), semantic `Yes`/`No` (`כן`/`לא`), and fixed `••••••••` secret masks.
10. **`TemplateFormReturnLink` selector never matches**
    - *Where:* `AppLayoutContent.tsx:66-75`, `styles.ts:3829`.
    - *Why:* `.sc-template-return-wrap` lacks the `.sc` class, so `.sc .sc-template-return` and `.sc a.sc-btn-outline` don't match, leaving the link blue and `36px` tall.
    - *Better way:* Add `sc` to `.sc-template-return-wrap` and align height to `var(--sc-button-height)` (`40px`).

### C. Borders, Surfaces & Visual Chrome
11. **4–5 nested `Paper elevation={2}` Russian-doll boxes on arrays**
    - *Where:* `ArrayFieldTemplate.tsx:45`, `ArrayFieldItemTemplate.tsx:43`, `styles.ts:2026-2058`.
    - *Why:* Outer Card → Array Paper → Item Paper → Nested Array Paper → Nested Item Paper stacks 5 bordered boxes with shadows and `overflow: auto` (clipping focus rings).
    - *Better way:* Replace nested array Papers via custom RJSF `ArrayFieldTemplate`/`ArrayFieldItemTemplate` (or clean borderless outer group + crisp item cards + lightweight inline table/row list for simple nested items like `Disks` or `Tags`).
12. **3 conflicting input styles on one form + failing border contrast (1.27:1)**
    - *Where:* `styles.ts:109,129,377,799-804,1885-1925,3024-3036`, `theme.tsx:300-341`.
    - *Why:* Standard MUI `TextField` (`39.6px`, `--sc-border`, glow focus), MUI `OutlinedInput` pickers (`~54px`, `--sc-input`, border-only focus), and Pluto `.sc-input`/`.sc-select` (`16px` vs `14px`, `40px`, 2px ring focus) all render differently on the same step. `MuiSelect` inside `MuiInput-root` clips 50px of padded content inside fixed `height: 40px`. Default `--sc-input` border has only **1.27:1** light / **1.33:1** dark contrast (WCAG requires 3:1). Dark mode lacks `color-scheme: dark` on `:root.sc-dark`, breaking native `<select>` popups.
    - *Better way:* Unify ALL form inputs/selects on one single atom spec: `min-height: 40px` (`48px` coarse), `14/24px` font, `8px` radius, `2px` border with `>= 3:1` contrast, `2px` `:focus-visible` ring + `2px` offset, `8px` label gap, and `color-scheme` + `<option>` theme colors.

### D. Adding, Removing & Editing Information
13. **Array add/remove/reorder UX is cryptic and wastes space**
    - *Where:* `ArrayFieldTemplate.tsx:66-80`, `ArrayFieldItemTemplate.tsx:47-88`, `AddButton.tsx`, `IconButton.tsx`, `styles.ts:2061-2075`.
    - *Why:* (a) Add button is an unlabeled `+` icon stretched into an oval; (b) Remove button is a purple `−` (minus) icon instead of a destructive trash icon; (c) Empty arrays show blank space with no empty-state prompt; (d) 4 stacked icon buttons (`↑ ↓ copy −`) stretch 1-line items (`Tags`, `Disks`) to 120px tall; (e) No item header bar (e.g. `VM #1` with inline actions + collapse toggle).
    - *Better way:* Custom Pluto `ArrayFieldTemplate` & `ArrayFieldItemTemplate`: clear empty state + labeled `+ Add <item>` secondary button, numbered item header bar (`VM 1` on start, compact `↑ ↓ Duplicate Trash` actions on end with destructive hover on Trash, optional collapse for multi-field items), and compact inline single-row layout for simple primitive arrays (`Tags`, `Disks`).
14. **Custom field interaction bugs (`FileField`, `SecretField`, `DynamicSelect`, `QuotaLimits`, `MultiEntityPicker`)**
    - *Where:* `FileField.tsx:107-145`, `SecretField.tsx:74-88`, `DynamicSelectField.tsx:244-283`, `QuotaLimitsField.tsx:176-248`, `wholeNumber.ts`.
    - *Why:*
      - `FileField`: completely unstyled native `<input type="file">`; `Clear` doesn't reset `inputRef.current.value = ''` (re-uploading same file silently fails!); no Cancel while uploading.
      - `SecretField`: missing `id`/`htmlFor`, hardcoded `40×40` toggle (breaks coarse pointer), ignores `ui:placeholder`, doesn't validate `provision-postgres` `sk-...` pattern client-side.
      - `DynamicSelectField`: fatal error wipes out `<label>`; cascade initial load skips `"Loading…"` because `options ?? []` is truthy; optional selects can't be cleared (`<option value="" disabled>`).
      - `QuotaLimitsField`: `type="number"` wipes value in Safari/Firefox when typing letters; 30px double vertical gaps; duplicate submit errors; no live delta preview.
      - `MultiEntityPicker` (`bulk-delete-resources`): allows arbitrary invalid strings (`allowArbitraryValues: true`), uses browser HTML5 popup validation, and double-wraps `<FormControl>`.
    - *Better way:* Build a shared `ScaffolderFieldWrapper` (label, `*`, `rawErrors`, `disabled`/`readonly`, `description` + `aria-describedby`), style `.sc-file` dropzone/picker with ref reset + cancel, fix `DynamicSelect` loading/clear/error retention, and switch `QuotaLimitsField` to `type="text" inputMode="numeric"` with live delta preview.

### E. Validation & Error Feedback
15. **Broken validation visuals & WCAG AA contrast failures across the whole app**
    - *Where:* `styles.ts:377,1885,3506,4210`, `theme.tsx:403`, `errorListTemplate.esm.js:18-46`, all 5 custom Scaffolder fields, `SuspendPanel.tsx:359`, `StopWorkflowButton.tsx:117`, `MaintenancePage.tsx:88`.
    - *Why:*
      - Standard MUI inputs & outlined pickers show **zero red border** on `.Mui-error`; `/catalog-import` forces label color to `--sc-fg !important`.
      - All 5 custom Scaffolder fields ignore `rawErrors` (`aria-invalid` never set).
      - Error text uses MUI `#f44336` (**3.72:1 light**) or `--sc-destructive` (**3.83:1 dark**) instead of contrast-tested `--sc-on-destructive` (8.71:1 / 6.20:1).
      - Top `ErrorListTemplate` has no alert banner, no heading, no `role="alert"`, and mangles nested keys (`'Vms 0 Cpu'`).
      - `SuspendPanel`, `StopWorkflowButton`, and `MaintenancePage` display errors in **muted grey** with no `role="alert"`.
    - *Better way:* Enforce one consistent error contract everywhere: `--sc-destructive` 2px border + `--sc-on-destructive` `12/16px` message with icon cue + `role="alert"` + `aria-invalid`/`aria-describedby`, plus a styled alert banner for form-level error summaries.

### F. Custom Non-Scaffolder Forms & Shared Primitives
16. **Shared `Field` & `Dialog` primitives have critical gaps**
    - *Where:* `components.tsx:374-506`.
    - *Why:* `Field` lacks auto `useId()`, `required`, `hint`, `error` — so **0 of 7** `<Field>` call sites pass `htmlFor`! `Dialog` lacks focus trap/restore, `disableClose` while `busy`, `size` prop (fixed 480px cramps `JsonEditTree`), sticky header/footer, semantic `<h2>`, and close `×`. `Textarea` forces monospace + `spellCheck={false}` and has 0 consumers (forcing Note/Reason inputs onto single-line `<Input>` with no `<label>`). `Input`/`Select`/`Textarea`/`Button` lack `forwardRef`.
    - *Better way:* Upgrade `Field` (auto-ID, `required`, `hint`, `error`), `Dialog` (focus trap/restore, `size`, `disableClose`, sticky header/footer, `<h2>`), `Textarea` (prose default, opt-in `mono`), and add shared `Checkbox` & `InlineError` primitives; adopt them across `QuotasPage`, `QuotaPage`, `CoordinatesPage`, `RequestsPage`, `ResourcesPage`, `GraphFilters`.
17. **Critical functional/UX bugs in custom forms**
    - **`SuspendPanel` (`SuspendPanel.tsx:157-325`):** Shares one `note`, one flat `answers` map (keyed by param name, not `node.id`), and one `busy` flag across concurrent suspended nodes; never initializes defaults for newly polled nodes. -> **Fix:** Extract per-node `<SuspendedNodeForm key={node.id} />`.
    - **`RequestPage` Cleanup Approval (`RequestPage.tsx:396,856-891,1071-1130`):** Splits Note/Reject (bottom card) from Approve (top header -> modal), hides typed note inside modal, and renders approval errors *behind* the open modal; inline Delete error jumps way up to Approvals card. -> **Fix:** Co-locate Note and error alert inside the Cleanup approval modal and keep Delete errors inside the Delete card.
    - **`JsonEditTree` / `ResourceActionsCard` (`JsonEditTree.tsx:62-231`):** Booleans require typing exact `"true"`/`"false"`; errors don't clear on edit; auto-expanding on error remounts the whole tree (`key={gen}`) destroying focus; `.sc-json-row` `white-space: nowrap` overflows the 480px modal; Space key scrolls instead of toggling branches; allows submitting no-op/empty edits with no loading indicator on Open. -> **Fix:** Select/toggle for booleans, clear errors on edit, avoid remounting, widen dialog (`size="lg"`), native `<button>` toggles, dirty check.
    - **`Admin/QuotasPage` (`QuotasPage.tsx:86-344`):** No `saving` lock on `Row.save()` (double-click sends duplicate PUTs), no dirty indicator or bulk save, missing loading & empty-filter states, identical `aria-label="CPU limit"` across every row, `0` rendered as blank placeholder.
    - **`Admin/SidebarPage` (`SidebarPage.tsx:140-445`):** Warning badges permanently mark saved non-default layouts (can't tell saved vs unsaved edits), Reset/Set-default mutate live server state with 1 click and no confirmation, rows overflow on narrow screens, grip is `24×36px` with no touch reorder buttons, drawer lacks `aria-modal`/focus trap.
    - **`Admin/MaintenancePage` (`MaintenancePage.tsx:78-92`):** Shows green `success` badge while `"Loading…"`; muted grey error; flashes `"Platform admins only."` while identity loads.
    - **Filter bars (`RequestsPage`, `ResourcesPage`, `GraphFilters`):** `RequestsPage` misses `AWAITING_INPUT` & `EXPIRED`; `ResourcesPage` shows bare unlabeled `"All"` for Created range and unflipped RTL pager arrows `‹`/`›`; `GraphFilters` wraps checkbox lists in `<label>` instead of `<fieldset>`/`<legend>` and allows negative/decimal `Max depth`.
