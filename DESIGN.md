---
name: Edgeboard
description: A night-ops status board for one person's Copilot sessions, read in one glance from below the main screen.
colors:
  ground: "#070b14"
  ground-2: "#0a101d"
  surface: "#0d1526"
  surface-2: "#121c31"
  rule: "#18243a"
  rule-2: "#24344f"
  text: "#e8eef8"
  text-2: "#b6c3d8"
  muted: "#8796b0"
  cyan: "#5ad8f0"
  cyan-text: "#a9e9f6"
  cyan-bg: "#0b1d29"
  amber: "#ffb547"
  amber-text: "#ffd497"
  amber-bg: "#251b07"
  amber-line: "#8a6419"
  red: "#ff7085"
  red-text: "#ffb3be"
  red-bg: "#2a1019"
  red-line: "#8f3150"
  green: "#74dda8"
  ink-on-cyan: "#04121a"
typography:
  display:
    fontFamily: "Bahnschrift, 'DIN Alternate', 'Segoe UI', sans-serif"
    fontSize: "66px"
    fontWeight: 300
    lineHeight: 1
    letterSpacing: "0.01em"
  count:
    fontFamily: "Bahnschrift, 'DIN Alternate', 'Segoe UI', sans-serif"
    fontSize: "58px"
    fontWeight: 300
    lineHeight: 0.72
  headline:
    fontFamily: "'Segoe UI Variable Display', 'Segoe UI', system-ui, sans-serif"
    fontSize: "34px"
    fontWeight: 600
    lineHeight: 1.2
  title:
    fontFamily: "'Segoe UI Variable Display', 'Segoe UI', system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: 1.25
  heading:
    fontFamily: "Bahnschrift, 'DIN Alternate', 'Segoe UI', sans-serif"
    fontSize: "21px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "0.14em"
  figure-large:
    fontFamily: "Bahnschrift, 'DIN Alternate', 'Segoe UI', sans-serif"
    fontSize: "30px"
    fontWeight: 400
    lineHeight: 1
    fontFeature: "'tnum'"
  figure:
    fontFamily: "Bahnschrift, 'DIN Alternate', 'Segoe UI', sans-serif"
    fontSize: "24px"
    fontWeight: 400
    lineHeight: 1
    fontFeature: "'tnum'"
  prose:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 400
    lineHeight: 1.45
  value:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 400
    lineHeight: 1.35
  body:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif"
    fontSize: "19px"
    fontWeight: 400
    lineHeight: 1.35
    fontFeature: "'tnum'"
  caption:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 400
    lineHeight: 1.35
  label:
    fontFamily: "Bahnschrift, 'DIN Alternate', 'Segoe UI', sans-serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "0.12em"
  label-small:
    fontFamily: "Bahnschrift, 'DIN Alternate', 'Segoe UI', sans-serif"
    fontSize: "16px"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "0.12em"
rounded:
  none: "0px"
  sm: "8px"
  md: "10px"
  full: "999px"
spacing:
  hair: "4px"
  tight: "8px"
  snug: "12px"
  gap: "14px"
  row: "16px"
  block: "18px"
  inset: "22px"
  gutter: "32px"
components:
  button-primary:
    backgroundColor: "{colors.cyan}"
    textColor: "{colors.ink-on-cyan}"
    rounded: "{rounded.md}"
    padding: "0 22px"
    height: "72px"
  button-primary-active:
    backgroundColor: "#8fe6f6"
    textColor: "{colors.ink-on-cyan}"
  button-secondary:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    padding: "0 22px"
    height: "72px"
  button-secondary-active:
    backgroundColor: "{colors.rule-2}"
  button-icon:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.text-2}"
    rounded: "{rounded.full}"
    size: "72px"
  need-card:
    backgroundColor: "{colors.amber-bg}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    padding: "18px 22px 20px"
  need-card-active:
    backgroundColor: "#33250a"
  need-card-failed:
    backgroundColor: "{colors.red-bg}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    padding: "18px 22px 20px"
  need-card-failed-active:
    backgroundColor: "#361420"
  row:
    textColor: "{colors.text}"
    typography: "{typography.title}"
    rounded: "{rounded.none}"
    padding: "16px 0"
  row-active:
    backgroundColor: "{colors.surface-2}"
  row-work-time:
    textColor: "{colors.cyan}"
    typography: "{typography.figure-large}"
  row-pr-stale:
    textColor: "{colors.text-2}"
  more-row:
    textColor: "{colors.text-2}"
    typography: "{typography.body}"
    rounded: "{rounded.none}"
    height: "48px"
  more-row-failed:
    textColor: "{colors.red-text}"
  choice:
    textColor: "{colors.text-2}"
    rounded: "{rounded.sm}"
    padding: "12px 16px"
  detail-sheet:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    padding: "28px 36px 28px 44px"
    width: "1240px"
  rail:
    backgroundColor: "{colors.ground-2}"
    textColor: "{colors.text-2}"
    padding: "22px 26px"
    width: "232px"
