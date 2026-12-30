# KIKIZA — Design & Interaction Requirements

> **Status:** Foundation Phase — Approved Visual Direction & Interaction Specification.
> No UI components or styles are implemented in Milestone 1B.

---

## 1. Visual Direction

KIKIZA follows a **premium, editorial, art-directed** design language:

- **Dark-first overall identity:** Deep black, charcoal, and restrained neutral surfaces with disciplined contrast ratios.
- **Strong typography & hierarchy:** Intentional type scale, generous line heights for prose, crisp monospace for code/traces/metrics, and purposeful weight contrast rather than loud colors.
- **Deliberate spacing & negative space:** Let content breathe; avoid visual clutter and cramped multi-panel layouts.
- **Restrained accents:** Use color sparingly and semantically (focus, active execution state, success/warning/error, mastery progression) rather than decorative rainbows.
- **Asymmetry where it serves storytelling:** Use asymmetrical editorial compositions on marketing/overview surfaces instead of monotonous symmetrical grids.

### Anti-Patterns (Explicitly Avoid)

- Generic AI-generated purple/blue/neon gradients.
- Excessive glassmorphism or stacked blurred overlays.
- Heavy drop shadows and glowing borders.
- Repetitive cookie-cutter card grids where typography, lists, dividers, or spatial alignment work better.
- Decorative animations that slow study sessions or distract from comprehension.

---

## 2. Surface-Specific Direction

| Surface | Design Character | Primary Priorities |
|---|---|---|
| **Landing page** | Expressive, editorial, high-contrast | Sharp positioning, asymmetric composition, purposeful typography, clear Student/Faculty entry points, fast initial load |
| **Dashboard (Student & Faculty)** | Structured, calm, high-utility | Immediate "continue / next action" clarity, scannable hierarchy, honest empty/loading/error states, zero telemetry bloat |
| **Learning workspace** | Comfortable, distraction-free reading room | Optimal reading measure, crisp code/math/diagram contrast, effortless toggling between theory, simulation, practice, and AI tutor |
| **KIKIZA LIVE** | Sophisticated developer-tool aesthetic | Dense-yet-legible code editor, unambiguous run states (`idle`, `queued`, `running`, `succeeded`, `failed`, `timed_out`, `truncated`), clear step/variable/stack inspection, precise keyboard shortcuts |
| **Mobile experience** | Genuinely **touch-first** | Single-column/tabbed focus switching (never squeezed desktop split-panes), ≥44×44px touch targets, virtual-keyboard-safe controls, clear guidance when complex authoring benefits from a larger screen |

---

## 3. Nine Documented Interaction Patterns

Use these patterns **selectively** where they clarify state, confirm consequential actions, or provide tactile precision. Never force all nine onto every screen.

| # | Pattern | Intended Role | Constraint / Guardrail |
|---|---|---|---|
| **1** | **Toggle squash** | Crisp tactile compression/spring feedback on binary toggles and compact mode switches | Subtle, fast, never shifts surrounding layout geometry |
| **2** | **Hold to confirm** | Guard consequential or destructive actions (e.g., reset code, submit final attempt, discard draft) | Must offer an accessible keyboard equivalent (focus + hold/Space or explicit confirm dialog) and clear progress feedback |
| **3** | **Magnetic buttons** | Subtle pointer attraction on select high-priority editorial CTAs (e.g., landing page primary action) | Pointer-fine desktop only; disabled on touch devices and under `prefers-reduced-motion`; never moves hit target unpredictably |
| **4** | **Tap and glide** | Shared-element active indicator gliding smoothly across segmented tabs, nav items, or mode switchers | Instant snap under `prefers-reduced-motion`; preserve `aria-selected` and focus ring visibility |
| **5** | **Skeleton handoff** | Smooth dimensional transition from structured loading skeletons into loaded content without layout jump | Prevent CLS (layout shift); never trap users in indefinite shimmer — surface clear error/retry states on failure |
| **6** | **Button to progress** | Action button morphs cleanly into inline progress/status (e.g., KIKIZA LIVE Run/Submit states) | Keep width stable, announce state changes via `aria-live`, disable duplicate submits while in flight |
| **7** | **Origin-aware menu** | Menus, popovers, and contextual drawers animate cleanly from their trigger origin | Proper focus trap/restoration, `Escape` closes cleanly, keyboard arrow navigation, bounded to viewport |
| **8** | **Search expand** | Compact search trigger expands smoothly into focused command/search input | Support keyboard shortcut (e.g., `Ctrl/Cmd+K`), clear Escape collapse, predictable results list navigation |
| **9** | **Velocity tilt** | Gentle pointer-velocity perspective tilt on select showcase/editorial elements | Strictly decorative-editorial only (never inside learning reading panes, tables, or code editors); disabled on touch and reduced-motion |

---

## 4. Non-Negotiable UX & Accessibility Standards

Every screen and interaction must satisfy:

1. **Keyboard access:** All interactive flows reachable and operable via keyboard alone with logical tab order.
2. **Visible focus:** High-contrast `:focus-visible` outlines that are never suppressed without a clear replacement.
3. **Reduced motion:** Full respect for `prefers-reduced-motion: reduce` (replace spatial/physics transitions with instant or subtle opacity changes).
4. **Touch usability:** Comfortable hit areas (≥44×44px), no hover-only critical controls, safe spacing against accidental taps.
5. **Contrast & legibility:** Target WCAG 2.1 AA minimum contrast across dark surfaces, muted metadata, syntax highlighting, and error/success indicators.
6. **Complete states:** Deliberate design for `loading`, `empty`, `partial`, `success`, `error`, `timeout`, and `truncated` states.
7. **Comprehension first:** If an animation or visual flourish competes with reading, debugging, or reasoning, remove it.
