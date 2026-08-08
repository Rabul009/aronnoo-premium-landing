import {
  createFileRoute,
  Outlet,
  Link,
  useLocation,
  useNavigate,
  redirect,
} from "@tanstack/react-router";
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Users,
  Ticket,
  Truck,
  LogOut,
  ChevronLeft,
  ChevronRight,
  LineChart,
  Settings,
  Grid,
  Menu,
  X,
  Shield,
  Mail,
  Loader2,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { useEffect, useRef, useState } from "react";
import { verifyAdminSession } from "../lib/admin-auth.server";
import { FeatureRouteError } from "../components/FeatureRouteError";
import { useIsMobile } from "../hooks/use-mobile";
import { toast } from "sonner";
import adminCss from "../admin.css?url";
import { adminSessionQueryOptions } from "../lib/adminQueryOptions";
import { useQueryClient } from "@tanstack/react-query";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [{ name: "robots", content: "noindex, nofollow, noarchive" }],
    links: [{ rel: "stylesheet", href: adminCss }],
  }),
  beforeLoad: async ({ context }) => {
    const result = await context.queryClient.ensureQueryData(adminSessionQueryOptions());
    if (!result.authorized) {
      throw redirect({ to: "/auth" });
    }
  },
  component: AdminLayout,
  errorComponent: FeatureRouteError,
});

const NAV_ITEMS = [
  { name: "Dashboard", path: "/admin", icon: LayoutDashboard },
  { name: "Products", path: "/admin/products", icon: Package },
  { name: "Categories", path: "/admin/categories", icon: Grid },
  { name: "Orders", path: "/admin/orders", icon: ShoppingCart },
  { name: "Customers", path: "/admin/customers", icon: Users },
  { name: "Incomplete Orders", path: "/admin/incomplete-orders", icon: ShoppingCart },
  { name: "Recovery Analysis", path: "/admin/recovery-analysis", icon: LineChart },
  { name: "Coupons", path: "/admin/coupons", icon: Ticket },
  { name: "Delivery Zones", path: "/admin/delivery", icon: Truck },
  { name: "Newsletter", path: "/admin/newsletter", icon: Mail },
  { name: "Settings", path: "/admin/settings", icon: Settings },
  { name: "Storefront", path: "/", icon: Shield },
];

