/** Outline of the flat tee (viewBox 400 × 420), shared with the Studio's saved-design preview. */
export const TEE_PATH = "M125 22 L165 10 Q200 42 235 10 L275 22 L388 82 L350 162 L300 138 L300 408 L100 408 L100 138 L50 162 L12 82 Z";
export const TEE_COLLAR = "M165 10 Q200 50 235 10";
/** Seen from behind, the neckline sits higher. */
export const TEE_COLLAR_BACK = "M165 10 Q200 26 235 10";

/** Flat t-shirt outline used for product thumbnails and the studio canvas. */
export function TeeShape({ color = "#ffffff", className, back = false }: { color?: string; className?: string; back?: boolean }) {
  return (
    <svg viewBox="0 0 400 420" className={className} aria-hidden="true">
      <path d={TEE_PATH} fill={color} stroke="#000" strokeWidth="6" strokeLinejoin="round" />
      <path d={back ? TEE_COLLAR_BACK : TEE_COLLAR} fill="none" stroke="#000" strokeWidth="5" />
    </svg>
  );
}

/** A sleeve seen from the side, shoulder seam at the top, hem at the bottom (same 400 × 420 viewBox). */
export const SLEEVE_PATH = "M96 52 Q200 18 304 52 L338 352 Q200 384 62 352 Z";
const SLEEVE_HEM = "M68 318 Q200 348 332 318";
const SLEEVE_SEAM = "M96 52 Q200 18 304 52";

/** Close-up of one sleeve for the Studio's sleeve print areas. The right sleeve is the mirror image. */
export function SleeveShape({ color = "#ffffff", className, mirrored = false }: { color?: string; className?: string; mirrored?: boolean }) {
  return (
    <svg viewBox="0 0 400 420" className={className} aria-hidden="true">
      <g transform={mirrored ? "translate(400 0) scale(-1 1)" : undefined}>
        {/* A bit of the shoulder behind the sleeve. */}
        <path d="M60 60 Q120 6 200 10 Q300 14 360 70" fill="none" stroke="#000" strokeOpacity="0.25" strokeWidth="5" strokeLinecap="round" />
        <path d={SLEEVE_PATH} fill={color} stroke="#000" strokeWidth="6" strokeLinejoin="round" />
        <path d={SLEEVE_HEM} fill="none" stroke="#000" strokeWidth="3" strokeDasharray="10 8" />
        <path d={SLEEVE_SEAM} fill="none" stroke="#000" strokeWidth="3" strokeDasharray="10 8" transform="translate(0 14)" />
      </g>
    </svg>
  );
}