---

# Design System: Edgeboard

## Overview

**Creative North Star: "The Night Watch Board"**

Edgeboard is a quiet night-ops board that asks one loud question, "does anything need me?", and gives three calm answers beside it. The ground is a near-black navy, the regions are divided by hairline rules instead of boxes, and almost everything on it is neutral. Color is a vocabulary of exactly three signal words: cyan means working, amber means needs you, red means failed. When nothing needs the reader, the board says so in plain words with a quiet green check rather than going dark.

The board is a fixed 2560×720 canvas read from below the main screen and touched only to look closer. That sets the density: large type with a 16 px floor, tabular numerals, one ornament (a small rotated diamond before each column heading), and no chrome that does not name what it is. Labels and numbers speak in Bahnschrift, tracked and uppercase for labels; names and prose speak in Segoe UI Variable. Detail never crowds the board; it slides in as a right-hand sheet with one big action.

The world explicitly rejects the mission-control cockpit: no KPI strip, no gauges, no timeline, no unlabelled numbers.

**Key Characteristics:**
- Near-black navy ground, flat, divided by 1 px hairlines.
- Three signal colors with fixed meanings, each always paired with a word.
- Boxes only for things that need the reader; everything else is a hairline-separated row.
- Two type voices: Bahnschrift for labels and numbers, Segoe UI Variable for names and prose.
- One ornament, the diamond, and one quiet signal for "elsewhere", the dashed line.
- Touch-only: pressed states, never hover; targets 64–72 px.

## Colors

A dark, desaturated navy neutral family carrying three saturated signal hues that each mean one thing.

### Primary
- **Working Cyan** (`cyan`): the color of things running now. Live pulse dots, the 30px running time on Working rows, automation run times and countdowns, the outlined diamond on column headings, the "working" status dot, and the one filled primary action in the detail sheet.
- **Working Cyan Text** (`cyan-text`): the readable, paler partner of cyan for words: column headings, the "Now …" activity line under a running session, the "working" status word, the latest step in a sheet's activity list.
- **Working Cyan Ground** (`cyan-bg`): the dim cyan fill of the inline "No longer needs you" notice at the top of a sheet whose item has resolved.

### Secondary
- **Needs-You Amber** (`amber`): reserved for whatever is waiting on the reader. The Needs-you heading, its filled diamond and its count turn amber only when at least one item waits; card tags ("Question", "Plan to review") and the "needs you" status dot.
- **Needs-You Amber Text** (`amber-text`): amber for words and waiting times on amber cards and status words.
- **Amber Card Ground** (`amber-bg`) and **Amber Card Edge** (`amber-line`): the warm, dim fill and full 1 px outline of a Needs-you card. The edge tone also outlines the rail's "Demo data" chip, the one non-status use of amber: it warns that what is on screen is not real. Pressing a card deepens its fill one step (see Components).

### Tertiary
- **Failed Red** (`red`): failures only. The "Failed" card tag, the failed status dot, a broken data-source dot.
- **Failed Red Text** (`red-text`): red for words: the "failed" status word, failure counts in subheads and in an overflow row that hides a failure, a broken or stale health line.
- **Failed Card Ground** (`red-bg`) and **Failed Card Edge** (`red-line`): fill and 1 px outline of a failed item in the Needs-you column.
- **All-Clear Green** (`green`): not a session status. It marks the board's own state only: the check mark in the calm "Nothing needs you" message and the health dot in the rail while live data is fresh. Starting up and demo mode show a muted grey dot instead; broken or stale data shows red.

