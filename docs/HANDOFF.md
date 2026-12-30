# Cartoon Studio: project handoff

Read this whole file before changing code. It sums up the chat in which the project was planned and built.

## 1. What the owner wants

- A **studio / engine for making 2D cartoon videos**. The owner can provide characters, voices and stories.
- Later: automate the work by prompting, so that a request ends in a video.
- The owner is new to animation and studios, and is a Java developer (4 years).
- The owner writes in simple English. **Answer in plain, simple English.**

> **Important:** we are building an **engine**, not one video. Files go in, a video comes out.
> A new story or character should mean new files, not new code. Don't spend time making a demo film.

## 2. History

1. The owner asked for a proposal, starting with a UI draft, and approved the screens: `docs/design/screens.png`.
2. The owner approved the technical proposal (section 4).
3. The owner sent drawings of the character. They were cut into body parts that turned at the joints (a paper doll).
4. The owner corrected the course: build the engine, not a video.
5. Phase 1, the Materials screen, the Story screen and the camera were built.
6. 30 Dec 2026: the owner did not like the body parts ("not as good as Google Flow"), the uploads and the motion editor.
   **All three were replaced** (section 3). Do not bring the body parts back.

## 3. Status (30 Dec 2026)

Built:
- Engine: project file, timing, actions, drawing, sound, MP4 export, validation.
- Studio screen: scenes, drag onto stage, actions, timeline, lines with voice files, music, subtitles, undo/redo, save/open, export.

**Characters are whole pictures** (30 Dec 2026):
- One picture = one action. The list of standard pictures and the prompts for the image tool are in `src/studio/guide.ts`.
- `cutout.ts` removes a plain background (it keeps white eyes on a white background), and refuses a photo or a picture with two characters.
- `CharacterEditor.tsx` has a box for each picture. Unknown file names are asked about, never guessed.
- The cat and bread are placeholder drawings. Tí uses 19 pictures made from the owner's drawings.

**The action editor** (30 Dec 2026):
- An action has three parts: what we see (`motion`), where it goes (`go`) and a small move (`effect`).
- The actions of one object are a queue. `buildTimeline()` moves an action that would start too early, so two never overlap,
  also when a voice gets shorter. `slotFor()` and `setQueue()` in `editing.ts` add and reorder.
- Pressing an action adds it and plays it at once. The end place is a see-through copy on the stage that can be dragged.
- The buttons stay in one place; the selected action is changed below them.

**Older work still opens:** `upgrade.ts` changes version 1 projects, `legacy.ts` changes uploaded dolls and one-picture characters.
The old record of an uploaded doll stays in the browser.

Step 1 (safety) is also built:
- A saved project that cannot be opened is kept in the browser, with buttons to download or delete it (`src/studio/rescue.ts`).
- Export lists missing voices or music first, and asks before it makes a video without them.
- Missing character pictures are named in a message; the rest of the studio still opens.
- Edits during playback change the sound and the length at once.

