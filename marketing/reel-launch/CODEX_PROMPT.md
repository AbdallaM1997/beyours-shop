# Prompt for Codex — BeYours launch reel images

Copy everything inside the box below and send it to Codex as one message.

---

```
Generate 7 photorealistic images for a 10-second Instagram/TikTok launch ad for "BeYours",
an Egyptian kids' clothing brand (ages 2–14) where kids' drawings are turned into printed tees.

Style for ALL images: real commercial photography, shot on a full-frame camera with a 50mm lens,
natural soft daylight, shallow depth of field, true-to-life skin and fabric texture, warm and joyful,
clean modern Cairo home / studio setting. NOT illustration, NOT 3D render, NOT cartoon (except the
child's drawing itself). No text, no logos, no watermarks, no brand names anywhere in the images.

Format: portrait, 1024 x 1536 (or the largest portrait size you support), keep the main subject in the
centre 70% of the frame because it will be cropped to 9:16.

Save them as PNG in: marketing/reel-launch/assets/ with exactly these file names.

CONSISTENCY RULES (very important):
- Make 01 first. Every later image must reuse 01 as a reference so the drawing / print is the SAME
  character with the same colours.
- The same child appears in 01 (hands only), 04, 05 and 06: an Egyptian boy or girl about 7 years old,
  warm brown skin, dark curly hair, big natural smile, casual light-blue jeans.
- The tee in 04, 05, 06 and 07 is the same plain WHITE crew-neck kids' tee with the clean print
  (from 03) centred on the chest, roughly 25 x 30 cm, looking like real DTF/DTG print on cotton
  (follows the fabric folds, slight cotton texture, not a sticker floating on top).

1) 01-drawing.png
   Close-up, slightly top-down, of a 7-year-old's hand holding a yellow crayon, just finishing a
   colourful crayon drawing on white A4 paper on a light wooden table: a happy smiling lion wearing a
   crown with a lightning bolt on it, wobbly lines, bright crayon colours (yellow, pink, blue, green),
   a few crayons scattered around. Morning window light from the left.

2) 02-phone-drawing.png
   Over-the-shoulder shot: an adult's hand holds a modern smartphone above the same drawing on the table,
   taking a photo of it. The phone screen clearly shows the crayon drawing from 01 in the camera view.
   Phone screen fairly large in the frame and facing the camera.

3) 03-phone-design.png
   EXACT same shot, hand and phone position as 02, but the phone screen now shows the drawing turned into
   a clean, bold, professional tee graphic of the same lion with the crown and lightning bolt: thick
   smooth black outlines, flat bright colours (pink #F60883, yellow #FFBF03, blue #2403B8, lime #98F800),
   on a white background. It must clearly be the same character as the crayon drawing.

4) 04-kid-jump.png
   The child jumping in the air with arms up, wearing the white tee with the lion print, laughing.
   Plain seamless studio backdrop in royal blue (#2403B8). Full body, motion frozen, slight motion energy.

5) 05-kid-print.png
   Medium close-up of the child's chest: both small hands pulling the tee hem down proudly to show off
   the lion print. Face partly visible at the top with a big smile. Same blue backdrop. The print is
   sharp and the main focus.

6) 06-kid-proud.png
   The child standing confidently, hands on hips, big proud smile, looking at the camera, waist-up,
   wearing the same tee. Seamless backdrop in sunny yellow (#FFBF03).

7) 07-endcard.png
   Product photo: the same white tee with the lion print, neatly laid flat and centred, shot straight
   from above on a seamless hot-pink (#F60883) paper backdrop. Soft even studio light, small natural
   shadow. Place the tee in the LOWER half of the image and leave the top 45% as clear empty pink
   space for a logo and headline.

After saving, list the 7 files with their pixel sizes.
```

---

## When the images are ready

Tell Claude "the images are in" and it will render the final reel:

```bash
bash marketing/reel-launch/render.sh
```

Output: `marketing/reel-launch/out/beyours-launch-reel.mp4` (1080 × 1920, 30 fps, 10 s, no audio:
add a trending sound inside Instagram / TikTok when you post, as that helps reach).

## Notes
- Images with AI-generated people: Instagram/TikTok may ask you to label the post "AI generated".
  Once you have real orders, re-shoot 04–07 with real kids in real BeYours tees (with parents'
  written consent) and drop the photos into `assets/` with the same names, then re-render.
- If one image comes out wrong (different lion, text in the image, cartoon kid), ask Codex to redo only
  that file, e.g. "Redo 05-kid-print.png: the print must be the same lion as 03, photoreal".
