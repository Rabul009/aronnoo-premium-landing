import { Link } from "@tanstack/react-router";
import { Facebook, Instagram, Youtube } from "lucide-react";
import type { PublicStoreSettings } from "../lib/settings.server";

type FooterLink = {
  name: string;
  path: string;
};

function Logo({ storeName }: { storeName: string }) {
  return (
    <Link
      to="/"
      className="font-display inline-flex min-h-11 max-w-full items-center text-balance text-3xl leading-none text-cream outline-none transition hover:text-gold focus-visible:rounded-lg focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-4 focus-visible:ring-offset-cocoa-deep"
    >
      {storeName || "Online Store"}
    </Link>
  );
}

export function Footer({ settings }: { settings: PublicStoreSettings }) {
  const socialLinks = [
    settings?.facebook_url
      ? { href: settings.facebook_url, label: "Facebook", Icon: Facebook }
      : null,
    settings?.instagram_url
      ? { href: settings.instagram_url, label: "Instagram", Icon: Instagram }
      : null,
    settings?.youtube_url ? { href: settings.youtube_url, label: "YouTube", Icon: Youtube } : null,
  ].filter(Boolean) as Array<{ href: string; label: string; Icon: typeof Facebook }>;

  return (
    <div className="relative mt-16 overflow-hidden bg-cocoa-deep text-cream/80 sm:mt-24">
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold/70 to-transparent"
      />

      <footer className="relative mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-12 lg:py-14">
        <div className="grid gap-10 border-b border-white/10 pb-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,2fr)] lg:gap-16 lg:pb-12">
          <div className="max-w-md">
            <Logo storeName={settings?.store_name || ""} />
            <p className="mt-4 text-sm leading-7 text-cream/65">
              Browse the live catalog and place cash-on-delivery orders in BDT.
            </p>

            {socialLinks.length > 0 && (
              <div className="mt-5 flex flex-wrap gap-2">
                {socialLinks.map(({ href, label, Icon }) => (
                  <a
                    key={label}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={label}
                    className="grid h-11 w-11 place-items-center rounded-full border border-white/15 text-cream/70 outline-none transition hover:border-gold/60 hover:bg-white/5 hover:text-gold focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-cocoa-deep"
                  >
                    <Icon aria-hidden="true" className="h-5 w-5" />
                  </a>
                ))}
              </div>
            )}
          </div>

          <nav
            aria-label="Footer navigation"
            className="grid gap-x-4 gap-y-8"
            style={{ gridTemplateColumns: "repeat(auto-fit, minmax(5.75rem, 1fr))" }}
          >
            <FooterLinks
              title="Shop"
              items={[
                { name: "All products", path: "/shop" },
                { name: "Categories", path: "/categories" },
                { name: "Wishlist", path: "/wishlist" },
              ]}
            />
            <FooterLinks
              title="Help"
              items={[
                { name: "Contact", path: "/contact" },
                { name: "FAQs", path: "/faq" },
                { name: "Cart", path: "/cart" },
              ]}
            />
            <FooterLinks
              title="Information"
              items={[
                { name: "About", path: "/about" },
                { name: "Privacy policy", path: "/privacy" },
              ]}
            />
          </nav>
        </div>

        <div className="flex flex-col gap-2 pt-6 text-xs leading-5 text-cream/50 sm:flex-row sm:items-center sm:justify-between">
          <span>
            © {new Date().getFullYear()} {settings?.store_name || "Online Store"}.
          </span>
          {settings?.contact_email && (
            <a
              href={`mailto:${settings.contact_email}`}
              className="inline-flex min-h-11 items-center self-start rounded-lg outline-none transition hover:text-cream focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-cocoa-deep sm:self-auto"
            >
              {settings.contact_email}
            </a>
          )}
        </div>
      </footer>
    </div>
  );
}

function FooterLinks({ title, items }: { title: string; items: FooterLink[] }) {
  return (
    <div>
      <h3 className="text-xs font-bold uppercase tracking-[0.18em] text-cream">{title}</h3>
      <ul className="mt-3 space-y-1 text-sm text-cream/65">
        {items.map((item) => (
          <li key={item.name}>
            <Link
              to={item.path as never}
              search={
                item.path === "/shop" ? ({ category: undefined, q: undefined } as never) : undefined
              }
              className="inline-flex min-h-11 min-w-11 items-center rounded-lg px-1 outline-none transition hover:text-gold focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-cocoa-deep"
            >
              {item.name}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
