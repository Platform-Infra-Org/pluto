# Bilingual (English–Hebrew) design, glossary, and full RTL shell

## User problem

Hebrew is Pluto's default language (`defaultLanguage: he`), yet the current UI mixes singular and plural personal address, translates core technical concepts inconsistently across screens (for example `מטען המחיקה` vs. `נתוני המחיקה` vs. `נתוני DELETE`), leaves key navigation and form surfaces untranslated, leaks hardcoded Hebrew into English mode, and only applies `dir="rtl"` inside `<Page>` containers — leaving the sidebar pinned left, portals (`Dialog`, `Quickstart`, Scaffolder return link) rendered LTR, table headers left-aligned, and directional icons unflipped.

## Decision and scope

This decision covers every user-facing surface across `platform-ui`, `platform-requests`, and `packages/app` (`CustomNav`, `PageLayout`, `AppLayoutContent`, `components.tsx`, `language.tsx`, `styles.ts`, `theme.tsx`, Scaffolder translations, and Quickstart):

1. **Full RTL experience in Hebrew:**
   - Set `document.documentElement.dir` (`rtl` / `ltr`) and `document.documentElement.lang` (`he` / `en`) from the active language.
   - Move the navigation sidebar to the **right** in Hebrew (including resize edge/drag math, active indicator bar, collapse icons, and docked scheme picker placement).
   - Align all Hebrew UI text to the right (`text-align: start`) and convert physical `left`/`right` CSS to logical properties (`margin-inline`, `padding-inline`, `inset-inline`, `border-inline-start`).
   - Mirror directional icons (`ChevronRightIcon`, `ArrowBackIcon`, breadcrumb/pager arrows, table row hover arrow).
2. **English values inside RTL:**
   - Resource names, usernames, addresses, URLs, entity refs, paths, IDs, and code/JSON stay in English wrapped in `<bdi>` isolation so punctuation and slashes do not reorder.
   - Alignment (right vs. left) for English-only values inside Hebrew RTL layouts will be decided per surface during implementation review.
3. **Impersonal / infinitive Hebrew voice:**
   - Use impersonal and infinitive forms consistently (`בחירה`, `שליחה`, `מעקב`, `לצפייה`, `יש לבחור`) — eliminating mixed singular (`שלך`/`שלחת`) and plural (`בחרו`/`אתם`) phrasing.
4. **Raw state labels stay exact:**
   - Raw request state labels (`PENDING_APPROVAL`, `APPROVED`, `IN_PROGRESS`, `AWAITING_INPUT`, `SUCCEEDED`, `FAILED`, `REJECTED`, `EXPIRED`) stay **exact as they are** in English across both languages, preserving parity with the API, badges, and audit trail.
5. **English-under-info-icon pattern:**
   - Introduce a shared, accessible `TermWithInfo` / `InfoTooltip` component in `backstage/plugins/platform-ui/src/components.tsx` (hover + keyboard focus, RTL-aware placement, `<bdi dir="ltr">` English term) for translated technical and infrastructure terms where engineers also recognize the English term.

### Locked Hebrew–English glossary

#### Brand and external systems — keep in English
- `Pluto`, `Platform`, `Argo`, `Git`, `Grafana`, `Keycloak`

#### Operations and raw state labels
| Term | Hebrew UI | Notes |
|---|---|---|
| `CREATE` | `יצירה` | Translate |
| `DELETE` | `מחיקה` | Translate |
| `UPDATE` | `עדכון` | Translate |
| `PENDING_APPROVAL`, `APPROVED`, `IN_PROGRESS`, `AWAITING_INPUT`, `SUCCEEDED`, `FAILED`, `REJECTED`, `EXPIRED` | Keep **exact as they are** (English) | Matches API, badges, and audit trail |

#### Workflow and cleanup terms
| English term | Hebrew UI | English under info icon |
|---|---|---|
| `Workflow` | `תהליך עבודה` | No |
| `Phase` | `שלב` | No |
| `Pod` / `Pod logs` | Keep in **English** | — |
| `Suspended` | `מושהה` | No |
| `Exit handlers` | `פעולות סיום` | No |
| `Payload` | `נתוני המחיקה` | **Yes** (`Payload`) |
| `Params` / `Parameters` | `פרמטר` / `פרמטרים` | No |
| `Cleanup` | `ניקוי` | No |
| `Cleanup registry` | `רישום ניקוי` | **Yes** (`Cleanup registry`) |
| `Snapshot` | `עותק שמור` | No |
| `Registry key` | `מפתח רישום` | **Yes** (`Registry key`) |
| `Root resource` | `משאב ראשי` | **Yes** (`Root resource`) |
| `Child resource` | `משאב משנה` | **Yes** (`Child resource`) |
| `Orphaned resources` | `משאבים יתומים` | **Yes** (`Orphaned resources`) |
| `Legacy` | `מדור קודם` | No |
| `JSON` / `Raw` | Keep in **English** | — |