### Neutral
- **Night Ground** (`ground`): the board's base.
- **Rail Ground** (`ground-2`): one step up, for the right-hand rail with the clock.
- **Sheet Surface** (`surface`): the detail sheet's panel.
- **Raised Surface** (`surface-2`): buttons and the pressed state of rows.
- **Hairline** (`rule`): column dividers and row separators.
- **Strong Hairline** (`rule-2`): outlines of buttons, choices and hints; the dashed rule above an overflow row; idle status dots; the pressed state of buttons.
- **Ink** (`text`): names, titles, prose, fact values in the sheet.
- **Soft Ink** (`text-2`): secondary values, figures, emphasized meta, fact keys, overflow rows, the names of quiet Projects and stale pull requests.
- **Muted Ink** (`muted`): descriptions, meta lines, idle counts, small labels.
- **Ink on Cyan** (`ink-on-cyan`): text on the filled cyan primary button.

### Named Rules
**The Three Signals Rule.** Cyan is working, amber is needs you, red is failed. No other meaning may borrow these hues, no fourth status hue may be added, and every signal color appears next to a word that says the same thing.

**The Earned Amber Rule.** Amber is loud because it is rare. The Needs-you heading and count stay neutral-cyan and muted until something is actually waiting; nothing else on the board turns amber to attract attention.

**The Quiet Green Rule.** Green belongs to the board, not to sessions: "all clear" and "live data is fresh". It never marks a session, a Project or a pull request, and it never shows while the board is starting or showing demo data.

## Typography

**Display Font:** Bahnschrift (with DIN Alternate, Segoe UI)
**Body Font:** Segoe UI Variable Text (with Segoe UI, system-ui)
**Name Font:** Segoe UI Variable Display (with Segoe UI, system-ui)

**Character:** Bahnschrift is the instrument voice, condensed and engineered, used for headings, labels, counts and every number; Segoe UI Variable is the human voice for the names of things and anything you read as a sentence.

### Hierarchy
- **Display** (300, 66px, 1): the rail clock only.
- **Count** (300, 58px, 0.72): the big count beside each column heading; weight rises to 400 when the count turns amber.
- **Headline** (600, 34px, 1.2): the detail sheet's title, clamped to two lines.
- **Title** (600, 24px, 1.25): the name of a session, Project or automation in a row; 26px on Needs-you cards, 22px for pull request titles and child rows. Single line with ellipsis, except pull request titles (two lines). Quiet Projects and pull requests not updated for more than 3 days drop to weight 500 in soft ink.
- **Heading** (600, 21px, 1, 0.14em, uppercase): column headings, preceded by the diamond marker.
- **Figure Large** (400, 30px, 1): the running time on a Working row, in cyan, under its "Running" caption.
- **Figure** (400, 24px, 1): automation run times and countdowns; 22px for pull request numbers.
- **Prose** (400, 22px, 1.45, max 70ch): the full question or plan in the detail sheet.
- **Value** (400, 20px, 1.35): values that are read rather than scanned in the sheet and the Working column: the breadcrumb, answer choices, fact values, finished-run rows, and the waiting time on a card tag.
- **Body** (400, 19px, 1.35): the default for meta lines, activity lines, list values, overflow rows and column footnotes.
- **Caption** (400, 18px): column descriptions, hints, notes, the health line.
- **Label** (600, 17px, 0.12em, uppercase): card tags (18px), subheads and sheet leads (0.14em on subheads), fact keys (500, 18px, 0.1em, soft ink). A unit or value that sits inside a label row drops back to sentence case with near-normal tracking (0.02em).
- **Label Small** (500, 16px, 0.12em, uppercase): the "Running" caption above a working time, the "Demo data" chip and the "Coming later" title (600).

### Named Rules
**The Two Voices Rule.** Numbers, labels and headings are Bahnschrift; names and sentences are Segoe UI Variable. Never set a name in Bahnschrift or a count in Segoe.

**The 16px Floor Rule.** No text on the board or sheet is smaller than 16px; the board is read from below and at a distance.

**The Tabular Rule.** All numerals are tabular, so durations and counts do not jitter as they tick.

## Layout

A fixed 2560×720 canvas, never responsive and never scrolled as a page. Five columns run full height: Needs you (600px), Working now (640px), Projects (flexible), Pull requests (flexible) and a 232px rail. Columns carry 26px top, 32px side and 22px bottom padding and are separated by a 1px hairline on their left edge; the rail sits on the one-step-lighter rail ground.

Every column opens the same way: an uppercase heading with its diamond, a large count aligned to the right, and a one-line plain-English description beneath, followed by 16px before the list. Lists scroll inside their column without a visible scrollbar and show whole items only: the list is cut at the last item that fits, never through one. When items are hidden, a 48px overflow row sits under the list behind a dashed strong hairline and says in words how many are below and how to reach them ("↓ 2 more below, swipe up"; "↑ End of list, swipe down" once scrolled to the end). If a hidden item failed, the row names it and turns red.

