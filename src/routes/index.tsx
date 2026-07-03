import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import {
  Search, User, ShoppingBag, ChevronDown, ArrowRight, Heart, Star,
  ShieldCheck, Truck, RotateCcw, Award, Leaf, Menu, X, Mail, Globe,
  Facebook, Instagram, Youtube, ChevronLeft, ChevronRight,
} from "lucide-react";
import heroAsset from "@/assets/hero-collage.png.asset.json";
const heroImg = heroAsset.url;
import pHandbag from "@/assets/p-handbag.jpg";
import pWatch from "@/assets/p-watch.jpg";
import pPerfume from "@/assets/p-perfume.jpg";
import pHeadphones from "@/assets/p-headphones.jpg";
import pVase from "@/assets/p-vase.jpg";
import pSerum from "@/assets/p-serum.jpg";
import pLamp from "@/assets/p-lamp.jpg";
import pBottle from "@/assets/p-bottle.jpg";
import promoBgAsset from "@/assets/promo-bg.png.asset.json";
const promoBg = promoBgAsset.url;

export const Route = createFileRoute("/")({ component: Index });

const nav = ["Home", "Shop", "Categories", "New Arrivals", "Best Sellers", "About", "Contact"];

const categories = [
  { name: "Women Fashion", img: pHandbag },
  { name: "Men Fashion", img: pWatch },
  { name: "Beauty & Skincare", img: pSerum },
  { name: "Home & Decor", img: pVase },
  { name: "Tech & Gadgets", img: pHeadphones },
  { name: "Accessories", img: pWatch },
  { name: "Daily Essentials", img: pBottle },
  { name: "More Categories", img: pLamp },
];

const products = [
  { name: "Luxe Leather Handbag", price: 89.99, rating: 4.5, reviews: 128, img: pHandbag },
  { name: "Minimalist Watch", price: 59.99, rating: 5, reviews: 96, img: pWatch },
  { name: "Aurora Eau de Parfum", price: 49.99, rating: 4.5, reviews: 213, img: pPerfume },
  { name: "Wireless Over-Ear Headphones", price: 79.99, rating: 4, reviews: 178, img: pHeadphones },
  { name: "Ceramic Home Vase", price: 34.99, rating: 4.5, reviews: 74, img: pVase },
  { name: "Revive Face Serum", price: 27.99, rating: 4.5, reviews: 155, img: pSerum },
  { name: "Smart LED Lamp", price: 29.99, rating: 4.5, reviews: 201, img: pLamp },
  { name: "Stainless Steel Bottle", price: 19.99, rating: 4.5, reviews: 88, img: pBottle },
];

const testimonials = [
  { name: "Sarah J.", initials: "SJ", text: "Aronnoo Store is my go-to for everything! Amazing quality and super fast delivery." },
  { name: "James L.", initials: "JL", text: "Great variety of products and the customer service is top-notch. Highly recommend." },
  { name: "Priya M.", initials: "PM", text: "Love the packaging and the attention to detail. Will definitely shop again." },
  { name: "Daniel K.", initials: "DK", text: "Finally found a store that combines style, quality, and great prices." },
];

function Stars({ rating }: { rating: number }) {
  return (
    <div className="flex items-center gap-0.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <Star
          key={i}
          className={`h-3.5 w-3.5 ${i < Math.round(rating) ? "fill-gold text-gold" : "fill-transparent text-gold/40"}`}
        />
      ))}
    </div>
  );
}

function Logo({ light = false }: { light?: boolean }) {
  return (
    <div className={`font-display leading-none ${light ? "text-cream" : "text-cocoa"}`}>
      <div className="text-2xl tracking-wide">Aronnoo</div>
      <div className="text-xl tracking-[0.2em] opacity-90">Store</div>
    </div>
  );
}