#### Core platform and app concepts
| English term | Hebrew UI |
|---|---|
| `Request` / `Requests` | `בקשה` / `בקשות` |
| `Resource` / `Resources` | `משאב` / `משאבים` |
| `Template` | `תבנית` |
| `Catalog` | `קטלוג` |
| `Project` | `פרויקט` |
| `Team` / `Group` | `צוות` / `קבוצה` |
| `Owner` | `בעלים` |
| `Platform admin` / `Admin` | `מנהל פלטפורמה` |
| `Quota` | `מכסה` |
| `Policy` | `מדיניות` |
| `Dashboard` | `לוח בקרה` |
| `Metrics` | `מדדים` |
| `Relations` / `Graph` | `קשרים` / `גרף קשרים` |
| `Tag` / `Tags` | `תגית` / `תגיות` |
| `Maintenance` | `תחזוקה` |
| `Secret` | Keep in **English** |
| `ID` | Keep in **English** |

#### Infrastructure, categories, and units — translate with English under info icon
| English term | Hebrew UI | English under info icon |
|---|---|---|
| `Virtual machines` / `VM` | `מכונות וירטואליות` | **Yes** (`VM` / `Virtual machines`) |
| `Databases` / `DB` | `מסדי נתונים` | **Yes** (`DB` / `Databases`) |
| `Directory & access` / `AD` | `משתמשים והרשאות` | **Yes** (`AD` / `Directory & access`) |
| `OS` | `מערכת הפעלה` | **Yes** (`OS`) |
| `Cluster` | `אשכול` | **Yes** (`Cluster`) |
| `CPU` | `מעבד` | **Yes** (`CPU`) |
| `Memory` | `זיכרון` | **Yes** (`Memory`) |
| `Storage` | `אחסון` | **Yes** (`Storage`) |
| `GiB` | `ג׳יגה-בייט` | **Yes** (`GiB`) |
| `Replicas` | `עותקים` | **Yes** (`Replicas`) |
| `Region` | `אזור` | **Yes** (`Region`) |
| `Namespace` | `מרחב שמות` | **Yes** (`Namespace`) |

#### Navigation and onboarding
| English term | Hebrew UI |
|---|---|
| `Home` | `עמוד הבית` |
| `Notifications` | `התראות` |
| `Settings` | `הגדרות` |
| `Docs` | `מסמכים` |
| `Quickstart` / `Tour` | `הדרכה` |
| `Potion` / `Color scheme` | `ערכת צבעים` |

## Behavior contract

- Switching language updates copy, direction (`rtl`/`ltr`), locale formatting, and portal alignment without changing routes, API payloads, RBAC visibility, request states, or submission semantics.
- Raw request state strings returned by the API remain unchanged in badges, filters, and audit views.
- English mode never displays hardcoded Hebrew strings.

## Before and after

**Before.** Hebrew set direction on individual content pages. The desktop sidebar and theme picker stayed on the left, and overlays and native controls could retain English text or direction.

**After.** The active language sets the document direction. The sidebar, resize handle, navigation gutter, theme picker, and back arrows follow it. Request badges and state filters display exact state strings, with the responsible team shown separately. English technical terms are available by keyboard or pointer through the info controls. The Scaffolder stepper actions use the active language. Template titles, instructions, and field copy supplied by the catalog remain as authored, except for recognized Pluto field labels.

Settings follows the active language for the page title, General tab, profile, appearance controls, and identity labels. Names, email addresses, and entity references retain their source text. The Hebrew theme choices use the same saved appearance modes as the English choices.

- [Hebrew desktop in light mode](evidence/bilingual-ui/home-he-light.png)
- [Hebrew request catalog in light mode](evidence/bilingual-ui/catalog-he-light.png)
- [Hebrew Scaffolder form in light mode](evidence/bilingual-ui/form-he-light.png)
- [Hebrew narrow layout in dark mode](evidence/bilingual-ui/home-he-dark-mobile.png)
- [English desktop in dark mode](evidence/bilingual-ui/home-en-dark.png)

## Validation and ownership

- **Checks:** `yarn tsc`, `yarn lint:all`, `yarn test`, manual walkthrough in EN + HE RTL across Home, Request Catalog, Scaffolder form, Requests, Request detail, Resources, Quota, and dialogs.
- **Related specs:** [Pluto design system specification](../pluto-design-system.md), [Project To-Do List](../TODO.md).
- **Status** The shared shell and main request, resources, and quota surfaces are implemented locally. Catalog-owned content, embedded tools, and remaining native plugin and admin subpage copy continue to depend on their own translations.