Working rows are a two-part grid: name, activity and meta on the left, and a right-aligned time stack (a 16px "Running" caption over the 30px cyan running time) 22px to the right.

The rail stacks the clock, day and date, the data-freshness line and, pinned to its bottom, a hatched reserved bay for future panels.

Detail opens as a 1240px sheet from the right edge over a dimmed board. The sheet is a two-column grid (content and a 340px side column, 40px apart); the side column holds a key/value fact list at the top and the actions pinned to its bottom.

Rhythm is driven by 14–18px gaps: 14px between inline items and stacked cards, 16px row padding, 18px before secondary blocks.

### Named Rules
**The Label Every Region Rule.** Every region on the board has a heading, a count and a one-line description. A region that cannot say what it is does not ship.

**The Fixed Five Rule.** The five-column board is the page. New content finds a home in an existing column or in the rail's reserved bay; it does not add a sixth column or a header strip.

**The Whole Items Rule.** Nothing on the board is shown half-cut. A list ends on a whole item, and what does not fit is counted in words in the overflow row.

## Elevation & Depth

The board is flat. Depth comes from tonal steps of the navy ground (ground, rail ground, surface, raised surface) and from hairlines, not from shadows. Exactly two things lift: Needs-you cards, which sit on the board's one offset card shadow so the waiting items physically stand above the calm board, and the detail sheet, which casts a long shadow leftwards over a dark scrim (`rgba(3, 6, 12, 0.6)`).

### Shadow Vocabulary
- **Waiting lift** (`box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35)`): Needs-you cards only.
- **Sheet cast** (`box-shadow: -28px 0 60px rgba(0, 0, 0, 0.5)`): the detail sheet only.

### Named Rules
**The Only Waiting Things Lift Rule.** A shadow means "this needs you" or "this is on top". Rows, columns, buttons and the rail stay flat.

## Shapes

Hairlines first, boxes last. Rows have square corners and are separated by a 1px bottom hairline with no surrounding box. Where a container is needed, corners are gently rounded: 10px for cards, buttons, hints and the reserved bay; 8px for answer choices and inline notices; 6px for the small "Demo data" chip; fully round for status dots and the close button. Borders are always 1px and run the full perimeter of a container.

Two recurring marks belong to the world: the 10px diamond (a square rotated 45°, outlined in cyan, filled amber when the Needs-you column is hot) before every column heading, and the dashed 1px line, which always means "more exists, but not here": above an overflow row, and around the hatched reserved bay (a 135° stripe of navy) that holds space for panels that do not exist yet.

### Named Rules
**The Hairlines Not Boxes Rule.** Information sits on the ground, separated by 1px rules. A box is reserved for something that needs the reader (a Needs-you card) or a touchable control.

**The Dashed Means Elsewhere Rule.** A solid hairline separates things that are on screen; a dashed line marks content that is off screen or not built yet. Never use a dashed line as decoration.

## Components

