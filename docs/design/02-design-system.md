# Design system

**Source of truth:** the client-approved prototype [`source/projx-prototype.html`](source/projx-prototype.html) (link and approval in [`source/artifact-link.md`](source/artifact-link.md)). Every value below is copied from its CSS. If this file and the prototype disagree, the prototype wins and this file must be fixed.

The system is **light-first**: a warm cream page, white cards with hairline borders, a dark green sidebar and one green action colour. Dark mode is a full token swap to the Deloitte Provenance palette (`#0a0a0a` with lime `#bada55`). Theme is chosen from the saved preference, then the host's `data-theme`, then `prefers-color-scheme`. The header has a sun/moon button that toggles it and saves the choice (`projx-theme`).

Implementation: tokens live in `packages/ui/tokens.ts` and are emitted as CSS custom properties for web (`:root` and `:root[data-px=dark]`) and as a theme object for React Native. Token names below are the prototype's variable names.

## 1. Colour tokens

### Surfaces and lines
| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#f5f3ec` | `#0a0a0a` | Page background (cream / near-black) |
| `--card` | `#ffffff` | `#141414` | Cards, top bar, menus, modal cards |
| `--s2` | `#faf9f5` | `#1a1a1a` | Subtle fill: table header, hover, accordion body, hint boxes |
| `--s3` | `#efece3` | `#2a2a2a` | Track fill: progress bars, step bars, avatars |
| `--line` | `#e4e1d6` | `#2e2e2e` | Hairline borders and row dividers |
| `--line2` | `#cfcbbe` | `#3a3a3a` | Stronger borders: buttons, inputs, chips |
| `--field` | `#fbfaf6` | `#1c1c1c` | Input, select and search box background |

### Ink
| Token | Light | Dark | Use |
|---|---|---|---|
| `--ink` | `#16251c` | `#ffffff` | Primary text |
| `--ink2` | `#47554c` | `#b3b3b3` | Secondary text, labels |
| `--ink3` | `#69736c` | `#949494` | Tertiary text, captions, placeholders |

### Action (green) and status
| Token | Light | Dark | Use |
|---|---|---|---|
| `--g` | `#2f6b3e` | `#bada55` | Green text/icons, focus ring, progress fill, "clear" light |
| `--gBtn` | `#23432f` | `#bada55` | Primary button fill, selected step, toggle on |
| `--onG` | `#ffffff` | `#0a0a0a` | Text on `--gBtn` |
| `--gTint` / `--gEdge` | `#eef3ec` / `#d3e2cf` | `#bada551f` / `#bada5559` | Green pill, banner, selected card |
| `--b` / `--bTint` | `#2d5f86` / `#eaf0f5` | `#8db6e0` / `#8db6e021` | Info only (quiet blue): "Checking", "Approved", accommodation notes |
| `--a` / `--aTint` / `--aEdge` | `#9a5b0b` / `#fbf3e4` / `#ecd9b4` | `#e3b341` / `#e3b34121` / `#e3b34159` | Amber: "Worth a look", warnings, late |
| `--r` / `--rTint` / `--rEdge` | `#a8322a` / `#f7eae8` / `#eed3cf` | `#ef6f5e` / `#ef6f5e21` / `#ef6f5e59` | Red: flagged, destructive, recording |

### Sidebar
| Token | Light | Dark |
|---|---|---|
| `--side` | `#132a1d` (dark green) | `#141414` |
| `--sideInk` | `#e9efe6` | `#ffffff` |
| `--sideMute` | `#9db3a2` | `#b3b3b3` |
| `--sideOn` (hover / active item) | `#2a5038` | `#1a1a1a` |
| `--sideLine` | `#1c3828` | `#2e2e2e` |
| `--logo` (logo, active icon) | `#3d8a4e` | `#bada55` |

### Viva room
| Token | Light | Dark | Use |
|---|---|---|---|
| `--meet` | `#efece3` | `#0a0a0a` | Viva page background |
| `--tile` | `#e4e1d6` | `#1a1a1a` | Video tiles |
| `--ctrl` | `#ffffff` | `#2a2a2a` | Round call controls |
| Fixed | `#ea4335` / `#d93025` | same | Mic/camera off, leave call |
| Fixed | `#000c` | same | Caption bar background (white text) |

