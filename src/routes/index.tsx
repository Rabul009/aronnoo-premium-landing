import { createFileRoute, Link } from "@tanstack/react-router";
import { lazy, Suspense, useState, useEffect } from "react";
import { motion, AnimatePresence } from "../lib/motion-lite";
import {
  User,
  ShoppingBag,
  ArrowRight,
  Heart,
  Star,
  ShieldCheck,
  Truck,
  RotateCcw,
  Award,
  Leaf,
  Globe,
  Instagram,
  ChevronLeft,
  ChevronRight,
  ShoppingCart,
} from "lucide-react";
import { insforge } from "../lib/insforge";
import { useAuth } from "../lib/auth";
import { useCartStore } from "../store/cartStore";
import { useWishlistStore } from "../store/wishlistStore";
import { Product as GlobalProduct } from "../types";

const AddProductForm = lazy(() =>
  import("../components/AddProductForm").then((module) => ({
    default: module.AddProductForm,
  })),
);

const heroImg = "/assets/hero-bg-custom.webp";
const pHandbag = "/assets/p-handbag.webp";
const pWatch = "/assets/p-watch.webp";
const pPerfume = "/assets/p-perfume.webp";
const pHeadphones = "/assets/p-headphones.webp";
const pVase = "/assets/p-vase.webp";
const pSerum = "/assets/p-serum.webp";
const pLamp = "/assets/p-lamp.webp";
const pBottle = "/assets/p-bottle.webp";
const promoBg = "/generated_promo_bg.webp";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Aronnoo Store | Home" },
      {
        name: "description",
        content:
          "Discover a world of curated premium lifestyle products at Aronnoo Store. Shop the best in fashion, beauty, home decor, and tech.",
      },
      { property: "og:title", content: "Aronnoo Store | Curated Premium Lifestyle Products" },
      {
        property: "og:description",
        content: "Shop the best in fashion, beauty, home decor, and tech.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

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

const fallbackProducts: Product[] = [
  {
    id: "fb-1",
    name: "Luxe Leather Handbag",
    price: 89.99,
    rating: 4.5,
    reviews: 128,
    stock: 10,
    img: pHandbag,
    images: [pHandbag],
  },
  {
    id: "fb-2",
    name: "Minimalist Watch",
    price: 59.99,
    rating: 5,
    reviews: 96,
    stock: 10,
    img: pWatch,
    images: [pWatch],
  },
  {
    id: "fb-3",
    name: "Aurora Eau de Parfum",
    price: 49.99,
    rating: 4.5,
    reviews: 213,
    stock: 10,
    img: pPerfume,
    images: [pPerfume],
  },
  {
    id: "fb-4",
    name: "Wireless Over-Ear Headphones",
    price: 79.99,
    rating: 4.8,
    reviews: 89,
    stock: 10,
    img: pHeadphones,
    images: [pHeadphones],
  },
  {
    id: "fb-5",
    name: "Ceramic Home Vase",
    price: 34.99,
    rating: 4.5,
    reviews: 74,
    stock: 10,
    img: pVase,
    images: [pVase],
  },
  {
    id: "fb-6",
    name: "Revive Face Serum",
    price: 27.99,
    rating: 4.5,
    reviews: 155,
    stock: 10,
    img: pSerum,
    images: [pSerum],
  },
  {
    id: "fb-7",
    name: "Smart LED Lamp",
    price: 29.99,
    rating: 4.5,
    reviews: 201,
    stock: 10,
    img: pLamp,
    images: [pLamp],
  },
  {
    id: "fb-8",
    name: "Stainless Steel Bottle",
    price: 19.99,
    rating: 4.5,
    reviews: 88,
    stock: 10,
    img: pBottle,
    images: [pBottle],
  },
];

const testimonials = [
  {
    name: "Sarah J.",
    initials: "SJ",
    text: "Aronnoo Store is my go-to for everything! Amazing quality and super fast delivery.",
  },
  {
    name: "James L.",
    initials: "JL",
    text: "Great variety of products and the customer service is top-notch. Highly recommend.",
  },
  {
    name: "Priya M.",
    initials: "PM",
    text: "Love the packaging and the attention to detail. Will definitely shop again.",
  },
  {
    name: "Daniel K.",
    initials: "DK",
    text: "Finally found a store that combines style, quality, and great prices.",
  },
];

// Motion Variants
const fadeUp = {
  hidden: { opacity: 0, y: 40 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.7, ease: [0.22, 1, 0.36, 1] } },
};

