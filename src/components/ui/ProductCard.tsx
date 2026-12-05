import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { Badge } from "./Badge";
import { TeeShape } from "./TeeShape";

export function ProductCard(props: {
  href: string;
  name: string;
  details: string;
  price: string;
  color: string;
  /** Swatch colours (CSS values) for the available colours. */
  swatches?: string[];
  badge?: string;
  /** Product photo; without one the card shows the coloured tee drawing. */
  image?: string | null;
}) {
  return (
    <Link
      href={props.href}
      className="reveal group flex flex-col gap-2 rounded-[22px] border-[3px] border-ink bg-paper p-3.5 shadow-sticker-lg transition-[translate,rotate,box-shadow] duration-300 ease-bouncy hover:-translate-y-2 hover:-rotate-1 hover:shadow-[10px_10px_0_#000]"
    >
      <div className="relative aspect-[272/250] overflow-hidden rounded-2xl bg-mist">
        {props.image ? (
          <Image src={props.image} alt={props.name} fill sizes="(min-width: 1024px) 300px, (min-width: 640px) 45vw, 90vw" className="object-cover transition-transform duration-500 ease-out-soft group-hover:scale-110" />
        ) : (
          <>
            <TeeShape color={props.color} className="absolute inset-x-[17%] top-[10%] h-[80%] w-[66%] transition-transform duration-500 ease-bouncy group-hover:-rotate-6 group-hover:scale-105" />
            <Image src="/brand/bolt.png" alt="" width={34} height={57} className="absolute left-1/2 top-[38%] -translate-x-1/2 transition-transform duration-500 ease-bouncy group-hover:scale-125 group-hover:rotate-12" />
          </>
        )}
        {props.badge && <Badge className="absolute start-3 top-3 z-10 animate-wiggle">{props.badge}</Badge>}
      </div>
      <h3 className="font-display text-xl font-semibold">{props.name}</h3>
      <p className="text-sm text-muted">{props.details}</p>
      <div className="flex items-center justify-between">
        <span className="font-display text-2xl font-bold text-brand-pink">{props.price}</span>
        <span className="flex gap-1.5" aria-hidden="true">
          {(props.swatches ?? []).map((c) => (
            <span key={c} className="size-5 rounded-full border-2 border-ink transition-transform duration-300 ease-bouncy group-hover:-translate-y-1" style={{ background: c }} />
          ))}
        </span>
      </div>
    </Link>
  );
}
