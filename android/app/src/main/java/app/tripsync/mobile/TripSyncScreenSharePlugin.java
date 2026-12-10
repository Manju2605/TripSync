package app.tripsync.mobile;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.view.WindowManager;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;

@CapacitorPlugin(name = "TripSyncScreenShare")
public class TripSyncScreenSharePlugin extends Plugin {
    private static TripSyncScreenSharePlugin activeInstance;
    private static int pendingResultCode = Activity.RESULT_CANCELED;
    private static Intent pendingResultData = null;
    private static PluginCall pendingCall = null;

    private MediaProjection mediaProjection;
    private VirtualDisplay virtualDisplay;
    private ImageReader imageReader;
    private HandlerThread captureThread;
    private Handler captureHandler;
    private long lastFrameAt = 0L;
    private int captureWidth = 720;
    private int captureHeight = 1280;

    @PluginMethod
    public void isSupported(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("supported", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void startScreenShare(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable");
            return;
        }
        MediaProjectionManager manager = (MediaProjectionManager) activity.getSystemService(
                Context.MEDIA_PROJECTION_SERVICE
        );
        if (manager == null) {
            call.reject("MediaProjectionManager unavailable");
            return;
        }
        activeInstance = this;
        Intent intent = manager.createScreenCaptureIntent();
        startActivityForResult(call, intent, "handleScreenCaptureResult");
    }

    @ActivityCallback
    public void handleScreenCaptureResult(PluginCall call, ActivityResult result) {
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            JSObject ret = new JSObject();
            ret.put("started", false);
            ret.put("cancelled", true);
            call.resolve(ret);
            return;
        }

        pendingResultCode = result.getResultCode();
        pendingResultData = result.getData();
        pendingCall = call;

        Intent serviceIntent = new Intent(getContext(), ScreenShareService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            getContext().startForegroundService(serviceIntent);
        } else {
            getContext().startService(serviceIntent);
        }
    }

    public static void onForegroundServiceReady() {
        if (activeInstance != null && pendingCall != null && pendingResultData != null) {
            activeInstance.beginCapture(pendingResultCode, pendingResultData, pendingCall);
            pendingCall = null;
            pendingResultData = null;
        }
    }