### Elevation
| Token | Light | Dark |
|---|---|---|
| `--sh` | `0 1px 2px rgba(22,37,28,.05)` | none |
| `--glow` (primary button) | none | `0 0 24px #bada5547` |
| Menus / popovers | `0 12–14px 32–36px #0006–#0007` | same |
| Drawer | `-20px 0 60px -20px #0006` | same |
| Modal veil | `#0009`, drawer veil `#0008` | same |

## 2. Typography

- **Schibsted Grotesk** (400, 600) for all UI text. Body is `14px/1.55`.
- **IBM Plex Mono** (400, 600) at `.92em` (`.mono`) for numbers, roll numbers, codes (PO1, CO3), hashes, timers, dates in tables and the code editor.
- Load both from Google Fonts with `display=swap`. On mobile use `expo-font` with the same families.

| Role | Size / weight |
|---|---|
| H1 page title | `clamp(24px, 3vw, 30px)`, 600, line-height 1.15, letter-spacing −0.02em, `text-wrap: balance` |
| Sign-in hero | `clamp(32px, 4vw, 46px)`, 600 |
| H2 card title | 17px, 600 |
| KPI value | 30px, 600 (`.kv`); stat value 28px |
| Body | 14px; long-form feedback 15px/1.6 |
| Label (`.lbl`) | 13px, 600, `--ink2` |
| Eyebrow (`.eye`) | 12px, 600, `--ink3`, +0.02em |
| Table header | 12–13px, 600, `--ink3`; accordion header 11.5px uppercase +0.06em |
| Pill | 12px, 600 |
| Viva question | 18px/1.45 |

## 3. Layout, spacing, radius

- **Shell:** fixed left sidebar 232px (logo, organisation card, nav, signed-in user at the bottom) + main column. Sticky top bar 60px (`.bar60`) with breadcrumb, role select, theme toggle, appeals icon (students), bell, avatar menu.
- **Content:** `.wrap` max 1200px, padding `32px 32px 72px`, vertical gap 20px. Grids `.g4 .g3 .g2` with 16px gap; `.split` is 2fr / 1fr.
- **Card padding:** 22px 24px (`.card`); list cards use `.cardhead` (18px 24px) and `.lrow` (10px 24px).
- **Radius:** 6px (nav item, small action button, menu item), 8px (button, input, chip box), 10px (card, menu, modal card, toast), 12px (banner, drop zone, lane), 14px (video tile), 999px (pill, chip, toggle).
- **Control heights:** button 40px (`.btn`), large 48px (`.btn.lg`), small action 32px (`.abtn`), input 40px (44px for `.in` form fields), icon button 40px (`.ib`), call control 48px round.

## 4. Responsive behaviour

| Width | Behaviour |
|---|---|
| > 1100px | Full layout |
| ≤ 1100px | Appeal cards stack to one column |
| ≤ 900px | `.g4` → 2 columns; `.split` and `.g3` → 1 column; queue rows drop the number columns; code viva stacks editor under the question; fact grid → 3 columns |
| **≤ 760px** | **Sidebar becomes a fixed bottom nav bar**, 64px tall, across the full width: logo, organisation card and user block are hidden; nav items sit in a row (`space-around`), icon above an 11px label. Main column loses its left margin and gains 64px bottom padding. Breadcrumb and the "Role" label text are hidden; search boxes go full width |
| ≤ 700px | Accordion number columns hidden |
| ≤ 600px | `.g2` and video tiles → 1 column; page padding `20px 14px 48px` |

The native app (Expo) follows the same pattern: bottom tabs, 64px + safe area.

## 5. Components

Names are the prototype's CSS classes. Each becomes a component in `packages/ui` (web) with a React Native twin where the screen exists on mobile.

### Actions
- **Button `.btn`**: 40px, 8px radius, `--line2` border, card fill, 600 weight. Variants: `.p` primary (`--gBtn` fill, `--onG` text, glow in dark), `.d` destructive outline (red text, `--rEdge`), `.dfill` destructive filled (confirm dialogs), `.gline` green outline (e.g. "Raise an appeal"), `.lg` 48px, `[disabled]` 45% opacity.
- **Split button `.split2`**: primary action + caret that opens a menu (appeal decisions).
- **Action button `.abtn`**: 32px row action with icon (Edit, Duplicate, Remove). `.del` red, `.icon` square 32px.
- **Icon button `.ib`**: 40px square, `--s2` fill. Can carry `.dot` (unread, green) or `.cnt` (count badge, amber).
- **Kebab menu**: `.abtn.icon` with three dots → `.menu`.

