import Image from "next/image";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { CartCount } from "@/components/cart/CartCount";
import { LocaleSwitcher } from "./LocaleSwitcher";
import { MobileMenu } from "./MobileMenu";

export function Nav() {
  const t = useTranslations("nav");
  return (
    <header className="relative z-30 bg-brand-blue">
      <nav className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-4 md:px-16">
        <Link href="/" aria-label="BeYours home">
          <Image src="/brand/logo.png" alt="BeYours" width={150} height={45} priority className="h-auto w-28 sm:w-[150px]" />
        </Link>
        <ul className="hidden items-center gap-8 font-bold text-paper lg:flex">
          <li><Link href="/shop" className="nav-link">{t("shop")}</Link></li>
          <li><Link href="/shop?c=boys" className="nav-link">{t("boys")}</Link></li>
          <li><Link href="/shop?c=girls" className="nav-link">{t("girls")}</Link></li>
          <li><Link href="/shop?c=baby" className="nav-link">{t("baby")}</Link></li>
          <li>
            <Link href="/studio" className="inline-block rounded-full border-2 border-ink bg-brand-lime px-3 py-1.5 font-display font-semibold text-ink transition-transform hover:-rotate-3 hover:scale-105">
              <span className="inline-block animate-twinkle">✦</span> {t("studio")}
            </Link>
          </li>
        </ul>
        <div className="flex items-center gap-3 sm:gap-5">
          <LocaleSwitcher />
          <Link href="/account" className="hidden font-bold text-paper sm:inline">{t("account")}</Link>
          {/* The count sits in a badge: after a "·", the Arabic zero "٠" (itself a dot) could read as "١٠". */}
          <Link href="/cart" data-cart-target className="inline-flex items-center gap-2 rounded-full border-2 border-ink bg-brand-yellow py-1.5 pe-1.5 ps-4 font-display font-semibold shadow-[3px_3px_0_#000]">
            {t("cart")}
            <span className="grid h-7 min-w-7 place-items-center rounded-full bg-ink px-1.5 text-sm text-paper">
              <CartCount />
            </span>
          </Link>
          <MobileMenu />
        </div>
      </nav>
    </header>
  );
}
