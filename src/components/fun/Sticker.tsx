import Image from "next/image";
import { cn } from "@/lib/cn";

const STICKERS = {
  bolt: { src: "/brand/bolt.png", w: 112, h: 188 },
  lips: { src: "/brand/lips.png", w: 166, h: 131 },
  peace: { src: "/brand/peace-hand.png", w: 283, h: 196 },
} as const;

export type StickerKind = keyof typeof STICKERS;

/** A brand sticker (bolt, lips, peace hand) with the sticker drop shadow; place and animate it with `className`. */
export function Sticker({ kind, className }: { kind: StickerKind; className: string }) {
  const s = STICKERS[kind];
  return (
    <Image
      src={s.src}
      alt=""
      aria-hidden="true"
      width={s.w}
      height={s.h}
      draggable={false}
      className={cn("pointer-events-none absolute z-10 h-auto select-none drop-shadow-[3px_3px_0_#000]", className)}
    />
  );
}
