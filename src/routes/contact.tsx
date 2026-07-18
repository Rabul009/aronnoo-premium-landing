import { createFileRoute } from "@tanstack/react-router";
import { Mail, Phone, MapPin, Instagram, Twitter, Facebook, Send, CheckCircle } from "lucide-react";
import { useState } from "react";
import { submitContactMessage } from "../lib/contact.server";
import { trackEvent } from "../lib/tracking";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact Us | Aronnoo Store" },
      {
        name: "description",
        content:
          "Get in touch with Aronnoo Store. Our customer support team is here to assist you with your premium lifestyle shopping experience.",
      },
      { property: "og:title", content: "Contact Us | Aronnoo Store" },
    ],
    links: [{ rel: "canonical", href: "https://aronnoo.store/contact" }],
  }),
  component: ContactPage,
});

function ContactPage() {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError("");

    const form = e.currentTarget;
    const formData = new FormData(form);
    const payload = {
      firstName: String(formData.get("firstName") || ""),
      lastName: String(formData.get("lastName") || ""),
      email: String(formData.get("email") || ""),
      subject: String(formData.get("subject") || ""),
      message: String(formData.get("message") || ""),
      website: String(formData.get("website") || ""),
    };

    try {
      const result = await submitContactMessage({ data: payload });
      if (!result.success) throw new Error(result.error || "Message could not be sent.");
      void trackEvent({
        eventName: "Lead",
        userData: {
          em: payload.email,
          fn: payload.firstName,
          ln: payload.lastName,
        },
      }).catch(() => undefined);
      form.reset();
      setIsSuccess(true);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Message could not be sent.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-cream min-h-screen pb-24">
      {/* Premium Hero Section */}
      <div className="bg-gradient-to-br from-cocoa-deep to-cocoa text-cream py-14 sm:py-20 px-4 text-center relative overflow-hidden">
        <div className="absolute inset-0 opacity-20 bg-[radial-gradient(circle_at_top,_var(--tw-gradient-stops))] from-gold via-transparent to-transparent" />
        <div className="absolute inset-0 opacity-15 [background:radial-gradient(circle_at_20%_20%,rgba(212,175,55,0.45),transparent_28%),radial-gradient(circle_at_80%_0%,rgba(255,255,255,0.18),transparent_24%)]" />
        <div className="relative z-10">
          <h1 className="font-display text-4xl sm:text-5xl md:text-6xl tracking-tight mb-4">
            Contact Us
          </h1>
          <p className="text-cream/80 max-w-lg mx-auto text-sm sm:text-base font-medium">
            Have a question, feedback, or need assistance? We're here to help you every step of the
            way.
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-8 sm:py-12 lg:px-8 -mt-8 relative z-20">
        {/* Responsive Grid with Mobile Reordering (order-last on form so info is first on mobile) */}
        <div className="flex flex-col lg:flex-row gap-8 lg:gap-12">
          {/* Contact Information Card */}
          <div className="lg:w-[450px] shrink-0 bg-white p-5 sm:p-10 rounded-3xl shadow-xl shadow-cocoa/5 border border-border/50 h-fit relative overflow-hidden">
            <div className="absolute right-0 top-0 h-24 w-24 rounded-bl-full bg-gold/10 sm:h-32 sm:w-32" />

            <h3 className="font-display text-3xl text-ink mb-2">Get in Touch</h3>
            <p className="text-mute text-sm mb-10 max-w-[280px]">
              Our dedicated team is always ready to hear from you.
            </p>

            <div className="space-y-8 relative z-10">
              <div className="flex items-start gap-5 group">
                <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-cream text-cocoa-deep group-hover:bg-gold group-hover:text-white transition-colors duration-300">
                  <Mail className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="font-semibold text-ink mb-1">Email Support</h4>
                  <a
                    href="mailto:support@aronnoo.com"
                    className="block text-sm text-mute hover:text-gold transition-colors"
                  >
                    support@aronnoo.com
                  </a>
                  <a
                    href="mailto:sales@aronnoo.com"
                    className="block text-sm text-mute hover:text-gold transition-colors mt-0.5"
                  >
                    sales@aronnoo.com
                  </a>
                </div>
              </div>

              <div className="flex items-start gap-5 group">
                <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-cream text-cocoa-deep group-hover:bg-gold group-hover:text-white transition-colors duration-300">
                  <Phone className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="font-semibold text-ink mb-1">Phone Enquiries</h4>
                  <a
                    href="tel:+15551234567"
                    className="block text-sm text-mute hover:text-gold transition-colors"
                  >
                    +1 (555) 123-4567
                  </a>
                  <p className="text-xs text-mute mt-1 font-medium bg-cream inline-block px-2 py-0.5 rounded-md">
                    Mon - Fri: 9am - 6pm EST
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-5 group">
                <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-cream text-cocoa-deep group-hover:bg-gold group-hover:text-white transition-colors duration-300">
                  <MapPin className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="font-semibold text-ink mb-1">Office Location</h4>
                  <p className="text-sm text-mute leading-relaxed">
                    123 Premium Blvd, Suite 400
                    <br />
                    New York, NY 10001
                    <br />
                    United States
                  </p>
                </div>
              </div>
            </div>

            {/* Social Media Links */}
            <div className="mt-12 pt-8 border-t border-border/50">
              <h4 className="font-semibold text-ink mb-4 text-sm uppercase tracking-wider">
                Connect With Us
              </h4>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-label="Instagram"
                  onClick={(e) => e.preventDefault()}
                  className="grid h-11 w-11 place-items-center rounded-full bg-cream text-cocoa hover:bg-gold hover:text-white transition-all duration-300 transform hover:-translate-y-1 cursor-pointer"
                >
                  <Instagram className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Twitter"
                  onClick={(e) => e.preventDefault()}
                  className="grid h-11 w-11 place-items-center rounded-full bg-cream text-cocoa hover:bg-gold hover:text-white transition-all duration-300 transform hover:-translate-y-1 cursor-pointer"
                >
                  <Twitter className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Facebook"
                  onClick={(e) => e.preventDefault()}
                  className="grid h-11 w-11 place-items-center rounded-full bg-cream text-cocoa hover:bg-gold hover:text-white transition-all duration-300 transform hover:-translate-y-1 cursor-pointer"
                >
                  <Facebook className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Contact Form */}
          <div className="flex-1 bg-white p-5 sm:p-10 rounded-3xl shadow-xl shadow-cocoa/5 border border-border/50 order-last lg:order-none">
            <h2 className="font-display text-2xl sm:text-3xl text-ink mb-2">Send us a Message</h2>
            <p className="text-mute mb-8 text-sm">
              Fill out the form below and our customer care team will get back to you within 24
              hours.
            </p>

            {isSuccess ? (
              <div className="bg-green-50 border border-green-200 rounded-2xl p-8 text-center animate-in fade-in zoom-in duration-500 flex flex-col items-center justify-center min-h-[350px]">
                <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mb-6">
                  <CheckCircle className="w-10 h-10 text-green-600" />
                </div>
                <h3 className="font-display text-3xl text-ink mb-3">Message Sent!</h3>
                <p className="text-mute max-w-sm mx-auto mb-8">
                  Thank you for reaching out. We have received your message and will respond to you
                  shortly at the email provided.
                </p>
                <button
                  onClick={() => setIsSuccess(false)}
                  className="rounded-full bg-white border border-border px-6 py-2.5 text-sm font-semibold text-ink hover:bg-cream transition-colors shadow-sm"
                >
                  Send Another Message
                </button>
              </div>
            ) : (
              <form className="space-y-6" onSubmit={handleSubmit}>
                <input
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  className="sr-only"
                  aria-hidden="true"
                />
                {submitError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                  >
                    {submitError}
                  </div>
                )}
                <div className="grid gap-6 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-mute ml-1 uppercase tracking-wider">
                      First Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      name="firstName"
                      required
                      maxLength={100}
                      placeholder="John"
                      className="min-h-12 w-full rounded-xl border border-border bg-cream/30 px-4 text-sm transition-all focus:border-gold focus:bg-white focus:outline-none focus:ring-4 focus:ring-gold/10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-mute ml-1 uppercase tracking-wider">
                      Last Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      name="lastName"
                      required
                      maxLength={100}
                      placeholder="Doe"
                      className="min-h-12 w-full rounded-xl border border-border bg-cream/30 px-4 text-sm transition-all focus:border-gold focus:bg-white focus:outline-none focus:ring-4 focus:ring-gold/10"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-mute ml-1 uppercase tracking-wider">
                    Email Address <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="email"
                    name="email"
                    required
                    maxLength={254}
                    placeholder="john@example.com"
                    className="min-h-12 w-full rounded-xl border border-border bg-cream/30 px-4 text-sm transition-all focus:border-gold focus:bg-white focus:outline-none focus:ring-4 focus:ring-gold/10"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-mute ml-1 uppercase tracking-wider">
                    Subject
                  </label>
                  <input
                    type="text"
                    name="subject"
                    maxLength={160}
                    placeholder="How can we help you?"
                    className="min-h-12 w-full rounded-xl border border-border bg-cream/30 px-4 text-sm transition-all focus:border-gold focus:bg-white focus:outline-none focus:ring-4 focus:ring-gold/10"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-mute ml-1 uppercase tracking-wider">
                    Message <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    name="message"
                    rows={5}
                    required
                    minLength={10}
                    maxLength={5000}
                    placeholder="Write your message here..."
                    className="w-full rounded-xl border border-border bg-cream/30 px-4 py-3.5 text-sm transition-all focus:border-gold focus:bg-white focus:outline-none focus:ring-4 focus:ring-gold/10 resize-none"
                  ></textarea>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full sm:w-auto rounded-2xl bg-cocoa text-cream px-8 py-4 font-bold text-sm sm:text-base hover:bg-cocoa-deep transition-all shadow-xl shadow-cocoa/20 disabled:opacity-70 disabled:cursor-not-allowed flex justify-center items-center gap-2 group relative overflow-hidden mt-4"
                >
                  <div className="absolute inset-0 bg-white/20 translate-y-full group-hover:translate-y-0 transition-transform duration-300 ease-out"></div>
                  <span className="relative z-10 flex items-center gap-2">
                    {isSubmitting ? (
                      <div className="flex items-center gap-2 animate-pulse">
                        Sending Message...
                      </div>
                    ) : (
                      <>
                        Send Message
                        <Send className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                      </>
                    )}
                  </span>
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
