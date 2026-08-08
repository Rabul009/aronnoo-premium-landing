import { useState, useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { ShoppingBag, Menu, X, ChevronRight, Shield, Heart } from "lucide-react";
import { useAuth } from "../lib/auth";
import { useCartStore } from "../store/cartStore";
import { useWishlistStore } from "../store/wishlistStore";

const nav = [
  { name: "Home", path: "/" },
  { name: "Shop", path: "/shop" },
  { name: "Categories", path: "/categories" },
  { name: "About", path: "/about" },
  { name: "Contact", path: "/contact" },
];

function Logo({ light = false }: { light?: boolean }) {
  return (
    <Link
      to="/"
      className={`font-display tap-target inline-flex flex-col justify-center leading-none shrink-0 ${light ? "text-cream" : "text-cocoa"}`}
    >
      <div className="text-xl sm:text-2xl tracking-normal">Aronnoo</div>
      <div className="text-sm sm:text-xl tracking-[0.16em] opacity-90">Store</div>
    </Link>
  );
}

export function Header() {
  const [open, setOpen] = useState(false);
  const { user, signOut } = useAuth();
  const totalItems = useCartStore((state) => state.totalItems());
  const wishlistIds = useWishlistStore((state) => state.wishlistIds);

  // Prevent scrolling when mobile menu is open
  useEffect(() => {
    if (open) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <header className="sticky top-0 z-50 bg-gradient-to-b from-cocoa-deep to-cocoa text-cream/90 shadow-lg">
      <div className="mx-auto flex h-16 sm:h-20 max-w-7xl items-center justify-between gap-3 px-4 lg:px-8">
        <Logo light />
        <nav className="hidden items-center gap-8 lg:flex">
          {nav.map((item) => (
            <Link
              key={item.name}
              to={item.path}
              className="relative flex min-h-11 items-center gap-1 text-sm font-medium transition-colors hover:text-cream focus-visible:rounded-lg [&.active]:text-cream [&.active]:after:absolute [&.active]:after:bottom-1 [&.active]:after:left-0 [&.active]:after:h-px [&.active]:after:w-full [&.active]:after:bg-cream"
            >
              {item.name}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2 sm:gap-4 shrink-0">
          {user ? (
            <div className="hidden sm:flex items-center gap-4 text-sm font-medium">
              <Link
                to="/account"
                className="inline-flex min-h-11 max-w-[160px] items-center rounded-full px-3 transition hover:bg-cream/10 hover:text-cream"
              >
                <span className="truncate">My orders</span>
              </Link>
              <button
                onClick={signOut}
                className="min-h-11 transition hover:text-cream border border-cream/30 px-4 rounded-full hover:bg-cream/10"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <Link
              to="/auth"
              className="hidden min-h-11 items-center sm:inline-flex transition hover:text-cream text-sm font-medium border border-cream/30 px-4 rounded-full hover:bg-cream/10 shrink-0"
            >
              Sign In
            </Link>
          )}

          {user?.role === "admin" && (
            <Link
              to="/admin"
              className="relative grid h-11 w-11 place-items-center text-gold hover:text-gold/80 transition shrink-0"
              aria-label="Admin Panel"
            >
              <Shield className="h-5 w-5" />
            </Link>
          )}

          <Link
            to="/wishlist"
            className="relative grid h-11 w-11 place-items-center text-cream/80 transition hover:text-cream shrink-0"
            aria-label="Wishlist"
          >
            <Heart className="h-5 w-5" />
            {wishlistIds.length > 0 && (
              <span className="absolute right-0 top-0 grid h-4 w-4 sm:h-5 sm:w-5 place-items-center rounded-full bg-gold text-[9px] sm:text-[10px] font-bold text-cocoa-deep">
                {wishlistIds.length}
              </span>
            )}
          </Link>

          <Link
            to="/cart"
            className="relative grid h-11 w-11 place-items-center text-cream/80 transition hover:text-cream shrink-0"
            aria-label="Cart"
          >
            <ShoppingBag className="h-5 w-5" />
            {totalItems > 0 && (
              <span className="absolute right-0 top-0 grid h-4 w-4 sm:h-5 sm:w-5 place-items-center rounded-full bg-gold text-[9px] sm:text-[10px] font-bold text-cocoa-deep">
                {totalItems}
              </span>
            )}
          </Link>
          <button
            className="grid h-11 w-11 place-items-center rounded-full lg:hidden shrink-0 hover:bg-cream/10 transition"
            onClick={() => setOpen(true)}
            aria-label="Open Menu"
            aria-expanded={open}
            aria-controls="mobile-store-menu"
          >
            <Menu className="h-6 w-6" />
          </button>
        </div>
      </div>

      {/* Mobile Slide-in Menu Overlay */}
      {open && (
        <div
          className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      {/* Mobile Slide-in Menu Panel */}
      {open && (
        <div
          id="mobile-store-menu"
          className="fixed inset-y-0 right-0 z-[101] w-[min(88vw,320px)] transform bg-cream shadow-2xl transition-transform duration-300 ease-in-out lg:hidden"
        >
          <div className="flex h-16 sm:h-20 items-center justify-between border-b border-border/60 px-4">
            <span className="font-display text-xl text-ink font-semibold tracking-normal">
              Menu
            </span>
            <button
              className="grid h-11 w-11 place-items-center rounded-full text-ink/70 hover:bg-beige hover:text-ink"
              onClick={() => setOpen(false)}
              aria-label="Close Menu"
            >
              <X className="h-6 w-6" />
            </button>
          </div>

          <div className="flex h-[calc(100%-4rem)] sm:h-[calc(100%-5rem)] flex-col overflow-y-auto px-4 py-6">
            <nav className="flex flex-col gap-2">
              {nav.map((item) => (
                <Link
                  key={item.name}
                  to={item.path}
                  className="flex min-h-11 items-center justify-between rounded-xl px-4 py-3 text-base font-medium text-ink/80 transition-colors hover:bg-beige hover:text-ink"
                  onClick={() => setOpen(false)}
                >
                  {item.name}
                  <ChevronRight className="h-4 w-4 text-mute" />
                </Link>
              ))}
              <Link
                to="/wishlist"
                className="flex min-h-11 items-center justify-between rounded-xl px-4 py-3 text-base font-medium text-ink/80 transition-colors hover:bg-beige hover:text-ink"
                onClick={() => setOpen(false)}
              >
                <div className="flex items-center gap-2">
                  Wishlist
                  {wishlistIds.length > 0 && (
                    <span className="bg-gold text-cocoa-deep text-xs font-bold px-2 py-0.5 rounded-full">
                      {wishlistIds.length}
                    </span>
                  )}
                </div>
                <ChevronRight className="h-4 w-4 text-mute" />
              </Link>
            </nav>

            <div className="mt-auto pt-6 pb-4">
              {user ? (
                <div className="rounded-2xl border border-border/60 bg-white p-4">
                  <div className="mb-3 flex items-center justify-between border-b border-border/60 pb-3">
                    <span className="text-sm font-medium text-ink truncate max-w-[180px]">
                      {user.email}
                    </span>
                  </div>
                  <Link
                    to="/account"
                    onClick={() => setOpen(false)}
                    className="mb-3 flex min-h-11 w-full items-center justify-center rounded-xl border border-cocoa-deep px-4 text-sm font-semibold text-cocoa-deep"
                  >
                    My orders
                  </Link>
                  <button
                    onClick={() => {
                      signOut();
                      setOpen(false);
                    }}
                    className="min-h-11 w-full rounded-xl bg-cocoa-deep px-4 text-sm font-semibold text-cream transition hover:bg-cocoa"
                  >
                    Sign Out
                  </button>
                  {user.role === "admin" && (
                    <Link
                      to="/admin"
                      onClick={() => setOpen(false)}
                      className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-gold px-4 text-sm font-semibold text-cocoa-deep transition hover:bg-gold-soft"
                    >
                      <Shield className="h-4 w-4" />
                      Admin Panel
                    </Link>
                  )}
                </div>
              ) : (
                <div className="rounded-2xl border border-border/60 bg-white p-4 text-center">
                  <p className="text-xs text-mute mb-3">
                    Sign in to sync your cart and wishlist across devices.
                  </p>
                  <Link
                    to="/auth"
                    className="flex min-h-11 w-full items-center justify-center rounded-xl bg-gold px-4 text-sm font-semibold text-cocoa-deep transition hover:bg-gold-soft"
                    onClick={() => setOpen(false)}
                  >
                    Sign In / Register
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
