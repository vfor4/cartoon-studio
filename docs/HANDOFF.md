# Cartoon Studio: project handoff

Read this whole file before changing code. It sums up the chat in which the project was planned and built.

## 1. What the owner wants

- A **studio / engine for making 2D cartoon videos**. The owner can provide characters, voices and stories.
- Later: automate the work by prompting, so that a request ends in a video.
- The owner is new to animation and studios. He is a Java developer (4 years).
- He writes in simple English. **Answer in plain, simple English.**

> **Important:** we are building an **engine**, not one video. Files go in, a video comes out.
> A new story or character should mean new files, not new code. Don't spend time making a demo film.

## 2. History

1. The owner asked for a proposal, starting with a UI draft. He approved the screens: `docs/design/screens.png`.
2. He approved the technical proposal (section 4).
3. He sent 4 drawings of his character (parts sheet, full body, turnaround, expressions). They were cut into the parts in `public/library/characters/ti/`.
4. He corrected course: build the engine, not a video.
5. He said: based on the studio UI, start building what was proposed. **Phase 1 is now built** (section 3).

## 3. Status (30 Dec 2026)

Built:
- Engine: project file, timing, motions, drawing, sound, MP4 export, validation.
- Studio screen: scenes, drag onto stage, faces and motions, timeline (move/resize motion blocks), lines with voice files, music, subtitles, undo/redo, save/open, export.

Step 1 (safety) is also built:
- A saved project that cannot be opened is kept in the browser, with buttons to download or delete it (`src/studio/rescue.ts`).
- Export lists missing voices or music first, and asks before it makes a video without them.
- Missing character pictures are named in a message; the rest of the studio still opens.
- Edits during playback change the sound and the length at once.

Step 2 (Materials screen) is also built: upload, rename and delete backgrounds, props, characters, voices and music.
- Uploads live in IndexedDB (`cartoon-studio-materials`) and are merged with the built-in library by `mergeLibrary()`.
- A saved project file holds the materials it uses (`materials`) and its sounds (`files`). `importMaterials()` checks them on opening.
- `checkCharacter()` in the engine lists everything wrong in a character folder. Joint points are still written by hand.
- Backgrounds that are not 16:9 are cropped, never stretched.
- Not built: sound effects (the engine has only one music track).

Step 3 (Story screen) is also built (`src/studio/story.ts`, `StoryScreen.tsx`):
- The text is made from the project (`storyText`) and put back into it (`parseStory`, `buildStory`). There is no second copy of the story.
- Building keeps voices, motions and places of lines that are the same or only a little changed. Undo brings everything back.
- The shot list edits the project directly. Unknown names are asked about, never guessed.
- New motion `face` changes only the face.
- Checked in Chrome: a second video made from pasted text only, with an uploaded background and a test voice.

Checked: 39 tests pass, the build works, export in headless Chromium gave a 1920×1080 30 fps H.264 + AAC MP4 (voice tested with a tone only), save/open works.

Not checked: the owner has not tried it yet, no real voice file, no Safari or Firefox, and no download from the hosted try-out page.

```bash
npm install
npm run dev      # open the printed address in Chrome or Edge (Node 22+)
npm test
npm run build    # type check + production build
```

## 4. Decisions (keep these)

- **Cut-out puppet** animation: transparent PNG parts that turn around pivot points.
- **No lip sync** in version 1. A speaking character only moves its head a little.
- **The voice sets the timing.** A 3.5 s voice file makes a 3.5 s line.
- **One project JSON file** is the only source of truth. The screen edits it; later the AI writes it.
- **One pure draw path:** same file + same time = same picture. No timers, CSS animation or random numbers in the engine. Preview and export share it.
- **AI never draws.** It only writes project data, using characters, motions, faces and backgrounds that exist.

| Job | Tool |
|---|---|
| Screens | TypeScript, React, Vite |
| Drawing | PixiJS 8 |
| Video export | Mediabunny (WebCodecs), with `@mediabunny/aac-encoder` as fallback |
| Server (later) | Java 25, Spring Boot 4: save files, validate, call the AI, hold the API key |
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
  motions.ts         MOTIONS list
  evaluate.ts        evaluate(project, timeline, lib, time) -> FrameState (pure)
  render.ts          StageRenderer: draws a FrameState with PixiJS
  sound.ts           play voice/music, mix it for export
  export.ts          exportMp4()