const staggerContainer = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.1 } },
};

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

function Hero() {
  return (
    <section className="relative overflow-hidden bg-cocoa-deep text-cream">
      <motion.img
        initial={{ scale: 1.1 }}
        animate={{ scale: 1 }}
        transition={{ duration: 10, ease: "easeOut" }}
        src={heroImg}
        alt="Curated premium lifestyle products collection"
        fetchPriority="high"
        decoding="sync"
        className="absolute inset-0 h-full w-full object-cover object-[85%_center] md:object-right"
      />
      <div className="absolute inset-0 bg-gradient-to-r from-cocoa-deep/95 via-cocoa-deep/80 md:via-cocoa-deep/60 to-transparent w-full md:w-2/3 lg:w-1/2" />
      <div className="pointer-events-none absolute inset-0 opacity-20 [background:radial-gradient(circle_at_20%_30%,var(--color-gold)_0%,transparent_40%)]" />

      <motion.div
        variants={staggerContainer}
        initial="hidden"
        animate="visible"
        className="relative mx-auto flex min-h-[480px] md:min-h-[550px] max-w-7xl items-center px-4 py-16 sm:py-20 lg:min-h-[750px] lg:px-8"
      >
        <div className="max-w-xl">
          <motion.p
            variants={fadeUp}
            className="mb-4 sm:mb-5 text-[10px] sm:text-xs font-medium uppercase tracking-[0.25em] text-gold-soft"
          >
            Premium Picks. Everyday Excellence.
          </motion.p>
          <motion.h1
            variants={fadeUp}
            className="font-display text-[32px] leading-[1.1] text-cream sm:text-5xl lg:text-[68px] lg:leading-[1.05]"
          >
            Everything You Love,
            <br />
            All in <span className="italic text-gold">One Place.</span>
          </motion.h1>
          <motion.p
            variants={fadeUp}
            className="mt-4 sm:mt-6 max-w-md text-sm sm:text-base leading-relaxed text-cream/90"
          >
            Discover a world of lifestyle products—from fashion & beauty to home, tech, and
            daily essentials. Handpicked for quality, designed for you.
          </motion.p>
          <motion.div
            variants={fadeUp}
            className="mt-6 sm:mt-8 flex flex-col sm:flex-row items-start sm:items-center flex-wrap gap-3"
          >
            <Link
              to="/shop"
              search={{ category: undefined, q: undefined }}
              className="group inline-flex items-center justify-center gap-2 rounded-full bg-cream px-6 py-3.5 sm:py-3 text-sm font-semibold text-cocoa-deep shadow-lg shadow-black/20 transition hover:bg-gold hover:text-cocoa-deep active:scale-95"
            >
              Shop Now <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
            </Link>
            <Link
              to="/categories"
              className="inline-flex items-center justify-center gap-2 rounded-full border border-cream/40 px-6 py-3.5 sm:py-3 text-sm font-semibold text-cream transition hover:border-cream hover:bg-cream/10 backdrop-blur-sm active:scale-95"
            >
              Explore Collection
            </Link>
          </motion.div>
          <motion.div
            variants={fadeUp}
            className="mt-8 sm:mt-10 flex flex-wrap gap-x-6 sm:gap-x-8 gap-y-4 text-[11px] sm:text-xs"
          >
            {[
              { icon: Award, t: "High Quality", s: "Products" },
              { icon: User, t: "Trusted by", s: "10K+ Customers" },
              { icon: Globe, t: "Worldwide", s: "Shipping" },
            ].map(({ icon: Icon, t, s }) => (
              <div key={t} className="flex items-center gap-2 text-cream/95">
                <Icon className="h-4 w-4 sm:h-5 sm:w-5 text-gold" />
                <div className="leading-tight">
                  <div className="font-semibold">{t}</div>
                  <div className="text-cream/70">{s}</div>
                </div>
              </div>
            ))}
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0, scale: 0.8, rotate: -10 }}
          animate={{ opacity: 1, scale: 1, rotate: 0 }}
          transition={{ duration: 0.8, delay: 0.6 }}
          className="absolute bottom-6 right-6 hidden h-28 w-28 place-items-center rounded-full border border-gold/40 bg-cocoa-deep/60 text-center text-[10px] font-semibold uppercase tracking-wider text-gold shadow-2xl backdrop-blur-md md:grid hover:scale-105 transition-transform"
        >
          <div>
            <Leaf className="mx-auto mb-1 h-4 w-4 animate-pulse" />
            Curated for
            <br />
            Quality & Style
          </div>
        </motion.div>
      </motion.div>
    </section>
  );
}

