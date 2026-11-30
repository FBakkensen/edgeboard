# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Rendered by Chromium inside an Electron host on Windows. The page is a fixed 2560×720 canvas, not a responsive site.

## Users

One person: a Business Central / AL developer who works through GitHub Copilot app sessions all day. They run 50–200 sessions a day, most of them automation runs such as "PR watch …" and "Review deadline watch" on small models, about two interactive sessions running at once, a handful of persistent Projects that delegate to child sessions, and pull requests opened by those sessions. They are not a UI designer and want the dashboard to make its own decisions.

They look at Edgeboard in glances, from below their main screen, while working on that main screen. They touch it only to look closer or to jump to something.

## Product Purpose

Edgeboard is an always-on touch dashboard on a Corsair XENEON EDGE that answers, at a glance: does anything need me, what is working right now, how are my Projects doing, and which pull requests are open. A tap opens the thing in the GitHub Copilot app or on GitHub.

Success: the user can tell within a second whether they are needed, and can name what every element on the screen is without guessing. The first prototype round failed this test ("not really very clear what everything is on the screen and very messy").

## Positioning

A passive, glanceable control surface for one person's Copilot sessions, reading the Copilot app's own local state. It is not a reporting or analytics tool: usage statistics, token counts and history charts are not its job.

## Operating Context

- Display: XENEON EDGE, 2560×720 px at 100% scale, Windows `\\.\DISPLAY2`, mounted directly below a Dell U4025QW (5120×2160 at 150%).
- Always on, on every Windows virtual desktop, never taking keyboard focus from the main screen.
- Touch is the only input on the XENEON. Windows touch is turned off for this user (HKCU `TouchGate=0`, user-approved, keep it); touches reach Edgeboard only through Raw Input, which it reads in-process.
- Data comes from the Copilot app's local files under `%USERPROFILE%\.copilot`: `data.db` (opened read-only) and each session's `session-state\<id>\events.jsonl`.

## Capabilities and Constraints

- Statuses: working (`sessions.is_running`), needs you (an unanswered `ask_user` or `exit_plan_mode`, or an open `permission.requested`, in `events.jsonl`), failed (`session.error`, `interruption_reason` error/crash, failed automation run).
- Grouping: persistent Projects and their child sessions (`persistent_projects`, `persistent_project_assignments`, `chat_parent_links`).
- Acting: `github-app://notification/open?workspace_id=<id>` opens a workspace session in the app. Chats and Project coordinators have no deep link; Edgeboard says so instead of offering a button that does nothing. Edgeboard never answers questions or approves plans on the user's behalf.
- Pull requests open in the default browser.
- The app's schema is internal and may change; Edgeboard reads it read-only and fails soft.
- Future panels (Outlook calendar and mail, Teams, GitHub Actions) are planned; space is reserved but they are not built.
- The repository is public: no personal data, snapshots, logs, screenshots of real data or tokens are committed. Token and secret columns are never selected.

## Evidence on Hand

- Prototype B "Mission control" (outside this repo) — the look the user picked as having "the most potential", with the verdict that it is unclear and messy.
- Feasibility findings for window behaviour, touch, live status and deep links (outside this repo).
- Real data exists only on the user's machine. Demo data shipped in this repo is synthetic and labelled so.

## Product Principles

1. **Attention first.** Whatever needs the user is the loudest thing on the screen; when nothing does, the screen says so plainly.
2. **Every element says what it is.** Plain-English labels on every region and value; no jargon, no unlabelled numbers.
3. **Only what changes a decision.** If a number would not make the user do something, it does not earn space.
4. **Glance, then touch.** Readable from a distance without touching; a tap gives detail and a way into the app, never a surprise.
5. **Read-only and honest.** Never write to the app's data, never act for the user, never pretend an action exists.

## Accessibility & Inclusion

Read at a distance and from below: large type, high contrast, status never carried by color alone (always a word too). Touch targets at least 64 px.
