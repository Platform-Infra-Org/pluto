# Forms System Overhaul — Decision Record

Date: 2026-12-22
Status: Implemented in the follow-up branch. The local VM demo was checked in a browser and the live production form still needs verification.
Audit reference: [forms-audit.md](./forms-audit.md)

## Scope & Guardrails

1. **Zero app-data changes**: All submitted payload keys, parameter types, `formData` structures, secrets handling, API endpoints, authentication, and RBAC rules are strictly preserved.
2. **No vendor edits**: Backstage 1.53 (`@backstage/plugin-scaffolder` `1.38.1`, `@backstage/plugin-scaffolder-react` `2.0.2`) is customized solely via supported theme overrides (`theme.tsx`, `styles.ts`) and the `sub-page:scaffolder/templates` extension override (`scaffolderFormModule.tsx`).
3. **Bilingual parity**: Every new form label, array action, review label, and validation message supports both English LTR and Hebrew RTL per [bilingual-he-en.md](./bilingual-he-en.md).

## Approved Design Decisions & Exceptions

### 1. Custom Pluto RJSF Templates + Review Component
- Replaced RJSF's default MUI `ArrayFieldTemplate`, `ObjectFieldTemplate`, `TitleFieldTemplate`, and `ErrorListTemplate` with Pluto's own templates in `backstage/plugins/platform-ui/src/scaffolder/PlutoRjsfTemplates.tsx`, plus a custom structured `PlutoReviewState` in `PlutoReviewState.tsx`.
- Wired via `scaffolderPlugin.getExtension('sub-page:scaffolder/templates').override(...)` in `backstage/packages/app/src/modules/scaffolderFormModule.tsx`, keeping the `/create/templates` list route and `app-config.yaml` `groups` untouched.

### 2. Documented Width Exception for Structured / Array Forms
- **Baseline** (`design/pluto-design-system.md`): Simple single-column forms stay at `640px` (`704px` card container).
- **Approved Exception**: Scaffolder forms containing arrays, 2-column sibling grids, or structured review tables (`.sc-rjsf-array`, `.sc-rjsf-grid-2`, `.sc-review`) expand to **`800px`** content width (`848px` card container). On narrow containers (`<= 639px`), all grids collapse to a single column.

### 3. Collapsible Array Items (Important Info Visible at First Sight)
- Object array items render as collapsible cards with numbered titles (`VM 1`, `Disk 1`) and compact header actions (`↑`, `↓`, `Duplicate`, `Remove`).
- **Open by default**: Item 0 (first item at each level), any newly added or duplicated item, and any item containing validation errors stay open immediately so essential fields are visible at first sight.
- **Collapsed summary**: Collapsed items display a read-only 1-line summary of key values (up to 4 fields, omitting secrets and `false` booleans) in their header bar.
- Primitive string arrays (`Tags`) render as compact inline rows without collapsible card wrappers.

### 4. Accessible Input Contrast & Unified Atom Spec
- Raised default `--sc-input` border contrast to pass WCAG 1.4.11 (`>= 3:1`) in both registers: `240 6% 56%` (3.47:1 on light card) and `240 5% 44%` (3.65:1 on dark card), paired with subtle adaptive surface tint `--sc-input-bg` and `color-scheme: light/dark`.
- Unified `.sc-input`, `.sc-select`, MUI standard inputs, and MUI outlined pickers onto one atom spec: `40px` height (`48px` coarse), `14px/24px` (`--sc-type-control-*`), `8px` radius, `8px` label gap, `2px` `:focus-visible` ring + `2px` offset, `--sc-destructive` error borders, and `--sc-on-destructive` error text (`>= 6:1`).
- Fixed `BackstageInfoCard.header` in `theme.tsx` so template descriptions (`subheader`) stay regular muted text instead of bold 16px.

### 5. Seed Template UI-Only Metadata Polish
- Added `title: VM` / `title: Disk`, `ui:order`, `ui:placeholder`, `minimum`/`maximum` bounds, and descriptions to dev seed templates (`drop-hidden-demo`, `provision-database`, `provision-postgres`, `ui-test-bench`, `bulk-delete-resources`, `cleanup-demo`) without changing any parameter keys, types, defaults, or workflow step inputs.

### 6. VM Network Settings Demo

- On `/create/templates/default/drop-hidden-demo`, replace internal list headings with the behavior each list demonstrates. Give each VM Compute, Network, and Storage sections. Use explicit radio choices for IP assignment and show the related inputs with the selected mode.
- Use the existing boolean and conditional field keys. In the cleanup-enabled list, show a message after switching from a populated manual configuration to automatic. Review shows the selected mode by name.
- Checked both lists in English and Hebrew, light and dark, at 390px and 1440px. The captured Scaffolder request and Review both contained the segment and omitted the previous manual IP and gateway in the cleanup-enabled list. The comparison list retained those values as intended for the demo.
- The production VM template, expected segment format, and prefix length requirements still need confirmation in the closed network. See [TODO item 9.6](../TODO.md#9-improvement-of-the-forms).

## Atomic Levels & Routes Affected
- **Atoms**: `styles.ts`, `theme.tsx`, `components.tsx` (`Button`, `Input`, `Select`, `Textarea`, `Checkbox`, `InlineError`, `Field`, `Fieldset`, `Dialog`), `AppLayoutContent.tsx`.
- **Molecules / Custom Scaffolder Fields**: `SecretField.tsx`, `FileField.tsx`, `DynamicSelect.tsx`, `DynamicSelectField.tsx`, `CatalogIdentityField.tsx`, `QuotaLimitsField.tsx`.
- **Organisms / Forms & Templates**: `PlutoRjsfTemplates.tsx`, `PlutoReviewState.tsx`, `PlutoTemplateWizard.tsx`, `scaffolderFormModule.tsx`, `SuspendPanel.tsx`, `StopWorkflowButton.tsx`, `RequestPage.tsx`, `ResourceActionsCard.tsx`, `JsonEditTree.tsx`, `GraphFilters.tsx`, `admin/QuotasPage.tsx`, `admin/SidebarPage.tsx`, `admin/MaintenancePage.tsx`, `RequestsPage.tsx`, `ResourcesPage.tsx`.
- **Routes**: `/create/templates/:namespace/:templateName`, `/catalog-import`, `/requests`, `/requests/:id`, `/resources`, `/catalog/:ns/resource/:name`, `/catalog-graph`, `/admin/quotas`, `/admin/sidebar`, `/admin/maintenance`.
