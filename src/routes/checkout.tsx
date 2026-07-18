import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useRef, useState, useEffect } from "react";
import { useAuth } from "../lib/auth";
import { useCartStore } from "../store/cartStore";
import { getPrimaryImage } from "../lib/imageUtils";
import {
  Lock,
  ShoppingBag,
  ShoppingCart,
  CheckCircle,
  Check,
  ChevronDown,
  ChevronUp,
  ArrowLeft,
  MapPin,
  User,
  Phone,
  FileText,
} from "lucide-react";
import { trackEvent } from "../lib/tracking";
import {
  createOrder,
  quoteCheckout,
  upsertIncompleteOrder,
  type CheckoutQuote,
} from "../lib/order.server";
import { toast } from "sonner";
import { getClientAccessToken, insforge } from "../lib/insforge";

export const Route = createFileRoute("/checkout")({
  head: () => ({
    meta: [
      { title: "Checkout | Aronnoo Store" },
      { name: "robots", content: "noindex, nofollow, noarchive" },
    ],
  }),
  component: CheckoutPage,
});

function CheckoutPage() {
  return <CheckoutContent />;
}

interface DeliveryZone {
  id: string;
  name: string;
  charge: number | string;
}

function CheckoutContent() {
  const { user } = useAuth();
  const { items, totalAmount, clearCart, hasHydrated } = useCartStore();
  const navigate = useNavigate();
  const submittingRef = useRef(false);
  const initializingIncompleteRef = useRef(false);
  const incompleteSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const checkoutCompletedRef = useRef(false);
  const initiatedCheckoutRef = useRef(false);
  const quoteRequestRef = useRef(0);

  const [formData, setFormData] = useState({
    fullName: "",
    phone: "",
    address: "",
    orderNote: "",
  });

  const [deliveryZones, setDeliveryZones] = useState<DeliveryZone[]>([]);
  const [deliveryZonesLoading, setDeliveryZonesLoading] = useState(true);
  const [selectedDeliveryZoneId, setSelectedDeliveryZoneId] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);

  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [completedOrder, setCompletedOrder] = useState<{
    reference: string;
    guestTrackingToken: string | null;
  } | null>(null);
  const [showMobileSummary, setShowMobileSummary] = useState(false);

  // Coupon and Incomplete Order states
  const [couponCode, setCouponCode] = useState("");
  const [appliedCouponCode, setAppliedCouponCode] = useState<string | null>(null);
  const [quote, setQuote] = useState<CheckoutQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const [incompleteOrderId, setIncompleteOrderId] = useState<string | undefined>(() =>
    typeof window === "undefined"
      ? undefined
      : sessionStorage.getItem("aronnoo_incomplete_order_id") || undefined,
  );
  const [incompleteOrderToken, setIncompleteOrderToken] = useState<string | undefined>(() =>
    typeof window === "undefined"
      ? undefined
      : sessionStorage.getItem("aronnoo_incomplete_order_token") || undefined,
  );

  const calculateCompleteness = useCallback((data: typeof formData) => {
    let count = 0;
    if (data.fullName.trim()) count++;
    if (data.phone.trim()) count++;
    if (data.address.trim()) count++;
    if (count === 3) return 100;
    if (count === 2) return 66;
    if (count === 1) return 33;
    return 0;
  }, []);

  const cartSubtotal = totalAmount();
  const selectedDeliveryZone = deliveryZones.find((zone) => zone.id === selectedDeliveryZoneId);
  const subtotal = quote ? quote.subtotalCents / 100 : cartSubtotal;
  const shippingCost = quote ? quote.shippingCents / 100 : 0;
  const discount = quote ? quote.discountCents / 100 : 0;
  const grandTotal = quote ? quote.totalCents / 100 : 0;

  useEffect(() => {
    let cancelled = false;
    async function fetchDeliveryZones() {
      setDeliveryZonesLoading(true);
      try {
        const { data, error } = await insforge.database
          .from("delivery_zones")
          .select("id,zone_name,charge")
          .eq("is_active", true)
          .order("charge", { ascending: true });
        if (error) throw error;
        if (cancelled) return;
        const zones = (data || []).map((zone) => ({
          id: String(zone.id),
          name: String(zone.zone_name),
          charge: zone.charge,
        })) as DeliveryZone[];
        setDeliveryZones(zones);
        setSelectedDeliveryZoneId((current) => {
          if (zones.some((zone) => zone.id === current)) return current;
          return (
            zones.find((zone) => zone.name.toLowerCase().includes("inside dhaka"))?.id ||
            zones[0]?.id ||
            ""
          );
        });
      } catch {
        console.error("Failed to load delivery zones");
        toast.error("Delivery options could not be loaded. Please refresh and try again.");
      } finally {
        if (!cancelled) setDeliveryZonesLoading(false);
      }
    }
    void fetchDeliveryZones();
    return () => {
      cancelled = true;
    };
  }, []);

  // Initialize Incomplete Order
  useEffect(() => {
    if (
      hasHydrated &&
      items.length > 0 &&
      !loading &&
      !success &&
      !checkoutCompletedRef.current &&
      !incompleteOrderId &&
      !initializingIncompleteRef.current
    ) {
      initializingIncompleteRef.current = true;
      const initIncomplete = async () => {
        try {
          const res = await upsertIncompleteOrder({
            data: {
              authToken: getClientAccessToken(),
              items: items.map((i) => ({ product: i.product, quantity: i.quantity })),
              completeness: 0,
            },
          });
          if (res.success && res.incompleteOrder) {
            setIncompleteOrderId(res.incompleteOrder.id);
            sessionStorage.setItem("aronnoo_incomplete_order_id", res.incompleteOrder.id);
            if (res.clientToken) {
              setIncompleteOrderToken(res.clientToken);
              sessionStorage.setItem("aronnoo_incomplete_order_token", res.clientToken);
            }
          }
        } catch {
          console.error("Failed to initialize incomplete order");
        } finally {
          initializingIncompleteRef.current = false;
        }
      };
      void initIncomplete();
    }
  }, [hasHydrated, incompleteOrderId, items, loading, success]);

  // Debounced save for incomplete order
  useEffect(() => {
    if (
      !hasHydrated ||
      loading ||
      success ||
      checkoutCompletedRef.current ||
      !incompleteOrderId ||
      items.length === 0
    ) {
      if (incompleteSaveTimerRef.current) {
        clearTimeout(incompleteSaveTimerRef.current);
        incompleteSaveTimerRef.current = null;
      }
      return;
    }

    const timer = setTimeout(async () => {
      if (submittingRef.current || checkoutCompletedRef.current) return;
      try {
        const completeness = calculateCompleteness(formData);
        await upsertIncompleteOrder({
          data: {
            id: incompleteOrderId,
            clientToken: incompleteOrderToken,
            authToken: getClientAccessToken(),
            customerName: formData.fullName || undefined,
            customerPhone: formData.phone || undefined,
            customerEmail: user?.email || undefined,
            items: items.map((i) => ({ product: i.product, quantity: i.quantity })),
            shippingAddress: formData,
            deliveryZoneId: selectedDeliveryZoneId || undefined,
            completeness,
          },
        });
      } catch {
        console.error("Failed to save incomplete order");
      } finally {
        if (incompleteSaveTimerRef.current === timer) {
          incompleteSaveTimerRef.current = null;
        }
      }
    }, 1000);
    incompleteSaveTimerRef.current = timer;

    return () => {
      clearTimeout(timer);
      if (incompleteSaveTimerRef.current === timer) {
        incompleteSaveTimerRef.current = null;
      }
    };
  }, [
    calculateCompleteness,
    formData,
    hasHydrated,
    incompleteOrderId,
    incompleteOrderToken,
    items,
    loading,
    selectedDeliveryZoneId,
    success,
    user,
  ]);

  // Recalculate discount if subtotal or appliedCoupon changes
  useEffect(() => {
    if (appliedCoupon) {
      const minSpend = appliedCoupon.minimum_spend ? Number(appliedCoupon.minimum_spend) : 0;
      if (subtotal < minSpend) {
        setAppliedCoupon(null);
        setDiscount(0);
        toast.info(`Coupon removed: minimum spend of ৳${minSpend} is no longer met`);
        return;
      }
      const val = Number(appliedCoupon.value);
      let calculatedDiscount = 0;
      if (appliedCoupon.type === "percentage") {
        calculatedDiscount = subtotal * (val / 100);
      } else {
        calculatedDiscount = val;
      }
      if (calculatedDiscount > subtotal) {
        calculatedDiscount = subtotal;
      }
      setDiscount(calculatedDiscount);
    } else {
      setDiscount(0);
    }
  }, [subtotal, appliedCoupon]);

  const handleApplyCoupon = async () => {
    if (!couponCode.trim()) {
      toast.error("Please enter a coupon code");
      return;
    }
    try {
      const { data, error } = await insforge.database
        .from("coupons")
        .select("*")
        .ilike("code", couponCode.trim())
        .eq("is_active", true)
        .maybeSingle();

      if (error) throw error;
      if (!data) {
        toast.error("Invalid coupon code");
        return;
      }

      if (data.valid_until && new Date(data.valid_until).getTime() < Date.now()) {
        toast.error("This coupon has expired");
        return;
      }
      if (data.usage_limit !== null && data.used_count >= data.usage_limit) {
        toast.error("This coupon usage limit has been reached");
        return;
      }
      const minSpend = data.minimum_spend ? Number(data.minimum_spend) : 0;
      if (subtotal < minSpend) {
        toast.error(`Minimum spend of ৳${minSpend} required for this coupon`);
        return;
      }

      const val = Number(data.value);
      let calculatedDiscount = 0;
      if (data.type === "percentage") {
        calculatedDiscount = subtotal * (val / 100);
      } else {
        calculatedDiscount = val;
      }
      if (calculatedDiscount > subtotal) {
        calculatedDiscount = subtotal;
      }

      setAppliedCoupon(data);
      setDiscount(calculatedDiscount);
      toast.success("Coupon applied successfully!");
    } catch {
      console.error("Failed to apply coupon");
      toast.error("Failed to apply coupon");
    }
  };

  useEffect(() => {
    if (hasHydrated && items.length > 0 && !initiatedCheckoutRef.current) {
      initiatedCheckoutRef.current = true;
      void trackEvent({
        eventName: "InitiateCheckout",
        payload: {
          content_ids: items.map((i) => i.product.id),
          contents: items.map((i) => ({ id: i.product.id, quantity: i.quantity })),
          value: Number(grandTotal),
          currency: "BDT",
          num_items: items.length,
        },
      });
    }
  }, [grandTotal, hasHydrated, items]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  if (!hasHydrated) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center bg-cream" role="status">
        <LoaderIcon className="h-8 w-8 animate-spin text-gold" />
        <span className="sr-only">Loading your cart</span>
      </div>
    );
  }

  if (items.length === 0 && !success) {
    return (
      <div className="bg-cream min-h-screen py-24 sm:py-32 px-4 text-center flex flex-col items-center justify-center">
        <div className="w-24 h-24 bg-white rounded-full flex items-center justify-center mb-6 shadow-sm border border-border/50">
          <ShoppingBag className="w-10 h-10 text-slate-300" />
        </div>
        <h1 className="font-display text-3xl font-bold text-ink mb-3 tracking-normal">
          Your cart is empty
        </h1>
        <p className="text-mute max-w-md mx-auto mb-8">
          Looks like you haven't added anything to your cart yet. Discover our premium collection
          and find something you love.
        </p>
        <button
          onClick={() => navigate({ to: "/shop", search: { category: "All", q: "" } })}
          className="min-h-12 rounded-full bg-cocoa-deep px-8 font-bold text-cream hover:bg-cocoa transition-all shadow-md active:scale-95 flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" />
          Return to Shop
        </button>
      </div>
    );
  }

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    if (items.length === 0 || subtotal <= 0) {
      toast.error("Your cart is empty or invalid.");
      submittingRef.current = false;
      return;
    }
    if (!termsAccepted) {
      toast.error("Please agree to the Terms & Conditions.");
      submittingRef.current = false;
      return;
    }
    if (!selectedDeliveryZoneId || !selectedDeliveryZone) {
      toast.error("Please select an available delivery zone.");
      submittingRef.current = false;
      return;
    }
    if (incompleteSaveTimerRef.current) {
      clearTimeout(incompleteSaveTimerRef.current);
      incompleteSaveTimerRef.current = null;
    }
    setLoading(true);

    try {
      let checkoutKey = sessionStorage.getItem("aronnoo_checkout_key");
      if (!checkoutKey) {
        checkoutKey = crypto.randomUUID();
        sessionStorage.setItem("aronnoo_checkout_key", checkoutKey);
      }
      const res = await createOrder({
        data: {
          authToken: getClientAccessToken(),
          items: items.map((i) => ({ product: i.product, quantity: i.quantity })) as unknown as {
            product: { id: string; name: string };
            quantity: number;
          }[],
          totalAmount: grandTotal,
          shippingAddress: formData,
          paymentMethod: "Cash on Delivery",
          couponCode: appliedCoupon?.code || undefined,
          deliveryZoneId: selectedDeliveryZoneId,
          checkoutKey,
          incompleteOrderId: incompleteOrderId,
          incompleteOrderToken,
        },
      });

      if (!res.success) throw new Error(res.error || "Failed to create order");

      const data = res.order;

      void trackEvent({
        eventName: "Purchase",
        eventId: data.id,
        userData: {
          ph: formData.phone,
          fn: formData.fullName,
          em: user?.email,
        },
        payload: {
          value: Number(data.total_amount),
          currency: "BDT",
          content_ids: items.map((i) => i.product.id),
          contents: items.map((i) => ({ id: i.product.id, quantity: i.quantity })),
          num_items: items.length,
          order_id: data.id,
        },
      }).catch(() => undefined);

      checkoutCompletedRef.current = true;
      setSuccess(true);
      setIncompleteOrderId(undefined);
      setIncompleteOrderToken(undefined);
      sessionStorage.removeItem("aronnoo_incomplete_order_token");
      sessionStorage.removeItem("aronnoo_incomplete_order_id");
      sessionStorage.removeItem("aronnoo_checkout_key");
      clearCart();
      window.scrollTo(0, 0);
    } catch (err: unknown) {
      console.error("Checkout failed");
      const errMsg = err instanceof Error ? err.message : String(err);
      toast.error(errMsg || "Checkout failed. Please try again.");
    } finally {
      setLoading(false);
      submittingRef.current = false;
    }
  }

  if (success) {
    return (
      <div className="bg-cream min-h-screen">
        {/* Progress Bar (Done state) */}
        <div className="flex items-center justify-center py-4 sm:py-6 bg-white border-b border-border/50 sticky top-16 sm:top-20 z-40 shadow-sm">
          <div className="flex items-center gap-2 sm:gap-4 text-xs sm:text-sm font-semibold max-w-xl w-full justify-center px-4">
            <div className="flex items-center gap-1.5 sm:gap-2 text-cocoa-deep shrink-0">
              <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-cocoa-deep text-cream flex items-center justify-center shadow-sm">
                <Check className="w-3 h-3 sm:w-4 sm:h-4" />
              </div>
              <span>Cart</span>
            </div>
            <div className="w-8 sm:w-16 h-px bg-cocoa-deep"></div>
            <div className="flex items-center gap-1.5 sm:gap-2 text-cocoa-deep shrink-0">
              <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-cocoa-deep text-cream flex items-center justify-center shadow-sm">
                <Check className="w-3 h-3 sm:w-4 sm:h-4" />
              </div>
              <span>Checkout</span>
            </div>
            <div className="w-8 sm:w-16 h-px bg-cocoa-deep"></div>
            <div className="flex items-center gap-1.5 sm:gap-2 text-cocoa-deep shrink-0">
              <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-cocoa-deep text-cream flex items-center justify-center shadow-sm">
                3
              </div>
              <span>Done</span>
            </div>
          </div>
        </div>

        <div className="py-16 sm:py-24 px-4 flex items-center justify-center">
          <div className="w-full max-w-lg bg-white p-6 sm:p-10 rounded-3xl shadow-sm border border-border/50 text-center relative overflow-hidden">
            <div className="absolute top-0 inset-x-0 h-2 bg-green-500"></div>
            <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-green-50 text-green-500 mb-8 ring-8 ring-green-50/50">
              <CheckCircle className="h-10 w-10" />
            </div>
            <h2 className="font-display text-3xl sm:text-4xl text-ink mb-3 tracking-normal font-bold">
              Order Confirmed
            </h2>
            <p className="text-slate-500 text-lg mb-2 font-medium">Thank you for your purchase!</p>
            <p className="text-slate-400 text-sm mb-10 max-w-xs mx-auto">
              We've received your order and our delivery partner will be in touch with you shortly.
            </p>

            <div className="space-y-3">
              <button
                onClick={() => navigate({ to: "/shop", search: { category: "All", q: "" } })}
                className="min-h-12 w-full rounded-2xl bg-cocoa-deep px-6 font-bold text-cream hover:bg-cocoa transition-all shadow-md active:scale-95"
              >
                Continue Shopping
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const OrderSummary = () => (
    <div className="bg-white p-5 sm:p-6 rounded-[24px] border border-border/50 shadow-sm lg:sticky lg:top-28">
      <h2 className="font-sans text-xl text-ink font-bold border-b-2 border-gold pb-2 mb-6 w-max">
        Order Summary
      </h2>

      <div className="space-y-4 mb-6 max-h-[350px] overflow-y-auto pr-2">
        {items.map((item) => (
          <div key={item.product.id} className="flex gap-4 group items-center">
            <div className="h-16 w-16 shrink-0 rounded-xl overflow-hidden bg-slate-50 border border-border/50 relative">
              {getPrimaryImage(item.product) ? (
                <img
                  src={getPrimaryImage(item.product)!}
                  alt={item.product.name}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover transition-transform group-hover:scale-105"
                />
              ) : null}
              <div className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-gold text-cocoa-deep text-[10px] font-bold rounded-full flex items-center justify-center border-2 border-white shadow-sm z-10">
                {item.quantity}
              </div>
            </div>
            <div className="flex-1 flex flex-col justify-center">
              <h4 className="text-sm font-semibold text-slate-800 line-clamp-2 leading-snug">
                {item.product.name}
              </h4>
              <p className="text-xs text-slate-400 mt-0.5">Qty: {item.quantity}</p>
            </div>
            <div className="text-sm font-bold text-cocoa-deep shrink-0">
              ৳{(item.product.price * item.quantity).toFixed(0)}
            </div>
          </div>
        ))}
      </div>

      <div className="flex gap-3 mb-6">
        <input
          type="text"
          placeholder="Enter coupon code"
          value={couponCode}
          onChange={(e) => setCouponCode(e.target.value)}
          className="min-h-11 flex-1 rounded-xl border border-border/80 px-4 text-sm outline-none focus:border-gold focus:ring-4 focus:ring-gold/10 transition-colors bg-slate-50 focus:bg-white"
        />
        <button
          type="button"
          onClick={handleApplyCoupon}
          className="min-h-11 rounded-xl border border-gold text-cocoa-deep px-5 font-semibold hover:bg-gold/10 transition-colors shrink-0"
        >
          Apply
        </button>
      </div>

      <div className="border-t border-border/50 pt-5 space-y-3 text-sm text-slate-500 font-medium mb-5">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span className="text-slate-800 font-bold">BDT {subtotal.toFixed(2)}</span>
        </div>
        {discount > 0 && (
          <div className="flex justify-between text-green-600">
            <span>Discount ({appliedCoupon?.code})</span>
            <span className="font-bold">-BDT {discount.toFixed(2)}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span>Shipping Cost</span>
          <span className="text-slate-800 font-bold">BDT {shippingCost.toFixed(2)}</span>
        </div>
      </div>

      <div className="border-t border-border/50 pt-5 flex justify-between items-center mb-6">
        <span className="text-lg font-bold text-slate-800">Total</span>
        <span className="text-xl font-bold text-slate-800">BDT {grandTotal.toFixed(2)}</span>
      </div>

      <div className="space-y-4 hidden lg:block">
        <label className="flex items-center gap-2 cursor-pointer group">
          <input
            type="checkbox"
            checked={termsAccepted}
            onChange={(e) => setTermsAccepted(e.target.checked)}
            className="w-5 h-5 rounded border-border text-gold focus:ring-gold bg-white cursor-pointer shrink-0"
          />
          <span className="text-sm text-slate-500 font-medium select-none group-hover:text-slate-700 transition-colors">
            I agree to the{" "}
            <a
              href="#"
              className="text-cocoa-deep hover:underline"
              onClick={(e) => e.preventDefault()}
            >
              Terms & Conditions
            </a>
          </span>
        </label>

        <button
          type="submit"
          form="checkout-form"
          disabled={loading || !termsAccepted || deliveryZonesLoading || !selectedDeliveryZoneId}
          className="min-h-12 w-full rounded-xl bg-cocoa-deep text-cream px-6 font-bold text-base hover:bg-cocoa transition-all shadow-md disabled:opacity-50 disabled:cursor-not-allowed flex justify-center items-center gap-2"
        >
          {loading ? (
            <div className="flex items-center gap-2 animate-pulse">
              <LoaderIcon className="w-5 h-5 animate-spin" /> Processing...
            </div>
          ) : (
            "Place Order"
          )}
        </button>
      </div>

      <div className="flex items-center justify-center gap-4 mt-6 text-xs font-semibold text-slate-400">
        <div className="flex items-center gap-1">
          <ShieldCheck className="w-3.5 h-3.5" /> Secure
        </div>
        <div className="flex items-center gap-1">
          <CheckCircle className="w-3.5 h-3.5" /> Protected
        </div>
      </div>
    </div>
  );

  return (
    <div className="bg-cream min-h-screen pb-20 font-sans">
      {/* Progress Bar */}
      <div className="flex items-center justify-center py-4 sm:py-6 bg-white border-b border-border/50 sticky top-16 sm:top-20 z-40 shadow-sm">
        <div className="flex items-center gap-2 sm:gap-4 text-xs sm:text-sm font-semibold max-w-xl w-full justify-center px-4">
          <div className="flex items-center gap-1.5 sm:gap-2 text-cocoa-deep shrink-0">
            <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-cocoa-deep text-cream flex items-center justify-center shadow-sm">
              <Check className="w-3 h-3 sm:w-4 sm:h-4" />
            </div>
            <span>Cart</span>
          </div>
          <div className="w-8 sm:w-16 h-px bg-cocoa-deep"></div>
          <div className="flex items-center gap-1.5 sm:gap-2 text-cocoa-deep shrink-0">
            <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-cocoa-deep text-cream flex items-center justify-center shadow-sm">
              2
            </div>
            <span>Checkout</span>
          </div>
          <div className="w-8 sm:w-16 h-px bg-slate-200"></div>
          <div className="flex items-center gap-1.5 sm:gap-2 text-slate-400 shrink-0">
            <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-slate-100 flex items-center justify-center">
              3
            </div>
            <span>Done</span>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-4 lg:px-8 mt-6 sm:mt-10">
        {/* Mobile Order Summary Toggle */}
        <div className="lg:hidden mb-6">
          <button
            type="button"
            onClick={() => setShowMobileSummary(!showMobileSummary)}
            className="min-h-16 w-full bg-white border border-border/50 rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3 text-left shadow-sm hover:bg-slate-50 transition-colors"
          >
            <div className="flex items-center gap-3">
              <ShoppingCart className="w-5 h-5 text-cocoa-deep" />
              <span className="font-semibold text-slate-800">
                {showMobileSummary ? "Hide" : "Show"} Order Summary
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-bold text-slate-800">৳{grandTotal.toFixed(2)}</span>
              {showMobileSummary ? (
                <ChevronUp className="w-5 h-5 text-slate-400" />
              ) : (
                <ChevronDown className="w-5 h-5 text-slate-400" />
              )}
            </div>
          </button>

          {/* Mobile Expanded Summary */}
          <div
            className={`mt-4 transition-all duration-300 origin-top overflow-hidden ${showMobileSummary ? "max-h-[1000px] opacity-100" : "max-h-0 opacity-0 pointer-events-none"}`}
          >
            {OrderSummary()}
          </div>
        </div>

        <div className="flex flex-col-reverse lg:flex-row gap-8 lg:gap-12 items-start">
          {/* Main Checkout Form */}
          <div className="flex-1 w-full bg-white p-4 sm:p-8 rounded-[24px] shadow-sm border border-border/50">
            <form id="checkout-form" onSubmit={handleCheckout} className="space-y-8">
              {/* Shipping Information */}
              <div className="space-y-5">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-10 h-10 rounded-full bg-gold/10 text-cocoa-deep flex items-center justify-center shrink-0">
                    <MapPin className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-sans text-xl text-slate-800 font-bold">
                      Shipping Information
                    </h2>
                    <p className="text-xs text-slate-500 font-medium">
                      Where should we deliver your order?
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-slate-600 flex items-center gap-2 ml-1">
                    <User className="w-4 h-4 text-slate-400" /> Full Name
                  </label>
                  <input
                    required
                    type="text"
                    name="fullName"
                    value={formData.fullName}
                    onChange={handleInputChange}
                    className="min-h-12 w-full rounded-xl border border-border/80 bg-white px-4 text-sm transition-all focus:border-gold focus:outline-none focus:ring-4 focus:ring-gold/10 placeholder:text-slate-300"
                    placeholder="Your full name"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-slate-600 flex items-center gap-2 ml-1">
                    <Phone className="w-4 h-4 text-slate-400" /> Phone Number
                  </label>
                  <input
                    required
                    type="tel"
                    name="phone"
                    value={formData.phone}
                    onChange={handleInputChange}
                    pattern="(?:\+?880|0)1[3-9][0-9]{8}"
                    title="Enter a Bangladesh mobile number, for example 01712345678"
                    maxLength={24}
                    className="min-h-12 w-full rounded-xl border border-border/80 bg-white px-4 text-sm transition-all focus:border-gold focus:outline-none focus:ring-4 focus:ring-gold/10 placeholder:text-slate-300"
                    placeholder="+880 1XXX-XXXXXX"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-slate-600 flex items-center gap-2 ml-1">
                    <MapPin className="w-4 h-4 text-slate-400" /> Full Address
                  </label>
                  <textarea
                    required
                    name="address"
                    value={formData.address}
                    onChange={handleInputChange}
                    rows={3}
                    maxLength={500}
                    className="w-full rounded-xl border border-border/80 bg-white px-4 py-3 text-sm transition-all focus:border-gold focus:outline-none focus:ring-4 focus:ring-gold/10 placeholder:text-slate-300 resize-none"
                    placeholder="House #, Road #, Area..."
                  />
                </div>

                <div className="space-y-1.5 pt-2">
                  <label className="text-sm font-semibold text-slate-600 flex items-center gap-2 ml-1">
                    <FileText className="w-4 h-4 text-slate-400" /> Order Note (Optional)
                  </label>
                  <textarea
                    name="orderNote"
                    value={formData.orderNote}
                    onChange={handleInputChange}
                    rows={2}
                    maxLength={500}
                    className="w-full rounded-xl border border-border/80 bg-white px-4 py-3 text-sm transition-all focus:border-gold focus:outline-none focus:ring-4 focus:ring-gold/10 placeholder:text-slate-300 resize-none"
                    placeholder="Any special instructions for delivery..."
                  />
                </div>
              </div>

              {/* Shipping Method */}
              <div className="space-y-4 pt-6 border-t border-border/50">
                <h2 className="font-sans text-xl text-slate-800 font-bold">Shipping Method</h2>

                <div className="space-y-3" aria-busy={deliveryZonesLoading}>
                  {deliveryZonesLoading ? (
                    <div className="flex min-h-16 items-center gap-3 rounded-xl border border-border/50 bg-white p-4 text-sm text-mute">
                      <LoaderIcon className="h-5 w-5 animate-spin text-gold" />
                      Loading delivery options...
                    </div>
                  ) : deliveryZones.length > 0 ? (
                    deliveryZones.map((zone) => {
                      const selected = zone.id === selectedDeliveryZoneId;
                      return (
                        <label
                          key={zone.id}
                          className={`flex min-h-16 cursor-pointer items-center justify-between gap-4 rounded-xl border-2 p-4 transition-colors ${selected ? "border-gold bg-gold/10" : "border-border/50 bg-white hover:bg-slate-50/50"}`}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span
                              className={`h-5 w-5 shrink-0 rounded-full border-[5px] bg-white ${selected ? "border-gold" : "border-slate-200"}`}
                              aria-hidden="true"
                            />
                            <span className="text-sm font-semibold text-slate-700">
                              {zone.name}
                            </span>
                          </div>
                          <span className="shrink-0 font-bold text-slate-800">
                            BDT {Number(zone.charge).toFixed(2)}
                          </span>
                          <input
                            type="radio"
                            name="shipping"
                            className="sr-only"
                            checked={selected}
                            onChange={() => setSelectedDeliveryZoneId(zone.id)}
                          />
                        </label>
                      );
                    })
                  ) : (
                    <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                      No delivery zone is currently available. Please contact support.
                    </div>
                  )}
                </div>
              </div>

              {/* Payment Method */}
              <div className="space-y-4 pt-6 border-t border-border/50">
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-10 h-10 rounded-full bg-gold/10 text-cocoa-deep flex items-center justify-center shrink-0">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <rect width="20" height="14" x="2" y="5" rx="2" />
                      <line x1="2" x2="22" y1="10" y2="10" />
                    </svg>
                  </div>
                  <div>
                    <h2 className="font-sans text-xl text-slate-800 font-bold">Payment Method</h2>
                    <p className="text-xs text-slate-500 font-medium">Select how you want to pay</p>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="p-4 rounded-xl border-2 border-gold bg-gold/10 relative">
                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 rounded-full bg-cocoa-deep text-cream flex items-center justify-center shrink-0 shadow-sm">
                        <svg
                          className="w-6 h-6"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="2"
                            d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"
                          ></path>
                        </svg>
                      </div>
                      <div className="pt-1">
                        <h4 className="font-bold text-slate-800 text-[15px]">Cash on Delivery</h4>
                        <p className="text-[13px] font-medium text-slate-500 mt-0.5">
                          Pay with cash upon delivery.
                        </p>
                      </div>
                    </div>
                    <div className="absolute top-1/2 -translate-y-1/2 right-5 text-cocoa-deep">
                      <CheckCircle className="w-6 h-6" />
                    </div>
                  </div>

                  {/* Mock disabled payment methods */}
                  <div className="p-4 rounded-xl border border-border/50 bg-slate-50/50 flex items-center gap-4 opacity-50 grayscale select-none">
                    <div className="w-12 h-12 rounded-lg border border-slate-200 bg-white flex items-center justify-center shrink-0 shadow-sm overflow-hidden">
                      <div className="w-5 h-8 bg-pink-500 rounded-sm"></div>
                    </div>
                    <div>
                      <h4 className="font-bold text-slate-700 flex flex-wrap items-center gap-2">
                        bKash{" "}
                        <span className="bg-slate-200 text-slate-500 text-[10px] px-2 py-0.5 rounded-full font-bold">
                          Coming Soon
                        </span>
                      </h4>
                      <p className="text-xs text-slate-500 mt-0.5 font-medium">
                        Pay with bKash mobile banking
                      </p>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl border border-border/50 bg-slate-50/50 flex items-center gap-4 opacity-50 grayscale select-none">
                    <div className="w-12 h-12 rounded-lg border border-slate-200 bg-white flex items-center justify-center shrink-0 shadow-sm overflow-hidden">
                      <svg
                        className="w-6 h-6 text-slate-500"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <rect width="20" height="14" x="2" y="5" rx="2" />
                        <line x1="2" x2="22" y1="10" y2="10" />
                      </svg>
                    </div>
                    <div>
                      <h4 className="font-bold text-slate-700 flex flex-wrap items-center gap-2">
                        Card Payment{" "}
                        <span className="bg-slate-200 text-slate-500 text-[10px] px-2 py-0.5 rounded-full font-bold">
                          Coming Soon
                        </span>
                      </h4>
                      <p className="text-xs text-slate-500 mt-0.5 font-medium">
                        Pay with credit/debit card
                      </p>
                    </div>
                  </div>
                </div>

                <div className="bg-[#fffdf5] border border-[#fef0c7] p-3.5 rounded-xl flex items-start sm:items-center gap-3 mt-5 text-[13px] font-medium text-amber-900 shadow-sm">
                  <span className="text-lg leading-none shrink-0">💵</span>
                  <span>
                    <strong className="font-bold text-amber-950">Cash on Delivery:</strong> Please
                    keep the exact amount ready. Our delivery partner will collect{" "}
                    <strong>৳{grandTotal.toFixed(0)}</strong> at your doorstep.
                  </span>
                </div>
              </div>

              {/* Final Submission Section */}
              <div className="mt-8 space-y-4 border-t border-border/50 pt-6 lg:hidden">
                <label className="flex items-center gap-2 cursor-pointer group">
                  <input
                    type="checkbox"
                    checked={termsAccepted}
                    onChange={(e) => setTermsAccepted(e.target.checked)}
                    className="w-5 h-5 rounded border-border text-gold focus:ring-gold bg-white cursor-pointer shrink-0"
                  />
                  <span className="text-sm text-slate-500 font-medium select-none group-hover:text-slate-700 transition-colors">
                    I agree to the{" "}
                    <a
                      href="#"
                      className="text-cocoa-deep hover:underline"
                      onClick={(e) => e.preventDefault()}
                    >
                      Terms & Conditions
                    </a>
                  </span>
                </label>

                <button
                  type="submit"
                  id="purchase-submit-btn"
                  disabled={loading || !termsAccepted}
                  className="min-h-12 w-full rounded-xl bg-cocoa-deep text-cream px-6 font-bold text-base sm:text-lg hover:bg-cocoa transition-all shadow-md disabled:opacity-50 disabled:cursor-not-allowed flex justify-center items-center gap-2"
                >
                  {loading ? (
                    <div className="flex items-center gap-2 animate-pulse">
                      <LoaderIcon className="w-5 h-5 animate-spin" /> Processing...
                    </div>
                  ) : (
                    "Place Order"
                  )}
                </button>
                <div className="flex items-center justify-center gap-2 mt-4 text-xs font-semibold text-slate-400">
                  <Lock className="w-3.5 h-3.5" /> Secure SSL Checkout
                </div>
              </div>
            </form>
          </div>

          {/* Desktop Sidebar Order Summary */}
          <aside className="hidden lg:block w-[380px] xl:w-[420px] shrink-0">
            {OrderSummary()}
          </aside>
        </div>
      </div>
    </div>
  );
}

function LoaderIcon(props: React.ComponentProps<"svg">) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  );
}
