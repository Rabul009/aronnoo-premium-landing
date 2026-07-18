import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ChevronDown, MessageCircleQuestion, PhoneCall, Mail } from "lucide-react";
import { motion, AnimatePresence } from "../lib/motion-lite";

export const Route = createFileRoute("/faq")({
  head: () => ({
    meta: [
      { title: "Frequently Asked Questions | Aronnoo Store" },
      {
        name: "description",
        content:
          "Find answers to frequently asked questions about Aronnoo Store, including shipping, returns, and product quality.",
      },
      { property: "og:title", content: "FAQ | Aronnoo Store" },
    ],
    links: [{ rel: "canonical", href: "https://aronnoo.store/faq" }],
  }),
  component: FAQPage,
});

const FAQS = [
  {
    category: "Shipping & Delivery",
    questions: [
      {
        q: "How long does shipping take?",
        a: "Standard shipping takes 3-5 business days. Expedited shipping is available at checkout for 1-2 day delivery.",
      },
      {
        q: "Do you ship internationally?",
        a: "Yes, we ship to over 50 countries globally. International shipping times vary between 7-14 business days depending on customs.",
      },
    ],
  },
  {
    category: "Returns & Exchanges",
    questions: [
      {
        q: "What is your return policy?",
        a: "We offer a 30-day hassle-free return policy for all unworn and unused items in their original packaging.",
      },
      {
        q: "How do I initiate a return?",
        a: "You can initiate a return by logging into your account, navigating to your orders, and clicking 'Return Item'. A prepaid label will be generated for you.",
      },
    ],
  },
  {
    category: "Payment & Accounts",
    questions: [
      {
        q: "What payment methods do you accept?",
        a: "We accept all major credit cards (Visa, MasterCard, Amex), PayPal, and Apple Pay.",
      },
      {
        q: "Do I need an account to place an order?",
        a: "No, you can checkout as a guest. However, creating an account allows you to track orders and save wishlists.",
      },
    ],
  },
];

const fadeInUp = {
  initial: { opacity: 0, y: 20 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-50px" },
  transition: { duration: 0.5 },
};

const staggerContainer = {
  initial: { opacity: 0 },
  whileInView: { opacity: 1 },
  viewport: { once: true, margin: "-50px" },
  transition: { staggerChildren: 0.1 },
};

function FAQPage() {
  const [openQ, setOpenQ] = useState<string | null>("0-0");

  return (
    <div className="bg-cream min-h-screen pb-20 sm:pb-32">
      {/* Hero Banner */}
      <div className="relative bg-cocoa-deep text-cream py-16 sm:py-24 px-4 text-center overflow-hidden">
        <div className="absolute inset-0 opacity-20 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-gold via-transparent to-transparent" />
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8 }}
          className="relative z-10 max-w-2xl mx-auto"
        >
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-white/10 backdrop-blur-sm mb-6 border border-white/20">
            <MessageCircleQuestion className="w-8 h-8 text-gold" />
          </div>
          <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl mb-4">How can we help?</h1>
          <p className="text-base sm:text-lg text-cream/80 font-light">
            Find answers to common questions about our products, shipping, returns, and more.
          </p>
        </motion.div>
      </div>

      <div className="mx-auto max-w-4xl px-4 py-10 sm:py-16 lg:px-8 -mt-10 relative z-20">
        <motion.div
          variants={staggerContainer}
          initial="initial"
          whileInView="whileInView"
          className="space-y-12"
        >
          {FAQS.map((section, idx) => (
            <motion.div
              variants={fadeInUp}
              key={idx}
              className="bg-white rounded-3xl sm:rounded-[2rem] p-5 sm:p-10 shadow-sm border border-border/50"
            >
              <h2 className="font-display text-xl sm:text-3xl text-ink mb-6 sm:mb-8 flex items-center gap-3 sm:gap-4">
                <span className="w-8 h-px bg-gold"></span>
                {section.category}
              </h2>
              <div className="space-y-4">
                {section.questions.map((faq, fIdx) => {
                  const id = `${idx}-${fIdx}`;
                  const isOpen = openQ === id;
                  return (
                    <div
                      key={fIdx}
                      className={`rounded-2xl border transition-all duration-300 overflow-hidden ${isOpen ? "border-gold/30 bg-gold/5" : "border-border/60 bg-cream/30 hover:border-border hover:bg-cream/50"}`}
                    >
                      <button
                        onClick={() => setOpenQ(isOpen ? null : id)}
                        aria-expanded={isOpen}
                        className="flex min-h-14 w-full items-center justify-between p-4 sm:p-6 text-left"
                      >
                        <span
                          className={`font-semibold text-base sm:text-lg transition-colors ${isOpen ? "text-cocoa-deep" : "text-ink hover:text-cocoa"}`}
                        >
                          {faq.q}
                        </span>
                        <div
                          className={`shrink-0 ml-4 w-8 h-8 rounded-full flex items-center justify-center transition-colors ${isOpen ? "bg-gold/20 text-cocoa-deep" : "bg-white text-mute shadow-sm"}`}
                        >
                          <ChevronDown
                            className={`h-4 w-4 transition-transform duration-300 ${isOpen ? "rotate-180" : ""}`}
                          />
                        </div>
                      </button>
                      <AnimatePresence>
                        {isOpen && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: "auto", opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.3, ease: "easeInOut" }}
                            className="overflow-hidden"
                          >
                            <div className="px-4 sm:px-6 pb-5 sm:pb-6 pt-0 text-mute leading-relaxed text-sm sm:text-base">
                              <div className="h-px w-full bg-border/50 mb-4"></div>
                              {faq.a}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          ))}
        </motion.div>

        {/* Contact Support Section */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6, delay: 0.2 }}
          className="mt-12 sm:mt-16 bg-gradient-to-br from-cream-dark to-beige rounded-3xl sm:rounded-[2.5rem] p-6 sm:p-12 text-center border border-border relative overflow-hidden"
        >
          <div className="absolute top-0 right-0 w-64 h-64 bg-gold/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2"></div>
          <div className="relative z-10">
            <h3 className="font-display text-3xl sm:text-4xl text-ink mb-4">
              Still have questions?
            </h3>
            <p className="text-base sm:text-lg text-mute mb-8 sm:mb-10 max-w-xl mx-auto font-light">
              Our dedicated customer care team is always here to help you with any inquiries you
              might have.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link
                to="/contact"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-cocoa px-8 py-4 text-sm font-semibold text-cream hover:bg-cocoa-deep transition shadow-lg shadow-cocoa/20 active:scale-95"
              >
                <Mail className="w-4 h-4" /> Email Support
              </Link>
              <a
                href="tel:+1234567890"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-white border border-border px-8 py-4 text-sm font-semibold text-ink hover:border-gold hover:text-cocoa transition shadow-sm active:scale-95"
              >
                <PhoneCall className="w-4 h-4" /> 1-800-ARONNOO
              </a>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
