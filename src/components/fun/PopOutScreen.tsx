import Image from "next/image";
import { cn } from "@/lib/cn";

const SCREENS = {
  // The Studio's 3D view; `print` is where the drawing sits on the tee, in % of the picture.
  studio: { src: "/home/step-3d.webp", print: { left: 42.6, top: 29, width: 18.1 }, lift: "[--lift:64px]" },
  // The team's orders screen, with the tee in the panel on its right.
  orders: { src: "/home/step-check.webp", print: { left: 78.4, top: 47.7, width: 10 }, lift: "[--lift:36px]" },
} as const;

/**
 * A screen that tilts in 3D while the drawing floats off its tee and lands back on it. The tee in
 * the picture is blank: the drawing (mazen-art.webp) is its own layer in front, with its shadow
 * left on the cloth. Placed with physical left / top because the picture is the same in Arabic.
 * With prefers-reduced-motion it stands still, tilted, with the drawing lifted.
 */
export function PopOutScreen({ kind, alt }: { kind: keyof typeof SCREENS; alt: string }) {
  const s = SCREENS[kind];
  const at = { left: `${s.print.left}%`, top: `${s.print.top}%`, width: `${s.print.width}%` };
  const art = { src: "/home/mazen-art.webp", width: 640, height: 747, sizes: "160px" };
  return (
    <div className={cn("[perspective:900px]", s.lift)}>
      <div className={cn("relative animate-tilt-3d [transform-style:preserve-3d] [transform:rotateX(5deg)_rotateY(-14deg)]", kind === "orders" && "[animation-delay:-4s]")}>
        <Image src={s.src} alt={alt} width={1601} height={982} sizes="(min-width: 1024px) 480px, 92vw" className="h-auto w-full" />
        <Image {...art} alt="" aria-hidden="true" className="absolute h-auto animate-print-shadow opacity-30 blur-[3px] brightness-0" style={at} />
        <Image {...art} alt="" aria-hidden="true" className="absolute h-auto animate-print-lift [transform:translateZ(var(--lift))]" style={at} />
      </div>
    </div>
  );
}