### Status and data display
- **Pill `.pill`**: 12px, 600, full radius, 1px border. Tones: `.g` green, `.a` amber, `.r` red, `.b` blue (no border), `.n` neutral. Always contains a word, never colour alone.
- **Chip `.chip`** (filter/toggle, `.on` = ink fill) and **chip2 `.chip2`** (static tag: batch, CO, evidence link).
- **Card `.card`**: white, hairline border, 10px radius, `--sh`. Variants: `.phero` (green-tinted profile hero), `.hcard` (appeal/grievance card with tracker), `.kc` (clickable choice card, used for role pick, help options, wizard choices), `.radioc` (radio card with `.rdot`), `.bcard`/`.rcard` (selectable result card, `.on` = green border + tint).
- **KPI `.kpi`**: icon in a 44px circle (`.kic` tone g/r/a/b) + label (`.kl`), value (`.kv`, may take tone `t-r/t-a/t-g`), sub-line (`.ks`). Pages open with a row of four.
- **Stat `.stat`**: simpler label / big number / caption (student overview, admin dashboard).
- **Progress `.bar`**: 8px track `--s3`, fill `--g` (amber when below target). `.pbar` = bar + mono percentage. `.segbar` = segmented red/amber/green bar in the grading queue.
- **Steps `.steps`**: five 6px segments for Brief → Submit → Checks → Viva → Graded (`.d` done green, `.c` current amber, `.w` waiting blue).
- **Wizard steps `.wsteps`**: four 4px bars with labels (import wizard, assessment builder uses three).
- **Tracker `.trk`**: 3-node stepper Submitted → Under review → Decision for appeals and grievances.
- **Trail `.trail` / `.trail2` / `.rtrail`**: vertical timeline with dots or rings (activity, receipt processing, deadlines, results proof trail).
- **Ring**: SVG donut with a value in the centre (grades, similarity, authorship, viva score).
- **Facts `.facts`**: 6-column key/value grid (student profile, receipt).
- **Light `.lt`**: integrity light chip: coloured dot + label + mono value ("Similarity 38%").
- **Fair note `.fairnote`**: green tinted note with check icon (fairness statements); `.b` blue variant for accommodations and language notes.
- **Banner `.banner`**: 12px radius, green tint (next step), `.warn` amber, or blue/neutral inline style for notices.
- **Hint `.hint` / `.hint2`**: icon + short explanation boxes (appeal vs grievance; auto-nudge rules).
- **Toast `.toast`**: bottom-centre, ink fill with bg-coloured text, 2.6s, `role="status"`.

### Tables and lists
- **Table `.tbl`** with `.t2` modifier (grey header, 14px 20px cells, row hover). Rows can carry a 3px left colour bar: `lb-g/a/b/r/n` (assessment status) or `lt-flag/look/clear/done/pub` (queue lane, with a 5–7% tinted background for flag/look/clear).
- **Queue row**: avatar + name link + mono roll/team/part, status pill with reason underneath, three integrity lights, viva score, share of work, AI grade (17px mono, coloured by threshold), action (Review / Undo / Published). Checkbox column for bulk select; sticky **bulk bar `.bulk`** appears when rows are selected.
- **List row `.lrow` / `.row`**: avatar or number + text + trailing pill/actions, hairline separated.
- **Accordion `.acc`**: expandable list rows with chevron, number columns and a grey body (rubric templates, reports).
- **Tabs**: `.tabs2` (underline tabs with counts, used in list pages), `.stabs` (Settings section tabs), `.seg` (segmented control: viva answer mode, viva side panel tabs).
- **Toolbar `.tools`**: search box `.sbox` (min 260px), filter button `.fbtn` with count, sort select `.sortsel`. Filter row `.frow` expands below.
- **Pager `.pager`**: "Showing 1–4 of 9" + numbered buttons `.pgb`.
- **Matrix cell `.mcell`**: 40×36 button in the CO-PO matrix. Empty = none, `.m1` gTint (weak), `.m2` gEdge (medium), `.m3` gBtn with onG text (strong). Click cycles 0→1→2→3→0. Legend `.mlegend`.