function Header() {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-50 bg-gradient-to-b from-cocoa-deep to-cocoa text-cream/90 shadow-lg">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-4 py-4 lg:px-8">
        <Logo light />
        <nav className="hidden items-center gap-8 lg:flex">
          {nav.map((item, i) => (
            <a
              key={item}
              href="#"
              className={`relative flex items-center gap-1 text-sm font-medium transition-colors hover:text-cream ${i === 0 ? "text-cream" : ""}`}
            >
              {item}
              {item === "Categories" && <ChevronDown className="h-3.5 w-3.5" />}
              {i === 0 && <span className="absolute -bottom-1.5 left-0 h-px w-full bg-cream" />}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-4">
          <button className="hidden text-cream/80 transition hover:text-cream sm:block" aria-label="Search">
            <Search className="h-5 w-5" />
          </button>
          <button className="hidden text-cream/80 transition hover:text-cream sm:block" aria-label="Account">
            <User className="h-5 w-5" />
          </button>
          <button className="relative text-cream/80 transition hover:text-cream" aria-label="Cart">
            <ShoppingBag className="h-5 w-5" />
            <span className="absolute -right-2 -top-2 grid h-5 w-5 place-items-center rounded-full bg-gold text-[10px] font-bold text-cocoa-deep">2</span>
          </button>
          <button className="lg:hidden" onClick={() => setOpen(!open)} aria-label="Menu">
            {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>
      </div>
      {open && (
        <div className="border-t border-cream/10 lg:hidden">
          <nav className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-3">
            {nav.map((item) => (
              <a key={item} href="#" className="rounded-md px-3 py-2 text-sm font-medium text-cream/90 hover:bg-cream/5">
                {item}
              </a>
            ))}
          </nav>
        </div>
      )}
    </header>
  );
}

function Hero() {
  return (
    <section className="relative overflow-hidden bg-gradient-to-br from-cocoa-deep via-cocoa to-cocoa-deep text-cream">
      <div className="pointer-events-none absolute inset-0 opacity-20 [background:radial-gradient(circle_at_20%_30%,var(--color-gold)_0%,transparent_40%)]" />
      <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 lg:grid-cols-2 lg:gap-8 lg:px-8 lg:py-20">
        <div className="max-w-xl">
          <p className="mb-5 text-xs font-medium uppercase tracking-[0.25em] text-gold-soft">
            Premium Picks. Everyday Excellence.
          </p>
          <h1 className="font-display text-5xl leading-[1.05] text-cream sm:text-6xl lg:text-[68px]">
            Everything You Love,
            <br />
            All in <span className="italic text-gold">One Place.</span>
          </h1>
          <p className="mt-6 max-w-md text-base leading-relaxed text-cream/75">
            Discover a world of lifestyle products—from fashion &amp; beauty to home, tech, and daily essentials. Handpicked for quality, designed for you.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#products" className="group inline-flex items-center gap-2 rounded-full bg-cream px-6 py-3 text-sm font-semibold text-cocoa-deep shadow-lg shadow-black/20 transition hover:bg-gold hover:text-cocoa-deep">
              Shop Now <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
            </a>
            <a href="#categories" className="inline-flex items-center gap-2 rounded-full border border-cream/40 px-6 py-3 text-sm font-semibold text-cream transition hover:border-cream hover:bg-cream/5">
              Explore Collection
            </a>
          </div>
          <div className="mt-10 flex flex-wrap gap-x-8 gap-y-4 text-xs">
            {[
              { icon: Award, t: "High Quality", s: "Products" },
              { icon: User, t: "Trusted by", s: "10K+ Customers" },
              { icon: Globe, t: "Worldwide", s: "Shipping" },
            ].map(({ icon: Icon, t, s }) => (
              <div key={t} className="flex items-center gap-2 text-cream/85">
                <Icon className="h-5 w-5 text-gold" />
                <div className="leading-tight">
                  <div className="font-semibold">{t}</div>
                  <div className="text-cream/60">{s}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative">
          <img
            src={heroImg}
            alt="Curated premium lifestyle products collection"
            width={1280}
            height={960}
            className="w-full rounded-3xl object-cover shadow-2xl shadow-black/40"
          />
          <div className="absolute right-3 top-3 grid h-24 w-24 place-items-center rounded-full border border-gold/60 bg-cocoa-deep/70 text-center text-[10px] font-semibold uppercase tracking-wider text-gold shadow-xl backdrop-blur sm:right-6 sm:top-6 sm:h-28 sm:w-28">
            <div>
              <Leaf className="mx-auto mb-1 h-4 w-4" />
              Curated for
              <br />
              Quality &amp; Style
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Categories() {
  return (
    <section id="categories" className="bg-cream py-16 lg:py-20">
      <div className="mx-auto max-w-7xl px-4 lg:px-8">
        <div className="mb-8 flex items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-3xl text-ink sm:text-4xl">Shop by Category</h2>
            <a href="#" className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-mute hover:text-cocoa">
              View all categories <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-8">
          {categories.map((c) => (
            <a key={c.name} href="#" className="group flex flex-col items-center rounded-2xl border border-border/60 bg-beige/60 p-4 text-center transition hover:-translate-y-1 hover:border-gold/40 hover:bg-beige hover:shadow-lg hover:shadow-cocoa/10">
              <div className="mb-3 aspect-square w-full overflow-hidden rounded-xl bg-cream">
                <img src={c.img} alt={c.name} loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" />
              </div>
              <div className="text-xs font-semibold text-ink sm:text-sm">{c.name}</div>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}

function ProductCard({ p }: { p: (typeof products)[number] }) {
  return (
    <div className="group relative flex flex-col overflow-hidden rounded-2xl border border-border/60 bg-card p-3 transition hover:-translate-y-1 hover:shadow-xl hover:shadow-cocoa/10">
      <button aria-label="Wishlist" className="absolute right-5 top-5 z-10 grid h-8 w-8 place-items-center rounded-full bg-cream/90 text-mute shadow transition hover:text-cocoa">
        <Heart className="h-4 w-4" />
      </button>
      <div className="aspect-square overflow-hidden rounded-xl bg-beige/50">
        <img src={p.img} alt={p.name} loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" />
      </div>
      <div className="mt-3 px-1">
        <h3 className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold text-ink">{p.name}</h3>
        <div className="mt-1.5 flex items-center gap-1.5">
          <Stars rating={p.rating} />
          <span className="text-xs text-mute">({p.reviews})</span>
        </div>
        <div className="mt-1.5 text-base font-bold text-cocoa">${p.price.toFixed(2)}</div>
      </div>
    </div>
  );
}

function BestSellers() {
  return (
    <section id="products" className="bg-cream pb-16 lg:pb-20">
      <div className="mx-auto max-w-7xl px-4 lg:px-8">
        <div className="mb-8 flex items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-3xl text-ink sm:text-4xl">Best Sellers</h2>
            <a href="#" className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-mute hover:text-cocoa">
              View all products <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>
          <button aria-label="Next" className="hidden h-11 w-11 place-items-center rounded-full bg-cocoa text-cream shadow-lg transition hover:bg-cocoa-deep sm:grid">
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-8">
          {products.map((p) => <ProductCard key={p.name} p={p} />)}
        </div>
      </div>
    </section>
  );
}

function PromoBanner() {
  return (
    <section className="bg-cream pb-16 lg:pb-20">
      <div className="mx-auto max-w-7xl px-4 lg:px-8">
        <div
          className="group relative overflow-hidden rounded-3xl bg-cocoa-deep shadow-2xl shadow-cocoa/20 ring-1 ring-gold/20"
          style={{
            backgroundImage: `url(${promoBg})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        >
          {/* Readability overlay — darker on the sides where copy sits, transparent center to let the gift boxes show */}
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(30,12,6,0.55)_0%,rgba(30,12,6,0.25)_35%,rgba(30,12,6,0.25)_65%,rgba(30,12,6,0.55)_100%)]" />
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,rgba(20,8,4,0.35)_100%)]" />
          {/* Golden shimmer sweep on hover */}
          <div className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-gold/15 to-transparent opacity-0 transition-all duration-1000 group-hover:left-full group-hover:opacity-100" />

          <div className="relative grid items-center gap-8 px-6 py-12 text-center sm:px-12 sm:py-16 md:py-20">
            <div className="mx-auto max-w-2xl text-cream">
              <div className="inline-flex items-center gap-2 rounded-full border border-gold/40 bg-cocoa-deep/40 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.3em] text-gold backdrop-blur">
                <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-gold" />
                Limited Time Offer
              </div>
              <h3 className="mt-5 font-display text-4xl leading-tight text-cream sm:text-5xl md:text-6xl">
                Up to <span className="italic text-gold">30% Off</span> Sitewide
              </h3>
              <p className="mt-3 text-sm text-cream/75 sm:text-base">
                Premium products. Unbeatable prices. Ends soon — treat yourself or someone special.
              </p>
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <a
                  href="#products"
                  className="group/btn inline-flex items-center gap-2 rounded-full bg-gold px-7 py-3.5 text-sm font-semibold text-cocoa-deep shadow-lg shadow-black/30 transition hover:bg-gold-soft hover:shadow-xl"
                >
                  Shop the Sale
                  <ArrowRight className="h-4 w-4 transition group-hover/btn:translate-x-1" />
                </a>
                <a
                  href="#"
                  className="inline-flex items-center gap-2 rounded-full border border-cream/30 px-7 py-3.5 text-sm font-semibold text-cream backdrop-blur transition hover:border-gold hover:text-gold"
                >
                  View Gift Guide
                </a>
              </div>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[11px] uppercase tracking-widest text-cream/60">
                <span className="flex items-center gap-1.5"><Leaf className="h-3 w-3 text-gold" /> Free gift wrapping</span>
                <span className="hidden h-3 w-px bg-cream/20 sm:block" />
                <span className="flex items-center gap-1.5"><Truck className="h-3 w-3 text-gold" /> Free shipping over $50</span>
                <span className="hidden h-3 w-px bg-cream/20 sm:block" />
                <span className="flex items-center gap-1.5"><ShieldCheck className="h-3 w-3 text-gold" /> Secure checkout</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Benefits() {
  const items = [
    { icon: Truck, t: "Fast & Reliable Delivery", s: "Get your orders quickly, wherever you are." },
    { icon: ShieldCheck, t: "Secure Payment", s: "100% safe & encrypted payments." },
    { icon: RotateCcw, t: "Easy Returns", s: "Hassle-free returns within 30 days." },
    { icon: Award, t: "Quality Guaranteed", s: "We stand by the quality of our products." },
  ];
  return (
    <section className="bg-cream pb-16 lg:pb-20">
      <div className="mx-auto max-w-7xl px-4 lg:px-8">
        <div className="grid divide-y divide-border rounded-2xl border border-border bg-beige/50 md:grid-cols-4 md:divide-x md:divide-y-0">
          {items.map(({ icon: Icon, t, s }) => (
            <div key={t} className="flex items-center gap-4 p-6">
              <Icon className="h-8 w-8 shrink-0 text-cocoa" />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-ink">{t}</div>
                <div className="mt-0.5 text-xs text-mute">{s}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Testimonials() {
  return (
    <section className="bg-cream pb-16 lg:pb-20">
      <div className="mx-auto max-w-7xl px-4 lg:px-8">
        <div className="mb-8 flex items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-3xl text-ink sm:text-4xl">What Our Customers Say</h2>
            <p className="mt-2 text-sm text-mute">Real reviews from real people.</p>
          </div>
          <div className="flex gap-2">
            <button aria-label="Prev" className="grid h-10 w-10 place-items-center rounded-full border border-border bg-beige text-cocoa transition hover:bg-cocoa hover:text-cream"><ChevronLeft className="h-4 w-4" /></button>
            <button aria-label="Next" className="grid h-10 w-10 place-items-center rounded-full bg-cocoa text-cream transition hover:bg-cocoa-deep"><ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {testimonials.map((t) => (
            <div key={t.name} className="rounded-2xl border border-border/60 bg-card p-5 shadow-sm">
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 place-items-center rounded-full bg-cocoa font-semibold text-cream">{t.initials}</div>
                <div>
                  <div className="text-sm font-semibold text-ink">{t.name}</div>
                  <Stars rating={5} />
                </div>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-mute">&ldquo;{t.text}&rdquo;</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Newsletter() {
  return (
    <section className="bg-gradient-to-r from-cocoa-deep to-cocoa text-cream">
      <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 py-12 md:grid-cols-2 lg:px-8">
        <div className="flex items-center gap-4">
          <div className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-cream/10 text-gold">
            <Mail className="h-6 w-6" />
          </div>
          <div>
            <h3 className="font-display text-2xl sm:text-3xl">Join the Aronnoo Community</h3>
            <p className="mt-1 text-sm text-cream/70">Subscribe for exclusive offers, new arrivals, and lifestyle inspiration.</p>
          </div>
        </div>
        <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => e.preventDefault()}>
          <input
            type="email"
            required
            placeholder="Enter your email address"
            className="w-full rounded-full bg-cream px-5 py-3 text-sm text-ink placeholder:text-mute focus:outline-none focus:ring-2 focus:ring-gold"
          />
          <button className="shrink-0 rounded-full bg-gold px-6 py-3 text-sm font-semibold text-cocoa-deep transition hover:bg-gold-soft">
            Subscribe
          </button>
        </form>
      </div>
    </section>
  );
}

function Footer() {
  const cols = [
    { title: "Shop", items: ["All Products", "New Arrivals", "Best Sellers", "On Sale"] },
    { title: "Categories", items: ["Women Fashion", "Men Fashion", "Beauty & Skincare", "Home & Decor", "Tech & Gadgets", "Accessories", "Daily Essentials"] },
    { title: "Customer Care", items: ["Contact Us", "Shipping & Delivery", "Returns & Exchanges", "FAQs", "Track Your Order"] },
    { title: "About Us", items: ["Our Story", "Careers", "Blogs", "Terms & Conditions", "Privacy Policy"] },
  ];
  return (
    <footer className="bg-cocoa-deep text-cream/80">
      <div className="mx-auto max-w-7xl px-4 py-14 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <Logo light />
            <p className="mt-4 max-w-xs text-sm text-cream/60">
              Your one-stop destination for premium lifestyle products across fashion, beauty, home, tech, and more.
            </p>
            <div className="mt-5 flex gap-2">
              {[Facebook, Instagram, Youtube].map((Icon, i) => (
                <a key={i} href="#" className="grid h-9 w-9 place-items-center rounded-full bg-cream/10 text-cream transition hover:bg-gold hover:text-cocoa-deep" aria-label="Social">
                  <Icon className="h-4 w-4" />
                </a>
              ))}
            </div>
          </div>
          {cols.map((c) => (
            <div key={c.title}>
              <div className="mb-4 text-sm font-semibold text-cream">{c.title}</div>
              <ul className="space-y-2 text-sm text-cream/60">
                {c.items.map((it) => (
                  <li key={it}><a href="#" className="transition hover:text-gold">{it}</a></li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-12 grid gap-6 border-t border-cream/10 pt-8 md:grid-cols-2">
          <div>
            <div className="text-sm font-semibold text-cream">We&rsquo;re Here to Help</div>
            <div className="mt-2 space-y-1 text-sm text-cream/70">
              <div>support@aronnoo.com</div>
              <div>+1 (555) 123-4567</div>
              <div>Mon – Fri: 9AM – 6PM (EST)</div>
            </div>
          </div>
          <div className="md:text-right">
            <a href="https://www.aronnoo.com" className="inline-flex items-center gap-2 rounded-full border border-cream/30 px-5 py-2.5 text-sm font-medium text-cream transition hover:border-gold hover:text-gold">
              <Globe className="h-4 w-4" /> www.aronnoo.com
            </a>
          </div>
        </div>

        <div className="mt-10 border-t border-cream/10 pt-6 text-center text-xs text-cream/50">
          © 2025 Aronnoo Store. All rights reserved.
        </div>
      </div>
    </footer>
  );
}

function Index() {
  return (
    <div className="min-h-screen bg-cream">
      <Header />
      <main>
        <Hero />
        <Categories />
        <BestSellers />
        <PromoBanner />
        <Benefits />
        <Testimonials />
        <Newsletter />
      </main>
      <Footer />
    </div>
  );
}
