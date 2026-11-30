# Edgeboard

An always-on touch dashboard that shows, at a glance from below the main screen, what needs you and what is working across the tools you use.

## Language

### The board

**Board**:
The whole picture shown on the screen at one moment: everything every Provider currently reports, plus how fresh each report is.
_Avoid_: snapshot, dashboard state

**Provider**:
One source of information on the Board, such as the GitHub Copilot app, Outlook, Teams or GitHub Actions.
_Avoid_: source, connector, integration, plugin

**Provider status**:
Whether a Provider's latest report is live, stale or failed, and when it last reported.
_Avoid_: health, freshness (as a noun for the whole thing)

**Slice**:
The part of the Board that only one Provider fills and only that Provider's Widgets read, such as Copilot's Projects and pull requests.
_Avoid_: extras, payload

**Widget**:
One labelled column on the Board, showing one kind of thing.
_Avoid_: panel, card, tile, component

**Detail sheet**:
The panel that slides in when a row is tapped, showing everything about that one thing and at most one way to open it.
_Avoid_: modal, popup, drawer

**Action**:
A permitted way to leave the Board for another app, such as opening a session in the Copilot app or a pull request on GitHub.
_Avoid_: command, link (for the permitted kind)

### Needs you

**Attention item**:
Something a Provider reports as waiting on you or broken: a question, a plan to review, a permission request or a failure.
_Avoid_: alert, notification, need

**Needs you**:
The one Widget that gathers Attention items from every Provider.
_Avoid_: inbox, alerts

### GitHub Copilot app

**Session**:
One conversation in the GitHub Copilot app, with its own events log.
_Avoid_: chat (unless it is a chat session), task

**Project**:
A persistent Copilot Project that coordinates child Sessions.
_Avoid_: workspace, repository

**Quiet Project**:
A Project with nothing working, waiting or failed and no activity for seven days.

**Automation run**:
One scheduled, unattended run of a Copilot automation, such as a PR watch.
_Avoid_: workflow, job

**Finished Session**:
A Session that went idle in the last hour; it may resume later.
_Avoid_: completed, done
