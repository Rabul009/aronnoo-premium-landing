import { createFileRoute, Link } from "@tanstack/react-router";
import { useCartStore } from "../store/cartStore";
import { getPrimaryImage } from "../lib/imageUtils";
import { ResponsiveProductImage } from "../components/ResponsiveProductImage";
import { Trash2, Minus, Plus, ArrowRight } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/cart")({
  head: () => ({
    meta: [
      { title: "Your Cart | Online Store" },
      { name: "robots", content: "noindex, nofollow, noarchive" },
    ],
  }),
  component: CartPage,
});

function CartPage() {
  const { items, removeItem, updateQuantity, totalAmount, totalItems } = useCartStore();

  return (
    <div className="bg-cream min-h-screen pb-20">
      <div className="bg-cocoa-deep text-cream py-16 px-4 text-center">
        <h1 className="font-display text-4xl sm:text-5xl">Your Cart</h1>
        <p className="mt-4 text-cream/70 max-w-lg mx-auto">
          {totalItems() > 0
            ? `You have ${totalItems()} items in your cart.`
            : "Your cart is currently empty."}
        </p>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-12 lg:px-8">
        {items.length === 0 ? (
          <div className="text-center py-20">
            <h2 className="text-2xl font-display text-ink mb-6">Nothing here yet!</h2>
            <Link
              to="/shop"
              search={{ category: undefined, q: undefined }}
              className="inline-block rounded-full bg-gold px-8 py-4 text-sm font-semibold text-cocoa-deep transition hover:bg-gold-soft"
            >
              Continue Shopping
            </Link>
          </div>
        ) : (
          <div className="grid gap-8 lg:grid-cols-3 lg:gap-12">
            {/* Cart Items */}
            <div className="lg:col-span-2 space-y-6">
              {items.map((item) => {
                const imageUrl = getPrimaryImage(item.product);

                return (
                  <div
                    key={item.product.id}
                    className="flex flex-row gap-3 sm:gap-6 border border-border/60 bg-white p-3 sm:p-4 rounded-2xl shadow-sm"
                  >
                    <Link
                      to={`/product/$id`}
                      params={{ id: item.product.id }}
                      className="w-20 h-24 sm:w-32 sm:h-32 shrink-0 rounded-xl bg-cream overflow-hidden relative"
                    >
                      {imageUrl ? (
                        <ResponsiveProductImage
                          src={imageUrl}
                          alt={item.product.name}
                          widths={[160, 240, 320]}
                          sizes="96px"
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="h-full w-full bg-cream/50" />
                      )}
                    </Link>

                    <div className="flex flex-1 flex-col justify-between">
                      <div className="flex justify-between items-start gap-3 sm:gap-4">
                        <div className="flex-1">
                          <Link
                            to={`/product/$id`}
                            params={{ id: item.product.id }}
                            className="font-display text-base sm:text-xl text-ink hover:text-gold transition line-clamp-2 leading-tight"
                          >
                            {item.product.name}
                          </Link>
                          <p className="text-sm text-mute mt-1">
                            {item.product.category || "General"}
                          </p>
                        </div>
                        <button
                          onClick={() => {
                            removeItem(item.product.id);
                            toast.success("Item removed from cart", {
                              description: item.product.name,
                            });
                          }}
                          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-red-50 text-mute transition hover:bg-red-100 hover:text-red-500"
                          aria-label="Remove item"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center rounded-full border border-border bg-white h-12 w-32">
                          <button
                            onClick={() =>
                              updateQuantity(item.product.id, Math.max(1, item.quantity - 1))
                            }
                            className="grid flex-1 place-items-center h-full text-mute transition hover:text-ink active:scale-95"
                            aria-label="Decrease quantity"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <span className="font-medium text-sm text-ink w-8 text-center">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() =>
                              updateQuantity(
                                item.product.id,
                                Math.min(item.quantity + 1, item.product.stock ?? 999),
                              )
                            }
                            className="grid flex-1 place-items-center h-full text-mute transition hover:text-ink active:scale-95"
                            aria-label="Increase quantity"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="font-semibold text-cocoa-deep text-lg sm:text-right">
                          ৳{(item.product.price * item.quantity).toFixed(2)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Order Summary */}
            <div className="lg:col-span-1">
              <div className="rounded-2xl border border-border bg-white p-5 sm:p-6 lg:sticky lg:top-24 shadow-sm">
                <h3 className="font-display text-2xl text-ink mb-6">Order Summary</h3>

                <div className="space-y-4 text-sm mb-6 border-b border-border pb-6">
                  <div className="flex justify-between text-mute">
                    <span>Subtotal</span>
                    <span className="text-ink">৳{totalAmount().toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-mute">
                    <span>Shipping</span>
                    <span className="text-ink">Calculated at checkout</span>
                  </div>
                  <div className="flex justify-between text-mute">
                    <span>Tax</span>
                    <span className="text-ink">Calculated at checkout</span>
                  </div>
                </div>

                <div className="flex justify-between text-lg font-semibold text-cocoa-deep mb-8">
                  <span>Total</span>
                  <span>৳{totalAmount().toFixed(2)}</span>
                </div>

                <Link
                  to="/checkout"
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-cocoa-deep px-6 text-sm font-semibold text-cream transition hover:bg-cocoa shadow-md"
                >
                  Proceed to Checkout <ArrowRight className="h-4 w-4" />
                </Link>

                <p className="mt-4 text-xs text-center text-mute">
                  Secure checkout powered by Stripe.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
