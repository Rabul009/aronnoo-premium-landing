import { zodResolver } from "@hookform/resolvers/zod";
import { createFileRoute } from "@tanstack/react-router";
import {
  CheckCircle2,
  Facebook,
  Instagram,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Send,
  Youtube,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { submitContactMessage } from "../lib/contact.server";
import { getPublicBootstrapFromMatches, usePublicBootstrap } from "../lib/bootstrap";
import { trackEvent } from "../lib/tracking";
import { useOnlineStatus } from "../hooks/useOnlineStatus";

const contactSchema = z.object({
  firstName: z.string().trim().min(1, "Enter your first name.").max(100),
  lastName: z.string().trim().min(1, "Enter your last name.").max(100),
  email: z.string().trim().email("Enter a valid email address.").max(254),
  subject: z.string().trim().min(2, "Enter a subject.").max(160),
  message: z.string().trim().min(10, "Write at least 10 characters.").max(2_000),
  website: z.string().max(200),
});
type ContactValues = z.infer<typeof contactSchema>;

export const Route = createFileRoute("/contact")({
  head: ({ matches }) => {
    const name = getPublicBootstrapFromMatches(matches)?.settings.store_name || "Online Store";
    return {
      meta: [
        { title: `Contact | ${name}` },
        { name: "description", content: `Send a question or message to ${name}.` },
        { property: "og:title", content: `Contact | ${name}` },
      ],
      links: [{ rel: "canonical", href: "/contact" }],
    };
  },
  component: ContactPage,
});

function ContactPage() {
  const { settings } = usePublicBootstrap();
  const isOnline = useOnlineStatus();
  const form = useForm<ContactValues>({
    resolver: zodResolver(contactSchema),
    defaultValues: {
      firstName: "",
      lastName: "",
      email: "",
      subject: "",
      message: "",
      website: "",
    },
  });
  const [submitted, setSubmitted] = useState(false);
  const socialLinks = [
    settings.instagram_url
      ? { href: settings.instagram_url, label: "Instagram", Icon: Instagram }
      : null,
    settings.facebook_url
      ? { href: settings.facebook_url, label: "Facebook", Icon: Facebook }
      : null,
    settings.youtube_url ? { href: settings.youtube_url, label: "YouTube", Icon: Youtube } : null,
  ].filter(Boolean) as Array<{ href: string; label: string; Icon: typeof Instagram }>;

  async function submit(values: ContactValues) {
    if (!isOnline) {
      toast.error("Reconnect before sending your message.");
      return;
    }
    const result = await submitContactMessage({ data: values });
    if (!result.success) throw new Error(result.error);
    void trackEvent({
      eventName: "Lead",
      userData: { em: values.email, fn: values.firstName, ln: values.lastName },
    });
    form.reset();
    setSubmitted(true);
    toast.success("Your message was received.");
  }

  return (
    <div className="min-h-screen bg-cream pb-20">
      <header className="bg-cocoa-deep px-4 py-16 text-center text-cream sm:py-20">
        <h1 className="font-display text-5xl font-bold sm:text-6xl">Contact</h1>
        <p className="mx-auto mt-3 max-w-xl text-cream/75">
          Send a question about the catalog or an existing order.
        </p>
      </header>
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 lg:grid-cols-[340px_1fr] lg:py-14">
        <aside className="h-fit rounded-3xl border border-border bg-white p-6 shadow-sm">
          <h2 className="font-display text-2xl font-bold text-ink">Configured contact details</h2>
          <div className="mt-6 space-y-4 text-sm">
            {settings.contact_email && (
              <a
                href={`mailto:${settings.contact_email}`}
                className="flex min-h-11 items-center gap-3 text-cocoa-deep"
              >
                <Mail className="h-5 w-5" aria-hidden="true" /> {settings.contact_email}
              </a>
            )}
            {settings.contact_phone && (
              <a
                href={`tel:${settings.contact_phone.replace(/[^+\d]/g, "")}`}
                className="flex min-h-11 items-center gap-3 text-cocoa-deep"
              >
                <Phone className="h-5 w-5" aria-hidden="true" /> {settings.contact_phone}
              </a>
            )}
            {settings.contact_address && (
              <p className="flex items-start gap-3 leading-relaxed text-mute">
                <MapPin className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />{" "}
                {settings.contact_address}
              </p>
            )}
            {!settings.contact_email && !settings.contact_phone && !settings.contact_address && (
              <p className="rounded-2xl bg-cream p-4 leading-relaxed text-mute">
                No public contact details are configured. Use the secure form to send a message.
              </p>
            )}
          </div>
          {socialLinks.length > 0 && (
            <div className="mt-6 flex gap-2 border-t border-border pt-5">
              {socialLinks.map(({ href, label, Icon }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={label}
                  className="grid h-11 w-11 place-items-center rounded-xl border border-border text-cocoa-deep"
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </a>
              ))}
            </div>
          )}
        </aside>

        <section
          className="rounded-3xl border border-border bg-white p-5 shadow-sm sm:p-8"
          aria-labelledby="contact-form-heading"
        >
          <h2 id="contact-form-heading" className="font-display text-3xl font-bold text-ink">
            Send a message
          </h2>
          {submitted && (
            <p
              className="mt-4 flex items-center gap-2 rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-800"
              role="status"
            >
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" /> Your message was received.
            </p>
          )}
          <form
            className="mt-6 space-y-5"
            onSubmit={form.handleSubmit(
              (values) => void submit(values).catch((error) => toast.error(error.message)),
            )}
          >
            <input
              {...form.register("website")}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="sr-only"
            />
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="First name" name="firstName" form={form} autoComplete="given-name" />
              <Field label="Last name" name="lastName" form={form} autoComplete="family-name" />
            </div>
            <Field label="Email" name="email" form={form} type="email" autoComplete="email" />
            <Field label="Subject" name="subject" form={form} />
            <div>
              <label htmlFor="contact-message" className="text-sm font-bold text-ink">
                Message
              </label>
              <textarea
                id="contact-message"
                rows={6}
                className="mt-1 w-full rounded-xl border border-border bg-cream/30 p-3 text-sm focus:border-gold focus:outline-none focus:ring-4 focus:ring-gold/10"
                {...form.register("message")}
              />
              {form.formState.errors.message && (
                <p className="mt-1 text-sm text-red-700" role="alert">
                  {form.formState.errors.message.message}
                </p>
              )}
            </div>
            <button
              type="submit"
              disabled={form.formState.isSubmitting || !isOnline}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-cocoa-deep px-5 font-bold text-cream disabled:opacity-50 sm:w-auto"
            >
              {form.formState.isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
              Send message
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}

function Field({
  label,
  name,
  form,
  type = "text",
  autoComplete,
}: {
  label: string;
  name: "firstName" | "lastName" | "email" | "subject";
  form: ReturnType<typeof useForm<ContactValues>>;
  type?: string;
  autoComplete?: string;
}) {
  const error = form.formState.errors[name];
  return (
    <div>
      <label htmlFor={`contact-${name}`} className="text-sm font-bold text-ink">
        {label}
      </label>
      <input
        id={`contact-${name}`}
        type={type}
        autoComplete={autoComplete}
        className="mt-1 min-h-11 w-full rounded-xl border border-border bg-cream/30 px-3 text-sm focus:border-gold focus:outline-none focus:ring-4 focus:ring-gold/10"
        {...form.register(name)}
      />
      {error && (
        <p className="mt-1 text-sm text-red-700" role="alert">
          {error.message}
        </p>
      )}
    </div>
  );
}
