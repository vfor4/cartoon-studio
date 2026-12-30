# Plan: Ask AI

**Status (30 Dec 2026):** written down, not approved yet, nothing is built. The owner wants to learn the project first.
To start later, say: "read docs/PLAN-ask-ai.md and start with step 1".

**First part is built (30 Dec 2026):** the same thing by copy and paste, without a server. See `src/studio/director.ts`:
its question and answer format are newer than the draft below. Use them for the server.

## Goal

Write one request, get a full video plan: scenes, lines and actions. Then add the voices and export.

The AI does not draw and does not make voices. It only uses characters, actions and backgrounds that exist.

## How it works for the user

1. Press **Ask AI** (the button is already there, switched off) and write a request, for example:
   "Tí loses his bread and finds the cat eating it. 30 seconds, funny."
2. Wait. Probably less than a minute (not measured yet).
3. See the result as a list: each scene, who speaks, what we see. It can be played.
4. Press **Use it** or **Throw away**. The project changes only after **Use it**, and **Undo** still works.
5. Ask for a change, for example "make scene 2 shorter". Lines that did not change keep their voice.

## How it works inside

```
Browser  -- request + list of characters and actions -->  Java server  -->  Claude
Browser  <-- simple list: scenes, lines, actions -------  Java server  <--
Browser: simple list -> project -> validateProject() -> show it
```

Why a server: the AI key must stay secret. Everything in a browser can be read by anybody who opens the page.

### 1. The browser sends

The request, and what exists. Example:

```json
{ "request": "Tí loses his bread...",
  "characters": [ { "id": "ti", "name": "Tí", "actions": ["stand", "walk", "sit", "sad"] } ],
  "props": [ { "id": "bread", "name": "Bread" } ],
  "backgrounds": [ { "id": "kitchen", "name": "Kitchen" } ],
  "story": null }
```

`actions` comes from the pictures of the character (`actionsOf()` in `src/engine/actions.ts`).
For a change request, `story` holds the scenes and lines of today.

### 2. The AI answers with a simple list (first draft of the format)

```json
{ "title": "Tí and the bread",
  "scenes": [ {
    "name": "Kitchen", "background": "kitchen",
    "lines": [ {
      "who": "ti", "text": "Bánh mì của tui đâu rồi?",
      "actions": [ { "target": "ti", "motion": "sad", "go": "to", "place": "left" } ]
    } ] } ],
  "missingPictures": [ "Mướp has no picture for: eat" ] }
```

The AI does **not** write the project file. It gives no positions in pixels and no times.
Code that already exists turns the list into a project (`src/studio/story.ts`):

| Job | Function |
|---|---|
| scenes and lines, and keeping old voices | `buildStory()` |
| what we see on a line | `addShot()`, `setMotion()`, `setGo()` |
| left, middle, right | `PLACES` |

### 3. Three checks

1. Claude must answer in the fixed format (structured outputs: the format comes from Java records).
2. The server checks that every character, action and background exists.
3. The browser runs `validateProject()`, the same check as for an opened file.

If an answer is not good, the user sees a clear message and the project stays as it is.

## The server

| | |
|---|---|
| Tools | Spring Boot 4, Java 21 (already on the owner's computer), Maven wrapper (Maven itself is not installed) |
| Claude library | `com.anthropic:anthropic-java` (check the newest version when we start) |
| Folder | `server/` in this project |
| Address | one: `POST /api/ask` |
| Key | on the server only, never in Git and never in the browser |
| Database | none |

While developing, Vite passes `/api` on to the server, so the browser needs no special setup.

Notes for the developer:
- Model `claude-opus-5-6`. Set `effort` explicitly (start with `medium`).
- Read the answer only when `stop_reason` is `end_turn`. Handle `refusal`, `max_tokens` and `schema_enforcement_failed`.
- The server must know a mode "fake answer", for tests and for work without cost.

## Cost and privacy

- Estimate, not measured: **$0.05 to $0.20 for each request** with Claude Opus 5.6 ($4 per million tokens in, $20 out; prices of Dec 2026).
  Claude Sonnet 5.6 costs half. Start with Opus and compare later. The screen shows the real cost of each request.
- Needed: a **Claude Console account with some credit**. This is separate from a claude.ai subscription.
- Claude gets the request, the story text and the names of characters and actions. It does not get pictures or voices.
  Claude Opus 5.6 requires that Anthropic keeps the data for 30 days.

## Build steps

| Step | What | Finished when |
|---|---|---|
| 1 | Server with a fake AI answer | the tests pass, and the owner has read the Java code. No cost |
| 2 | Ask AI screen | a fake plan can be played, used, thrown away and undone |
| 3 | Real Claude | about 10 different requests give good plans, and the real cost is known |
| 4 | Change requests | "make scene 2 shorter" keeps the voices of the other lines |

**Not in this plan:** AI voices, AI pictures, user accounts, putting it online.

## Before we start

- [ ] The owner approves this plan.
- [ ] The owner makes one short video with a real voice, and we fix what was difficult.
- [ ] For step 3 only: the Claude Console account.
