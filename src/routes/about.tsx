import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Leaf,
  ShieldCheck,
  Heart,
  Sparkles,
  Target,
  Users,
  TrendingUp,
  Award,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { motion } from "../lib/motion-lite";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About Us | Aronnoo Store" },
      {
        name: "description",
        content:
          "Learn the story behind Aronnoo Store. We believe in curated, premium lifestyle products designed to elevate your everyday.",
      },
      { property: "og:title", content: "About Us | Aronnoo Store" },
    ],
    links: [{ rel: "canonical", href: "https://aronnoo.store/about" }],
  }),
  component: AboutPage,
});

const teamMembers = [
  { name: "Sarah Johnson", role: "CEO & Founder", image: "/images/about/team_ceo.webp" },
  { name: "Michael Chen", role: "CTO", image: "/images/about/team_cto.webp" },
  { name: "Emily Rodriguez", role: "Head of Design", image: "/images/about/team_design.webp" },
  { name: "David Kim", role: "Lead Developer", image: "/images/about/team_dev.webp" },
];

const stats = [
  { value: "10K+", label: "Happy Customers", icon: <Users className="w-5 h-5" /> },
  { value: "50+", label: "Curated Brands", icon: <Target className="w-5 h-5" /> },
  { value: "100%", label: "Quality Guarantee", icon: <Award className="w-5 h-5" /> },
  { value: "99%", label: "Satisfaction Rate", icon: <TrendingUp className="w-5 h-5" /> },
];

const values = [
  {
    title: "Sustainability",
    description:
      "We prioritize eco-friendly packaging and ethical sourcing in every step of our process.",
    icon: <Leaf className="w-6 h-6" />,
  },
  {
    title: "Authenticity",
    description:
      "Every brand we carry is rigorously verified for genuine quality and craftsmanship.",
    icon: <ShieldCheck className="w-6 h-6" />,
  },
  {
    title: "Customer First",
    description: "Your satisfaction is our ultimate priority, delivering excellence every time.",
    icon: <Heart className="w-6 h-6" />,
  },
  {
    title: "Innovation",
    description:
      "Pushing boundaries with cutting-edge curation for the modern discerning lifestyle.",
    icon: <Sparkles className="w-6 h-6" />,
  },
];