function BrandStory() {
  return (
    <section className="bg-cream py-16 lg:py-24 overflow-hidden relative">
      <div className="mx-auto max-w-7xl px-4 lg:px-8">
        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: "-100px" }}
          variants={staggerContainer}
          className="grid md:grid-cols-2 gap-12 lg:gap-20 items-center"
        >
          <motion.div variants={fadeUp} className="relative">
            <div className="aspect-[4/5] rounded-3xl overflow-hidden ring-1 ring-border shadow-2xl shadow-cocoa/10">
              <img src={pVase} alt="Aronnoo Craftsmanship" className="w-full h-full object-cover" />
            </div>
            <motion.div
              whileHover={{ scale: 1.05 }}
              className="absolute -bottom-6 -right-6 bg-beige/90 backdrop-blur-md p-6 rounded-2xl shadow-xl border border-border/50 max-w-xs hidden sm:block"
            >
              <Award className="h-8 w-8 text-gold mb-3" />
              <h4 className="font-display text-xl mb-1 text-ink">The Aronnoo Difference</h4>
              <p className="text-xs text-mute leading-relaxed">
                Handcrafted elegance meets sustainable sourcing for a guilt-free luxury experience.
              </p>
            </motion.div>
          </motion.div>

          <div className="max-w-xl">
            <motion.div
              variants={fadeUp}
              className="flex items-center gap-2 text-gold font-semibold tracking-widest text-xs uppercase mb-4"
            >
              <span className="w-8 h-px bg-gold"></span>
              Our Story
            </motion.div>
            <motion.h2
              variants={fadeUp}
              className="font-display text-4xl sm:text-5xl text-ink leading-[1.1] mb-6"
            >
              Elevating Your <span className="italic text-gold">Everyday Space</span>
            </motion.h2>
            <motion.p variants={fadeUp} className="text-mute leading-relaxed mb-6">
              At Aronnoo, we believe that the objects surrounding you should inspire joy and
              purpose. Every product in our collection is carefully vetted for uncompromised
              quality, timeless design, and ethical origins.
            </motion.p>
            <motion.p variants={fadeUp} className="text-mute leading-relaxed mb-8">
              From our artisan-crafted home decor to our premium lifestyle accessories, we bring you
              the pinnacle of modern luxury without the exorbitant price tag.
            </motion.p>
            <motion.a
              variants={fadeUp}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={(e: React.MouseEvent) => e.preventDefault()}
              className="inline-flex items-center gap-2 border-b border-ink pb-1 font-medium text-ink hover:text-cocoa transition-colors cursor-pointer"
            >
              Read Full Story <ArrowRight className="h-4 w-4" />
            </motion.a>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

