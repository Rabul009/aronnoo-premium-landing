import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Package } from "lucide-react";
import { toast } from "sonner";
import {
  getAccountOrder,
  requestReturn,
  submitVerifiedReview,
  type AccountOrder,
} from "../../lib/account.server";
import { queryKeys } from "../../lib/queryKeys";
import { useOnlineStatus } from "../../hooks/useOnlineStatus";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog";
import { ReviewForm, type ReviewFormValues } from "./ReviewForm";
import { ReturnRequestForm } from "./ReturnRequestForm";

export function AccountOrderDialog({
  userId,
  order,
  onClose,
}: {
  userId: string;
  order: AccountOrder | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const isOnline = useOnlineStatus();
  const detailQuery = useQuery({
    queryKey: queryKeys.account.order(userId, order?.reference || "none"),
    enabled: Boolean(order),
    staleTime: 30_000,
    queryFn: async () => {
      if (!order) throw new Error("Order is unavailable.");
      const result = await getAccountOrder({
        data: { reference: order.reference },
      });
      if (!result.success) throw new Error(result.error);
      return result;
    },
  });

  const refreshOrder = async () => {
    if (!order) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.account.orders(userId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.account.order(userId, order.reference) }),
    ]);
  };
  const reviewMutation = useMutation({
    mutationFn: async (values: ReviewFormValues) => {
      if (!order) throw new Error("Order is unavailable.");
      const result = await submitVerifiedReview({
        data: { orderId: order.reference, ...values },
      });
      if (!result.success) throw new Error(result.error);
    },
    onSuccess: async () => {
      toast.success("Your verified review was published.");
      await refreshOrder();
    },
    onError: (error) => toast.error(error.message),
  });
  const returnMutation = useMutation({
    mutationFn: async (reason: string) => {
      if (!order) throw new Error("Order is unavailable.");
      const result = await requestReturn({
        data: { orderId: order.reference, reason },
      });
      if (!result.success) throw new Error(result.error);
    },
    onSuccess: async () => {
      toast.success("Your return request was submitted for review.");
      await refreshOrder();
    },
    onError: (error) => toast.error(error.message),
  });

  const detail = detailQuery.data;
  const currentOrder = detail?.order || order;
  const showReturnForm =
    detail?.returnPolicy.enabled === true &&
    currentOrder?.status === "delivered" &&
    !currentOrder.returnRequest;

  return (
    <Dialog open={Boolean(order)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto rounded-3xl p-5 sm:p-7">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl text-ink">Order details</DialogTitle>
          <DialogDescription className="break-all">{order?.reference}</DialogDescription>
        </DialogHeader>

        {detailQuery.isPending ? (
          <div className="flex min-h-48 items-center justify-center" role="status">
            <Loader2 className="h-7 w-7 animate-spin text-gold" />
            <span className="sr-only">Loading order details</span>
          </div>
        ) : detailQuery.isError || !currentOrder ? (
          <div
            className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
            role="alert"
          >
            <p>{detailQuery.error?.message || "This order could not be loaded."}</p>
            <button
              type="button"
              onClick={() => void detailQuery.refetch()}
              className="mt-3 min-h-11 rounded-xl border border-red-300 px-4 font-bold"
            >
              Try again
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <section aria-labelledby="order-items-heading">
              <h3 id="order-items-heading" className="font-bold text-ink">
                Items
              </h3>
              <div className="mt-3 space-y-2">
                {currentOrder.items.map((item) => (
                  <div
                    key={item.productId}
                    className="flex items-center justify-between gap-3 rounded-2xl bg-cream/70 p-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white text-cocoa-deep">
                        <Package className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-bold text-ink">{item.name}</p>
                        <p className="text-sm text-mute">Quantity {item.quantity}</p>
                      </div>
                    </div>
                    <p className="shrink-0 font-bold text-ink">
                      ৳{(item.unitPrice * item.quantity).toFixed(2)}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {currentOrder.returnRequest && (
              <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900" role="status">
                Return request:{" "}
                <strong className="capitalize">{currentOrder.returnRequest.status}</strong>
              </p>
            )}

            {currentOrder.status === "delivered" && detail && (
              <section
                className="rounded-2xl border border-border p-4"
                aria-labelledby="review-heading"
              >
                <h3 id="review-heading" className="mb-4 font-display text-xl font-bold text-ink">
                  Review delivered items
                </h3>
                <ReviewForm
                  items={currentOrder.items}
                  reviewedProductIds={detail.reviewedProductIds}
                  pending={reviewMutation.isPending}
                  disabled={!isOnline}
                  onSubmit={(values) => reviewMutation.mutateAsync(values)}
                />
              </section>
            )}

            {showReturnForm && (
              <section
                className="rounded-2xl border border-border p-4"
                aria-labelledby="return-heading"
              >
                <h3 id="return-heading" className="mb-1 font-display text-xl font-bold text-ink">
                  Request a return
                </h3>
                <p className="mb-4 text-sm text-mute">
                  Requests are reviewed before any delivery or inventory status changes.
                </p>
                <ReturnRequestForm
                  pending={returnMutation.isPending}
                  disabled={!isOnline}
                  onSubmit={(reason) => returnMutation.mutateAsync(reason)}
                />
              </section>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
