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