function FeaturedCollection({ products }: { products: Product[] }) {
  const displayProducts = products.length > 0 ? products.slice(0, 2) : fallbackProducts.slice(1, 3);
  const addItem = useCartStore((state) => state.addItem);
  const bundlePrice = displayProducts.reduce((sum, p) => sum + p.price, 0);

  return (
    <section className="bg-beige/40 py-16 lg:py-24">
      <div className="mx-auto max-w-7xl px-4 lg:px-8">
        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: "-100px" }}
          variants={staggerContainer}
          className="mb-10 text-center max-w-2xl mx-auto"
        >
          <motion.h2 variants={fadeUp} className="font-display text-3xl sm:text-4xl text-ink">
            Curated Looks
          </motion.h2>
          <motion.p variants={fadeUp} className="mt-3 text-mute">
            Explore handpicked styles for your modern lifestyle, designed to blend seamlessly into
            your aesthetic.
          </motion.p>
        </motion.div>

        <div className="grid lg:grid-cols-12 gap-6 lg:gap-8 h-full">
          {/* Left Column - Main Image */}
          <motion.div
            initial={{ opacity: 0, x: -30 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.7 }}
            className="lg:col-span-7 group relative rounded-3xl overflow-hidden aspect-[4/3] lg:aspect-auto ring-1 ring-border shadow-2xl"
          >
            <img
              src={pHandbag}
              alt="Featured Lookbook"
              className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-cocoa-deep via-cocoa-deep/40 to-transparent opacity-90"></div>

            <div className="absolute bottom-0 left-0 p-8 sm:p-12 w-full text-cream z-10">
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: 0.3 }}
              >
                <span className="bg-gold/90 backdrop-blur text-cocoa-deep text-[10px] sm:text-xs font-bold px-4 py-1.5 uppercase tracking-[0.2em] rounded-full mb-4 inline-block shadow-lg shadow-gold/20">
                  The Signature Bundle
                </span>
                <h3 className="font-display text-3xl sm:text-5xl mb-3 leading-[1.1] drop-shadow-md">
                  The <span className="italic font-light text-gold">Autumn</span> Elegance
                </h3>
                <p className="text-cream/90 text-sm sm:text-base max-w-md leading-relaxed drop-shadow">
                  A perfectly paired selection to elevate your seasonal wardrobe. Warm tones meet
                  exquisite craftsmanship.
                </p>
              </motion.div>
            </div>

            {/* Decorative elements */}
            <div className="absolute top-8 right-8 w-24 h-24 border border-cream/20 rounded-full flex items-center justify-center backdrop-blur-sm animate-[spin_20s_linear_infinite]">
              <span className="text-[8px] tracking-[0.3em] uppercase text-cream/80 text-center leading-tight rotate-12">
                Premium
                <br />
                Collection
              </span>
            </div>
          </motion.div>

          {/* Right Column - Bundle Details */}
          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true }}
            variants={staggerContainer}
            className="lg:col-span-5 bg-white/60 backdrop-blur-xl border border-white shadow-2xl rounded-3xl p-6 sm:p-8 flex flex-col h-full"
          >
            <motion.div variants={fadeUp} className="mb-6">
              <h4 className="font-display text-xl text-ink mb-1">Bundle Includes</h4>
              <p className="text-xs text-mute">2 items in this look</p>
            </motion.div>

            <div className="flex flex-col gap-4 flex-1">
              {displayProducts.map((p, i) => (
                <motion.div
                  variants={fadeUp}
                  key={p.id || p.name}
                  className="flex gap-4 p-3 rounded-2xl bg-white/50 border border-white/80 hover:bg-white hover:shadow-md transition-all group"
                >
                  <Link
                    to={p.id ? "/product/$id" : "/shop"}
                    params={p.id ? { id: p.id } : {}}
                    search={p.id ? undefined : {}}
                    className="w-24 h-24 sm:w-28 sm:h-28 shrink-0 rounded-xl overflow-hidden bg-beige block"
                  >
                    <img
                      src={p.images?.[0] || p.img}
                      alt={p.name}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-110 transition duration-500"
                    />
                  </Link>
                  <div className="flex flex-col justify-center flex-1">
                    <Link
                      to={p.id ? "/product/$id" : "/shop"}
                      params={p.id ? { id: p.id } : {}}
                      search={p.id ? undefined : {}}
                      className="text-xs font-semibold text-mute hover:text-cocoa transition-colors block"
                    >
                      <h4 className="font-semibold text-ink text-sm sm:text-base mb-1 group-hover:text-cocoa transition-colors">
                        {p.name}
                      </h4>
                    </Link>
                    <Stars rating={p.rating || 5} />
                    <div className="font-bold text-cocoa mt-2">৳{p.price.toFixed(2)}</div>
                  </div>
                </motion.div>
              ))}
            </div>

            <motion.div variants={fadeUp} className="mt-8 pt-6 border-t border-border/60">
              <div className="flex justify-between items-end mb-5 text-ink">
                <span className="font-medium text-sm">Bundle Total:</span>
                <div className="text-right">
                  <span className="text-xs text-mute line-through block mb-0.5">
                    ৳{(bundlePrice * 1.15).toFixed(2)}
                  </span>
                  <span className="font-display text-3xl font-bold text-cocoa leading-none">
                    ৳{bundlePrice.toFixed(2)}
                  </span>
                </div>
              </div>
              <motion.button
                onClick={() => {
                  displayProducts.forEach((p) => {
                    if (p.id) addItem({ ...p, id: p.id } as GlobalProduct, 1);
                  });
                }}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className="w-full flex items-center justify-center gap-2 bg-cocoa-deep text-cream py-4 rounded-xl font-semibold hover:bg-cocoa transition shadow-xl shadow-cocoa/20"
              >
                <ShoppingBag className="w-4 h-4" /> Add Bundle to Cart
              </motion.button>
            </motion.div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}