Step 2 (Materials screen) is also built: upload, rename and delete backgrounds, props, characters, voices and music.
- All materials live in IndexedDB (`cartoon-studio-materials`); `libraryOf()` makes the engine's library from them.
- **Nothing is built in** (the owner's wish): `starter.ts` copies the things in `public/library/` into a new browser once, as normal materials.
  A deleted one comes back only when an opened project uses it. There is no example project: a new browser starts with an empty one.
- A saved project file holds the materials it uses (`materials`) and its sounds (`files`). `importMaterials()` checks them on opening.
- `checkPictures()` in the engine lists everything wrong in a set of pictures.
- Backgrounds that are not 16:9 are cropped, never stretched.
- Not built: sound effects (the engine has only one music track).

Step 3 (Story screen) is also built (`src/studio/story.ts`, `StoryScreen.tsx`):
- The text is made from the project (`storyText`) and put back into it (`parseStory`, `buildStory`). There is no second copy of the story.
- Building keeps voices, motions and places of lines that are the same or only a little changed. Undo brings everything back.
- The shot list edits the project directly. Unknown names are asked about, never guessed.
- Checked in Chrome: a second video made from pasted text only, with an uploaded background and a test voice.

The AI director by copy and paste is built too (`src/studio/director.ts`, the owner calls it stage 1):
- `promptForAI()` writes the question: the story, the characters of this browser with their motions, props, backgrounds, the format.
- `readAnswer()` makes a project from the answer, or throws `AnswerError` with a message for the user; then nothing changes.
- The words of the story win over the words of the AI. Unknown things are left out and named in a note. The AI gives no positions and no times.
- Example and test data: `docs/stories/one-line.txt` and `one-line.answer.json` (written by hand, in the format of the AI).
- Not checked: an answer from a real AI chat.
- Next: stage 2 = AI voices, stage 3 = one button (docs/PLAN-ask-ai.md) with the same question and format.

Step 4 (camera) is also built:
- `src/engine/camera.ts`: zoom in (follows an object), full view, slow pan left/right, shake. Pure, like the actions.
- A camera move is an action with `target: "camera"`, and optional `focus` (object id) and `zoom` (1 to 4).
  So the timeline, the story and undo handle it like any other action. No object may be called "camera".
- The camera never shows anything outside the stage. If a scene's first move is a pan, the scene opens on the other side.

The owner decided on 30 Dec 2026: computer only for now, phones later.

Checked: 91 tests pass, the build works. In headless Chrome: a new character from green pictures, every action button, the timeline,
old projects and an old uploaded doll, save/open on an empty browser, and the export (1920×1080, H.264 + AAC, voice tested with a tone only).

Not checked: real green pictures from Google Flow (only pictures made to look like them), a real voice file, Safari and Firefox.

```bash
npm install
npm run dev      # open the printed address in Chrome or Edge (Node 22+)
npm test
npm run build    # type check + production build
```

## 4. Decisions (keep these)

- **Whole pictures**, one for each action. No body parts, no joints. (Changed on 30 Dec 2026; before that it was a cut-out puppet.)
- **No lip sync** in version 1. A speaking character opens and closes the mouth if it has a `talk` picture; without one it only moves a little.
- **The voice sets the timing.** A 3.5 s voice file makes a 3.5 s line.
- **One project JSON file** is the only source of truth. The screen edits it; later the AI writes it.
- **One pure draw path:** same file + same time = same picture. No timers, CSS animation or random numbers in the engine. Preview and export share it.
- **AI never draws.** It only writes project data, using characters, actions and backgrounds that exist.

| Job | Tool |
|---|---|
| Screens | TypeScript, React, Vite |
| Drawing | PixiJS 8 |
| Video export | Mediabunny (WebCodecs), with `@mediabunny/aac-encoder` as fallback |
| Server (later) | Java 21, Spring Boot 4: save files, validate, call the AI, hold the API key |
| Storage (later) | Folders with JSON, PNG, WAV. No database yet |
| AI (later) | Claude API with structured outputs, Java SDK |

Not chosen: JavaFX (more animation and export work by hand), Remotion (check its license first: prompt-to-video tools need a company license).

## 5. Code map

```
src/engine/          no React here
  types.ts           library and project formats, stage size 1920×1080
  library.ts         loadLibrary()
  validate.ts        validateProject() -> list of problems
  timing.ts          buildTimeline(): lines and actions -> exact times
  actions.ts         what a character can do (from its pictures), small moves
  camera.ts          camera moves -> what part of the stage we see
  evaluate.ts        evaluate(project, timeline, lib, time) -> FrameState (pure)
  render.ts          StageRenderer: draws a FrameState with PixiJS
  sound.ts           play voice/music, mix it for export
  export.ts          exportMp4()
src/studio/          React screen: App, Stage, Panels, Properties, ActionPanel, Timeline, MaterialsScreen,
                     CharacterEditor, StoryScreen, ExportDialog, CopyButton
  guide.ts           standard pictures, prompts, file names
  cutout.ts          removes the background; characters.ts sets feet and size
  editing.ts         the queue of actions; store.ts: undo, autosave
  materials.ts       all materials; starter.ts: what a new browser gets; story.ts: text to timeline;
                     director.ts: question for the AI and its answer; files.ts: save and open
  upgrade.ts         version 1 projects; legacy.ts: old characters; rescue.ts: projects that cannot be opened
public/library/      characters, pictures, backgrounds, library.json
tests/               tests (Vitest); data/demo.json is a full project for them
docs/design/         approved screen designs (picture + HTML sources)
```

Flow: `library.json + project.json -> buildTimeline -> evaluate(time) -> StageRenderer.draw`.
Export calls the same steps for every frame and adds the mixed sound.

`render.ts` imports `pixi.js/unsafe-eval` on purpose: the hosted try-out page blocks `eval`.

## 6. File formats

### Project (full example: `tests/data/demo.json`)

```json
{ "version": 2, "title": "My video", "fps": 30, "subtitles": true,
  "scenes": [ {
    "id": "s1", "name": "Kitchen", "background": "kitchen",
    "objects": [ { "id": "ti", "asset": "ti", "x": 700, "y": 1000, "size": 1, "flip": false } ],
    "lines":   [ { "id": "l1", "who": "ti", "text": "Thơm quá!", "seconds": 2 } ],
    "actions": [ { "id": "a1", "target": "ti", "motion": "walk", "go": "to", "toX": 1200, "toY": 1000, "line": "l1", "at": 0, "seconds": 1.8 },
                 { "id": "a2", "target": "ti", "motion": "happy", "effect": "hop", "line": "l1", "at": 1.8, "seconds": 1.5 } ]
  } ] }
```

- `x`, `y` are the **feet** position. The order of `objects` is back to front.
- `who` is `"narrator"` or an object id.
- A line may have `audio: { src, name, seconds }`; then `seconds` comes from the file.
- `action.at` counts from the start of `line`, or from the scene start if there is no `line`.
- `motion` is the name of a picture, without its number: `walk` shows `walk-1`, `walk-2`... in turn.
- `go`: `to`, `inLeft`, `inRight`, `appear`, `outLeft`, `outRight`, `vanish`. Without it: it stays where it is.
  `toX`, `toY` is the place where `to`, `inLeft`, `inRight` or `appear` ends.
- `effect`: `none`, `hop`, `shake`, `breathe`, `tip`. Without it the picture decides (a jump jumps, a walk has small steps).
- `look`: `left` or `right`. Without it: the way it moves.
- `stay`: true = stays like this until the next action. Without it: `ACTIONS` in `actions.ts` decides (sit stays, wave does not).
- An object whose first action is a `go` that comes in is hidden until then. `start` on an object is the picture at the start of the scene.
- Optional `music: { src, name, seconds, volume }` loops through the whole video.
- Timing: 0.3 s before the first line, 0.35 s between lines, 0.5 s after the last one.

**A new action needs no code:** a character with the picture `eat-bread` gets the button "Eat bread".
To give a name its own length or movement, add one entry in `ACTIONS` in `actions.ts`.

### Library

- **Background:** 16:9 picture, one line under `backgrounds` in `library.json`.
- **Prop:** transparent PNG or SVG, one line under `props`.
- **Character:** a folder with `character.json` and the pictures, listed under `characters`.
  Each picture has `file`, `size` (pixels), `feet` (pixels from the left; the bottom is the ground) and `tall` (height next to `stand`).
  `stand` is needed. Side pictures look to the right.

The character name **"Tí" is a placeholder**. The cat, bread and backgrounds are placeholder drawings.

## 7. Known problems (found by reading the code)

1. The phone layout (under 880 px wide) was tested only in Chrome at phone size, not on a real phone.
   Video export on iPhone is not tested.
2. Phones cannot drag from the list to the stage (tap adds it instead).
3. A walk with two pictures looks simple. More pictures (`walk-3`, `walk-4`) make it smoother.

The try-out page is a private claude.ai artifact: https://claude.ai/artifact/G91Bbjd5h63RH7vWEe7FLN
To update it, run `npm run build` and publish the files in `dist/`. That page blocks `confirm()` and other
pop-up questions, so use `ConfirmButton` for deleting.

## 8. What to do next

1. Let the owner make a character with real pictures from Google Flow, add a real voice file, and fix what is confusing.
   Later idea: short videos from Google Flow as actions, for smoother movement.
2. **AI by prompt**, with a small Spring Boot server: see `docs/PLAN-ask-ai.md`. Wait for the owner's approval; the owner wants to learn the project first.
3. Later, if needed: saving files on the server.

How to work: small steps, explain each one simply, run `npm test` and `npm run build` after changes.
