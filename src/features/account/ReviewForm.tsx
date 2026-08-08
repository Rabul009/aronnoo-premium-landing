import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Star } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import type { AccountOrderItem } from "../../lib/account.server";

const reviewFormSchema = z.object({
  productId: z.string().uuid("Choose a product."),
  rating: z.coerce.number().int().min(1).max(5),
  body: z.string().trim().min(10, "Write at least 10 characters.").max(1_000),
});

export type ReviewFormValues = z.infer<typeof reviewFormSchema>;

export function ReviewForm({
  items,
  reviewedProductIds,
  pending,
  disabled,
  onSubmit,
}: {
  items: AccountOrderItem[];
  reviewedProductIds: string[];
  pending: boolean;
  disabled: boolean;
  onSubmit: (values: ReviewFormValues) => Promise<void>;
}) {
  const available = items.filter((item) => !reviewedProductIds.includes(item.productId));
  const form = useForm<ReviewFormValues>({
    resolver: zodResolver(reviewFormSchema),
    defaultValues: { productId: available[0]?.productId || "", rating: 5, body: "" },
  });

  if (available.length === 0) {
    return (
      <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
        All items in this order have been reviewed.
      </p>
    );
  }

  return (
    <form
      className="space-y-4"
      onSubmit={form.handleSubmit(async (values) => {
        try {
          await onSubmit(values);
          form.reset({ productId: "", rating: 5, body: "" });
        } catch {
          toast.error("The review could not be submitted.");
        }
      })}
    >
      <div>
        <label htmlFor="review-product" className="text-sm font-bold text-ink">
          Product
        </label>
        <select
          id="review-product"
          className="mt-1 min-h-11 w-full rounded-xl border border-border bg-white px-3 text-sm"
          {...form.register("productId")}
        >
          <option value="">Choose a product</option>
          {available.map((item) => (
            <option key={item.productId} value={item.productId}>
              {item.name}
            </option>
          ))}
        </select>
        {form.formState.errors.productId && (
          <p className="mt-1 text-sm text-red-700" role="alert">
            {form.formState.errors.productId.message}
          </p>
        )}
      </div>
      <div>
        <label htmlFor="review-rating" className="text-sm font-bold text-ink">
          Rating
        </label>
        <select
          id="review-rating"
          className="mt-1 min-h-11 w-full rounded-xl border border-border bg-white px-3 text-sm"
          {...form.register("rating")}
        >
          {[5, 4, 3, 2, 1].map((rating) => (
            <option key={rating} value={rating}>
              {rating} {rating === 1 ? "star" : "stars"}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="review-body" className="text-sm font-bold text-ink">
          Review
        </label>
        <textarea
          id="review-body"
          rows={4}
          className="mt-1 w-full rounded-xl border border-border bg-white p-3 text-sm"
          {...form.register("body")}
        />
        {form.formState.errors.body && (
          <p className="mt-1 text-sm text-red-700" role="alert">
            {form.formState.errors.body.message}
          </p>
        )}
      </div>
      <button
        type="submit"
        disabled={pending || disabled}
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-cocoa-deep px-4 font-bold text-cream disabled:cursor-not-allowed disabled:opacity-50"
      >
        {pending ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <Star className="h-4 w-4" aria-hidden="true" />
        )}
        Submit verified review
      </button>
    </form>
  );
}