const fadeInUp = {
  initial: { opacity: 0, y: 30 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-100px" },
  transition: { duration: 0.8, ease: [0.22, 1, 0.36, 1] },
};

const staggerContainer = {
  initial: { opacity: 0 },
  whileInView: { opacity: 1 },
  viewport: { once: true, margin: "-100px" },
  transition: { staggerChildren: 0.15 },
};

function AboutPage() {
  return (
    <div className="bg-cream min-h-screen pb-20 sm:pb-32 overflow-hidden">
      {/* Hero Section */}
      <div className="relative bg-cocoa-deep text-cream min-h-[560px] sm:min-h-[72vh] lg:min-h-[80vh] flex items-center justify-center px-4 text-center overflow-hidden rounded-b-[2rem] sm:rounded-b-[3rem] shadow-2xl">
        <motion.div
          initial={{ scale: 1.1, opacity: 0 }}
          animate={{ scale: 1, opacity: 0.25 }}
          transition={{ duration: 2, ease: "easeOut" }}
          className="absolute inset-0 bg-[url('/images/about/about_quality.webp')] bg-cover bg-center mix-blend-overlay"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-cocoa-deep/50 via-transparent to-cocoa-deep/90" />

        <motion.div
          initial={{ opacity: 0, y: 50 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-10 mx-auto max-w-4xl flex flex-col items-center mt-12 sm:mt-20"
        >
          <Badge
            variant="outline"
            className="mb-6 sm:mb-8 border-cream/20 text-cream bg-white/5 backdrop-blur-md px-5 sm:px-6 py-2 text-xs sm:text-sm uppercase tracking-[0.16em]"
          >
            Established 2024
          </Badge>
          <h1 className="font-display text-5xl sm:text-7xl md:text-8xl lg:text-9xl mb-6 sm:mb-8 tracking-normal leading-none">
            Our Story
          </h1>
          <p className="text-base sm:text-xl lg:text-2xl text-cream/80 max-w-3xl font-light leading-relaxed">
            We believe that premium quality shouldn't be a luxury. We curate the finest lifestyle
            products to bring elegance into your everyday.
          </p>
        </motion.div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 sm:py-24 lg:py-32">
        {/* Mission & Stats Split */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-24 items-center mb-20 lg:mb-40">
          <motion.div {...fadeInUp}>
            <div className="inline-flex items-center gap-2 bg-gold/10 text-gold px-4 py-2 rounded-full mb-8">
              <Sparkles className="w-4 h-4" />
              <span className="text-sm font-medium uppercase tracking-wider">Our Mission</span>
            </div>
            <h2 className="font-display text-4xl sm:text-6xl text-ink mb-6 sm:mb-8 leading-tight tracking-normal">
              Transforming Ideas <br />
              <span className="text-cocoa italic">Into Reality</span>
            </h2>
            <p className="text-base sm:text-xl text-mute mb-8 sm:mb-10 leading-relaxed font-light">
              Founded in 2024, Aronnoo Store started with a simple idea: to create a single
              destination where discerning customers could find everything they need for a refined
              lifestyle. From sustainable fashion to cutting-edge home decor, every item is
              hand-picked by our expert curators.
            </p>
            <Link to="/shop" search={{ category: "All", q: "" }} className="block sm:inline-block">
              <Button className="group min-h-12 w-full justify-center gap-3 rounded-full bg-ink px-6 py-3 text-sm text-white transition-all duration-300 hover:bg-cocoa sm:w-auto sm:px-10 sm:py-4 sm:text-lg">
                Explore Our Collection{" "}
                <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
              </Button>
            </Link>
          </motion.div>

          <motion.div
            variants={staggerContainer}
            initial="initial"
            whileInView="whileInView"
            className="grid grid-cols-2 gap-3 sm:gap-6 relative"
          >
            <div className="absolute inset-0 bg-gold/5 blur-3xl rounded-full -z-10" />
            {stats.map((stat, index) => (
              <motion.div
                variants={fadeInUp}
                key={index}
                className="bg-white/80 backdrop-blur-xl border border-border/50 rounded-2xl sm:rounded-[2rem] p-4 sm:p-8 shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:shadow-[0_8px_30px_rgb(0,0,0,0.08)] transition-all"
              >
                <div className="text-cocoa mb-6 bg-cream-dark w-14 h-14 rounded-2xl flex items-center justify-center shadow-inner">
                  {stat.icon}
                </div>
                <div className="font-display text-3xl sm:text-5xl text-ink mb-2">{stat.value}</div>
                <div className="text-[10px] sm:text-sm font-medium text-mute uppercase tracking-[0.12em]">
                  {stat.label}
                </div>
              </motion.div>
            ))}
          </motion.div>
        </div>

        {/* Core Values - Editorial Layout */}
        <motion.div {...fadeInUp} className="mb-20 lg:mb-40">
          <div className="text-center mb-12 sm:mb-20">
            <h2 className="font-display text-4xl sm:text-6xl text-ink mb-4 sm:mb-6 tracking-normal">
              What Drives Us
            </h2>
            <p className="text-mute max-w-2xl mx-auto text-base sm:text-xl font-light">
              The core principles that guide our curation and define our relationship with our
              community.
            </p>
          </div>

          <motion.div
            variants={staggerContainer}
            initial="initial"
            whileInView="whileInView"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6"
          >
            {values.map((value, index) => (
              <motion.div
                variants={fadeInUp}
                key={index}
                className={`relative group bg-white rounded-3xl lg:rounded-[2.5rem] p-6 sm:p-10 shadow-sm border border-border/50 transition-all duration-500 hover:shadow-xl hover:-translate-y-2 overflow-hidden ${index % 2 === 1 ? "lg:translate-y-12" : ""}`}
              >
                <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-bl from-cream-dark to-transparent opacity-50 rounded-bl-[5rem] transition-transform duration-500 group-hover:scale-110" />
                <div className="w-16 h-16 bg-cream-dark rounded-2xl flex items-center justify-center text-cocoa mb-8 relative z-10 transition-transform duration-500 group-hover:scale-110 group-hover:rotate-3">
                  {value.icon}
                </div>
                <h3 className="text-2xl font-display font-semibold mb-4 text-ink relative z-10">
                  {value.title}
                </h3>
                <p className="text-mute leading-relaxed font-light relative z-10">
                  {value.description}
                </p>
              </motion.div>
            ))}
          </motion.div>
        </motion.div>

        {/* Team Section */}
        <motion.div {...fadeInUp}>
          <div className="flex flex-col md:flex-row justify-between items-end mb-16 gap-8">
            <div>
              <h2 className="font-display text-4xl sm:text-6xl text-ink mb-4 sm:mb-6 tracking-normal">
                Meet Our Team
              </h2>
              <p className="text-mute max-w-xl text-base sm:text-xl font-light">
                A team of passionate innovators committed to making a difference through curation
                and creativity.
              </p>
            </div>
            <span
              role="button"
              onClick={(e) => e.preventDefault()}
              className="inline-flex min-h-11 items-center justify-center rounded-full px-8 border border-cocoa/20 text-cocoa hover:bg-cocoa hover:text-white transition-colors text-sm font-medium cursor-pointer"
            >
              Join Our Team
            </span>
          </div>

          <motion.div
            variants={staggerContainer}
            initial="initial"
            whileInView="whileInView"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8"
          >
            {teamMembers.map((member, index) => (
              <motion.div
                variants={fadeInUp}
                key={index}
                className="group relative overflow-hidden rounded-[2rem] aspect-[3/4] bg-cream-dark shadow-md"
              >
                <img
                  src={member.image}
                  alt={member.name}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-110"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-cocoa-deep/90 via-cocoa-deep/20 to-transparent opacity-80 transition-opacity duration-500 group-hover:opacity-100" />
                <div className="absolute bottom-0 left-0 right-0 p-8 text-cream transform transition-all duration-500 translate-y-4 group-hover:translate-y-0">
                  <h3 className="font-display text-3xl mb-2">{member.name}</h3>
                  <p className="text-cream/80 font-medium tracking-wide uppercase text-xs">
                    {member.role}
                  </p>
                </div>
              </motion.div>
            ))}
          </motion.div>
        </motion.div>
      </div>
    </div>
  );
}
