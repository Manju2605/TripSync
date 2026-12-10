'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { format, parseISO } from 'date-fns';
import {
  FolderLock,
  Upload,
  Search,
  Download,
  Eye,
  Trash2,
  Pencil,
  Lock,
  Users,
  FileText,
  Loader2,
  Camera,
  ExternalLink,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers';
import {
  ALLOWED_DOCUMENT_MIME_TYPES,
  DOCUMENT_CATEGORIES,
  MAX_FILE_UPLOAD_BYTES,
} from '@/constants';
import { sendNotifications } from '@/lib/notifications';
import { formatFileSize } from '@/lib/utils';
import { captureOrPickImage } from '@/lib/native/camera';
import { downloadToAndroidLocalStorage } from '@/lib/native/download';
import { isCapacitorAndroid, isNativeApp } from '@/lib/native/platform';
import type { DocumentCategory, TravelDocument, Trip } from '@/types/database';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export default function TravelVaultPage() {
  const { user, profile } = useAuth();
  const searchParams = useSearchParams();
  const initialTripId = searchParams.get('tripId') || '';

  const [trips, setTrips] = useState<Trip[]>([]);
  const [selectedTripId, setSelectedTripId] = useState(initialTripId);
  const [documents, setDocuments] = useState<TravelDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  // Upload modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<DocumentCategory>('Flight tickets');
  const [description, setDescription] = useState('');
  const [isShared, setIsShared] = useState(true);
  const [uploading, setUploading] = useState(false);

  // Preview / Rename / Delete
  const [previewDoc, setPreviewDoc] = useState<{ doc: TravelDocument; url: string } | null>(null);
  const [renameTarget, setRenameTarget] = useState<TravelDocument | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<TravelDocument | null>(null);

  const loadTrips = useCallback(async () => {
    if (!user || !isSupabaseConfigured()) {
      setLoading(false);
      return;
    }
    const supabase = createClient();
    const { data: memRows } = await supabase
      .from('trip_members')
      .select('trip_id')
      .eq('user_id', user.id)
      .eq('status', 'active');

    const ids = (memRows || []).map((r) => r.trip_id);
    if (ids.length === 0) {
      setLoading(false);
      return;
    }

    const { data } = await supabase.from('trips').select('*').in('id', ids);
    const list = (data || []) as Trip[];
    setTrips(list);
    if (!selectedTripId && list.length > 0) setSelectedTripId(list[0].id);
  }, [user, selectedTripId]);

  const loadDocuments = useCallback(async () => {
    if (!selectedTripId || !isSupabaseConfigured()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const supabase = createClient();
      const { data } = await supabase
        .from('documents')
        .select('*, uploader:profiles!documents_uploaded_by_fkey(*)')
        .eq('trip_id', selectedTripId)
        .order('created_at', { ascending: false });
      setDocuments((data || []) as TravelDocument[]);
    } finally {
      setLoading(false);
    }
  }, [selectedTripId]);

  useEffect(() => {
    loadTrips();
  }, [loadTrips]);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedTripId || !file) return;

    if (file.size > MAX_FILE_UPLOAD_BYTES) {
      toast.error('File exceeds the 15 MB limit.');
      return;
    }
    if (!ALLOWED_DOCUMENT_MIME_TYPES.includes(file.type) && !file.name.endsWith('.docx')) {
      toast.error('Unsupported file type. Upload PDF, JPG, PNG, WEBP, or DOCX.');
      return;
    }

    setUploading(true);
    try {
      const supabase = createClient();
      const filePath = `${selectedTripId}/${user.id}/${Date.now()}-${file.name}`;
      const { error: storageErr } = await supabase.storage
        .from('travel-vault')
        .upload(filePath, file, { upsert: false });

      if (storageErr) {
        toast.error(storageErr.message);
        return;
      }

      const { error: dbErr } = await supabase.from('documents').insert({
        trip_id: selectedTripId,
        uploaded_by: user.id,
        title: title.trim() || file.name,
        file_name: file.name,
        file_path: filePath,
        file_size: file.size,
        mime_type: file.type || 'application/octet-stream',
        category,
        description: description.trim() || null,
        is_shared: isShared,
      });

      if (dbErr) {
        toast.error(dbErr.message);
        return;
      }

      if (isShared) {
        const { data: mems } = await supabase
          .from('trip_members')
          .select('user_id')
          .eq('trip_id', selectedTripId)
          .eq('status', 'active');
        const otherIds = (mems || []).map((m) => m.user_id).filter((id) => id !== user.id);
        await sendNotifications({
          userIds: otherIds,
          tripId: selectedTripId,
          type: 'document_uploaded',
          title: 'New Document in Travel Vault',
          message: `${profile?.full_name || 'A member'} uploaded "${title || file.name}" (${category}).`,
          link: `/vault?tripId=${selectedTripId}`,
        });
      }

      toast.success('Document uploaded to Travel Vault!');
      setUploadOpen(false);
      setFile(null);
      setTitle('');
      setDescription('');
      loadDocuments();
    } finally {
      setUploading(false);
    }
  };

  const getSignedUrl = async (path: string, downloadFilename?: string) => {
    const supabase = createClient();
    const { data, error } = await supabase.storage
      .from('travel-vault')
      .createSignedUrl(
        path,
        300,
        downloadFilename ? { download: downloadFilename } : undefined
      );
    if (error || !data?.signedUrl) {
      toast.error('Could not generate secure document URL.');
      return null;
    }
    return data.signedUrl;
  };

  const handlePreview = async (doc: TravelDocument) => {
    const url = await getSignedUrl(doc.file_path);
    if (url) setPreviewDoc({ doc, url });
  };

  const handleDownload = async (doc: TravelDocument) => {
    const url = await getSignedUrl(doc.file_path, doc.file_name);
    if (!url) return;

    if (isCapacitorAndroid()) {
      const enqueued = await downloadToAndroidLocalStorage(url, doc.file_name);
      if (enqueued) {
        toast.success(`Saving "${doc.file_name}" to your phone's Downloads folder`);
        return;
      }
    }
    if (isNativeApp()) {
      window.open(url, '_system');
      toast.success(`Downloading ${doc.file_name}...`);
      return;
    }

    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = doc.file_name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
      toast.success(`Downloaded ${doc.file_name}`);
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    const supabase = createClient();
    const { error } = await supabase
      .from('documents')
      .update({ title: renameValue.trim(), updated_at: new Date().toISOString() })
      .eq('id', renameTarget.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Document renamed.');
    setRenameTarget(null);
    loadDocuments();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const supabase = createClient();
    await supabase.storage.from('travel-vault').remove([deleteTarget.file_path]);
    const { error } = await supabase.from('documents').delete().eq('id', deleteTarget.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Document deleted.');
    setDeleteTarget(null);
    loadDocuments();
  };

  const filteredDocs = documents.filter((d) => {
    const matchesSearch =
      d.title.toLowerCase().includes(search.toLowerCase()) ||
      d.file_name.toLowerCase().includes(search.toLowerCase());
    const matchesCat = categoryFilter === 'ALL' || d.category === categoryFilter;
    return matchesSearch && matchesCat;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Travel Vault</h1>
          <p className="text-sm text-muted-foreground">
            Securely store and share flight tickets, hotel bookings, IDs, and insurance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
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
          <Button onClick={() => setUploadOpen(true)} disabled={!selectedTripId}>
            <Upload className="h-4 w-4" /> Upload Document
          </Button>
        </div>
      </div>

      {!selectedTripId ? (
        <EmptyState
          icon={<FolderLock className="h-6 w-6" />}
          title="No trips available"
          description="Create or join a trip first to access its Travel Vault."
        />
      ) : (
        <>
          <div className="flex flex-wrap gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search documents..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-10 rounded-lg border border-input bg-background px-3 text-sm"
            >
              <option value="ALL">All Categories</option>
              {DOCUMENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {loading ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Card key={i} className="p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <Skeleton className="h-5 w-20 rounded-full" />
                    <Skeleton className="h-5 w-16 rounded-full" />
                  </div>
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-full" />
                  <div className="flex gap-2 pt-2">
                    <Skeleton className="h-8 flex-1 rounded-lg" />
                    <Skeleton className="h-8 w-8 rounded-lg" />
                  </div>
                </Card>
              ))}
            </div>
          ) : filteredDocs.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-6 w-6" />}
              title="Travel Vault is empty"
              description="Upload boarding passes, hotel confirmations, or ID proofs to keep them handy."
              action={<Button onClick={() => setUploadOpen(true)}>Upload Document</Button>}
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredDocs.map((doc) => (
                <Card key={doc.id} className="flex flex-col justify-between p-5">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <Badge variant="secondary">{doc.category}</Badge>
                      <Badge variant={doc.is_shared ? 'accent' : 'outline'} className="gap-1">
                        {doc.is_shared ? (
                          <>
                            <Users className="h-3 w-3" /> Shared
                          </>
                        ) : (
                          <>
                            <Lock className="h-3 w-3" /> Private
                          </>
                        )}
                      </Badge>
                    </div>

                    <div>
                      <h3 className="truncate font-semibold text-foreground">{doc.title}</h3>
                      <p className="truncate text-xs text-muted-foreground">
                        {doc.file_name} · {formatFileSize(doc.file_size)}
                      </p>
                    </div>

                    {doc.description && (
                      <p className="text-xs text-muted-foreground line-clamp-2">
                        {doc.description}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 space-y-3 border-t pt-3">
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>By {doc.uploader?.full_name || 'Member'}</span>
                      <span>{format(parseISO(doc.created_at), 'MMM d, yyyy')}</span>
                    </div>

                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex gap-1.5">
                        <Button size="sm" variant="outline" onClick={() => handlePreview(doc)}>
                          <Eye className="h-3.5 w-3.5" /> Preview
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => handleDownload(doc)}>
                          <Download className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      {doc.uploaded_by === user?.id && (
                        <div className="flex gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => {
                              setRenameTarget(doc);
                              setRenameValue(doc.title);
                            }}
                            title="Rename"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="text-destructive"
                            onClick={() => setDeleteTarget(doc)}
                            title="Delete"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      )}

      {/* Upload Modal */}
      <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Upload Travel Document</DialogTitle>
            <DialogDescription>
              Supported: PDF, JPG, PNG, WEBP, DOCX (max 15 MB).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUpload} className="space-y-4">
            <div className="space-y-1.5">
              <Label>File</Label>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.doc"
                  className="flex-1 min-w-[200px]"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setFile(f);
                    if (f && !title) setTitle(f.name.replace(/\.[^/.]+$/, ''));
                  }}
                  required={!file}
                />
                {isNativeApp() && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      const captured = await captureOrPickImage('vault');
                      if (captured) {
                        setFile(captured);
                        if (!title) setTitle(captured.name.replace(/\.[^/.]+$/, ''));
                      }
                    }}
                  >
                    <Camera className="h-4 w-4" /> Camera
                  </Button>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Document Title</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="IndiGo Flight Boarding Pass"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Category</Label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as DocumentCategory)}
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                {DOCUMENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label>Description (optional)</Label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="PNR, booking reference, or check-in notes..."
              />
            </div>

            <div className="flex items-center justify-between rounded-xl border p-3">
              <div>
                <p className="text-sm font-medium">Share with trip members</p>
                <p className="text-xs text-muted-foreground">
                  If disabled, only you can view or download this file.
                </p>
              </div>
              <Switch checked={isShared} onCheckedChange={setIsShared} />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setUploadOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={uploading}>
                {uploading && <Loader2 className="h-4 w-4 animate-spin" />}
                Upload
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Preview Modal */}
      <Dialog open={Boolean(previewDoc)} onOpenChange={(o) => !o && setPreviewDoc(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{previewDoc?.doc.title}</DialogTitle>
            <DialogDescription>{previewDoc?.doc.file_name}</DialogDescription>
          </DialogHeader>
          {previewDoc && (
            <div className="mt-2">
              {previewDoc.doc.mime_type.startsWith('image/') ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewDoc.url}
                  alt={previewDoc.doc.title}
                  className="max-h-[70vh] w-full rounded-lg object-contain"
                />
              ) : previewDoc.doc.mime_type === 'application/pdf' ||
                previewDoc.doc.file_name.toLowerCase().endsWith('.pdf') ? (
                <div className="space-y-3">
                  <iframe
                    src={
                      isCapacitorAndroid()
                        ? `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(
                            previewDoc.url
                          )}`
                        : previewDoc.url
                    }
                    title={previewDoc.doc.title}
                    className="h-[65vh] w-full rounded-lg border bg-background"
                  />
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button size="sm" variant="outline" asChild>
                      <a href={previewDoc.url} target="_blank" rel="noreferrer">
                        <ExternalLink className="h-4 w-4" /> Open PDF
                      </a>
                    </Button>
                    <Button size="sm" onClick={() => handleDownload(previewDoc.doc)}>
                      <Download className="h-4 w-4" /> Download PDF
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="py-10 text-center">
                  <p className="mb-4 text-sm text-muted-foreground">
                    Inline preview is not available for this file format.
                  </p>
                  <Button onClick={() => handleDownload(previewDoc.doc)}>
                    <Download className="h-4 w-4" /> Download File
                  </Button>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Rename Modal */}
      <Dialog open={Boolean(renameTarget)} onOpenChange={(o) => !o && setRenameTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Rename Document</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleRename} className="space-y-4">
            <Input
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              required
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setRenameTarget(null)}>
                Cancel
              </Button>
              <Button type="submit">Save</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Delete Document?"
        description={`Permanently delete "${deleteTarget?.title}" from Travel Vault?`}
        confirmLabel="Delete"
        onConfirm={handleDelete}
      />
    </div>
  );
}
