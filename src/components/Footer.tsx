import {
  Facebook,
  Instagram,
  Youtube,
  Globe,
  Mail,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";

function Logo({ light = false }: { light?: boolean }) {
  return (
    <Link to="/" className={`font-display leading-none ${light ? "text-cream" : "text-cocoa"}`}>
      <div className="text-3xl tracking-wide">Aronnoo</div>
      <div className="text-xl tracking-[0.2em] opacity-80 mt-1">Store</div>
    </Link>
  );
}

export function Footer() {
  const [subscribed, setSubscribed] = useState(false);

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    setSubscribed(true);
    setTimeout(() => setSubscribed(false), 3000);
  };

  const cols = [
    {
      title: "Shop",
      items: [
        { name: "All Products", path: "/shop" },
        { name: "Categories", path: "/categories" },
        { name: "New Arrivals", path: "#" },
        { name: "Best Sellers", path: "#" },
      ],
    },
    {
      title: "Customer Care",
      items: [
        { name: "Contact Us", path: "/contact" },
        { name: "Shipping & Returns", path: "#" },
        { name: "Order Tracking", path: "#" },
        { name: "FAQs", path: "/faq" },
      ],
    },
    {
      title: "About Us",
      items: [
        { name: "Our Story", path: "/about" },
        { name: "Sustainability", path: "#" },
        { name: "Terms & Conditions", path: "#" },
        { name: "Privacy Policy", path: "#" },
      ],
    },
  ];

  return (
    <div className="relative mt-32">
      {/* Background Texture for the entire bottom section */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url(/assets/footer_texture.webp)" }}
      >
        <div className="absolute inset-0 bg-cocoa-deep/95 backdrop-blur-3xl"></div>
      </div>

      {/* Floating Newsletter Section - Redesigned for High Contrast & Elegance */}
      <div className="relative z-20 mx-auto max-w-5xl px-4 -mt-32 mb-16 sm:px-6 lg:px-8">
        <div className="rounded-[2.5rem] bg-white border border-border/50 p-8 sm:p-14 shadow-[0_40px_80px_-20px_rgba(0,0,0,0.15)] relative overflow-hidden group">
          {/* Subtle decorative elements inside the white box */}
          <div className="absolute top-0 right-0 w-[40rem] h-[40rem] bg-cream rounded-full blur-3xl -translate-y-1/2 translate-x-1/3 pointer-events-none opacity-50 transition-transform duration-1000 group-hover:scale-110"></div>

          <div className="relative z-10 flex flex-col md:flex-row items-center gap-10 md:gap-16">
            <div className="flex-1 text-center md:text-left">
              <div className="inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-cream text-gold mb-8 ring-1 ring-gold/20 shadow-sm">
                <Mail className="h-7 w-7" />
              </div>
              <h3 className="font-display text-4xl sm:text-5xl text-ink mb-4 tracking-tight">
                Join the <span className="text-cocoa-deep italic font-serif">Community</span>
              </h3>
              <p className="text-base text-mute max-w-md mx-auto md:mx-0 leading-relaxed">
                Subscribe for exclusive VIP offers, early access to new collections, and premium
                lifestyle inspiration straight to your inbox.
              </p>
            </div>

            <form className="w-full md:w-[440px] flex flex-col gap-4" onSubmit={handleSubscribe}>
              <div className="relative">
                <input
                  type="email"
                  required
                  disabled={subscribed}
                  placeholder="Enter your email address..."
                  className="w-full rounded-2xl bg-cream/50 px-6 py-4 text-base text-ink placeholder:text-mute border border-border/60 focus:outline-none focus:border-gold focus:bg-white focus:ring-4 focus:ring-gold/10 transition-all shadow-inner disabled:opacity-50"
                />
              </div>
              <button
                disabled={subscribed}
                className="w-full group/btn rounded-2xl bg-cocoa-deep px-6 py-4 text-sm font-bold uppercase tracking-widest text-white transition-all hover:bg-ink hover:shadow-[0_10px_30px_rgba(44,30,22,0.2)] flex items-center justify-center gap-3 disabled:bg-green-600 disabled:text-white disabled:hover:shadow-none"
              >
                {subscribed ? (
                  <>
                    Subscribed <CheckCircle2 className="w-5 h-5" />
                  </>
                ) : (
                  <>
                    Subscribe Now
                    <ArrowRight className="w-4 h-4 transition-transform group-hover/btn:translate-x-1" />
                  </>
                )}
              </button>
              <p className="text-center text-[11px] text-mute/70 mt-1 uppercase tracking-wider">
                Unsubscribe at any time.
              </p>
            </form>
          </div>
        </div>
      </div>

      {/* Main Footer Content */}
      <footer className="relative z-10 text-cream/80 pt-4 pb-8">
        <div className="mx-auto max-w-7xl px-4 lg:px-8">
          <div className="grid gap-16 lg:gap-10 grid-cols-1 md:grid-cols-2 lg:grid-cols-12 mb-20">
            {/* Brand Column */}
            <div className="lg:col-span-4 lg:pr-12 flex flex-col items-center md:items-start text-center md:text-left">
              <Logo light />
              <p className="mt-8 text-sm text-cream/70 leading-loose max-w-sm">
                Your ultimate destination for premium lifestyle products. Handpicked for
                uncompromised quality and designed to elevate your everyday living.
              </p>
              <div className="mt-10 flex gap-5">
                {[
                  { Icon: Facebook, label: "Facebook" },
                  { Icon: Instagram, label: "Instagram" },
                  { Icon: Youtube, label: "Twitter" },
                ].map(({ Icon, label }) => (
                  <a
                    key={label}
                    href="#"
                    onClick={(e) => e.preventDefault()}
                    className="p-2 text-cream/50 transition-colors hover:text-gold"
                    aria-label={label}
                  >
                    <Icon className="h-5 w-5" />
                  </a>
                ))}
              </div>
            </div>

            {/* Links Columns */}
            <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-3 gap-10 md:gap-8 text-center sm:text-left">
              {cols.map((c) => (
                <div key={c.title}>
                  <div className="mb-6 text-xs font-bold tracking-[0.2em] text-cream uppercase">
                    {c.title}
                  </div>
                  <ul className="space-y-4 text-sm text-cream/60">
                    {c.items.map((it) => (
                      <li key={it.name}>
                        {it.path === "#" ? (
                          <span className="inline-block cursor-pointer transition-all hover:text-gold hover:translate-x-1">
                            {it.name}
                          </span>
                        ) : (
                          <Link
                            to={it.path as never}
                            className="inline-block transition-all hover:text-gold hover:translate-x-1"
                          >
                            {it.name}
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>

          {/* Bottom Bar */}
          <div className="flex flex-col lg:flex-row items-center justify-between gap-8 border-t border-white/10 pt-8 text-xs text-cream/40">
            <div className="flex flex-col sm:flex-row items-center gap-6 sm:gap-10">
              <div>© {new Date().getFullYear()} Aronnoo Store. All rights reserved.</div>
              <div className="flex gap-6">
                <span className="hover:text-cream transition-colors cursor-pointer">
                  Privacy Policy
                </span>
                <span className="hover:text-cream transition-colors cursor-pointer">
                  Terms of Service
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-6">
              <div className="flex items-center gap-2 text-cream/60 bg-white/5 px-5 py-2.5 rounded-full border border-white/5 shadow-sm">
                <ShieldCheck className="h-4 w-4 text-green-400" />
                <span className="font-semibold tracking-widest uppercase text-[10px]">
                  Secure SSL Checkout
                </span>
              </div>

              <a
                href="https://www.aronnoo.com"
                className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-transparent px-6 py-2.5 text-xs font-medium text-cream/70 transition-all hover:border-gold/50 hover:bg-white/5 hover:text-gold"
              >
                <Globe className="h-4 w-4" /> Global Store
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
