import { createFileRoute } from "@tanstack/react-router";
import { Download, Loader2, Mail } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { exportNewsletterSubscriptions } from "../../lib/newsletter.server";

export const Route = createFileRoute("/admin/newsletter")({
  head: () => ({ meta: [{ title: "Newsletter | Store Admin" }] }),
  component: AdminNewsletter,
});

function AdminNewsletter() {
  const [isPending, setIsPending] = useState(false);

  async function handleExport() {
    if (isPending) return;
    setIsPending(true);
    try {
      const result = await exportNewsletterSubscriptions({
        data: {},
      });
      if (!result.success) throw new Error(result.error);
      const blob = new Blob([result.csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `newsletter-subscribers-${new Date().toISOString().slice(0, 10)}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${result.count} subscriber record${result.count === 1 ? "" : "s"}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Export could not be created.");
    } finally {
      setIsPending(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-8">
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-gold">Consent data</p>
        <h1 className="mt-2 font-display text-4xl text-ink">Newsletter</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-mute">
          Export consent and unsubscribe records for administration. Email delivery is not enabled.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gold/10 text-gold">
            <Mail aria-hidden="true" className="h-5 w-5" />
          </div>
          <CardTitle className="pt-2 text-xl">Subscriber export</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="mb-5 text-sm leading-relaxed text-mute">
            The CSV includes email, consent status, consent time, unsubscribe time, source, and
            creation time. Spreadsheet formula characters are neutralized during export.
          </p>
          <Button onClick={handleExport} disabled={isPending}>
            {isPending ? (
              <Loader2 aria-hidden="true" className="animate-spin" />
            ) : (
              <Download aria-hidden="true" />
            )}
            {isPending ? "Preparing export…" : "Download CSV"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
