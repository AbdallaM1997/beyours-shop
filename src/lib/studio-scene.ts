/** The 3D view's photo set: the wall colour behind the garment and the light falling on both. */

export const BACKDROPS = [
  { id: "plain", color: "var(--color-mist)" },
  { id: "sand", color: "var(--color-scene-sand)" },
  { id: "sage", color: "var(--color-scene-sage)" },
  { id: "sky", color: "var(--color-scene-sky)" },
  { id: "pink", color: "var(--color-brand-pink)" },
  { id: "yellow", color: "var(--color-brand-yellow)" },
  { id: "violet", color: "var(--color-brand-violet)" },
  { id: "night", color: "var(--color-scene-night)" },
] as const;
export type BackdropId = (typeof BACKDROPS)[number]["id"];

export const LIGHTS = ["studio", "sun", "window", "blinds", "leaves"] as const;
export type Lighting = (typeof LIGHTS)[number];

/** Light that throws a shadow pattern on the garment and the wall. */
export type LightPattern = Extract<Lighting, "window" | "blinds" | "leaves">;
export const patternOf = (l: Lighting): LightPattern | null => (l === "studio" || l === "sun" ? null : l);

export type StudioScene = { backdrop: BackdropId; lighting: Lighting };
export const START_SCENE: StudioScene = { backdrop: "plain", lighting: "studio" };

/** Whether there is a wall to draw: a colour, or a pattern that needs one to fall on. */
export const hasWall = (s: StudioScene) => s.backdrop !== "plain" || patternOf(s.lighting) !== null;
export const backdropColor = (id: BackdropId) => BACKDROPS.find((b) => b.id === id)!.color;
