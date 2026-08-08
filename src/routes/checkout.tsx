/* eslint-disable react-hooks/refs -- React Hook Form returns an event handler and does not invoke checkout callbacks during render. */
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useRef, useState, useEffect, useMemo } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { useAuth } from "../lib/auth";
import { useCartStore } from "../store/cartStore";
import { getPrimaryImage } from "../lib/imageUtils";
import { ResponsiveProductImage } from "../components/ResponsiveProductImage";
import {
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
  ShieldCheck,
} from "lucide-react";
import { trackEvent } from "../lib/tracking";
import {
  createOrder,
  quoteCheckout,
  upsertIncompleteOrder,
  type CheckoutQuote,
} from "../lib/order.server";
import { toast } from "sonner";
import { listDeliveryZones } from "../lib/catalog.server";
import { useOnlineStatus } from "../hooks/useOnlineStatus";
import { FeatureRouteError } from "../components/FeatureRouteError";
import { clientLogger } from "../lib/logger";

export const Route = createFileRoute("/checkout")({
  head: () => ({
    meta: [
      { title: "Checkout | Online Store" },
      { name: "robots", content: "noindex, nofollow, noarchive" },
    ],
  }),
  component: CheckoutPage,
  errorComponent: FeatureRouteError,
});

function CheckoutPage() {
  return <CheckoutContent />;
}

interface DeliveryZone {
  id: string;
  name: string;
  charge: number | string;
}

const plainCheckoutText = (label: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min, `${label} is required.`)
    .max(max, `${label} is too long.`)
    .refine((value) => !/<[^>]*>|__proto__|prototype|constructor/i.test(value), {
      message: `${label} contains unsupported content.`,
    });

const checkoutFormSchema = z
  .object({
    fullName: plainCheckoutText("Full name", 2, 120),
    phone: z
      .string()
      .trim()
      .regex(/^(?:\+?880|0)1[3-9][0-9]{8}$/, "Enter a valid Bangladesh mobile number."),
    address: plainCheckoutText("Address", 5, 500),
    orderNote: z
      .string()
      .trim()
      .max(500, "Order note is too long.")
      .refine((value) => !/<[^>]*>|__proto__|prototype|constructor/i.test(value), {
        message: "Order note contains unsupported content.",
      }),
  })
  .strict();

type CheckoutFormValues = z.infer<typeof checkoutFormSchema>;

