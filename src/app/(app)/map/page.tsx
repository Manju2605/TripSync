'use client';

import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { formatDistanceToNow } from 'date-fns';
import {
  MapPin,
  Navigation,
  AlertTriangle,
  Radio,
  Users,
  ShieldAlert,
  Car,
  Footprints,
  Train,
  Bike,
  ExternalLink,
  Share2,
  Compass,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers';
import { useGoogleMaps } from '@/components/maps/google-map-loader';
import { sendNotifications } from '@/lib/notifications';
import { calculateDistanceMeters, formatDistance, getInitials } from '@/lib/utils';
import type { ItineraryItem, MemberLocation, Trip, TripMember } from '@/types/database';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { EmptyState } from '@/components/ui/empty-state';

type TravelMode = 'DRIVING' | 'WALKING' | 'TRANSIT' | 'BICYCLING';

export default function LiveMapPage() {
  const { user, profile } = useAuth();
  const searchParams = useSearchParams();
  const initialTripId = searchParams.get('tripId') || '';
  const { loaded: mapsLoaded, error: mapsError, isConfigured: mapsConfigured } = useGoogleMaps();

  const [trips, setTrips] = useState<Trip[]>([]);
  const [selectedTripId, setSelectedTripId] = useState(initialTripId);
  const [members, setMembers] = useState<TripMember[]>([]);
  const [locations, setLocations] = useState<MemberLocation[]>([]);
  const [itineraryStops, setItineraryStops] = useState<ItineraryItem[]>([]);

  // Live Location Sharing State (Opt-In)
  const [isSharing, setIsSharing] = useState(false);
  const [durationMinutes, setDurationMinutes] = useState(120);
  const [thresholdMeters, setThresholdMeters] = useState(500);
  const [isSos, setIsSos] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);

  // Navigation State
  const [navDestination, setNavDestination] = useState('');
  const [travelMode, setTravelMode] = useState<TravelMode>('DRIVING');
  const [routeSummary, setRouteSummary] = useState<{ distance: string; duration: string } | null>(
    null
  );

  // Google Map refs
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mapInstanceRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const markersRef = useRef<any[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const directionsRendererRef = useRef<any>(null);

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

  const loadTripData = useCallback(async () => {
    if (!selectedTripId || !isSupabaseConfigured()) return;
    const supabase = createClient();
    const [{ data: memData }, { data: locData }, { data: stopData }] = await Promise.all([
      supabase
        .from('trip_members')
        .select('*, profile:profiles(*)')
        .eq('trip_id', selectedTripId)
        .eq('status', 'active'),
      supabase
        .from('locations')
        .select('*, profile:profiles(*)')
        .eq('trip_id', selectedTripId),
      supabase
        .from('itinerary_items')
        .select('*')
        .eq('trip_id', selectedTripId)
        .not('latitude', 'is', null),
    ]);

    if (memData) setMembers(memData as TripMember[]);
    if (locData) {
      const locs = locData as MemberLocation[];
      setLocations(locs);
      const mine = locs.find((l) => l.user_id === user?.id);
      if (mine) {
        setIsSharing(mine.is_sharing);
        setIsSos(mine.is_sos);
      }
    }
    if (stopData) setItineraryStops(stopData as ItineraryItem[]);
  }, [selectedTripId, user?.id]);

  useEffect(() => {
    loadTrips();
  }, [loadTrips]);

  useEffect(() => {
    loadTripData();
    if (!selectedTripId || !isSupabaseConfigured()) return;

    const supabase = createClient();
    const channel = supabase
      .channel(`locations:${selectedTripId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'locations',
          filter: `trip_id=eq.${selectedTripId}`,
        },
        () => {
          loadTripData();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [selectedTripId, loadTripData]);

  // Opt-In Geolocation Watcher
  const stopSharing = useCallback(async () => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsSharing(false);
    setIsSos(false);
    if (user && selectedTripId && isSupabaseConfigured()) {
      const supabase = createClient();
      await supabase
        .from('locations')
        .update({ is_sharing: false, is_sos: false, updated_at: new Date().toISOString() })
        .eq('trip_id', selectedTripId)
        .eq('user_id', user.id);
    }
  }, [user, selectedTripId]);

  const startSharing = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsError('Geolocation is not supported by your browser.');
      toast.error('Geolocation is not supported by your browser.');
      return;
    }
    if (!user || !selectedTripId) return;

    setGpsError(null);
    setIsSharing(true);
    const expiresAt = new Date(Date.now() + durationMinutes * 60 * 1000).toISOString();

    const pushCoords = async (pos: GeolocationPosition) => {
      const { latitude, longitude, accuracy } = pos.coords;
      const supabase = createClient();
      await supabase.from('locations').upsert(
        {
          trip_id: selectedTripId,
          user_id: user.id,
          latitude,
          longitude,
          accuracy,
          is_sharing: true,
          is_sos: isSos,
          sharing_expires_at: expiresAt,
          separation_threshold_meters: thresholdMeters,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'trip_id,user_id' }
      );
      await supabase.from('location_history').insert({
        trip_id: selectedTripId,
        user_id: user.id,
        latitude,
        longitude,
      });
    };

    watchIdRef.current = navigator.geolocation.watchPosition(
      pushCoords,
      (err) => {
        setGpsError(
          err.code === 1
            ? 'Location permission was denied. Please enable location access in your browser settings.'
            : 'Unable to acquire GPS signal.'
        );
        setIsSharing(false);
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
    );
  }, [user, selectedTripId, durationMinutes, thresholdMeters, isSos]);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  // Compute Find My Group: Group Centroid & Separated Members
  const activeSharingLocations = useMemo(
    () => locations.filter((l) => l.is_sharing),
    [locations]
  );

  const groupCenter = useMemo(() => {
    if (activeSharingLocations.length === 0) return null;
    const sumLat = activeSharingLocations.reduce((s, l) => s + l.latitude, 0);
    const sumLng = activeSharingLocations.reduce((s, l) => s + l.longitude, 0);
    return {
      lat: sumLat / activeSharingLocations.length,
      lng: sumLng / activeSharingLocations.length,
    };
  }, [activeSharingLocations]);

  const separatedMembers = useMemo(() => {
    if (!groupCenter || activeSharingLocations.length < 2) return [];
    return activeSharingLocations
      .map((loc) => ({
        loc,
        distance: calculateDistanceMeters(
          loc.latitude,
          loc.longitude,
          groupCenter.lat,
          groupCenter.lng
        ),
      }))
      .filter((item) => item.distance > thresholdMeters);
  }, [activeSharingLocations, groupCenter, thresholdMeters]);

  // Initialize & Sync Google Map
  useEffect(() => {
    if (!mapsLoaded || !mapContainerRef.current || !window.google?.maps) return;

    if (!mapInstanceRef.current) {
      mapInstanceRef.current = new window.google.maps.Map(mapContainerRef.current, {
        center: groupCenter || { lat: 13.6288, lng: 79.4192 },
        zoom: 13,
        mapTypeControl: false,
        streetViewControl: false,
      });
      directionsRendererRef.current = new window.google.maps.DirectionsRenderer({
        map: mapInstanceRef.current,
      });
    }

    const map = mapInstanceRef.current;
    markersRef.current.forEach((m) => m.setMap(null));
    markersRef.current = [];

    const bounds = new window.google.maps.LatLngBounds();
    let hasBounds = false;

    // Member markers
    for (const loc of activeSharingLocations) {
      const pos = { lat: loc.latitude, lng: loc.longitude };
      const isSeparated = separatedMembers.some((s) => s.loc.user_id === loc.user_id);
      const marker = new window.google.maps.Marker({
        position: pos,
        map,
        title: loc.profile?.full_name || 'Member',
        label: {
          text: getInitials(loc.profile?.full_name),
          color: '#ffffff',
          fontWeight: 'bold',
        },
        icon: {
          path: window.google.maps.SymbolPath.CIRCLE,
          scale: 16,
          fillColor: loc.is_sos || isSeparated ? '#EF4444' : '#10B981',
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 2,
        },
      });
      markersRef.current.push(marker);
      bounds.extend(pos);
      hasBounds = true;
    }

    // Itinerary stops
    for (const stop of itineraryStops) {
      if (stop.latitude && stop.longitude) {
        const pos = { lat: stop.latitude, lng: stop.longitude };
        const marker = new window.google.maps.Marker({
          position: pos,
          map,
          title: stop.location_name,
        });
        markersRef.current.push(marker);
        bounds.extend(pos);
        hasBounds = true;
      }
    }

    if (hasBounds) {
      map.fitBounds(bounds);
    }
  }, [mapsLoaded, activeSharingLocations, itineraryStops, separatedMembers, groupCenter]);

  const handleCalculateRoute = (destOverride?: string) => {
    const dest = destOverride || navDestination;
    if (!dest.trim() || !window.google?.maps) return;

    const myLoc = locations.find((l) => l.user_id === user?.id);
    const currentTrip = trips.find((t) => t.id === selectedTripId);
    const origin = myLoc
      ? { lat: myLoc.latitude, lng: myLoc.longitude }
      : currentTrip?.starting_location || 'Bengaluru';

    const service = new window.google.maps.DirectionsService();
    service.route(
      {
        origin,
        destination: dest,
        travelMode: window.google.maps.TravelMode[travelMode],
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (result: any, status: string) => {
        if (status === 'OK' && result) {
          directionsRendererRef.current?.setDirections(result);
          const leg = result.routes[0]?.legs[0];
          if (leg) {
            setRouteSummary({
              distance: leg.distance?.text || '',
              duration: leg.duration?.text || '',
            });
          }
        } else {
          toast.error(`Could not calculate directions (${status}).`);
        }
      }
    );
  };

  const handleTriggerSOS = async () => {
    if (!user || !selectedTripId) return;
    const nextSos = !isSos;
    setIsSos(nextSos);
    const supabase = createClient();
    await supabase
      .from('locations')
      .update({ is_sos: nextSos, updated_at: new Date().toISOString() })
      .eq('trip_id', selectedTripId)
      .eq('user_id', user.id);

    if (nextSos) {
      const otherIds = members.map((m) => m.user_id).filter((id) => id !== user.id);
      await sendNotifications({
        userIds: otherIds,
        tripId: selectedTripId,
        type: 'sos_alert',
        title: 'SOS Alert Triggered!',
        message: `${profile?.full_name || 'A trip member'} triggered an SOS alert! Check Live Map immediately.`,
        link: `/map?tripId=${selectedTripId}`,
      });
      toast.error('SOS Alert sent to all trip members!');
    } else {
      toast.success('SOS Alert cleared.');
    }
  };

  const handleShareDestination = async () => {
    if (!navDestination.trim() || !user || !selectedTripId) return;
    const otherIds = members.map((m) => m.user_id).filter((id) => id !== user.id);
    await sendNotifications({
      userIds: otherIds,
      tripId: selectedTripId,
      type: 'place_suggested',
      title: 'Shared Navigation Destination',
      message: `${profile?.full_name || 'A member'} shared a destination: ${navDestination}`,
      link: `/map?tripId=${selectedTripId}`,
    });
    toast.success('Destination shared with your group!');
  };

  const myLoc = locations.find((l) => l.user_id === user?.id);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Live Map &amp; Travel Companion</h1>
          <p className="text-sm text-muted-foreground">
            Opt-in live group location sharing, Find My Group alerts, and Google Maps navigation.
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
                {t.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {!selectedTripId ? (
        <EmptyState
          icon={<MapPin className="h-6 w-6" />}
          title="No trips available"
          description="Create or join a trip to share live locations and navigate together."
        />
      ) : (
        <>
          {/* Active Sharing Indicator & Controls */}
          <Card className={isSharing ? 'border-accent bg-accent/5' : ''}>
            <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                    isSharing ? 'bg-accent text-white animate-pulse' : 'bg-muted text-muted-foreground'
                  }`}
                >
                  <Radio className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold">
                    {isSharing ? 'Live Location Sharing Active' : 'Location Sharing Off (Opt-In)'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {isSharing
                      ? 'Your trip members can see your real-time location. Stop anytime.'
                      : 'Enable sharing so your group can see you on the map.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="h-9 rounded-lg border bg-background px-2.5 text-xs"
                  aria-label="Sharing duration"
                >
                  <option value={30}>30 mins</option>
                  <option value={60}>1 hour</option>
                  <option value={120}>2 hours</option>
                  <option value={480}>8 hours</option>
                </select>
                <select
                  value={thresholdMeters}
                  onChange={(e) => setThresholdMeters(Number(e.target.value))}
                  className="h-9 rounded-lg border bg-background px-2.5 text-xs"
                  aria-label="Separation threshold"
                >
                  <option value={200}>Alert &gt; 200m</option>
                  <option value={500}>Alert &gt; 500m</option>
                  <option value={1000}>Alert &gt; 1 km</option>
                  <option value={2000}>Alert &gt; 2 km</option>
                </select>
                <Switch
                  checked={isSharing}
                  onCheckedChange={(checked) => (checked ? startSharing() : stopSharing())}
                />
                {isSharing && (
                  <Button
                    size="sm"
                    variant={isSos ? 'destructive' : 'outline'}
                    onClick={handleTriggerSOS}
                  >
                    <ShieldAlert className="h-4 w-4" />
                    {isSos ? 'Clear SOS' : 'SOS'}
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {gpsError && (
            <div className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3.5 text-xs text-destructive">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{gpsError}</span>
            </div>
          )}

          {/* Find My Group Alert Banner */}
          {separatedMembers.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/50 bg-destructive/10 p-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
                <div>
                  <p className="text-sm font-bold text-destructive">
                    Find My Group Alert: Member Separated!
                  </p>
                  <p className="text-xs text-foreground/80">
                    {separatedMembers
                      .map(
                        (s) =>
                          `${s.loc.profile?.full_name || 'Member'} is ${formatDistance(
                            s.distance
                          )} from the group`
                      )
                      .join(' · ')}
                  </p>
                </div>
              </div>
              {groupCenter && (
                <Button size="sm" variant="destructive" asChild>
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${groupCenter.lat},${groupCenter.lng}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Compass className="h-4 w-4" /> Nearest Meeting Point
                  </a>
                </Button>
              )}
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-3">
            {/* Map Canvas */}
            <div className="space-y-4 lg:col-span-2">
              <Card className="overflow-hidden">
                {!mapsConfigured ? (
                  <div className="flex h-[440px] flex-col items-center justify-center bg-muted/40 p-6 text-center">
                    <MapPin className="mb-3 h-10 w-10 text-muted-foreground" />
                    <p className="font-semibold">Google Maps API Key Required</p>
                    <p className="mt-1 max-w-md text-xs text-muted-foreground">
                      Set <code>NEXT_PUBLIC_GOOGLE_MAPS_API_KEY</code> in <code>.env.local</code>{' '}
                      to render the interactive trip map and live directions.
                    </p>
                  </div>
                ) : mapsError ? (
                  <div className="flex h-[440px] items-center justify-center p-6 text-sm text-destructive">
                    {mapsError}
                  </div>
                ) : (
                  <div ref={mapContainerRef} className="h-[460px] w-full" />
                )}
              </Card>

              {/* Navigation Bar */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Navigation className="h-4 w-4 text-sky" /> Navigation &amp; Group Route
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap gap-2">
                    <Input
                      placeholder="Enter destination or pick an itinerary stop..."
                      value={navDestination}
                      onChange={(e) => setNavDestination(e.target.value)}
                      className="min-w-[220px] flex-1"
                    />
                    <Button onClick={() => handleCalculateRoute()} disabled={!mapsLoaded}>
                      Get Directions
                    </Button>
                    <Button
                      variant="outline"
                      onClick={handleShareDestination}
                      disabled={!navDestination.trim()}
                      title="Share destination with group"
                    >
                      <Share2 className="h-4 w-4" />
                    </Button>
                    {navDestination && (
                      <Button variant="secondary" asChild>
                        <a
                          href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
                            navDestination
                          )}&travelmode=${travelMode.toLowerCase()}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <ExternalLink className="h-4 w-4" /> Open Maps
                        </a>
                      </Button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex gap-1.5">
                      {(
                        [
                          { mode: 'DRIVING', icon: Car, label: 'Drive' },
                          { mode: 'WALKING', icon: Footprints, label: 'Walk' },
                          { mode: 'TRANSIT', icon: Train, label: 'Transit' },
                          { mode: 'BICYCLING', icon: Bike, label: 'Cycle' },
                        ] as const
                      ).map((item) => {
                        const Icon = item.icon;
                        return (
                          <Button
                            key={item.mode}
                            size="sm"
                            variant={travelMode === item.mode ? 'default' : 'outline'}
                            onClick={() => setTravelMode(item.mode)}
                          >
                            <Icon className="h-3.5 w-3.5" /> {item.label}
                          </Button>
                        );
                      })}
                    </div>

                    {routeSummary && (
                      <div className="text-xs font-semibold text-primary dark:text-sky">
                        {routeSummary.distance} · {routeSummary.duration}
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Member Live Status Panel */}
            <Card className="h-fit">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Users className="h-4 w-4 text-accent" /> Group Companion Status
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {members.map((m) => {
                  const loc = locations.find((l) => l.user_id === m.user_id);
                  const dist =
                    myLoc && loc && m.user_id !== user?.id
                      ? calculateDistanceMeters(
                          myLoc.latitude,
                          myLoc.longitude,
                          loc.latitude,
                          loc.longitude
                        )
                      : null;

                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 rounded-xl border p-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar className="h-9 w-9">
                          <AvatarImage src={m.profile?.avatar_url ?? undefined} />
                          <AvatarFallback>{getInitials(m.profile?.full_name)}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">
                            {m.profile?.full_name || 'Member'}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {loc?.is_sharing
                              ? `Updated ${formatDistanceToNow(new Date(loc.updated_at), {
                                  addSuffix: true,
                                })}`
                              : 'Offline / Not sharing'}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        {loc?.is_sos ? (
                          <Badge variant="destructive">SOS</Badge>
                        ) : loc?.is_sharing ? (
                          <Badge variant="accent">Live</Badge>
                        ) : (
                          <Badge variant="outline">Offline</Badge>
                        )}
                        {dist !== null && loc?.is_sharing && (
                          <a
                            href={`https://www.google.com/maps/dir/?api=1&destination=${loc.latitude},${loc.longitude}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[11px] font-medium text-primary hover:underline dark:text-sky"
                          >
                            {formatDistance(dist)} away →
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
