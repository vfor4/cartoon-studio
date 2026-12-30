# Cartoon Studio

A small 2D cartoon studio that runs in the browser. Files go in (character parts,
pictures, voice), an MP4 video comes out.

## Run it

You need Node.js 22 or newer.

```bash
npm install
npm run dev
```

Open the address it prints (usually http://localhost:5173) in Chrome or Edge.

## Use it

1. Click a scene on the left.
2. Drag a character or picture onto the stage.
3. Click it, then pick a face or a motion on the right.
4. On the timeline, drag a motion block to move it. Drag its right edge to make it longer.
5. Click an orange voice block to change the text or add a voice file (WAV or MP3).
6. Press **Export video (MP4)**.

Space = play/pause. Ctrl+Z = undo. Your work is kept in this browser; use **Save**
to keep a file (voice and music included) and **Open** to load it again.

## Where things are

| Folder | What is in it |
|---|---|
| `src/engine/` | The engine: project format, timing, motions, drawing, sound, export |
| `src/studio/` | The screen (React) |
| `public/library/` | Characters, pictures, backgrounds |
| `public/projects/demo.json` | The example video, as a project file |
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
- You can change the text later. Lines you did not change keep their voice and motions.

## Add your own things

Open **1 · Materials** and press an upload button:

- **Backgrounds:** best at 16:9 (1920×1080 or bigger). Other shapes lose their edges.
- **Props and one-picture characters:** PNG or SVG with a transparent background.
- **A character with moving arms and legs:** a folder with `character.json` and `parts/*.png`.
  Copy `public/library/characters/ti/` to start. The studio lists what is wrong, if anything.
- **Voices:** start the file name with the number of the line, for example `01_narrator.wav`.
- **Music:** upload it, then press **Use**.

Your files stay in this browser. **Save** puts the ones your project uses inside the project file,
so it also opens on another computer.

### Built-in things (for everybody who runs the studio)

- **A background:** put a 16:9 picture in `public/library/backgrounds/` and add one line in `public/library/library.json`.
- **A simple picture** (animal, object): transparent PNG or SVG, one line under `sprites`.
- **A character with moving arms and legs:** copy `public/library/characters/ti/`, replace the PNG parts,
  change the positions and joint points in `character.json`, and add its path under `puppets`.

## Not built yet

- Sound effects, and setting the joints of a character with the mouse
- Camera moves, more motions (phase 2)
- A server to store files (Java / Spring Boot, phase 2)
- Making a video from a prompt (phase 3)

Mouths do not move with the voice (no lip sync) in this version.
