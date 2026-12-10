'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTheme } from 'next-themes';
import { motion, AnimatePresence } from 'framer-motion';
import {
  LayoutDashboard,
  Compass,
  Ticket,
  Wallet,
  CalendarDays,
  Sparkles,
  MapPin,
  FolderLock,
  Music,
  Bell,
  Settings,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  User,
  MessageCircle,
  PlayCircle,
  HelpCircle,
  ShieldAlert,
} from 'lucide-react';
import { SIDEBAR_NAV_ITEMS } from '@/constants';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers';
import { useHowItWorks } from '@/components/help/how-it-works-context';
import { BrandLogo } from '@/components/layout/brand-logo';
import { CommandSearch } from '@/components/layout/command-search';
import { NotificationBell } from '@/components/layout/notification-bell';
import { SyncyWidget } from '@/components/syncy/SyncyWidget';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn, getInitials } from '@/lib/utils';
import { triggerHaptic } from '@/lib/native/haptics';

const iconMap = {
  LayoutDashboard,
  Compass,
  Ticket,
  Wallet,
  MessageCircle,
  CalendarDays,
  Sparkles,
  MapPin,
  FolderLock,
  Music,
  Bell,
  Settings,
} as const;

const MOBILE_BOTTOM_TABS = [
  { label: 'Home', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Trips', href: '/trips', icon: Compass },
  { label: 'Expenses', href: '/expenses', icon: Wallet },
  { label: 'Live Map', href: '/map', icon: MapPin },
  { label: 'Watch', href: '/watch-party', icon: Music },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { theme, setTheme } = useTheme();
  const { user, profile, signOut } = useAuth();
  const { openHowItWorks } = useHowItWorks();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [signOutAllOpen, setSignOutAllOpen] = useState(false);
  const [signingOutAll, setSigningOutAll] = useState(false);

  const handleConfirmSignOutAll = async () => {
    setSigningOutAll(true);
    try {
      await signOut('global');
      setSignOutAllOpen(false);
    } catch {
      // Toast already surfaced by signOut
    } finally {
      setSigningOutAll(false);
    }
  };

  useEffect(() => {
    if (!user || !isSupabaseConfigured()) return;
    let active = true;
    const supabase = createClient();

    const loadUnread = async () => {
      const { count } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('is_read', false);
      if (active && typeof count === 'number') setUnreadCount(count);
    };

    loadUnread();

    const handleSync = () => {
      loadUnread();
    };
    window.addEventListener('tripsync:notifications-changed', handleSync);

    const channel = supabase
      .channel(`sidebar-unread:${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
        },
        () => {
          loadUnread();
        }
      )
      .subscribe();

    return () => {
      active = false;
      window.removeEventListener('tripsync:notifications-changed', handleSync);
      supabase.removeChannel(channel);
    };
  }, [user]);

  const isRouteActive = (href: string) => {
    if (href === '/trips') return pathname === '/trips' || (pathname.startsWith('/trips/') && pathname !== '/trips/join');
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <div className="flex min-h-screen bg-background">
      {/* Desktop Collapsible Glass Sidebar */}
      <aside
        className={cn(
          'sticky top-0 hidden h-screen flex-col border-r border-border/80 bg-card/90 backdrop-blur-xl transition-all duration-200 lg:flex dark:border-white/[0.08] dark:bg-card/90',
          collapsed ? 'w-[74px]' : 'w-64'
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-border/70 px-4 dark:border-white/[0.07]">
          <BrandLogo href="/dashboard" size="md" showWordmark={!collapsed} />
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground dark:hover:bg-white/[0.07]"
            aria-label="Toggle sidebar"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {SIDEBAR_NAV_ITEMS.map((item) => {
            const Icon = iconMap[item.icon];
            const active = isRouteActive(item.href);
            const showBadge = item.href === '/notifications' && unreadCount > 0;
            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.label : undefined}
                className={cn(
                  'relative flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all',
                  active
                    ? 'bg-gradient-to-r from-cyan-400 via-sky-500 to-blue-600 text-white shadow-[0_0_22px_rgba(34,211,238,0.38)]'
                    : 'text-muted-foreground hover:bg-muted/80 hover:text-foreground dark:hover:bg-white/[0.06]',
                  collapsed && 'justify-center px-2'
                )}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!collapsed && showBadge && (
                  <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white shadow-sm">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </Link>
            );
          })}
          <button
            type="button"
            onClick={openHowItWorks}
            title={collapsed ? 'How TripSync Works' : undefined}
            className={cn(
              'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground transition-all hover:bg-muted/80 hover:text-foreground dark:hover:bg-white/[0.06]',
              collapsed && 'justify-center px-2'
            )}
          >
            <PlayCircle className="h-4 w-4 shrink-0 text-cyan-500 dark:text-cyan-400" />
            {!collapsed && <span className="truncate">How It Works</span>}
          </button>
        </nav>

        {/* Atmospheric Scenic Sidebar Footer */}
        {!collapsed && (
          <div className="mx-3 mb-2 overflow-hidden rounded-xl border border-border/60 dark:border-white/[0.08]">
            <div className="relative h-24 w-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/sidebar-forest.jpg"
                alt="Twilight mountain pines"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#071122]/90 via-[#071122]/30 to-transparent" />
              <div className="absolute inset-x-3 bottom-2 text-center">
                <p className="font-script text-base leading-tight text-white/95 drop-shadow">
                  Travel More
                  <br />
                  Worry Less ♡
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="border-t border-border/70 p-3 dark:border-white/[0.07]">
          <Link
            href="/settings"
            className={cn(
              'flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-muted dark:hover:bg-white/[0.06]',
              collapsed && 'justify-center'
            )}
          >
            <Avatar className="h-8 w-8 ring-1 ring-sky/40">
              <AvatarImage src={profile?.avatar_url ?? undefined} />
              <AvatarFallback className="bg-sky/20 text-sky font-semibold">
                {getInitials(profile?.full_name)}
              </AvatarFallback>
            </Avatar>
            {!collapsed && (
              <>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-foreground">
                    {profile?.full_name || 'Traveler'}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {profile?.email || 'Manage profile'}
                  </p>
                </div>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              </>
            )}
          </Link>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div
        className={cn(
          'flex min-w-0 flex-1 flex-col pb-24 lg:pb-0',
          !pathname?.startsWith('/watch-party') && 'overflow-x-clip'
        )}
      >
        {/* Top Header Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-1.5 border-b border-border/70 bg-background/80 px-3 backdrop-blur-xl sm:gap-4 sm:px-6 dark:border-white/[0.07] dark:bg-background/80">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="shrink-0 lg:hidden"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </Button>
            <BrandLogo href="/dashboard" size="sm" className="shrink-0 lg:hidden" />
            <CommandSearch />
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={openHowItWorks}
              title="How TripSync Works"
              aria-label="Help: How TripSync Works"
              className="hidden sm:inline-flex rounded-full border border-border/70 bg-muted/40 hover:bg-muted dark:border-white/10 dark:bg-white/[0.05] dark:hover:bg-white/[0.1]"
            >
              <HelpCircle className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
            </Button>

            <Button
              variant="ghost"
              size="icon"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              aria-label="Toggle theme"
              className="rounded-full border border-border/70 bg-muted/40 hover:bg-muted dark:border-white/10 dark:bg-white/[0.05] dark:hover:bg-white/[0.1]"
            >
              <Sun className="h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
              <Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
            </Button>

            <NotificationBell />

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-2 rounded-full border border-border/70 bg-muted/40 p-1 pr-2.5 transition-colors hover:bg-muted dark:border-white/10 dark:bg-white/[0.05] dark:hover:bg-white/[0.1]">
                  <Avatar className="h-7 w-7 ring-1 ring-sky/40">
                    <AvatarImage src={profile?.avatar_url ?? undefined} />
                    <AvatarFallback className="bg-sky/20 text-xs font-semibold text-sky">
                      {getInitials(profile?.full_name)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="hidden text-xs font-medium sm:inline-block">
                    {profile?.full_name?.split(' ')[0] || 'Account'}
                  </span>
                  <ChevronDown className="hidden h-3.5 w-3.5 text-muted-foreground sm:inline-block" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem asChild>
                  <Link href="/settings">
                    <User className="h-4 w-4" /> Profile &amp; Settings
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => signOut('local')}>
                  <LogOut className="h-4 w-4" /> Sign Out (This Device)
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setSignOutAllOpen(true)}
                  className="text-destructive focus:text-destructive"
                >
                  <ShieldAlert className="h-4 w-4" /> Sign Out All Devices
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Page Content */}
        <main className="min-w-0 flex-1 p-4 sm:p-6">
          <div className="mx-auto w-full min-w-0 max-w-7xl">{children}</div>
        </main>
      </div>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-black/50 backdrop-blur-sm"
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 250 }}
              className="fixed inset-y-0 left-0 flex w-72 flex-col bg-card shadow-xl dark:bg-card"
            >
              <div className="flex h-16 items-center justify-between border-b px-4 dark:border-white/[0.08]">
                <BrandLogo href="/dashboard" size="sm" />
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close menu"
                >
                  <X className="h-5 w-5" />
                </Button>
              </div>
              <nav className="flex-1 space-y-1 overflow-y-auto p-3">
                {SIDEBAR_NAV_ITEMS.map((item) => {
                  const Icon = iconMap[item.icon];
                  const active = isRouteActive(item.href);
                  const showBadge = item.href === '/notifications' && unreadCount > 0;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={cn(
                        'flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm font-medium',
                        active
                          ? 'bg-gradient-to-r from-cyan-400 via-sky-500 to-blue-600 text-white shadow-md'
                          : 'text-muted-foreground hover:bg-muted hover:text-foreground dark:hover:bg-white/[0.06]'
                      )}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="h-4 w-4" />
                        <span>{item.label}</span>
                      </span>
                      {showBadge && (
                        <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white">
                          {unreadCount > 9 ? '9+' : unreadCount}
                        </span>
                      )}
                    </Link>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    openHowItWorks();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground dark:hover:bg-white/[0.06]"
                >
                  <PlayCircle className="h-4 w-4 text-cyan-500 dark:text-cyan-400" />
                  <span>How It Works</span>
                </button>
              </nav>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t bg-card/95 pt-1 pb-[max(1.75rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden dark:border-white/[0.08] dark:bg-card/95">
        {MOBILE_BOTTOM_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = isRouteActive(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              onClick={() => void triggerHaptic('light')}
              className={cn(
                'flex min-h-[48px] min-w-[56px] flex-col items-center justify-center gap-1 px-2 py-1 text-[11px] font-medium active:scale-95 transition-transform',
                active ? 'text-primary dark:text-sky' : 'text-muted-foreground'
              )}
            >
              <Icon className="h-5 w-5" />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Global Syncy AI Travel Companion */}
      <SyncyWidget />

      <ConfirmDialog
        open={signOutAllOpen}
        onOpenChange={setSignOutAllOpen}
        title="Sign out of all devices?"
        description="This will end your active sessions across all phones, tablets, and browsers signed into your account, including this one."
        confirmLabel="Sign Out All Devices"
        loading={signingOutAll}
        onConfirm={handleConfirmSignOutAll}
      />
    </div>
  );
}