function Categories() {
  return (
    <section id="categories" className="bg-cream py-16 lg:py-24">
      <div className="mx-auto max-w-7xl px-4 lg:px-8">
        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: "-50px" }}
          variants={staggerContainer}
        >
          <div className="mb-8 flex items-end justify-between gap-4">
            <motion.div variants={fadeUp}>
              <h2 className="font-display text-3xl text-ink sm:text-4xl">Shop by Category</h2>
              <Link
                to="/categories"
                className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-mute hover:text-cocoa transition"
              >
                View all categories <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </motion.div>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-8">
            {categories.map((c) => (
              <motion.div variants={fadeUp} key={c.name}>
                <Link
                  to="/shop"
                  search={{ category: c.name, q: "" }}
                  className="group flex h-full flex-col items-center rounded-2xl border border-border/60 bg-beige/60 p-3 sm:p-4 text-center transition hover:-translate-y-1 hover:border-gold/40 hover:bg-beige hover:shadow-lg hover:shadow-cocoa/10 relative overflow-hidden block"
                >
                  <div className="mb-2 sm:mb-3 aspect-square w-full overflow-hidden rounded-xl bg-cream relative">
                    <img
                      src={c.img}
                      alt={c.name}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-110"
                    />
                    <div className="absolute inset-0 bg-cocoa-deep/10 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </div>
                  <div className="text-[11px] font-semibold leading-tight text-ink sm:text-sm mt-auto">
                    {c.name}
                  </div>
                </Link>
              </motion.div>
            ))}
          </div>
        </motion.div>
      </div>
    </section>
  );
}

interface Product {
  id?: string;
  name: string;
  price: number;
  rating?: number;
  reviews?: number;
  stock?: number;
  img: string;
  images?: string[];
}

