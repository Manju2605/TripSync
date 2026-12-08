'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { differenceInDays, parseISO } from 'date-fns';
import {
  Sparkles,
  Search,
  Star,
  MapPin,
  Heart,
  Plus,
  ExternalLink,
  Share2,
  Loader2,
  AlertCircle,
  LocateFixed,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers';
import { PLACE_DISCOVERY_CATEGORIES } from '@/constants';
import { sendNotifications } from '@/lib/notifications';
import { calculateDistanceMeters, formatDistance } from '@/lib/utils';
import type { PlaceSuggestion, Trip } from '@/types/database';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface DiscoveredPlace {
  place_id: string;
  name: string;
  address: string;
  rating: number | null;
  user_ratings_total: number;
  lat: number;
  lng: number;
  open_now: boolean | null;
  photo_reference: string | null;
  types: string[];
  distance_meters?: number | null;
  duration_text?: string | null;
}

export default function ExploreNearbyPage() {
  const { user, profile } = useAuth();
  const searchParams = useSearchParams();
  const initialTripId = searchParams.get('tripId') || '';

  const [trips, setTrips] = useState<Trip[]>([]);
  const [selectedTripId, setSelectedTripId] = useState(initialTripId);
  const [category, setCategory] = useState(PLACE_DISCOVERY_CATEGORIES[0].id);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'distance' | 'rating'>('rating');

  const [places, setPlaces] = useState<DiscoveredPlace[]>([]);
  const [center, setCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [loadingPlaces, setLoadingPlaces] = useState(false);
  const [apiKeyMissing, setApiKeyMissing] = useState(false);

  const [savedPlaces, setSavedPlaces] = useState<PlaceSuggestion[]>([]);

  // Add to Itinerary modal
  const [addTarget, setAddTarget] = useState<DiscoveredPlace | null>(null);
  const [visitDay, setVisitDay] = useState(1);
  const [visitTime, setVisitTime] = useState('10:00');
  const [visitNotes, setVisitNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadTrips = useCallback(async () => {
    if (!user || !isSupabaseConfigured()) return;
    const supabase = createClient();
    const { data: memRows } = await supabase
      .from('trip_members')
      .select('trip_id')
      .eq('user_id', user.id)
      .eq('status', 'active');

    const ids = (memRows || []).map((r) => r.trip_id);
    if (ids.length === 0) return;

    const { data } = await supabase.from('trips').select('*').in('id', ids);
    const list = (data || []) as Trip[];
    setTrips(list);
    if (!selectedTripId && list.length > 0) setSelectedTripId(list[0].id);
  }, [user, selectedTripId]);

  const currentTrip = trips.find((t) => t.id === selectedTripId);

  const requestCurrentLocation = useCallback((silent = false) => {
    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      if (!silent) toast.error('Geolocation is not supported by your browser.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setLocating(false);
        if (!silent) toast.success('Updated to your current location!');
      },
      () => {
        setLocating(false);
        if (!silent) toast.error('Location permission denied. Showing trip destination distances.');
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
    );
  }, []);

  useEffect(() => {
    requestCurrentLocation(true);
  }, [requestCurrentLocation]);

  const fetchNearbyPlaces = useCallback(
    async (dest: string, type: string, q: string) => {
      if (!dest) return;
      setLoadingPlaces(true);
      setApiKeyMissing(false);
      try {
        const params = new URLSearchParams({ destination: dest, type, query: q });
        if (userLocation) {
          params.set('originLat', String(userLocation.lat));
          params.set('originLng', String(userLocation.lng));
        }
        const res = await fetch(`/api/places/nearby?${params.toString()}`);
        const data = await res.json();
        if (res.status === 503 && data.code === 'MISSING_API_KEY') {
          setApiKeyMissing(true);
          setPlaces([]);
          return;
        }
        if (!res.ok) {
          toast.error(data.error || 'Failed to load nearby places.');
          return;
        }
        setCenter(data.center);
        setPlaces(data.places || []);
      } finally {
        setLoadingPlaces(false);
      }
    },
    [userLocation]
  );

  const loadSavedPlaces = useCallback(async () => {
    if (!selectedTripId || !isSupabaseConfigured()) return;
    const supabase = createClient();
    const { data } = await supabase
      .from('place_suggestions')
      .select('*')
      .eq('trip_id', selectedTripId)
      .eq('is_favorite', true)
      .order('created_at', { ascending: false });
    if (data) setSavedPlaces(data as PlaceSuggestion[]);
  }, [selectedTripId]);

  useEffect(() => {
    loadTrips();
  }, [loadTrips]);

  useEffect(() => {
    if (currentTrip) {
      fetchNearbyPlaces(currentTrip.destination, category, '');
    }
    loadSavedPlaces();
  }, [currentTrip, category, fetchNearbyPlaces, loadSavedPlaces]);

  const getPlaceDistanceMeters = useCallback(
    (place: DiscoveredPlace): number | null => {
      if (typeof place.distance_meters === 'number') return place.distance_meters;
      const origin = userLocation || center;
      if (!origin) return null;
      return calculateDistanceMeters(origin.lat, origin.lng, place.lat, place.lng);
    },
    [userLocation, center]
  );

  const sortedPlaces = useMemo(() => {
    const list = [...places];
    if (sortBy === 'rating') {
      list.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    } else {
      list.sort(
        (a, b) =>
          (getPlaceDistanceMeters(a) ?? Number.MAX_SAFE_INTEGER) -
          (getPlaceDistanceMeters(b) ?? Number.MAX_SAFE_INTEGER)
      );
    }
    return list;
  }, [places, sortBy, getPlaceDistanceMeters]);

  const handleToggleFavorite = async (place: DiscoveredPlace) => {
    if (!user || !selectedTripId) return;
    const supabase = createClient();
    const existing = savedPlaces.find((s) => s.place_id === place.place_id);

    if (existing) {
      await supabase.from('place_suggestions').delete().eq('id', existing.id);
      toast.success('Removed from saved places.');
    } else {
      await supabase.from('place_suggestions').insert({
        trip_id: selectedTripId,
        suggested_by: user.id,
        place_id: place.place_id,
        name: place.name,
        address: place.address,
        category: place.types?.[0] || 'attraction',
        rating: place.rating,
        photo_reference: place.photo_reference,
        latitude: place.lat,
        longitude: place.lng,
        is_favorite: true,
        status: 'saved',
      });
      toast.success(`Saved "${place.name}"!`);
    }
    loadSavedPlaces();
  };

  const handleAddToItinerary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addTarget || !user || !selectedTripId) return;
    setSubmitting(true);
    try {
      const supabase = createClient();

      // Ensure itinerary day exists
      const { data: dayRow } = await supabase
        .from('itineraries')
        .upsert(
          { trip_id: selectedTripId, day_number: visitDay, title: `Day ${visitDay}` },
          { onConflict: 'trip_id,day_number' }
        )
        .select()
        .single();

      if (dayRow) {
        await supabase.from('itinerary_items').insert({
          itinerary_id: dayRow.id,
          trip_id: selectedTripId,
          day_number: visitDay,
          sort_order: 99,
          start_time: visitTime || null,
          location_name: addTarget.name,
          address: addTarget.address,
          latitude: addTarget.lat,
          longitude: addTarget.lng,
          place_id: addTarget.place_id,
          activity: `Visit ${addTarget.name}`,
          notes: visitNotes.trim() || null,
          created_by: user.id,
        });
      }

      toast.success(`Added "${addTarget.name}" to Day ${visitDay}!`);
      setAddTarget(null);
      setVisitNotes('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSharePlace = async (place: DiscoveredPlace) => {
    if (!user || !selectedTripId) return;
    const supabase = createClient();
    const { data: mems } = await supabase
      .from('trip_members')
      .select('user_id')
      .eq('trip_id', selectedTripId)
      .eq('status', 'active');
    const otherIds = (mems || []).map((m) => m.user_id).filter((id) => id !== user.id);

    await sendNotifications({
      userIds: otherIds,
      tripId: selectedTripId,
      type: 'place_suggested',
      title: 'Place Shared with Group',
      message: `${profile?.full_name || 'A member'} shared ${place.name} (${place.address}).`,
      link: `/explore?tripId=${selectedTripId}`,
    });
    toast.success(`Shared "${place.name}" with trip members!`);
  };

  const totalDays = currentTrip
    ? Math.max(1, differenceInDays(parseISO(currentTrip.end_date), parseISO(currentTrip.start_date)) + 1)
    : 3;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Explore Nearby</h1>
          <p className="text-sm text-muted-foreground">
            Discover real attractions, temples, restaurants, and hotels around your destination.
          </p>
        </div>
        {trips.length > 0 && (
          <select
            value={selectedTripId}
            onChange={(e) => setSelectedTripId(e.target.value)}
            className="h-10 rounded-lg border border-input bg-background px-3 text-sm font-medium"
          >
            {trips.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.destination})
              </option>
            ))}
          </select>
        )}
      </div>

      {!selectedTripId ? (
        <EmptyState
          icon={<Sparkles className="h-6 w-6" />}
          title="No trips selected"
          description="Create or join a trip to discover nearby attractions around its destination."
        />
      ) : (
        <Tabs defaultValue="discover">
          <TabsList>
            <TabsTrigger value="discover">Discover</TabsTrigger>
            <TabsTrigger value="saved">Saved Places ({savedPlaces.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="discover" className="space-y-5">
            {/* Search & Sort */}
            <div className="flex flex-wrap gap-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (currentTrip) fetchNearbyPlaces(currentTrip.destination, category, searchQuery);
                }}
                className="flex min-w-[240px] flex-1 gap-2"
              >
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder={`Search places in ${currentTrip?.destination || 'destination'}...`}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9"
                  />
                </div>
                <Button type="submit">Search</Button>
              </form>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'distance' | 'rating')}
                className="h-10 rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="rating">Sort by Rating</option>
                <option value="distance">Sort by Distance</option>
              </select>

              <Button
                type="button"
                variant={userLocation ? 'secondary' : 'outline'}
                onClick={() => requestCurrentLocation(false)}
                disabled={locating}
                className="gap-1.5"
              >
                {locating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <LocateFixed className="h-4 w-4" />
                )}
                {userLocation ? 'Current Location' : 'Use My Location'}
              </Button>
            </div>

            {/* Category Pills */}
            <div className="flex flex-wrap gap-2">
              {PLACE_DISCOVERY_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => setCategory(cat.id)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    category === cat.id
                      ? 'bg-primary text-primary-foreground'
                      : 'border bg-card text-muted-foreground hover:bg-muted'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {apiKeyMissing ? (
              <Card className="border-amber-500/40 bg-amber-500/10 p-6">
                <div className="flex items-start gap-3">
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                  <div>
                    <h3 className="font-semibold">Google Places API Key Required</h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Configure <code>GOOGLE_PLACES_API_KEY</code> in <code>.env.local</code> to
                      fetch live nearby attractions, ratings, and opening hours. TripSync never
                      displays fabricated locations.
                    </p>
                  </div>
                </div>
              </Card>
            ) : loadingPlaces ? (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Card key={i} className="overflow-hidden">
                    <Skeleton className="h-40 w-full rounded-none" />
                    <CardContent className="space-y-3 p-4">
                      <Skeleton className="h-4 w-3/4" />
                      <Skeleton className="h-3 w-full" />
                      <div className="flex gap-2 pt-1">
                        <Skeleton className="h-8 flex-1 rounded-lg" />
                        <Skeleton className="h-8 w-8 rounded-lg" />
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : sortedPlaces.length === 0 ? (
              <EmptyState
                icon={<MapPin className="h-6 w-6" />}
                title="No places found"
                description="Try selecting a different category or entering a custom search query."
              />
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {sortedPlaces.map((place) => {
                  const isFav = savedPlaces.some((s) => s.place_id === place.place_id);
                  const dist = getPlaceDistanceMeters(place);
                  const origin = userLocation || center;

                  return (
                    <Card key={place.place_id} className="flex flex-col overflow-hidden">
                      <div className="relative h-40 bg-muted">
                        {place.photo_reference ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={`/api/places/photo?ref=${encodeURIComponent(
                              place.photo_reference
                            )}`}
                            alt={place.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-muted-foreground">
                            <MapPin className="h-8 w-8" />
                          </div>
                        )}
                        <button
                          onClick={() => handleToggleFavorite(place)}
                          className="absolute right-3 top-3 rounded-full bg-black/50 p-2 text-white backdrop-blur-sm hover:bg-black/70"
                          title="Save place"
                        >
                          <Heart
                            className={`h-4 w-4 ${isFav ? 'fill-rose-500 text-rose-500' : ''}`}
                          />
                        </button>
                      </div>

                      <CardContent className="flex flex-1 flex-col justify-between space-y-3 p-4">
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-semibold leading-snug">{place.name}</h3>
                            {place.rating && (
                              <Badge variant="secondary" className="shrink-0 gap-1">
                                <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                                {place.rating}
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground line-clamp-2">
                            {place.address}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                            {dist !== null && (
                              <Badge variant="outline">
                                {formatDistance(dist)} away
                                {place.duration_text ? ` · ${place.duration_text}` : ''}
                              </Badge>
                            )}
                            {place.open_now !== null && (
                              <Badge variant={place.open_now ? 'accent' : 'destructive'}>
                                {place.open_now ? 'Open Now' : 'Closed'}
                              </Badge>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 border-t pt-3">
                          <Button
                            size="sm"
                            className="flex-1"
                            onClick={() => setAddTarget(place)}
                          >
                            <Plus className="h-3.5 w-3.5" /> Add to Itinerary
                          </Button>
                          <Button
                            size="icon"
                            variant="outline"
                            onClick={() => handleSharePlace(place)}
                            title="Share with group"
                          >
                            <Share2 className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="icon" variant="outline" asChild title="Navigate">
                            <a
                              href={`https://www.google.com/maps/dir/?api=1${
                                origin ? `&origin=${origin.lat},${origin.lng}` : ''
                              }&destination=${place.lat},${place.lng}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </TabsContent>

          <TabsContent value="saved">
            {savedPlaces.length === 0 ? (
              <EmptyState
                icon={<Heart className="h-6 w-6" />}
                title="No saved places yet"
                description="Tap the heart icon on any discovered place to bookmark it for your group."
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {savedPlaces.map((sp) => (
                  <Card key={sp.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold">{sp.name}</h3>
                      {sp.rating && <Badge variant="secondary">★ {sp.rating}</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground">{sp.address}</p>
                    <div className="flex gap-2 pt-2">
                      <Button size="sm" variant="outline" asChild>
                        <a
                          href={`https://www.google.com/maps/dir/?api=1&destination=${sp.latitude},${sp.longitude}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> Directions
                        </a>
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive"
                        onClick={async () => {
                          const supabase = createClient();
                          await supabase.from('place_suggestions').delete().eq('id', sp.id);
                          loadSavedPlaces();
                        }}
                      >
                        Remove
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      )}

      {/* Add to Itinerary Modal */}
      <Dialog open={Boolean(addTarget)} onOpenChange={(o) => !o && setAddTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add to Itinerary</DialogTitle>
            <DialogDescription>{addTarget?.name}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddToItinerary} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Day</Label>
                <select
                  value={visitDay}
                  onChange={(e) => setVisitDay(Number(e.target.value))}
                  className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                >
                  {Array.from({ length: totalDays }).map((_, i) => (
                    <option key={i + 1} value={i + 1}>
                      Day {i + 1}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Time</Label>
                <Input
                  type="time"
                  value={visitTime}
                  onChange={(e) => setVisitTime(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Notes (optional)</Label>
              <Textarea
                value={visitNotes}
                onChange={(e) => setVisitNotes(e.target.value)}
                placeholder="Dress code, ticket info, or meeting point..."
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setAddTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Add to Day {visitDay}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
