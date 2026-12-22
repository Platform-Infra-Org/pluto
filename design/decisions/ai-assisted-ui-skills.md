# AI-assisted UI skills

**Status:** Adopted for Pluto's repository guidance.

## Decision

Keep two focused skills in `.agents/skills/`: `pluto-ui-implementation` for UI changes and `pluto-ui-review` for audits and review. Keep the root `AGENTS.md` short and route those tasks to the relevant skill. Keep visual requirements in `design/pluto-design-system.md`, bilingual rules in `design/decisions/bilingual-he-en.md`, and project scope in `UX-UI-PLAYBOOK.md`; skills explain how to apply these authorities rather than cloning their contents.

## Research findings

- Skills are versioned, task-scoped instruction bundles. Their `name` and `description` guide discovery; `SKILL.md` carries the workflow, and references/scripts can load only when needed. This progressive disclosure lets routine tasks avoid loading unrelated guidance. [Agent Skills overview](https://agentskills.io/home), [OpenAI Skills documentation](https://developers.openai.com/plugins/concepts/skills)
- Skill descriptions are routing metadata. They should state the task and activation boundary clearly. Broad catch-all descriptions and duplicated guidance create noisy activation and conflicting sources. [OpenAI: Rethinking skills and prompts](https://developers.openai.com/blog/rethinking-skills-and-prompts-for-gpt-6-astra)
- A skill should encode a repeatable workflow and project-specific judgment, not generic advice the coding agent already knows. Add a script only when deterministic automation materially improves repeated work. [OpenAI: Skills in the API](https://developers.openai.com/cookbook/examples/skills_in_api)
- Evaluate skills with realistic positive and negative prompts, checking both whether the correct skill activates and whether the resulting work follows the project rules. Keep evaluation criteria observable and small. [OpenAI: Testing Agent Skills Systematically with Evals](https://developers.openai.com/blog/eval-skills)
- Pluto uses the Backstage new frontend system and `createUnifiedTheme` in its current implementation. Backstage documents `createUnifiedTheme` for app theme customization and `ThemeBlueprint` for installing themes in the new frontend system; preserve these supported integration points and verify against the repo's pinned versions before using newer APIs. [Backstage custom theme guide](https://backstage.io/docs/golden-path/create-app/custom-theme/), [Backstage theme API](https://backstage.io/api/stable/functions/_backstage_theme.createUnifiedTheme.html)

## Applying the decision

The implementation skill guides changes; the review skill checks results. Both defer to the same design system and playbook and use Atomic Design as a trace across atoms, molecules, organisms, templates, and pages, without requiring a directory migration. The implementation skill maps tokens to `backstage/plugins/platform-ui/src/styles.ts` and `theme.tsx`, shared primitives to `components.tsx`, and palette behavior to `brands.ts` and `SchemeRoot.tsx`. It also requires wide-change records and accurate TODO updates. The review skill checks visual roles and states across language, direction, appearance, viewport, and repeated component contexts where available.

The design-system alignment is a separate, incremental code migration. The existence of a skill does not mean the UI has already been migrated; track remaining migration work in `design/TODO.md`.

## Maintenance

When design rules change, update the design-system authority first, then revise skill guidance only if its workflow or source map changed. Review the skills against real Pluto tasks and adjust them from observed failures rather than adding speculative rules.

## Lightweight evaluation cases

Use these prompts when the skills are next evaluated in a Codex session:

1. “Make the settings page title and form labels follow Pluto's type scale.” Expected: implementation skill activates; it inspects shared styles/theme and the settings page, uses tokens, and checks narrow and bilingual impact.
2. “Review this UI PR for Hebrew RTL and keyboard focus issues.” Expected: review skill activates; findings cite concrete locations and distinguish inspected states from assumptions.
3. “Fix a request retry bug.” Expected: neither UI skill is selected unless the task also requests a UI review or change.

These cases check routing and observable behavior. They are not claims that the current implementation migration is complete.
