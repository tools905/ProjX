# Accessibility and responsive design

## Accessibility (WCAG 2.1 AA)
- **Contrast:** `--ink`, `--ink2` and `--ink3` on `--bg` and `--card` pass AA for body text in both themes; green `--g` on white and lime on `#0a0a0a` pass. Check every new token pair.
- **Never colour alone:** integrity lights and pills always include a word and a number.
- **Focus:** visible 2 px green (`--g`; lime in dark mode) focus ring with a 2 px offset on every interactive element. Keyboard order follows the visual order.
- **Keyboard:** the grading queue and evidence card work fully by keyboard (`J`/`K` to move, `A` to approve, `E` to edit a score, `Space` to play a clip). Modals trap focus and close with `Esc`.
- **Screen readers:** use landmarks (nav, main), label every icon button, announce live regions for upload progress, processing status and toasts. The viva transcript is an `aria-live="polite"` log. Mobile uses `accessibilityLabel` and `accessibilityRole`.
- **Viva:** captions are on by default with a CC toggle; questions can be repeated once; a text-only viva with extra time (default 50%) is available as an approved accommodation (F-VIVA-11, F-ACC-01); answers are scored on meaning, not accent, grammar or fluency (F-VIVA-10). There's no time-critical flashing. The text "You can ask the examiner to repeat a question" is shown.
- **Touch targets:** at least 44 × 44 on mobile.
- **Motion:** respect `prefers-reduced-motion` and the OS reduce-motion setting by turning off the pulse and replacing it with a static "Speaking" label.
- **Text scaling:** layouts survive 200% zoom on web and Dynamic Type or font scale up to 1.3 on mobile.
- **Language:** plain English and short sentences. Error messages say what happened and what to do.

## Responsive (web)

| Breakpoint | Layout (from the prototype) |
|---|---|
| > 1100 | Sidebar 232, content up to 1200 |
| ≤ 1100 | Appeal cards stack |
| ≤ 900 | 4-column KPI rows → 2; split layouts and 3-column grids → 1; queue rows drop number columns; coding viva stacks |
| ≤ 760 | Sidebar becomes a fixed 64 px bottom nav; breadcrumb hidden |
| ≤ 600 | 2-column grids and viva tiles → 1; page padding 14 px |

## Mobile app (Expo)
- Bottom tabs are 64 px plus the safe area. Detail screens use stack navigation. Edits use bottom sheets.
- Tables become list rows: name and mono ID, pills on the right, chevron.
- Uploads are resumable with background-safe progress. The camera and document picker are allowed for files.
- **Offline:** cached read-only data, with a banner "You're offline. Showing data from 10:42". Faculty approvals made offline are queued and labelled "Will sync". The viva needs a connection, and pre-check blocks it when the network is poor.
- Push notifications deep-link to the exact screen.
