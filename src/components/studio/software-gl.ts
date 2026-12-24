/** Names of WebGL drivers that draw on the processor, not a graphics card (Chrome, Linux, Windows). */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

export const isSoftwareRenderer = (name: string) => SOFTWARE.test(name);

let answer: boolean | null = null;

/**
 * Whether this browser draws 3D without a graphics card: every frame then takes seconds at full
 * quality, so the 3D view draws a lighter picture. Asked once per visit.
 */
export function drawsInSoftware(): boolean {
  if (answer !== null) return answer;
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) return (answer = false);
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  answer = isSoftwareRenderer(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)));
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return answer;
}