### Buttons
Large, calm and touch-first: one obvious action, never a toolbar.
- **Shape:** gently rounded (10px), minimum height 72px, 22px side padding, Segoe UI Variable Display 600 21px.
- **Primary:** filled Working Cyan with Ink on Cyan text. One per sheet: the action that opens the item where it can be acted on.
- **Secondary:** raised surface with a strong hairline outline and ink text ("Close").
- **Icon:** a 72px circle on the raised surface with a strong hairline outline and a light 34px Bahnschrift glyph (the sheet's close ×).
- **Pressed:** buttons scale to 98% and step their fill one tone (primary to a paler cyan, secondary to the strong hairline tone) over 160ms. There is no hover state; the device is touch-only.
- **Done:** after a successful jump the primary button falls back to the secondary look with cyan text, so it no longer looks like an invitation.

### Status Words
- **Style:** a 10px round dot followed by the status word, in the matching text tone: cyan + "working", amber + "needs you", red + "failed", strong hairline + muted text for quiet/idle.
- **Rule:** the dot is never shown without the word.

### Rows
- **Style:** full-width touch target, no box, square corners, 16px vertical padding, 1px hairline below. A title line (name left, a light 34px Bahnschrift chevron or the pull request number alongside), then muted meta lines.
- **Running rows** add a live cyan dot with a slow 2.4s ping ring, a cyan activity line ("Now …") and the right-hand time stack described in Layout.
- **Quiet rows** (idle Projects, sessions outside Projects) drop the name to weight 500 in soft ink.
- **Stale pull requests** (no update for more than 3 days) drop the title to weight 500 in soft ink and dim the number below muted, so fresh work reads first.
- **Pressed:** the row fills with the raised surface for 160ms.
- **Compact rows** (finished runs, child sessions) keep a 64px minimum height with a hairline above.

### Overflow Row
A 48px, boxless line under a list that hides items, behind a dashed strong hairline, in 19px soft ink. It counts the hidden items in words with an arrow and the gesture to reach them, and turns red (naming the count) when a hidden item failed. It is information, not a button.

### Cards / Containers
- **Corner Style:** 10px.
- **Background:** Amber Card Ground with a full 1px Amber Card Edge; failed items use Failed Card Ground and Edge. Meta text on a card takes a desaturated tint of the card's hue rather than the neutral muted ink.
- **Shadow Strategy:** the Waiting lift (see Elevation & Depth).
- **Internal Padding:** 18px top, 22px sides, 20px bottom; 14px between cards.
- **Anatomy:** an uppercase amber (or red) tag with the waiting time at the right, a 26px title, a muted meta line, and up to two lines of the question or plan.
- **Arrival:** a newly arrived card flashes a brighter amber fill that fades out over 1.6s.
- **Pressed:** scale to 99% and deepen the fill one step (amber to `#33250a`, red to `#361420`).

### Calm State
When nothing needs the reader, the Needs-you column shows a 64px green check in a hairline ring, a 30px "Nothing needs you" in ink and one muted sentence. Empty is a message, never a blank column.

### Navigation
There is no navigation bar. Movement is two-level: the board, and a detail sheet opened by tapping a row or card. The sheet slides in from the right over a 240ms ease-out with the scrim fading in over 200ms; the close button and the "Close" button dismiss it.

### Detail Sheet
- **Header:** an uppercase tag in the item's signal color (muted when neutral), a two-line 34px title, a breadcrumb line, and the round close button at the top right.
- **Body:** an uppercase muted lead ("The question"), the prose in 22px, answer choices as outlined 8px boxes in 20px soft ink, and a muted note that the answer belongs in the Copilot app. When the item resolves while open, a cyan "No longer needs you" notice appears at the top.
- **Side:** a fact list with uppercase Bahnschrift keys (18px, soft ink) and 20px ink values; actions pinned to the bottom, primary above secondary.

### Reserved Bay
A 10px rounded box with a dashed hairline and a diagonal navy hatch at the foot of the rail, titled "Coming later" and listing future panels in muted text. It holds space honestly instead of showing placeholders that look live.

## Do's and Don'ts

### Do:
- **Do** pair every signal color with its word: cyan "working", amber "needs you", red "failed".
- **Do** keep amber off the board until something actually waits; then turn the Needs-you heading, diamond and count amber together.
- **Do** separate information with 1px hairlines on the navy ground; reserve boxes for Needs-you cards and touch controls.
- **Do** give every region a heading, a count and a one-line plain-English description.
- **Do** set numbers and labels in Bahnschrift with tabular numerals, and names and sentences in Segoe UI Variable.
- **Do** keep text at 16px or larger and touch targets at 64px or larger (72px for buttons).
- **Do** express interaction as a pressed state (`:active`) with a 160ms ease-out (`cubic-bezier(0.16, 1, 0.3, 1)`), and drop all animation under reduced motion.
- **Do** show only whole items in a list, and count what is hidden in words in an overflow row under a dashed hairline; never a scrollbar or a clipped item.

### Don't:
- **Don't** add a fourth status hue or use cyan, amber or red decoratively.
- **Don't** use green for any session, Project or pull request state, or while the board is starting or in demo mode; it is the board's own all-clear and live-freshness color.
- **Don't** mark a card or row with a colored side stripe (a colored `border-left` wider than 1px). The neutral 1px column hairlines are the world's dividers and stay; status is carried by a full 1px outline, a tag word and a dot with its word.
- **Don't** build a cockpit: no KPI strip, gauges, sparklines, timelines or unlabelled numbers.
- **Don't** add shadows to rows, columns, the rail or buttons; only Needs-you cards and the detail sheet lift.
- **Don't** add hover-only affordances; the board is touched, never pointed at.
- **Don't** offer a button for an action that does not exist; say so in a hint instead.
- **Don't** add a sixth column, a header bar or a toolbar to the fixed 2560×720 board.
