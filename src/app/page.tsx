'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Wallet,
  MapPin,
  FolderLock,
  CalendarDays,
  Music,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Users,
  CheckCircle2,
  PlayCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BrandLogo } from '@/components/layout/brand-logo';
import { HowItWorksModal } from '@/components/help/how-it-works-modal';
import { useAuth } from '@/components/providers';

const features = [
  {
    icon: Wallet,
    title: 'Splitwise-Grade Expenses',
    description:
      'Split equally, by percentage, custom amounts, or selected members with an automated minimum-transfer settlement engine.',
    color: 'bg-emerald/10 text-emerald',
  },
  {
    icon: MapPin,
    title: 'Live Map & Find My Group',
    description:
      'Opt-in real-time location sharing, separation alerts when a friend drifts away, SOS beacon, and nearest meeting point.',
    color: 'bg-sky/15 text-sky-600 dark:text-sky',
  },
  {
    icon: FolderLock,
    title: 'Travel Vault',
    description:
      'Encrypted document storage for flight tickets, hotel bookings, IDs, and insurance with granular group sharing.',
    color: 'bg-primary/10 text-primary dark:text-sky',
  },
  {
    icon: CalendarDays,
    title: 'Collaborative Itinerary',
    description:
      'Day-by-day planner with drag-and-drop reordering, member place suggestions, approval workflow, and daily route maps.',
    color: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  },
  {
    icon: Sparkles,
    title: 'Explore Nearby',
    description:
      'Live Google Places discovery for temples, restaurants, hotels, and attractions with one-click Add to Itinerary.',
    color: 'bg-purple-500/10 text-purple-600 dark:text-purple-400',
  },
  {
    icon: Music,
    title: 'Synced Watch Party',
    description:
      'Listen to YouTube music together in real-time with shared queues, host controls, timestamp sync, and room chat.',
    color: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
  },
];

export default function LandingPage() {
  const { user } = useAuth();
  const [howItWorksOpen, setHowItWorksOpen] = useState(false);

  return (
    <div className="min-h-screen bg-background">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <BrandLogo href="/" size="md" wordmarkClassName="text-xl" />

          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setHowItWorksOpen(true)}
              className="hidden sm:inline-flex text-cyan-600 hover:text-cyan-500 dark:text-cyan-300"
            >
              <PlayCircle className="h-4 w-4" /> How It Works
            </Button>
            {user ? (
              <Button asChild>
                <Link href="/dashboard">
                  Open Dashboard <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            ) : (
              <>
                <Button variant="ghost" asChild>
                  <Link href="/login">Sign In</Link>
                </Button>
                <Button asChild>
                  <Link href="/register">
                    Get Started <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden px-4 pb-20 pt-16 sm:px-6 lg:px-8 lg:pt-24">
        <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[480px] bg-gradient-to-b from-sky/10 via-transparent to-transparent" />
        <div className="mx-auto max-w-5xl text-center">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
          >
            <span className="inline-flex items-center gap-2 rounded-full border bg-card px-4 py-1.5 text-xs font-semibold text-primary shadow-sm dark:text-sky">
              <Sparkles className="h-3.5 w-3.5 text-accent" />
              Your Trips. Your Expenses. Your Memories. All in Sync.
            </span>

            <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-foreground sm:text-6xl lg:leading-[1.1]">
              One collaborative command center for{' '}
              <span className="bg-gradient-to-r from-primary via-sky to-accent bg-clip-text text-transparent dark:from-sky dark:to-accent">
                every group journey
              </span>
            </h1>

            <p className="mx-auto mt-6 max-w-2xl text-base text-muted-foreground sm:text-lg">
              Plan itineraries together, split expenses automatically, safeguard travel documents,
              track live group locations, discover nearby places, and jam to music in sync.
            </p>

            <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
              <Button size="lg" className="h-12 px-7 text-base" asChild>
                <Link href={user ? '/dashboard' : '/register'}>
                  {user ? 'Go to Dashboard' : 'Start Planning Free'}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button size="lg" variant="outline" className="h-12 px-7 text-base" asChild>
                <Link href="/trips/join">Join Trip with Code</Link>
              </Button>
              <Button
                type="button"
                size="lg"
                variant="outline"
                onClick={() => setHowItWorksOpen(true)}
                className="h-12 border-cyan-400/50 bg-cyan-500/10 px-6 text-base text-cyan-600 shadow-[0_0_20px_rgba(34,211,238,0.15)] transition-all hover:-translate-y-0.5 hover:border-cyan-400 hover:bg-cyan-500/20 dark:text-cyan-300 dark:hover:text-white active:scale-[0.98]"
              >
                <PlayCircle className="h-4 w-4" /> See How It Works
              </Button>
            </div>

            <div className="mt-10 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-xs font-medium text-muted-foreground sm:text-sm">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-accent" /> Unique Trip Codes
              </span>
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-accent" /> Row-Level Security
              </span>
              <span className="flex items-center gap-1.5">
                <Users className="h-4 w-4 text-accent" /> Real-Time Collaboration
              </span>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Feature Grid */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-12 text-center">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Everything you need, seamlessly connected
          </h2>
          <p className="mt-2 text-muted-foreground">
            Built for solo travelers, couples, and friend groups who hate juggling five apps.
          </p>
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature, index) => {
            const Icon = feature.icon;
            return (
              <motion.div
                key={feature.title}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.35, delay: index * 0.05 }}
                className="group rounded-2xl border bg-card p-6 shadow-sm transition-all hover:-translate-y-1 hover:shadow-md"
              >
                <div
                  className={`mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl ${feature.color}`}
                >
                  <Icon className="h-6 w-6" />
                </div>
                <h3 className="text-lg font-semibold text-foreground">{feature.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {feature.description}
                </p>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t bg-card/40 py-8 text-center text-sm text-muted-foreground">
        <div className="mx-auto max-w-7xl px-4">
          © {new Date().getFullYear()} TripSync. Built with Next.js, Supabase, Google Maps &amp; YouTube.
        </div>
      </footer>

      <HowItWorksModal open={howItWorksOpen} onClose={() => setHowItWorksOpen(false)} />
    </div>
  );
}