### Forms
- **Input / select / textarea**: 40px, 8px radius, `--field` fill, `--line2` border; hover `--ink3`; focus green border + 3px `--gTint` ring. Select has a custom chevron. `.in` is the 44px form-field size.
- **Labelled dropdown `.bdd`**: small grey label above a select (Batch, Status, Course). `.inline` puts label beside it (header role select).
- **Toggle `.tog`**: 40×22 switch with 16px knob, `--gBtn` when on, text "On/Off" beside it (auto-nudge, accommodations).
- **Checkbox**: 18px, `accent-color: --gBtn` (consent, declarations, column visibility).
- **Drop zone `.drop`**: dashed 2px border, 12px radius, `--s2` fill, green border on hover.
- **Code editor**: gutter with line numbers + monospace textarea (13px/1.6, tab = 2 spaces), toolbar (`.edbar`: language select, file name, Fill sample / Reset), console (`.console`) with Pass/Fail pills per test, footer (`.edfoot`: time left, Run tests, Submit code).

### Overlays
- **Modal `.modal`**: veil `#0009`, centred card max 520px (some 620–640px). Used for forms (`formHtml`), confirmations (red filled confirm button), viva help/leave, clip player, test viva, CO report. `Esc` closes.
- **Drawer `.hbx`**: right-side panel `min(760px, 100%)` on `--bg`, slide-in 0.2s, header with title, info button and close. Used for the student **Appeals and grievances** panel.
- **Menu `.menu`**: fixed-position popover (min 220px, `.wide` 320px) for kebab actions, notifications (bell) and account menu. Repositioned to stay on screen.
- **Info popover `.pop`**: "i" button next to every page title opens "About this page" + "What you can do here" (and "How it works" steps on Outcomes).

### Viva room
- `.meet` page, `.vhead` header (title, Recording pill, Face in frame pill, Text only / language pills, question step pills `.vsteps` with mic/code icons, timer `mm:ss / 08:00`).
- `.tiles` two video tiles (examiner, student); speaking tile gets a 3px inset green ring (`.spk`); name tag bottom-left; audio meter `.meter` (5 animated bars).
- `.turn` question card (`.you` = green edge when it is the student's turn).
- `.vpanel` side panel with segmented tabs "Your work" (document with the relevant passage highlighted, `.doc .hl`) and "Transcript" (`.tlog`, `aria-live`).
- `.vctl` control bar: mic, camera, CC, Repeat (with count left), red Leave; right side Transcript toggle and Help (?).
- Identity frame `.frame` (dashed oval → pulsing green while matching → solid green when matched).

## 6. Integrity lights (red / amber / green)

Colour is decided per signal, then the case takes the worst one (BR-26). Default thresholds from the prototype's Policies page (BR-13):

| Signal | Green | Amber | Red |
|---|---|---|---|
| Similarity | ≤ 20% | 21–30% | > 30% |
| Authorship (likely the student's own writing) | ≥ 80% | 65–79% | < 65% |
| Viva score (out of 10) | ≥ 7.5 | 6.0–7.4 | < 6.0 |
| Citations | all found | ≥ 1 not found (flag at 2+, policy) | — (citations alone never make a case red) |

Queue lanes and labels:

| Lane | Light | Pill | Row |
|---|---|---|---|
| Flagged | red | "Needs review" | red bar + 7% red tint; Approve locked until a flagged clip is watched |
| Worth a look | amber | "Verify" | amber bar + tint |
| Clear | green | "Ready to approve" | green bar; can be bulk approved |
| Approved | blue | "Approved" | blue bar; Undo available |
| Published | green | "Published" | — |

Student-side status pills use the same tones: amber = your move (Take your viva, Upload your work), blue = waiting on faculty, green = graded or done, neutral = not open.

Rule: lights always show a word and a number. Students never see lights or integrity numbers unless policy allows (default off, BR-02).

## 7. Iconography and imagery
- Line icons, 24px viewBox, stroke 1.75–2, round caps (nav 18px, inline 14–16px, KPI 20px). The set is inline SVG in the prototype (`NI`, `P2`, `ICN`); build uses Lucide equivalents.
- Logo: green dot + rising curve, `--logo` colour, "ProjX" wordmark; sign-in shows an "Assessment Studio" neutral pill.
- Page titles carry a 52px rounded icon tile (`.pic`, gTint with green icon) matching the nav icon.
- Viva tiles use flat illustrated people (examiner with glasses, student) as placeholders for live video.

## 8. Motion
- Drawer slides in 0.2s; toasts fade 0.2s; toggles and inputs 0.12–0.15s.
- Audio meter bars and the face-match frame pulse; both stop under `prefers-reduced-motion`, which also removes all transitions.

## 9. Voice
Formal, calm university software in plain English, no hype (prototype header comment). Buttons are verbs ("Start viva", "Approve 8.6", "Keep grade and reply"). Explanations say who sees what ("Only faculty can see this. The student never does.").
