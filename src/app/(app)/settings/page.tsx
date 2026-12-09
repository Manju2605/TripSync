'use client';

import React, { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import {
  User,
  Save,
  Upload,
  Sun,
  Moon,
  Monitor,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  LogOut,
  KeyRound,
  Palette,
  Check,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers';
import { COLOR_THEMES } from '@/constants';
import { cn, formatCurrency, getInitials } from '@/lib/utils';
import type { ThemePreference } from '@/types/database';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

export default function SettingsPage() {
  const { user, profile, refreshProfile, colorTheme, setColorTheme, signOut } = useAuth();
  const { theme, setTheme } = useTheme();

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const [totalTrips, setTotalTrips] = useState(0);
  const [totalPaid, setTotalPaid] = useState(0);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [sessionAction, setSessionAction] = useState<'others' | 'global' | null>(null);
  const [revokingSessions, setRevokingSessions] = useState(false);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name || '');
      setPhone(profile.phone || '');
      setEmergencyName(profile.emergency_contact_name || '');
      setEmergencyPhone(profile.emergency_contact_phone || '');
    }
  }, [profile]);

  useEffect(() => {
    if (!user || !isSupabaseConfigured()) return;
    const supabase = createClient();
    Promise.all([
      supabase
        .from('trip_members')
        .select('trip_id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('status', 'active'),
      supabase.from('expenses').select('amount').eq('paid_by', user.id),
    ]).then(([tripsRes, expRes]) => {
      setTotalTrips(tripsRes.count ?? 0);
      const sum = (expRes.data || []).reduce((acc, r) => acc + Number(r.amount || 0), 0);
      setTotalPaid(sum);
    });
  }, [user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    try {
      const supabase = createClient();
      let avatarUrl = profile?.avatar_url ?? null;

      if (avatarFile) {
        const ext = avatarFile.name.split('.').pop();
        const path = `${user.id}/avatar.${ext}`;
        const { error: upErr } = await supabase.storage
          .from('avatars')
          .upload(path, avatarFile, { upsert: true });
        if (!upErr) {
          avatarUrl = `${supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl}?t=${Date.now()}`;
        }
      }

      const { error } = await supabase
        .from('profiles')
        .update({
          full_name: fullName.trim(),
          phone: phone.trim() || null,
          emergency_contact_name: emergencyName.trim() || null,
          emergency_contact_phone: emergencyPhone.trim() || null,
          avatar_url: avatarUrl,
          theme_preference: (theme as ThemePreference) || 'system',
          updated_at: new Date().toISOString(),
        })
        .eq('id', user.id);

      if (error) {
        toast.error(error.message);
        return;
      }

      await refreshProfile();
      toast.success('Profile updated!');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmSessionAction = async () => {
    if (!sessionAction) return;
    setRevokingSessions(true);
    try {
      await signOut(sessionAction);
      setSessionAction(null);
    } catch {
      // Error toast handled by signOut
    } finally {
      setRevokingSessions(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSupabaseConfigured()) return;
    if (newPassword.length < 6) {
      toast.error('Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('Passwords do not match.');
      return;
    }
    setUpdatingPassword(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        toast.error(error.message);
        return;
      }
      setNewPassword('');
      setConfirmPassword('');
      toast.success('Password updated! You can also sign out other devices below.');
    } finally {
      setUpdatingPassword(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Profile &amp; Settings</h1>
        <p className="text-sm text-muted-foreground">
          Manage your traveler profile, emergency contacts, and appearance preferences.
        </p>
      </div>

      {/* Stats */}
      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="p-5">
          <p className="text-xs font-medium text-muted-foreground">Total Trips Joined</p>
          <p className="mt-1 text-2xl font-bold">{totalTrips}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-muted-foreground">Total Expenses Paid</p>
          <p className="mt-1 text-2xl font-bold text-accent">{formatCurrency(totalPaid)}</p>
        </Card>
      </div>

      {/* Profile Form */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <User className="h-5 w-5 text-sky" /> Personal Information
          </CardTitle>
          <CardDescription>Update your display name, avatar, and contact details.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveProfile} className="space-y-5">
            <div className="flex items-center gap-4">
              <Avatar className="h-16 w-16">
                <AvatarImage src={profile?.avatar_url ?? undefined} />
                <AvatarFallback className="text-base">
                  {getInitials(fullName || profile?.full_name)}
                </AvatarFallback>
              </Avatar>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium hover:bg-muted">
                <Upload className="h-4 w-4" />
                <span>{avatarFile ? avatarFile.name : 'Change Photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => setAvatarFile(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Full Name</Label>
                <Input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Email Address</Label>
                <Input value={profile?.email || user?.email || ''} disabled />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Phone Number (optional)</Label>
              <Input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
              />
            </div>

            <div className="rounded-xl border bg-muted/30 p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <ShieldAlert className="h-4 w-4 text-destructive" />
                Emergency Contact (for Travel Companion SOS)
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label className="text-xs">Contact Name</Label>
                  <Input
                    value={emergencyName}
                    onChange={(e) => setEmergencyName(e.target.value)}
                    placeholder="Parent / Guardian / Friend"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Contact Phone</Label>
                  <Input
                    value={emergencyPhone}
                    onChange={(e) => setEmergencyPhone(e.target.value)}
                    placeholder="+91 98765 00000"
                  />
                </div>
              </div>
            </div>

            <Button type="submit" disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Changes
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Appearance / Mode & Color Themes */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Palette className="h-5 w-5 text-sky" /> Appearance &amp; Themes
          </CardTitle>
          <CardDescription>
            Choose your preferred Light/Dark mode and color theme.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Mode
            </Label>
            <div className="flex flex-wrap gap-3">
              {(
                [
                  { id: 'light', label: 'Light', icon: Sun },
                  { id: 'dark', label: 'Dark', icon: Moon },
                  { id: 'system', label: 'System', icon: Monitor },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                return (
                  <Button
                    key={opt.id}
                    variant={theme === opt.id ? 'default' : 'outline'}
                    onClick={() => setTheme(opt.id)}
                  >
                    <Icon className="h-4 w-4" /> {opt.label}
                  </Button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Color Theme
            </Label>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {COLOR_THEMES.map((ct) => {
                const active = colorTheme === ct.id;
                return (
                  <button
                    key={ct.id}
                    type="button"
                    onClick={() => {
                      setColorTheme(ct.id);
                      toast.success(`Theme switched to ${ct.name}`);
                    }}
                    className={cn(
                      'flex items-center justify-between rounded-xl border p-3 text-left transition-all hover:bg-muted/50',
                      active && 'border-primary ring-2 ring-primary/20 bg-primary/5'
                    )}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="flex -space-x-1.5">
                        <span
                          className="h-5 w-5 rounded-full border border-black/15 shadow-sm dark:border-white/30"
                          style={{ backgroundColor: ct.primary }}
                        />
                        <span
                          className="h-5 w-5 rounded-full border border-black/15 shadow-sm dark:border-white/30"
                          style={{ backgroundColor: ct.accent }}
                        />
                      </div>
                      <div className="min-w-0">
                        <span className="block truncate text-sm font-medium">{ct.name}</span>
                        <span className="block text-[10px] text-muted-foreground">{ct.tag}</span>
                      </div>
                    </div>
                    {active && <Check className="h-4 w-4 text-primary" />}
                  </button>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Security & Sessions */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <ShieldCheck className="h-5 w-5 text-sky" /> Security &amp; Sessions
          </CardTitle>
          <CardDescription>
            Protect your account if you signed in on another phone, laptop, or shared browser.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="rounded-xl border bg-muted/30 p-4 space-y-3">
            <div>
              <p className="text-sm font-semibold">Manage Active Devices</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Sign out other devices while keeping this browser logged in, or sign out everywhere
                if you think someone else has access.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSessionAction('others')}
                disabled={!user}
              >
                <LogOut className="h-4 w-4" /> Sign Out Other Devices
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => setSessionAction('global')}
                disabled={!user}
              >
                <ShieldAlert className="h-4 w-4" /> Sign Out All Devices
              </Button>
            </div>
          </div>

          <form onSubmit={handleUpdatePassword} className="space-y-4 border-t pt-5">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <KeyRound className="h-4 w-4 text-sky" /> Change Password
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="new-password" className="text-xs">
                  New Password
                </Label>
                <Input
                  id="new-password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  minLength={6}
                  autoComplete="new-password"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="confirm-password" className="text-xs">
                  Confirm New Password
                </Label>
                <Input
                  id="confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  minLength={6}
                  autoComplete="new-password"
                />
              </div>
            </div>
            <Button
              type="submit"
              variant="secondary"
              disabled={updatingPassword || !newPassword || !confirmPassword}
            >
              {updatingPassword ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <KeyRound className="h-4 w-4" />
              )}
              Update Password
            </Button>
          </form>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={sessionAction !== null}
        onOpenChange={(open) => {
          if (!open) setSessionAction(null);
        }}
        title={
          sessionAction === 'global'
            ? 'Sign out of all devices?'
            : 'Sign out of all other devices?'
        }
        description={
          sessionAction === 'global'
            ? 'This will end your active sessions across every phone, tablet, and browser signed into your account, including this one.'
            : 'All other phones, tablets, and browsers signed into your account will be logged out. Your current session will stay active.'
        }
        confirmLabel={
          sessionAction === 'global' ? 'Sign Out All Devices' : 'Sign Out Other Devices'
        }
        variant={sessionAction === 'global' ? 'destructive' : 'default'}
        loading={revokingSessions}
        onConfirm={handleConfirmSessionAction}
      />
    </div>
  );
}