function ProductCard({ p }: { p: Product }) {
  const { user } = useAuth();
  const { wishlistIds, toggleWishlist } = useWishlistStore();
  const addItem = useCartStore((state) => state.addItem);
  const isWished = p.id ? wishlistIds.includes(p.id) : false;

  return (
    <motion.div
      variants={fadeUp}
      className="group relative flex flex-col overflow-hidden rounded-2xl border border-border/60 bg-card p-2.5 sm:p-3 transition-all hover:shadow-xl hover:shadow-cocoa/10 hover:border-gold/30"
    >
      <motion.button
        onClick={() => p.id && toggleWishlist(p.id, user?.id)}
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.9 }}
        aria-label="Wishlist"
        className={`absolute right-4 top-4 sm:right-5 sm:top-5 z-10 grid h-7 w-7 sm:h-8 sm:w-8 place-items-center rounded-full bg-cream/90 shadow opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-all duration-300 hover:text-cocoa hover:bg-cream translate-x-0 lg:translate-x-4 lg:group-hover:translate-x-0 ${isWished ? "text-gold" : "text-mute"}`}
      >
        <Heart className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${isWished ? "fill-current" : ""}`} />
      </motion.button>
      <div className="aspect-square overflow-hidden rounded-xl bg-beige/50 relative">
        <Link
          to={p.id ? "/product/$id" : "/shop"}
          search={p.id ? undefined : {}}
          params={p.id ? { id: p.id } : {}}
          className="block w-full h-full"
        >
          <img
            src={p.img || (p.images ? p.images[0] : "")}
            alt={p.name}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
          />
        </Link>
        <div className="absolute inset-x-0 bottom-0 p-2 translate-y-0 lg:translate-y-full lg:group-hover:translate-y-0 transition-transform duration-300">
          <button
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (p.stock === 0) return;
              if (p.id) addItem({ ...p, id: p.id } as GlobalProduct);
            }}
            disabled={p.stock === 0}
            className={`w-full text-xs font-semibold py-2 rounded-lg flex items-center justify-center gap-1.5 transition active:scale-95 ${
              p.stock === 0
                ? "bg-slate-200 text-mute cursor-not-allowed"
                : "bg-cocoa/90 backdrop-blur text-cream hover:bg-cocoa-deep"
            }`}
          >
            {p.stock === 0 ? (
              "Out of Stock"
            ) : (
              <>
                <ShoppingCart className="w-3.5 h-3.5" /> Add to Cart
              </>
            )}
          </button>
        </div>
      </div>
      <div className="mt-3 px-1 flex-grow flex flex-col">
        <Link
          to={p.id ? "/product/$id" : "/shop"}
          search={p.id ? undefined : {}}
          params={p.id ? { id: p.id } : {}}
        >
          <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-ink mb-1 group-hover:text-cocoa transition-colors">
            {p.name}
          </h3>
        </Link>
        <div className="mt-auto">
          <div className="flex items-center gap-1.5 mb-1.5">
            <Stars rating={p.rating ?? 5} />
            <span className="text-[10px] sm:text-xs text-mute">({p.reviews})</span>
          </div>
          <div className="text-base font-bold text-cocoa">৳{p.price.toFixed(2)}</div>
        </div>
      </div>
    </motion.div>
  );
}

function BestSellers({
  products,
  loading,
  onProductAdded,
}: {
  products: Product[];
  loading: boolean;
  onProductAdded: () => void;
}) {
  const { user } = useAuth();
  const displayProducts = products.length > 0 ? products : fallbackProducts;
  const isLoading = loading && products.length === 0;

  return (
    <section id="products" className="bg-cream pb-16 lg:pb-24 pt-8">
      <div className="mx-auto max-w-7xl px-4 lg:px-8">
        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: "-50px" }}
          variants={staggerContainer}
        >
          <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-6">
            <motion.div variants={fadeUp}>
              <h2 className="font-display text-3xl text-ink sm:text-4xl">
                {user ? "Your Products" : "Best Sellers"}
              </h2>
              <p className="mt-2 text-sm text-mute">
                {user
                  ? "Manage your uploaded product records."
                  : "Discover our top-rated products."}
              </p>
            </motion.div>
            {user && (
              <Suspense fallback={null}>
                <AddProductForm onProductAdded={onProductAdded} />
              </Suspense>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-8">
            <AnimatePresence>
              {isLoading
                ? Array.from({ length: 8 }).map((_, i) => (
                    <motion.div
                      key={i}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="animate-pulse rounded-2xl bg-beige/50 p-3 h-64 border border-border/60"
                    ></motion.div>
                  ))
                : displayProducts.map((p) => <ProductCard key={p.id || p.name} p={p} />)}
            </AnimatePresence>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

function PromoBanner() {
  return (
    <section className="bg-cream pb-16 lg:pb-24">
      <div className="mx-auto max-w-7xl px-4 lg:px-8">
        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true }}
          variants={fadeUp}
          className="group relative overflow-hidden rounded-3xl bg-cocoa-deep shadow-2xl shadow-cocoa/20 ring-1 ring-gold/20"
        >
          <motion.img
            whileHover={{ scale: 1.05 }}
            transition={{ duration: 0.8 }}
            src={promoBg}
            alt="Promotion Background"
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover origin-center"
          />
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(30,12,6,0.55)_0%,rgba(30,12,6,0.25)_35%,rgba(30,12,6,0.25)_65%,rgba(30,12,6,0.55)_100%)]" />
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,rgba(20,8,4,0.35)_100%)]" />
          <div className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-gold/15 to-transparent opacity-0 transition-all duration-1000 group-hover:left-full group-hover:opacity-100" />

          <div className="relative grid items-center gap-8 px-6 py-12 text-center sm:px-12 sm:py-16 md:py-20 z-10">
            <motion.div
              variants={staggerContainer}
              initial="hidden"
              whileInView="visible"
              className="mx-auto max-w-2xl text-cream"
            >
              <Link
                to="/shop"
                search={{ category: undefined, q: undefined }}
                className="inline-flex items-center gap-2 rounded-full border border-gold/40 bg-cocoa-deep/40 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.3em] text-gold backdrop-blur shadow-lg hover:border-gold transition-all"
              >
                <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-gold" />
                Limited Time Offer
              </Link>
              <motion.h3
                variants={fadeUp}
                className="mt-4 sm:mt-5 font-display text-2xl leading-tight text-cream sm:text-5xl md:text-6xl drop-shadow-lg"
              >
                Up to <span className="italic text-gold">30% Off</span> Sitewide
              </motion.h3>
              <motion.p
                variants={fadeUp}
                className="mt-3 text-xs sm:text-sm text-cream/90 sm:text-base drop-shadow-md"
              >
                Premium products. Unbeatable prices. Ends soon — treat yourself or someone special.
              </motion.p>
              <motion.div
                variants={fadeUp}
                className="mt-6 sm:mt-7 flex flex-col sm:flex-row flex-wrap items-center justify-center gap-3"
              >
                <motion.a
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  href="#products"
                  className="group/btn inline-flex w-full sm:w-auto justify-center items-center gap-2 rounded-full bg-gold px-7 py-3.5 text-sm font-semibold text-cocoa-deep shadow-lg shadow-black/30 transition hover:bg-gold-soft hover:shadow-xl"
                >
                  Shop the Sale
                  <ArrowRight className="h-4 w-4 transition group-hover/btn:translate-x-1" />
                </motion.a>
                <motion.a
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={(e: React.MouseEvent) => e.preventDefault()}
                  className="inline-flex w-full sm:w-auto justify-center items-center gap-2 rounded-full border border-cream/30 px-7 py-3.5 text-sm font-semibold text-cream backdrop-blur transition hover:border-gold hover:text-gold hover:bg-cocoa-deep/50 cursor-pointer"
                >
                  View Gift Guide
                </motion.a>
              </motion.div>
              <motion.div
                variants={fadeUp}
                className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[10px] sm:text-[11px] uppercase tracking-widest text-cream/75 drop-shadow-sm"
              >
                <span className="flex items-center gap-1.5">
                  <Leaf className="h-3 w-3 text-gold" /> Free gift wrapping
                </span>
                <span className="hidden h-3 w-px bg-cream/20 sm:block" />
                <span className="flex items-center gap-1.5">
                  <Truck className="h-3 w-3 text-gold" /> Free shipping over ৳50
                </span>
                <span className="hidden h-3 w-px bg-cream/20 sm:block" />
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="h-3 w-3 text-gold" /> Secure checkout
                </span>
              </motion.div>
            </motion.div>
          </div>
        </motion.div>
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
    <section className="bg-cream pb-16 lg:pb-24">
      <div className="mx-auto max-w-7xl px-4 lg:px-8">
        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true }}
          variants={staggerContainer}
          className="grid divide-y divide-border rounded-2xl border border-border bg-beige/50 md:grid-cols-4 md:divide-x md:divide-y-0 shadow-sm"
        >
          {items.map(({ icon: Icon, t, s }) => (
            <motion.div
              variants={fadeUp}
              key={t}
              className="flex items-center gap-4 p-5 sm:p-6 group hover:bg-beige transition-colors"
            >
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-cream shadow-sm group-hover:scale-110 group-hover:shadow-md transition-all text-cocoa">
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-ink">{t}</div>
                <div className="mt-0.5 text-xs text-mute">{s}</div>
              </div>
            </motion.div>
          ))}
        </motion.div>
      </div>
    </section>
  );
}

function Testimonials() {
  const [tIdx, setTIdx] = useState(0);
  const pageSize = 4;
  const totalPages = Math.ceil(testimonials.length / pageSize);
  const visibleTestimonials = testimonials.slice(tIdx * pageSize, tIdx * pageSize + pageSize);

  return (
    <section className="bg-cream pb-16 lg:pb-24">
      <div className="mx-auto max-w-7xl px-4 lg:px-8">
        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: "-50px" }}
          variants={staggerContainer}
        >
          <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <motion.div variants={fadeUp}>
              <h2 className="font-display text-3xl text-ink sm:text-4xl">What Our Customers Say</h2>
              <p className="mt-2 text-sm text-mute">
                Real reviews from real people who love our products.
              </p>
            </motion.div>
            <motion.div variants={fadeUp} className="flex gap-2">
              <button
                aria-label="Prev"
                onClick={() => setTIdx((prev) => (prev - 1 + totalPages) % totalPages)}
                className="grid h-10 w-10 place-items-center rounded-full border border-border bg-beige text-cocoa transition hover:bg-cocoa hover:text-cream hover:scale-105 active:scale-95"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                aria-label="Next"
                onClick={() => setTIdx((prev) => (prev + 1) % totalPages)}
                className="grid h-10 w-10 place-items-center rounded-full bg-cocoa text-cream transition hover:bg-cocoa-deep hover:scale-105 active:scale-95 shadow-md shadow-cocoa/20"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </motion.div>
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {visibleTestimonials.map((t) => (
              <motion.div
                variants={fadeUp}
                whileHover={{ y: -5 }}
                key={t.name}
                className="rounded-2xl border border-border/60 bg-card p-5 shadow-sm hover:shadow-lg transition-all"
              >
                <div className="flex items-center gap-3">
                  <div className="grid h-10 w-10 place-items-center rounded-full bg-cocoa-deep font-semibold text-cream shadow-inner">
                    {t.initials}
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-ink">{t.name}</div>
                    <Stars rating={5} />
                  </div>
                </div>
                <p className="mt-4 text-sm leading-relaxed text-mute">&ldquo;{t.text}&rdquo;</p>
              </motion.div>
            ))}
          </div>
        </motion.div>
      </div>
    </section>
  );
}

function SocialFeed() {
  const images = [pHandbag, pWatch, pPerfume, pHeadphones, pVase, pSerum];

  return (
    <section className="bg-cream pb-16 lg:pb-24 overflow-hidden">
      <div className="mx-auto max-w-7xl px-4 lg:px-8">
        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true }}
          variants={staggerContainer}
        >
          <div className="text-center mb-10 max-w-lg mx-auto">
            <motion.h2
              variants={fadeUp}
              className="font-display text-3xl sm:text-4xl text-ink mb-3"
            >
              Join The Community
            </motion.h2>
            <motion.p variants={fadeUp} className="text-mute text-sm">
              Follow{" "}
              <span className="font-semibold text-cocoa">
                @aronnoo.store
              </span>{" "}
              for daily inspiration, exclusive drops, and behind-the-scenes content.
            </motion.p>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 lg:gap-4">
            {images.map((img, i) => (
              <motion.div
                variants={fadeUp}
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                key={i}
                className="group relative aspect-square rounded-2xl overflow-hidden bg-beige ring-1 ring-border shadow-sm block cursor-pointer"
              >
                <img
                  src={img}
                  alt="Social feed item"
                  className="w-full h-full object-cover transition duration-700 group-hover:scale-110"
                />
                <div className="absolute inset-0 bg-cocoa-deep/40 lg:bg-cocoa-deep/60 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition duration-300 flex items-center justify-center backdrop-blur-[1px] lg:backdrop-blur-[2px]">
                  <Instagram className="text-cream w-6 h-6 lg:w-8 lg:h-8 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 scale-100 lg:scale-50 lg:group-hover:scale-100 transition duration-300 delay-100" />
                </div>
              </motion.div>
            ))}
          </div>
        </motion.div>
      </div>
    </section>
  );
}

// ── PERFORMANCE: Global cache for home page products ──
let _cachedHomeProducts: Product[] | null = null;

function Index() {
  const [products, setProducts] = useState<Product[]>(_cachedHomeProducts || []);
  const [loading, setLoading] = useState(!_cachedHomeProducts);

  const fetchProducts = async () => {
    setLoading(true);
    try {
      const { data, error } = await insforge.database
        .from("products")
        .select("id,name,price,stock,image_url,images,created_at,category,is_active")
        .neq("is_active", false)
        .order("created_at", { ascending: false })
        .limit(8);
      if (error) throw error;
      if (data && data.length > 0) {
        const mapped = data.map((item: Record<string, unknown>) => ({
          ...item,
          id: item.id as string,
          name: item.name as string,
          price: Number(item.price),
          rating: 5,
          reviews: 1,
          stock: Number(item.stock) || 0,
          img: (item.image_url as string) || (item.images as string[])?.[0] || pHandbag,
        }));
        const finalProducts = mapped as Product[];
        _cachedHomeProducts = finalProducts;
        setProducts(finalProducts);
      } else {
        _cachedHomeProducts = [];
        setProducts([]);
      }
    } catch (err) {
      console.error("Failed to fetch products:", err);
      setProducts([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProducts();
  }, []);

  return (
    <div className="bg-cream selection:bg-gold/20 overflow-x-hidden">
      <Hero />
      <BrandStory />
      <FeaturedCollection products={products} />
      <Categories />
      <BestSellers products={products} loading={loading} onProductAdded={fetchProducts} />
      <PromoBanner />
      <Benefits />
      <Testimonials />
      <SocialFeed />
    </div>
  );
}