    private void beginCapture(int resultCode, Intent data, PluginCall call) {
        try {
            Activity activity = getActivity();
            if (activity == null) {
                call.reject("Activity unavailable");
                return;
            }
            MediaProjectionManager manager = (MediaProjectionManager) activity.getSystemService(
                    Context.MEDIA_PROJECTION_SERVICE
            );
            if (manager == null) {
                call.reject("MediaProjectionManager unavailable");
                return;
            }

            stopInternal();

            DisplayMetrics metrics = new DisplayMetrics();
            WindowManager wm = (WindowManager) activity.getSystemService(Context.WINDOW_SERVICE);
            if (wm != null && wm.getDefaultDisplay() != null) {
                wm.getDefaultDisplay().getRealMetrics(metrics);
            } else {
                metrics = activity.getResources().getDisplayMetrics();
            }

            int srcW = Math.max(360, metrics.widthPixels);
            int srcH = Math.max(640, metrics.heightPixels);
            float scale = Math.min(1.0f, 720.0f / (float) Math.max(srcW, 1));
            captureWidth = Math.max(360, Math.round(srcW * scale));
            captureHeight = Math.max(480, Math.round(srcH * scale));
            int density = metrics.densityDpi > 0 ? metrics.densityDpi : DisplayMetrics.DENSITY_HIGH;

            mediaProjection = manager.getMediaProjection(resultCode, data);
            if (mediaProjection == null) {
                call.reject("Could not acquire MediaProjection");
                return;
            }

            mediaProjection.registerCallback(new MediaProjection.Callback() {
                @Override
                public void onStop() {
                    stopInternal();
                    notifyListeners("screenStopped", new JSObject());
                }
            }, null);

            captureThread = new HandlerThread("TripSyncScreenCapture");
            captureThread.start();
            captureHandler = new Handler(captureThread.getLooper());

            imageReader = ImageReader.newInstance(
                    captureWidth,
                    captureHeight,
                    PixelFormat.RGBA_8888,
                    2
            );

            imageReader.setOnImageAvailableListener(reader -> {
                Image image = null;
                try {
                    image = reader.acquireLatestImage();
                    if (image == null) return;
                    long now = System.currentTimeMillis();
                    if (now - lastFrameAt < 100) {
                        return; // ~10 fps cap for smooth low-lag WebRTC
                    }
                    lastFrameAt = now;

                    Image.Plane[] planes = image.getPlanes();
                    if (planes.length == 0) return;
                    ByteBuffer buffer = planes[0].getBuffer();
                    int pixelStride = planes[0].getPixelStride();
                    int rowStride = planes[0].getRowStride();
                    int rowPadding = rowStride - pixelStride * captureWidth;

                    Bitmap bmp = Bitmap.createBitmap(
                            captureWidth + rowPadding / pixelStride,
                            captureHeight,
                            Bitmap.Config.ARGB_8888
                    );
                    bmp.copyPixelsFromBuffer(buffer);
                    Bitmap cropped = Bitmap.createBitmap(bmp, 0, 0, captureWidth, captureHeight);
                    bmp.recycle();

                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    cropped.compress(Bitmap.CompressFormat.JPEG, 60, out);
                    cropped.recycle();

                    String b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
                    JSObject frame = new JSObject();
                    frame.put("dataUrl", "data:image/jpeg;base64," + b64);
                    frame.put("width", captureWidth);
                    frame.put("height", captureHeight);
                    notifyListeners("screenFrame", frame);
                } catch (Throwable ignored) {
                } finally {
                    if (image != null) {
                        image.close();
                    }
                }
            }, captureHandler);

            virtualDisplay = mediaProjection.createVirtualDisplay(
                    "TripSyncWatchParty",
                    captureWidth,
                    captureHeight,
                    density,
                    DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                    imageReader.getSurface(),
                    null,
                    captureHandler
            );

            JSObject ret = new JSObject();
            ret.put("started", true);
            ret.put("width", captureWidth);
            ret.put("height", captureHeight);
            call.resolve(ret);
        } catch (Throwable err) {
            stopInternal();
            call.reject("Screen share failed: " + err.getMessage());
        }
    }

    @PluginMethod
    public void stopScreenShare(PluginCall call) {
        stopInternal();
        try {
            getContext().stopService(new Intent(getContext(), ScreenShareService.class));
        } catch (Throwable ignored) {
        }
        notifyListeners("screenStopped", new JSObject());
        call.resolve();
    }

    @PluginMethod
    public void downloadFile(PluginCall call) {
        String url = call.getString("url");
        String fileName = call.getString("fileName");
        if (url == null || url.isEmpty()) {
            call.reject("Download URL is required");
            return;
        }
        String safeName = (fileName != null && !fileName.isEmpty() ? fileName : "tripsync-file")
                .replaceAll("[^a-zA-Z0-9._-]", "_");
        try {
            DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
            req.setTitle(safeName);
            req.setDescription("Downloading from TripSync Travel Vault");
            req.setNotificationVisibility(
                    DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED
            );
            req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, safeName);
            DownloadManager dm = (DownloadManager) getContext().getSystemService(
                    Context.DOWNLOAD_SERVICE
            );
            if (dm == null) {
                call.reject("DownloadManager unavailable");
                return;
            }
            long id = dm.enqueue(req);
            JSObject ret = new JSObject();
            ret.put("downloadId", id);
            ret.put("fileName", safeName);
            call.resolve(ret);
        } catch (Throwable err) {
            call.reject("Download failed: " + err.getMessage());
        }
    }

    private void stopInternal() {
        try {
            if (virtualDisplay != null) {
                virtualDisplay.release();
                virtualDisplay = null;
            }
            if (imageReader != null) {
                imageReader.close();
                imageReader = null;
            }
            if (mediaProjection != null) {
                mediaProjection.stop();
                mediaProjection = null;
            }
            if (captureThread != null) {
                captureThread.quitSafely();
                captureThread = null;
                captureHandler = null;
            }
        } catch (Throwable ignored) {
        }
    }
}
