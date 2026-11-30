# The Board shares only Attention; everything else lives in per-Provider Slices

Every Provider publishes a whole replacement of its part of the Board. The only shapes all Providers share are Attention items (gathered by Needs you), Actions and Provider status. Copilot's Sessions, Projects, pull requests and automations live in a typed Copilot Slice that only Copilot's Widgets read. We chose this over a fully generic model (Group, Link, Upcoming, Activity) because each of those had exactly one Provider behind it, a hypothetical seam. A shape moves into the shared core when a second Provider's Widget needs the same meaning.

## Considered options

- One generic "card" type for everything: loses Copilot's real structure (Project members, automation counts) and makes every Widget filter by kind.
- Generic Group, Link, Upcoming and Activity now: guesses Outlook and Teams semantics before either exists.

## Consequences

- Adding a Provider means one module, its Slice type added to the Board's Slice map, and a line in the Provider registry. Adding a Widget means one module and a line in the Widget registry, which is also the layout order.
- Actions are a closed union owned by the host and validated at runtime when they arrive over IPC. Providers supply Action values, never handlers.
