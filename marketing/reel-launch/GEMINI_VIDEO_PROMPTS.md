# Make the photos move with Gemini (gemini.google.com, your subscription)

For each photo below:

1. Open **gemini.google.com** → choose the **Video** tool (it may say "Create video" or
   show the Veo / Omni model).
2. If there is an aspect-ratio option, choose **9:16 (portrait)**.
3. Attach the photo from `marketing/reel-launch/assets/` (the `+` / upload button).
4. Paste the prompt for that photo and send.
5. Download the video and save it in **`marketing/reel-launch/assets/clips/`** with the
   name shown (same name as the photo, `.mp4` instead of `.png`).

The reel only uses **1–2 seconds** of each clip (from the start), so every prompt asks for the
motion to start right away. Sound doesn't matter; the reel is muted and you add music when posting.

If a clip comes out wrong (the lion print changes, text appears, faces warp), click **regenerate**
or add to the prompt: *"Keep the lion print exactly as in the photo."*

---

### 1) `01-drawing.png` → save as `clips/01-drawing.mp4`

```
Animate this photo as a real, natural commercial video shot. Starting immediately, the child's
hand moves the yellow crayon and adds a few last strokes to the lion's mane, then lifts the crayon.
The camera slowly pushes in toward the drawing. Soft morning sunlight, gentle natural movement of
the plant leaves. Keep the drawing exactly the same: same lion, crown and colours. Photorealistic,
no text, no logos, no extra hands or objects, no cuts.
```

### 2) `02-phone-drawing.png` → save as `clips/02-phone-drawing.mp4`

```
Animate this photo as a real, natural commercial video shot. Starting immediately, the hand holding
the phone steadies it over the drawing and the thumb taps the white shutter button once; a subtle
camera-flash glow on the screen. Very slight natural handheld movement, background softly out of
focus. Keep the phone screen showing the same crayon lion. Photorealistic, no text, no cuts.
```

### 3) `03-phone-design.png` → save as `clips/03-phone-design.mp4`

```
Animate this photo as a real, natural commercial video shot. Starting immediately, the hand slowly
tilts the phone a little toward the camera to show off the screen, with a soft light reflection
gliding across the glass. Background stays softly out of focus. The lion design on the screen must
stay exactly the same, sharp and readable. Photorealistic, no text, no cuts.
```

### 4) `04-kid-jump.png` → save as `clips/04-kid-jump.mp4`

```
Animate this photo as a real slow-motion commercial video shot. Starting immediately, the child
lands from the jump, laughing, then bounces and throws both arms up again. The white tee moves
naturally with the body, and the lion print on the chest stays exactly the same and readable.
Royal blue studio backdrop, steady camera, natural skin and fabric. Photorealistic, no text, no cuts.
```

### 5) `05-kid-print.png` → save as `clips/05-kid-print.mp4`

```
Animate this photo as a real commercial video shot. Starting immediately, the child pulls the tee
hem down to show off the lion print, then looks down at it and smiles proudly. The camera slowly
pushes in toward the print. The lion print stays exactly the same, sharp, following the cotton
fabric. Blue studio backdrop. Photorealistic, no text, no cuts.
```

### 6) `06-kid-proud.png` → save as `clips/06-kid-proud.mp4`

```
Animate this photo as a real commercial video shot. Starting immediately, the child puts hands on
hips, does a little proud shoulder shimmy and grins at the camera. Slight slow camera push-in.
The lion print on the tee stays exactly the same. Sunny yellow studio backdrop.
Photorealistic, no text, no cuts.
```

### 7) `07-endcard.png` → save as `clips/07-endcard.mp4`

```
Animate this product photo as a real commercial video shot. Very slow, smooth top-down camera
push-in on the folded white tee lying on the hot-pink backdrop; soft studio light, a gentle light
sweep passing across the fabric. The tee and its lion print do not move or change. Keep the empty
pink space at the top. Photorealistic, no text, no logos, no cuts.
```

---

When the clips are saved, tell Claude "the clips are in". Any photo without a clip still works:
the reel uses the photo with a slow camera move instead.
