# Cartoon Studio

A small 2D cartoon studio that runs in the browser. Files go in (character pictures,
backgrounds, voice), an MP4 video comes out.

## Run it

You need Node.js 22 or newer.

```bash
npm install
npm run dev
```

Open the address it prints (usually http://localhost:5173) in Chrome or Edge.

## Use it

1. Click a scene on the left.
2. Drag a character or picture onto the stage and click it.
3. On the right, press what it should do: **Walk**, **Sit**, **Wave**... It plays at once.
   Press the next one: it comes after the first. Nothing is replaced.
4. An action that goes somewhere shows a see-through copy. Drag the copy to the place where the action ends.
5. **Come in** and **Go out** are for entering and leaving the picture. **Extra moves** are hop, shake, breathe and tip over.
6. Click a block on the timeline to change it: what it does, where it goes, how long. Drag a block to change the order.
   Drag its right edge to make it longer. Blocks of one character never overlap: the later ones wait.
7. Click an orange voice block to change the text or add a voice file (WAV or MP3).
8. On the timeline, press **+ move** next to Camera to add a zoom, a slow pan or a shake.
   A zoom follows a character that walks. The camera stays there until its next move or the end of the scene.
9. Press **Export video (MP4)**.

Space = play/pause. Ctrl+Z = undo. Your work is kept in this browser; use **Save**
to keep a file (pictures, voice and music included) and **Open** to load it again.

## Make a character

**One picture = one action.** Each picture shows the whole body. There are no body parts to cut.

1. Open **1 · Materials** and press **+ New character**.
2. Every box is one picture. Press **Copy prompt** on a box, give your image tool (Google Flow or another one)
   one picture of your character, and paste the prompt.
3. Drop all the pictures into the studio together. It takes away the plain background, finds the feet and sets the size.
   Files called `stand`, `sit` or `walk-1` find their box. For other names the studio asks you what they show.

| | Pictures |
|---|---|
| **Must have** | `stand` |
| **Good start** | `talk`, `walk-1`, `walk-2`, `sit`, `wave`, `happy`, `sad` |
| **More** | `run-1`, `run-2`, `jump`, `point`, `cheer`, `angry`, `surprised`, `laugh`, `crouch`, `lie`, `side`, `back` |
| **Your own** | any name, for example `eat-bread` |

Rules for each picture:

- the whole body, from head to shoes, and the character only once
- a plain background in one color (green `#00FF00` is best), or a transparent one; no shadow, no floor, no text
- walking, running and pointing look **to the right** (the studio turns them around when needed)
- `walk-1` and `walk-2` are shown one after the other. Add `walk-3`, `walk-4`... for a smoother walk

Is a picture too big, too small or the wrong way round? Click it and use **Size** or **Turn to the other side**.

## Where things are

| Folder | What is in it |
|---|---|
| `src/engine/` | The engine: project format, timing, actions, drawing, sound, export |
| `src/studio/` | The screen (React) |
| `public/library/` | Characters, pictures, backgrounds |
| `tests/` | Engine tests (`npm test`) |

The engine draws a frame from the project file and a time, nothing else. So the
preview and the exported video are the same picture.

## Make a video from a story

Open **2 · Story** and write or paste the text:

```
# Kitchen
Sáng nay, Tí có một ổ bánh mì thật to.
Tí: Thơm quá!

# Yard
Mướp: Meo!
```

- `# Name` starts a scene. A line without a name is the narrator.
- Press **Build the timeline**, then choose on the right what we see on each line, and add the voices.
- Choose **Camera** under "Add what we see" to zoom, pan or shake.
- You can change the text later. Lines you did not change keep their voice and motions.

### Let an AI choose the shots

This needs no key and no server, only your own AI chat (Claude, Gemini, ChatGPT...).

1. Write or paste your story. If the studio asks who somebody is, choose the character.
2. Press **Copy for AI** and paste it into your AI chat.
3. Copy its answer, paste it under **Let an AI choose the shots** and press **Use the answer**.

The studio makes the scenes, actions and camera moves, and tells you what is missing.
Your words are kept, voices of the same lines too. Actions you had before are replaced; **Undo** brings them back.

To try it: the story `docs/stories/one-line.txt` and a finished answer for it, `docs/stories/one-line.answer.json`.

## Add your own things

Open **1 · Materials**:

- **Characters:** see "Make a character" above.
- **Backgrounds:** best at 16:9 (1920×1080 or bigger). Other shapes lose their edges.
- **Props:** PNG or SVG with a transparent background.
- **Voices:** start the file name with the number of the line, for example `01_narrator.wav`.
- **Music:** upload it, then press **Use**.

Your files stay in this browser. **Save** puts the ones your project uses inside the project file,
so it also opens on another computer.

### What a new browser starts with

Two characters, one prop and two backgrounds, so that you can try the studio at once. They come from `public/library/`
and are copied into the browser the first time. After that they are the same as everything you upload:
you can rename, change and delete them. What you delete does not come back, except when you open a project that uses it.

To change what new browsers get: put the pictures in `public/library/` and list them in `library.json`.
For a character, copy the folder `characters/ti/` and change its `character.json`.

## Not built yet

- Sound effects
- A server to store files (Java / Spring Boot, phase 2)
- Making a video from a prompt (phase 3)

A character with a `talk` picture opens and closes the mouth while it speaks. It does not follow the sound (no lip sync).