function CheckoutContent() {
  const { user } = useAuth();
  const { items, totalAmount, clearCart, hasHydrated } = useCartStore();
  const isOnline = useOnlineStatus();
  const navigate = useNavigate();
  const submittingRef = useRef(false);
  const initializingIncompleteRef = useRef(false);
  const incompleteSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const checkoutCompletedRef = useRef(false);
  const initiatedCheckoutRef = useRef(false);
  const quoteRequestRef = useRef(0);

  const {
    register,
    control,
    handleSubmit: handleValidatedSubmit,
    formState: { errors },
  } = useForm<CheckoutFormValues>({
    resolver: zodResolver(checkoutFormSchema),
    defaultValues: { fullName: "", phone: "", address: "", orderNote: "" },
  });
  const fullName = useWatch({ control, name: "fullName" });
  const phone = useWatch({ control, name: "phone" });
  const address = useWatch({ control, name: "address" });
  const orderNote = useWatch({ control, name: "orderNote" });
  const formData = useMemo(
    () => ({ fullName, phone, address, orderNote }),
    [address, fullName, orderNote, phone],
  );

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
  const grandTotal = quote ? quote.totalCents / 100 : cartSubtotal;
  const canSubmit =
    isOnline &&
    !loading &&
    !deliveryZonesLoading &&
    Boolean(selectedDeliveryZoneId && selectedDeliveryZone) &&
    Boolean(quote) &&
    !quoteLoading &&
    !quoteError &&
    termsAccepted;

  useEffect(() => {
    let cancelled = false;
    async function fetchDeliveryZones() {
      setDeliveryZonesLoading(true);
      try {
        const result = await listDeliveryZones();
        if (!result.success) throw new Error(result.error);
        if (cancelled) return;
        const zones = result.deliveryZones as DeliveryZone[];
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
        clientLogger.error("checkout.delivery_zones_failed");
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
              items: items.map((i) => ({ product: { id: i.product.id }, quantity: i.quantity })),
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
          clientLogger.error("checkout.draft_initialize_failed");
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
            customerName: formData.fullName || undefined,
            customerPhone: formData.phone || undefined,
            customerEmail: user?.email || undefined,
            items: items.map((i) => ({ product: { id: i.product.id }, quantity: i.quantity })),
            shippingAddress: formData,
            deliveryZoneId: selectedDeliveryZoneId || undefined,
            completeness,
          },
        });
      } catch {
        clientLogger.error("checkout.draft_save_failed");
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

  useEffect(() => {
    let cancelled = false;

    async function fetchQuote() {
      if (items.length === 0) {
        setQuote(null);
        return;
      }
      setQuoteLoading(true);
      setQuoteError("");
      try {
        const res = await quoteCheckout({
          data: {
            items: items.map((i) => ({
              product: { id: i.product.id },
              quantity: i.quantity,
            })),
            deliveryZoneId: selectedDeliveryZoneId || "",
            couponCode: appliedCouponCode || undefined,
          },
        });
        if (cancelled) return;
        if (res.success && res.quote) {
          setQuote(res.quote);
        } else {
          setQuoteError(res.error || "Failed to calculate quote");
          if (
            res.error?.toLowerCase().includes("coupon") ||
            res.error?.toLowerCase().includes("minimum")
          ) {
            toast.error(res.error || "Invalid coupon");
            setAppliedCouponCode(null);
          }
        }
      } catch (err) {
        if (!cancelled) setQuoteError("Network error calculating quote");
      } finally {
        if (!cancelled) setQuoteLoading(false);
      }
    }

    const timer = setTimeout(fetchQuote, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [items, selectedDeliveryZoneId, appliedCouponCode]);

  const handleApplyCoupon = () => {
    if (!couponCode.trim()) {
      toast.error("Please enter a coupon code");
      return;
    }
    setAppliedCouponCode(couponCode.trim());
  };

  useEffect(() => {
    if (
      hasHydrated &&
      items.length > 0 &&
      selectedDeliveryZone &&
      quote &&
      !quoteLoading &&
      !initiatedCheckoutRef.current
    ) {
      initiatedCheckoutRef.current = true;
      const totalQuantity = items.reduce((acc, item) => acc + item.quantity, 0);
      void trackEvent({
        eventName: "InitiateCheckout",
        payload: {
          content_type: "product",
          content_ids: items.map((i) => i.product.id),
          contents: items.map((i) => ({ id: i.product.id, quantity: i.quantity })),
          value: quote.totalCents / 100,
          currency: "BDT",
          num_items: totalQuantity,
        },
      });
    }
  }, [hasHydrated, items, quote, quoteLoading, selectedDeliveryZone]);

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
          You have not added anything to your cart yet. Browse the active catalog to continue.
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

  async function handleCheckout(validatedForm: CheckoutFormValues) {
    if (submittingRef.current) return;
    submittingRef.current = true;
    if (items.length === 0 || subtotal <= 0) {
      toast.error("Your cart is empty or invalid.");
      submittingRef.current = false;
      return;
    }
    if (!isOnline) {
      toast.error("You are offline. Reconnect before placing your order.");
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
    if (!quote || quoteLoading || quoteError) {
      toast.error(quoteError || "Please wait while we verify your order total.");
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
          items: items.map((i) => ({ product: { id: i.product.id }, quantity: i.quantity })),
          totalAmount: grandTotal,
          shippingAddress: validatedForm,
          paymentMethod: "Cash on Delivery",
          couponCode: appliedCouponCode || undefined,
          deliveryZoneId: selectedDeliveryZoneId,
          checkoutKey,
          incompleteOrderId: incompleteOrderId,
          incompleteOrderToken,
        },
      });

      if (!res.success) {
        if (res.code === "STALE_DRAFT") {
          setIncompleteOrderId(undefined);
          setIncompleteOrderToken(undefined);
          sessionStorage.removeItem("aronnoo_incomplete_order_token");
          sessionStorage.removeItem("aronnoo_incomplete_order_id");
          throw new Error(
            "Your checkout session expired. We've refreshed it. Please try placing your order again.",
          );
        }
        throw new Error(res.error || "Failed to create order");
      }

      const data = res.order;

      const totalQuantity = items.reduce((acc, item) => acc + item.quantity, 0);
      void trackEvent({
        eventName: "Purchase",
        eventId: data.id,
        userData: {
          ph: validatedForm.phone,
          fn: validatedForm.fullName,
          em: user?.email,
        },
        payload: {
          content_type: "product",
          value: Number(data.total_amount),
          currency: "BDT",
          content_ids: items.map((i) => i.product.id),
          contents: items.map((i) => ({ id: i.product.id, quantity: i.quantity })),
          num_items: totalQuantity,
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
      clientLogger.error("checkout.submit_failed", err);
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
              Your order was recorded successfully. Use order tracking to follow its current status.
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
                <ResponsiveProductImage
                  src={getPrimaryImage(item.product)!}
                  alt={item.product.name}
                  widths={[160, 240, 320]}
                  sizes="64px"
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
          disabled={quoteLoading}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-gold px-5 font-semibold text-cocoa-deep transition-colors hover:bg-gold/10 disabled:cursor-wait disabled:opacity-60"
        >
          {quoteLoading ? (
            <>
              <LoaderIcon aria-hidden="true" className="h-4 w-4 animate-spin" /> Applying
            </>
          ) : (
            "Apply"
          )}
        </button>
      </div>

      <div className="border-t border-border/50 pt-5 space-y-3 text-sm text-slate-500 font-medium mb-5">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span className="text-slate-800 font-bold">BDT {subtotal.toFixed(2)}</span>
        </div>
        {discount > 0 && (
          <div className="flex justify-between text-green-600">
            <span>Discount ({appliedCouponCode})</span>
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
            I confirm the delivery details and cash-on-delivery total.
          </span>
        </label>

        <button
          type="submit"
          form="checkout-form"
          disabled={!canSubmit}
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

      <div className="mt-6 flex items-center justify-center gap-1 text-xs font-semibold text-slate-400">
        <ShieldCheck className="h-3.5 w-3.5" /> Stock and totals are verified before ordering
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
            <form
              id="checkout-form"
              onSubmit={handleValidatedSubmit(handleCheckout)}
              className="space-y-8"
              noValidate
            >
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
                  <label
                    htmlFor="checkout-full-name"
                    className="text-sm font-semibold text-slate-600 flex items-center gap-2 ml-1"
                  >
                    <User className="w-4 h-4 text-slate-400" /> Full Name
                  </label>
                  <input
                    required
                    id="checkout-full-name"
                    type="text"
                    autoComplete="name"
                    {...register("fullName")}
                    aria-invalid={Boolean(errors.fullName)}
                    aria-describedby={errors.fullName ? "checkout-full-name-error" : undefined}
                    className="min-h-12 w-full rounded-xl border border-border/80 bg-white px-4 text-sm transition-all focus:border-gold focus:outline-none focus:ring-4 focus:ring-gold/10 placeholder:text-slate-300"
                    placeholder="Your full name"
                  />
                  {errors.fullName?.message && (
                    <p id="checkout-full-name-error" role="alert" className="text-sm text-red-700">
                      {errors.fullName.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="checkout-phone"
                    className="text-sm font-semibold text-slate-600 flex items-center gap-2 ml-1"
                  >
                    <Phone className="w-4 h-4 text-slate-400" /> Phone Number
                  </label>
                  <input
                    required
                    id="checkout-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    {...register("phone")}
                    aria-invalid={Boolean(errors.phone)}
                    aria-describedby={errors.phone ? "checkout-phone-error" : undefined}
                    pattern="(?:\+?880|0)1[3-9][0-9]{8}"
                    title="Enter a Bangladesh mobile number, for example 01712345678"
                    maxLength={24}
                    className="min-h-12 w-full rounded-xl border border-border/80 bg-white px-4 text-sm transition-all focus:border-gold focus:outline-none focus:ring-4 focus:ring-gold/10 placeholder:text-slate-300"
                    placeholder="01712345678"
                  />
                  {errors.phone?.message && (
                    <p id="checkout-phone-error" role="alert" className="text-sm text-red-700">
                      {errors.phone.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="checkout-address"
                    className="text-sm font-semibold text-slate-600 flex items-center gap-2 ml-1"
                  >
                    <MapPin className="w-4 h-4 text-slate-400" /> Full Address
                  </label>
                  <textarea
                    required
                    id="checkout-address"
                    autoComplete="street-address"
                    {...register("address")}
                    aria-invalid={Boolean(errors.address)}
                    aria-describedby={errors.address ? "checkout-address-error" : undefined}
                    rows={3}
                    maxLength={500}
                    className="w-full rounded-xl border border-border/80 bg-white px-4 py-3 text-sm transition-all focus:border-gold focus:outline-none focus:ring-4 focus:ring-gold/10 placeholder:text-slate-300 resize-none"
                    placeholder="House #, Road #, Area..."
                  />
                  {errors.address?.message && (
                    <p id="checkout-address-error" role="alert" className="text-sm text-red-700">
                      {errors.address.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5 pt-2">
                  <label
                    htmlFor="checkout-order-note"
                    className="text-sm font-semibold text-slate-600 flex items-center gap-2 ml-1"
                  >
                    <FileText className="w-4 h-4 text-slate-400" /> Order Note (Optional)
                  </label>
                  <textarea
                    id="checkout-order-note"
                    {...register("orderNote")}
                    aria-invalid={Boolean(errors.orderNote)}
                    aria-describedby={errors.orderNote ? "checkout-order-note-error" : undefined}
                    rows={2}
                    maxLength={500}
                    className="w-full rounded-xl border border-border/80 bg-white px-4 py-3 text-sm transition-all focus:border-gold focus:outline-none focus:ring-4 focus:ring-gold/10 placeholder:text-slate-300 resize-none"
                    placeholder="Any special instructions for delivery..."
                  />
                  {errors.orderNote?.message && (
                    <p id="checkout-order-note-error" role="alert" className="text-sm text-red-700">
                      {errors.orderNote.message}
                    </p>
                  )}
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
                </div>

                <div className="bg-[#fffdf5] border border-[#fef0c7] p-3.5 rounded-xl flex items-start sm:items-center gap-3 mt-5 text-[13px] font-medium text-amber-900 shadow-sm">
                  <span className="text-lg leading-none shrink-0" aria-hidden="true">
                    ৳
                  </span>
                  <span>
                    <strong className="font-bold text-amber-950">Cash on Delivery:</strong> the
                    delivery partner will collect <strong>৳{grandTotal.toFixed(0)}</strong> when the
                    order arrives.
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
                    I confirm the delivery details and cash-on-delivery total.
                  </span>
                </label>

                <button
                  type="submit"
                  id="purchase-submit-btn"
                  disabled={!canSubmit}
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
                  <ShieldCheck className="h-3.5 w-3.5" /> Stock and totals are verified before
                  ordering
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