function AdminLayout() {
  const { signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isMobile = useIsMobile();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const sidebarRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!isMobile || !isMobileOpen) return;
    const sidebar = sidebarRef.current;
    if (!sidebar) return;
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = window.requestAnimationFrame(() => {
      sidebar.querySelector<HTMLElement>("[data-admin-nav-close]")?.focus();
    });
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setIsMobileOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(
        sidebar.querySelectorAll<HTMLElement>(
          'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.getClientRects().length > 0);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus();
    };
  }, [isMobile, isMobileOpen]);

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
      queryClient.removeQueries({ queryKey: ["admin"] });
      toast.success("Signed out successfully.");
      await navigate({ to: "/auth" });
    } catch {
      toast.error("Sign out could not be completed. Please try again.");
    } finally {
      setSigningOut(false);
    }
  };



  return (
    <div className="flex min-h-screen bg-[#F8F9FA] overflow-x-hidden font-sans">
      {/* Mobile Header Toggle */}
      <div className="lg:hidden fixed top-0 left-0 right-0 h-16 bg-white/80 backdrop-blur-md text-ink z-[40] flex items-center justify-between px-4 shadow-sm border-b border-border/50">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-cocoa-deep rounded-lg flex items-center justify-center text-white font-display font-bold">
            A
          </div>
          <span className="font-display text-lg tracking-wide font-semibold text-ink">Admin</span>
        </div>
        <button
          onClick={() => setIsMobileOpen(true)}
          className="grid h-11 w-11 place-items-center rounded-full text-mute hover:bg-cream hover:text-ink transition-colors"
          aria-label="Toggle sidebar"
          aria-expanded={isMobileOpen}
          aria-controls="admin-navigation"
        >
          <Menu className="h-6 w-6" />
        </button>
      </div>

      {/* Mobile Sidebar Overlay */}
      {isMobileOpen && (
        <button
          type="button"
          className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[50] lg:hidden"
          onClick={() => setIsMobileOpen(false)}
          aria-label="Close admin navigation"
        />
      )}

      {/* Sidebar */}
      <aside
        id="admin-navigation"
        ref={sidebarRef}
        role={isMobile ? "dialog" : undefined}
        aria-modal={isMobile ? true : undefined}
        aria-label={isMobile ? "Admin navigation" : undefined}
        aria-hidden={isMobile ? !isMobileOpen : undefined}
        inert={isMobile && !isMobileOpen ? true : undefined}
        className={`flex-shrink-0 bg-white border-r border-border/50 text-ink flex flex-col fixed inset-y-0 left-0 z-[60] transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] ${
          isMobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        } ${isCollapsed ? "lg:w-[88px]" : "lg:w-72"} w-[min(88vw,18rem)] shadow-2xl lg:shadow-none`}
      >
        <div className="h-20 px-6 flex items-center justify-between border-b border-border/50">
          {!isCollapsed && (
            <Link
              to="/admin"
              className="font-display text-2xl tracking-wide font-bold text-cocoa-deep truncate flex items-center gap-2"
            >
              <div className="w-8 h-8 bg-cocoa-deep rounded-lg flex items-center justify-center text-white text-lg">
                A
              </div>
              Store Admin
            </Link>
          )}

          <button
            onClick={() => setIsCollapsed(!isCollapsed)}
            className={`hidden lg:grid h-11 w-11 place-items-center rounded-lg border border-border/50 text-mute hover:text-ink hover:bg-cream transition-colors ${isCollapsed ? "mx-auto" : ""}`}
            aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {isCollapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>

          <button
            onClick={() => setIsMobileOpen(false)}
            data-admin-nav-close
            className="lg:hidden grid h-11 w-11 place-items-center rounded-lg text-mute hover:text-ink hover:bg-cream transition-colors"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 px-4 py-6 space-y-1.5 overflow-y-auto">
          <div
            className={`text-xs font-semibold text-mute uppercase tracking-wider mb-4 ${isCollapsed ? "text-center" : "px-3"}`}
          >
            {isCollapsed ? "Menu" : "Main Menu"}
          </div>
          {NAV_ITEMS.map((item) => {
            const isActive = location.pathname === item.path;
            return (
              <Link
                key={item.name}
                to={item.path}
                onClick={() => setIsMobileOpen(false)}
                title={isCollapsed ? item.name : undefined}
                className={`flex min-h-11 items-center gap-3.5 py-3 rounded-xl text-sm font-medium transition-all duration-200 group relative ${
                  isCollapsed ? "lg:justify-center px-0" : "px-3.5"
                } ${
                  isActive
                    ? "bg-gold/10 text-cocoa-deep"
                    : "text-mute hover:bg-cream hover:text-ink"
                }`}
              >
                {isActive && (
                  <div
                    className={`absolute left-0 w-1 bg-gold rounded-r-full transition-all duration-300 ${isCollapsed ? "top-2 bottom-2" : "top-1 bottom-1"}`}
                  ></div>
                )}
                <item.icon
                  className={`h-5 w-5 shrink-0 transition-colors ${isActive ? "text-gold" : "text-mute group-hover:text-ink"}`}
                />
                <span className={`truncate ${isCollapsed ? "lg:hidden block" : "block"}`}>
                  {item.name}
                </span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-border/50 bg-cream/30">
          <button
            onClick={handleSignOut}
            disabled={signingOut}
            title={isCollapsed ? "Sign Out" : undefined}
            className={`flex min-h-11 items-center gap-3.5 py-3 rounded-xl text-sm font-medium text-red-500/80 hover:bg-red-50 hover:text-red-600 transition-colors w-full group ${
              isCollapsed ? "lg:justify-center px-0" : "px-3.5"
            }`}
          >
            {signingOut ? (
              <Loader2 aria-hidden="true" className="h-5 w-5 shrink-0 animate-spin" />
            ) : (
              <LogOut className="h-5 w-5 shrink-0 transition-transform group-hover:-translate-x-1" />
            )}
            <span className={isCollapsed ? "lg:hidden block" : "block"}>
              {signingOut ? "Signing Out..." : "Sign Out"}
            </span>
          </button>
          <div
            className={`mt-3 flex items-center justify-center ${isCollapsed ? "lg:hidden flex" : "flex"}`}
          >
            <Link
              to="/"
              className="inline-flex min-h-11 min-w-11 items-center justify-center px-2 text-xs font-medium text-mute transition-colors hover:text-gold"
            >
              Return to Storefront
            </Link>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main
        className={`min-w-0 flex-1 flex flex-col min-h-screen transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] lg:pl-0 pt-16 lg:pt-0 ${isCollapsed ? "lg:ml-[88px]" : "lg:ml-72"}`}
      >
        <div className="min-w-0 flex-1 p-4 sm:p-6 lg:p-10 w-full max-w-full overflow-x-clip">
          <Outlet />
        </div>
        <footer className="py-6 px-8 text-center text-sm text-mute">
          <p>&copy; {new Date().getFullYear()} Store administration.</p>
        </footer>
      </main>
    </div>
  );
}
