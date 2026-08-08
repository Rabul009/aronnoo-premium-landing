import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, RotateCcw } from "lucide-react";
import { useForm } from "react-hook-form";
import { z } from "zod";

const returnFormSchema = z.object({
  reason: z.string().trim().min(10, "Provide at least 10 characters.").max(1_000),
});

type ReturnFormValues = z.infer<typeof returnFormSchema>;

export function ReturnRequestForm({
  pending,
  disabled,
  onSubmit,
}: {
  pending: boolean;
  disabled: boolean;
  onSubmit: (reason: string) => Promise<void>;
}) {
  const form = useForm<ReturnFormValues>({
    resolver: zodResolver(returnFormSchema),
    defaultValues: { reason: "" },
  });
  return (
    <form
      className="space-y-4"
      onSubmit={form.handleSubmit(async ({ reason }) => {
        await onSubmit(reason);
        form.reset();
      })}
    >
      <div>
        <label htmlFor="return-reason" className="text-sm font-bold text-ink">
          Why are you requesting a return?
        </label>
        <textarea
          id="return-reason"
          rows={4}
          className="mt-1 w-full rounded-xl border border-border bg-white p-3 text-sm"
          {...form.register("reason")}
        />
        {form.formState.errors.reason && (
          <p className="mt-1 text-sm text-red-700" role="alert">
            {form.formState.errors.reason.message}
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
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
        )}
        Request return review
      </button>
    </form>
  );
}
