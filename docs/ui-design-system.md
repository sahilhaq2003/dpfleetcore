# UI Design System

## Tokens (CSS variables, Tailwind v4 `@theme`)
| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | #F4F7FB | #0F172A | app background |
| `--surface` | #FFFFFF | #1E293B | cards, tables |
| `--border` | #E2E8F0 | #334155 | dividers |
| `--text` | #0F172A | #F1F5F9 | primary text |
| `--text-muted` | #64748B | #94A3B8 | secondary text (meets 4.5:1 on its surface) |
| `--primary` | #2563EB | #3B82F6 | actions, focus ring |
| `--accent` | #14B8A6 | #2DD4BF | live/active indicators |
| `--success` / `--warning` / `--danger` | #16A34A / #D97706 / #DC2626 | lighter tints | statuses |

**Status semantics:** each status is shown with a colour, an icon **and** a label, never colour alone (WCAG 1.4.1).
- Draft: slate
- Assigned: blue
- En route: indigo
- In progress: teal, pulsing dot
- On break: amber
- Completed: green outline
- Under review: violet
- Verified: solid green
- Cancelled: struck-through slate

Field-extraction badges:
- Extracted: green
- To confirm: amber
- Ambiguous: orange, with candidate chips
- Missing: red outline
- Model suggestion: dashed amber border with a "local model" tag

## Type
Inter. Base size 14 px for office screens and 17 px in the driver view. The driver view's touch targets are at least 48 px, and its primary time buttons are full width and 64 px tall. Use tabular numerals for all metrics, hours, litres, tonnes and money. Times use 24-hour format; dates are `YYYY-MM-DD` in tables and `lun. 30 nov. 2026` in prose (fr-CA).

## Layout
- Collapsible sidebar (11 modules), a top bar with global search (⌘K / Ctrl-K command palette), notifications, language switch (FR/EN), theme toggle and profile.
- Dense data tables built on TanStack Table, with server-side sort, filter and pagination; expandable rows; sticky headers.
- Side drawers for record detail, so the list keeps its context.
- Split-screen workspaces for SMS → job and document → verified record. The source is always visible on the left with highlighted spans.

## Driver PWA
One primary action at a time. The next valid time action is the large button; invalid actions are hidden rather than disabled, so there are no dead buttons. Elapsed work and break timers show in large numerals. An offline banner shows the counts of pending, synchronizing, failed and synchronized items. The GPS disclosure appears before the first Start job. "Location unavailable / permission denied / stale" states are shown explicitly.

## Accessibility (WCAG 2.2 AA)
- Visible focus rings (2 px `--primary`).
- Every interactive element is keyboard reachable, using Radix primitives for dialogs and menus.
- Minimum 24×24 px targets (2.5.8).
- Prefers-reduced-motion disables Framer Motion transitions.
- Form errors are linked with `aria-describedby`, in the user's language.
