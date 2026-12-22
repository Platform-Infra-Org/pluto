# Pluto UI review matrix

Read the design system for exact measurements. This matrix defines what to inspect, not extra product requirements.

Use the atomic levels as a trace, not as a folder requirement: atoms (tokens and single controls), molecules (paired controls), organisms (reusable sections), templates (responsive page structures), and pages (real routes/states). Review the shared part and at least two contexts when it is reused.

| Area | Inspect |
| --- | --- |
| Typography | Mona Sans VF / Heebo, semantic role, size/line-height/weight, wrapping, sentence case, identifier face, tabular numbers where useful. |
| Layout | 8px rhythm, page inset and gutters, form width, alignment, overflow, narrow viewport behavior. |
| Controls | Correct semantic element, variant hierarchy, sizing, icon alignment, hover/press/disabled/loading, keyboard focus and accessible name. |
| Themes | Existing palette and theme selection remain intact; light and dark surfaces preserve readable contrast and visible control boundaries. |
| Language and direction | English and Hebrew copy, RTL layout, logical alignment, long strings, mixed-direction IDs/URLs, directional icon behavior. |
| Accessibility | Heading landmarks, labels and descriptions, keyboard operation, focus visibility, contrast, touch target, reduced motion where relevant. |
| Boundaries | UI-only scope; no unintended logic, backend, auth, RBAC, or vendor source changes. |
| Atomic consistency | Each role is implemented once at the lowest matching shared level; siblings use the same primitive and page templates do not undo its visual rules without a documented exception. |

For a shared change, inspect at least one affected screen in both languages, both appearance modes, and narrow and wide layouts. Include the changed control states when they are part of the change. Note any state that could not be inspected.