src/studio/          React screen: App, Stage, Panels, Properties, Timeline, MaterialsScreen, StoryScreen,
                     materials.ts (uploads), story.ts (text to timeline), rescue.ts (kept old projects),
                     ExportDialog, editing.ts, store.ts (undo, autosave), files.ts
public/library/      characters, pictures, backgrounds, library.json
public/projects/     demo.json (the example project)
tests/               engine tests (Vitest)
docs/design/         approved screen designs (picture + HTML sources)
```

Flow: `library.json + project.json -> buildTimeline -> evaluate(time) -> StageRenderer.draw`.
Export calls the same steps for every frame and adds the mixed sound.

`render.ts` imports `pixi.js/unsafe-eval` on purpose: the hosted try-out page blocks `eval`.

## 6. File formats

### Project (full example: `public/projects/demo.json`)

```json
{ "version": 1, "title": "My video", "fps": 30, "subtitles": true,
  "scenes": [ {
    "id": "s1", "name": "Kitchen", "background": "kitchen",
    "objects": [ { "id": "ti", "asset": "ti", "x": 700, "y": 1000, "size": 1, "flip": false, "face": "normal" } ],
    "lines":   [ { "id": "l1", "who": "ti", "text": "Thơm quá!", "seconds": 2 } ],
    "actions": [ { "id": "a1", "target": "ti", "motion": "jump", "line": "l1", "at": 0, "seconds": 1.2, "face": "happy" } ]
  } ] }
```

- `x`, `y` are the **feet** position. The order of `objects` is back to front.
- `who` is `"narrator"` or an object id.
- A line may have `audio: { src, name, seconds }`; then `seconds` comes from the file.
- `action.at` counts from the start of `line`, or from the scene start if there is no `line`.
- `walkTo` and `runTo` use `toX`, `toY`.
- An object with a `walkIn` or `popIn` action is hidden until that action starts.
- Optional `music: { src, name, seconds, volume }` loops through the whole video.
- Timing: 0.3 s before the first line, 0.35 s between lines, 0.5 s after the last one.

Motions: `walkIn`, `walkTo`, `runTo`, `jump`, `wave`, `shake`, `popIn`, `breathe`, `face` (only the face changes), `hide` (shown as "Leave").
**To add a motion, add one entry in `motions.ts`.** The screen shows it by itself.

### Library

- **Background:** 16:9 picture, one line under `backgrounds` in `library.json`.
- **Sprite** (prop, or a character without parts): transparent PNG or SVG, one line under `sprites`.
- **Puppet:** a folder with `character.json` and `parts/*.png`, listed under `puppets`.

Puppet part names are fixed in `render.ts`, and all are needed:
`leg_l, leg_r, hips, arm_l, arm_r, torso, head_<face>, eyes_closed, forearm_l, forearm_r`
(`_l` = left side of the screen). `eyes_closed` is the blink. The forearms are drawn in front
of the body only when an arm is raised. Each part has `x, y, w, h, pivot` in the pixels of
the character's own canvas (`size`), with `feet` as the ground point.

The character name **"Tí" is a placeholder**. The cat, bread and backgrounds are placeholder drawings.

## 7. Known problems (found by reading the code)

1. The phone layout (under 880 px wide) was tested only in Chrome at phone size, not on a real phone.
   Video export on iPhone is not tested.
2. Phones cannot drag from the list to the stage (tap adds it instead), and many cannot upload a character folder.

The try-out page is a private claude.ai artifact: https://claude.ai/artifact/G91Bbjd5h63RH7vWEe7FLN
To update it, run `npm run build` and publish the files in `dist/`. That page blocks `confirm()` and other
pop-up questions, so use `ConfirmButton` for deleting.

## 8. What to do next

1. Let the owner try it with a real voice file, and fix what confuses him.
2. Camera (zoom, slow pan; it has a timeline row in the design but is not built) and more motions.
3. Spring Boot server for saving files.
4. **AI by prompt:** the server sends Claude the request, the current project and the list of real assets and motions;
   the answer is checked (same rules as `validateProject`); the screen shows the changes; nothing is saved until accepted.

How to work: small steps, explain each one simply, run `npm test` and `npm run build` after changes.
