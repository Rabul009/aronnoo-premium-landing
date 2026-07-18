import { ArrowRight, CheckCircle2, Facebook, Instagram, Mail, Youtube } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { subscribeNewsletter } from "../lib/newsletter.server";
import { usePublicStoreSettings } from "../lib/public-settings";

function Logo({ storeName }: { storeName: string }) {
  return (
    <Link to="/" className="font-display inline-flex min-h-11 items-center text-3xl text-cream">
      {storeName || "Aronnoo Store"}
    </Link>
  );
}

export function Footer() {
  const settings = usePublicStoreSettings();
  const [status, setStatus] = useState<"idle" | "submitting" | "success">("idle");
  const [error, setError] = useState("");

  async function handleSubscribe(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "submitting") return;
    setStatus("submitting");
    setError("");

    const form = event.currentTarget;
    const formData = new FormData(form);
    try {
      const result = await subscribeNewsletter({
        data: {
          email: String(formData.get("email") || ""),
          consent: formData.get("consent") === "on",
          website: String(formData.get("website") || ""),
        },
      });
      if (!result.success) throw new Error(result.error);
      form.reset();
      setStatus("success");
    } catch (cause) {
      setStatus("idle");
      setError(cause instanceof Error ? cause.message : "Subscription could not be saved.");
    }
  }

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
    <div className="relative mt-20 bg-cocoa-deep text-cream/80 sm:mt-28">
      <div className="mx-auto max-w-5xl -translate-y-16 px-4 sm:-translate-y-20 sm:px-6">
        <div className="rounded-3xl border border-border/50 bg-white p-6 text-ink shadow-2xl sm:p-10">
          <div className="grid gap-8 md:grid-cols-[1fr_440px] md:items-center">
            <div>
              <Mail aria-hidden="true" className="h-8 w-8 text-gold" />
              <h2 className="mt-4 font-display text-3xl sm:text-4xl">Store updates by email</h2>
              <p className="mt-3 max-w-lg text-sm leading-relaxed text-mute">
                Opt in to occasional product and catalog updates. Your address is stored only after
                you consent, and you can unsubscribe at any time.
              </p>
            </div>
            {status === "success" ? (
              <div role="status" className="rounded-2xl border border-green-200 bg-green-50 p-5">
                <div className="flex items-center gap-2 font-semibold text-green-800">
                  <CheckCircle2 aria-hidden="true" className="h-5 w-5" />
                  Subscription saved
                </div>
                <p className="mt-2 text-sm text-green-700">Your consent has been recorded.</p>
                <button
                  type="button"
                  onClick={() => setStatus("idle")}
                  className="mt-3 min-h-11 text-sm font-semibold text-green-800 underline underline-offset-4"
                >
                  Use another email
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubscribe} className="space-y-3">
                <input
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  className="sr-only"
                />
                <label htmlFor="newsletter-email" className="sr-only">
                  Email address
                </label>
                <input
                  id="newsletter-email"
                  name="email"
                  type="email"
                  required
                  maxLength={254}
                  autoComplete="email"
                  placeholder="you@example.com"
                  className="min-h-12 w-full rounded-xl border border-border bg-cream/30 px-4 text-sm outline-none transition focus:border-gold focus:ring-4 focus:ring-gold/10"
                />
                <label className="flex items-start gap-3 text-xs leading-relaxed text-mute">
                  <input
                    type="checkbox"
                    name="consent"
                    required
                    className="mt-0.5 h-4 w-4 rounded border-border text-cocoa focus:ring-gold"
                  />
                  <span>
                    I consent to receive store updates by email. See the{" "}
                    <Link to="/privacy" className="font-semibold text-cocoa underline">
                      privacy policy
                    </Link>
                    .
                  </span>
                </label>
                {error && (
                  <p role="alert" className="text-sm text-red-700">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={status === "submitting"}
                  className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-cocoa-deep px-5 text-sm font-semibold text-white transition hover:bg-cocoa disabled:cursor-wait disabled:opacity-60"
                >
                  {status === "submitting" ? "Saving…" : "Subscribe"}
                  {status !== "submitting" && <ArrowRight aria-hidden="true" className="h-4 w-4" />}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      <footer className="mx-auto max-w-7xl px-4 pb-8 lg:px-8">
        <div className="grid gap-10 border-b border-white/10 pb-12 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <Logo storeName={settings?.store_name || ""} />
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-cream/60">
              Browse the live catalog and place cash-on-delivery orders in BDT.
            </p>
            {socialLinks.length > 0 && (
              <div className="mt-6 flex gap-2">
                {socialLinks.map(({ href, label, Icon }) => (
                  <a
                    key={label}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={label}
                    className="grid h-11 w-11 place-items-center rounded-full border border-white/10 text-cream/60 transition hover:border-gold/40 hover:text-gold"
                  >
                    <Icon aria-hidden="true" className="h-5 w-5" />
                  </a>
                ))}
              </div>
            )}
          </div>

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
        </div>
        <div className="flex flex-col gap-3 pt-7 text-xs text-cream/45 sm:flex-row sm:items-center sm:justify-between">
          <span>
            © {new Date().getFullYear()} {settings?.store_name || "Aronnoo Store"}.
          </span>
          {settings?.contact_email && (
            <a href={`mailto:${settings.contact_email}`} className="min-h-11 content-center hover:text-cream">
              {settings.contact_email}
            </a>
          )}
        </div>
      </footer>
    </div>
  );
}

function FooterLinks({
  title,
  items,
}: {
  title: string;
  items: Array<{ name: string; path: string }>;
}) {
  return (
    <div>
      <h3 className="text-xs font-bold uppercase tracking-[0.18em] text-cream">{title}</h3>
      <ul className="mt-4 space-y-1 text-sm text-cream/60">
        {items.map((item) => (
          <li key={item.name}>
            <Link
              to={item.path as never}
              search={item.path === "/shop" ? ({ category: undefined, q: undefined } as never) : undefined}
              className="inline-flex min-h-11 items-center transition hover:text-gold"
            >
              {item.name}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
