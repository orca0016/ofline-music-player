package app.nava.player;

import android.Manifest;
import android.app.PendingIntent;
import android.app.RecoverableSecurityException;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.IntentSender;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.media.MediaMetadataRetriever;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.Process;
import android.provider.MediaStore;
import android.provider.MediaStore.Audio.Media;
import android.provider.Settings;
import android.util.Base64;

import androidx.activity.result.ActivityResult;
import androidx.activity.result.IntentSenderRequest;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.PlaybackParameters;
import androidx.media3.exoplayer.ExoPlayer;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.MessageDigest;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(
        name = "NativePlayer",
        permissions = {
                @Permission(alias = "audio", strings = {Manifest.permission.READ_MEDIA_AUDIO}),
                @Permission(alias = "images", strings = {Manifest.permission.READ_MEDIA_IMAGES}),
                @Permission(alias = "audioLegacy", strings = {Manifest.permission.READ_EXTERNAL_STORAGE}),
                @Permission(alias = "write", strings = {Manifest.permission.WRITE_EXTERNAL_STORAGE}),
                @Permission(alias = "notifications", strings = {Manifest.permission.POST_NOTIFICATIONS})
        })
public class NativePlayerPlugin extends Plugin implements PlayerHolder.Sink {

    @PluginMethod
    public void setSystemAppearance(PluginCall call) {
        onMain(call, () -> {
            boolean light = Boolean.TRUE.equals(call.getBoolean("light", false));
            int base = light ? 0xfff5f3fa : 0xff07070d;
            int status = base;
            String color = call.getString("coverColor", "");
            try {
                if (color.matches("#[0-9a-fA-F]{6}")) {
                    int cover = android.graphics.Color.parseColor(color);
                    float amount = light ? .16f : .30f;
                    status = android.graphics.Color.rgb(
                        (int) (android.graphics.Color.red(base) * (1 - amount) + android.graphics.Color.red(cover) * amount),
                        (int) (android.graphics.Color.green(base) * (1 - amount) + android.graphics.Color.green(cover) * amount),
                        (int) (android.graphics.Color.blue(base) * (1 - amount) + android.graphics.Color.blue(cover) * amount));
                }
            } catch (Exception ignored) {}
            android.view.Window window = getActivity().getWindow();
            window.setStatusBarColor(android.graphics.Color.TRANSPARENT);
            window.setNavigationBarColor(base);
            if (Build.VERSION.SDK_INT >= 29) {
                window.setStatusBarContrastEnforced(false);
                window.setNavigationBarContrastEnforced(false);
            }
            androidx.core.view.WindowInsetsControllerCompat bars =
                androidx.core.view.WindowCompat.getInsetsController(window, window.getDecorView());
            bars.setAppearanceLightStatusBars(light);
            bars.setAppearanceLightNavigationBars(light);
            getActivity().findViewById(android.R.id.content).setBackgroundColor(status);
            call.resolve();
        });
    }

    @PluginMethod
    public void getCoverPixels(PluginCall call) {
        String path = call.getString("path", "");
        new Thread(() -> {
            JSObject result = new JSObject();
            JSArray pixels = new JSArray();
            Bitmap decoded = null;
            Bitmap scaled = null;
            try {
                File file = new File(path).getCanonicalFile();
                File root = coverDir.getCanonicalFile();
                if (!file.getPath().startsWith(root.getPath() + File.separator) || !file.isFile()) {
                    call.reject("Cover unavailable"); return;
                }
                BitmapFactory.Options options = new BitmapFactory.Options();
                options.inJustDecodeBounds = true;
                BitmapFactory.decodeFile(file.getPath(), options);
                options.inSampleSize = 1;
                while (options.outWidth / options.inSampleSize > 128 || options.outHeight / options.inSampleSize > 128) {
                    options.inSampleSize *= 2;
                }
                options.inJustDecodeBounds = false;
                decoded = BitmapFactory.decodeFile(file.getPath(), options);
                if (decoded == null) { call.reject("Cover unavailable"); return; }
                scaled = Bitmap.createScaledBitmap(decoded, 48, 48, true);
                int[] data = new int[48 * 48];
                scaled.getPixels(data, 0, 48, 0, 0, 48, 48);
                for (int color : data) pixels.put((Object) color);
                result.put("pixels", pixels);
                call.resolve(result);
            } catch (Exception e) {
                call.reject("Cover unavailable");
            } finally {
                if (scaled != null && scaled != decoded) scaled.recycle();
                if (decoded != null) decoded.recycle();
            }
        }, "nava-cover-palette").start();
    }

    // Read a bounded window from the library file. Playback is never reconfigured.
    private final java.util.concurrent.ExecutorService spectrumWorker =
            java.util.concurrent.Executors.newSingleThreadExecutor();
    private final java.util.concurrent.atomic.AtomicLong spectrumRequest = new java.util.concurrent.atomic.AtomicLong();
    private final java.util.LinkedHashMap<String, float[][]> spectrumCache =
            new java.util.LinkedHashMap<String, float[][]>(8, .75f, true) {
                @Override protected boolean removeEldestEntry(Map.Entry<String, float[][]> e) { return size() > 6; }
            };

    @PluginMethod
    public void getCoverSpectrum(PluginCall call) {
        String id = call.getString("id", "");
        Integer start = call.getInt("startMs", 0);
        if (!id.matches("[0-9]+") || start == null || start < 0) {
            JSObject empty = new JSObject();
            empty.put("frames", new JSArray());
            call.resolve(empty);
            return;
        }
        long request = spectrumRequest.incrementAndGet();
        try {
            spectrumWorker.execute(() -> {
                try { android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND); } catch (Exception ignored) {}
                JSObject result = new JSObject();
                JSArray frames = new JSArray();
                try {
                    String key = id + ":" + start;
                    float[][] values = spectrumCache.get(key);
                    if (values == null && request == spectrumRequest.get()) {
                        values = CoverSpectrum.analyze(getContext(), uriFor(id), start,
                                () -> request != spectrumRequest.get() || Thread.currentThread().isInterrupted());
                        if (values != null) spectrumCache.put(key, values);
                    }
                    if (values != null) {
                        for (float[] frame : values) {
                            JSArray row = new JSArray();
                            for (float value : frame) row.put((Object) value);
                            frames.put((Object) row);
                        }
                    }
                } catch (Exception ignored) {}
                result.put("frames", frames);
                call.resolve(result);
            });
        } catch (java.util.concurrent.RejectedExecutionException e) {
            JSObject empty = new JSObject();
            empty.put("frames", new JSArray());
            call.resolve(empty);
        }
    }

    private void closeSpectrumWorker() {
        spectrumRequest.incrementAndGet();
        spectrumWorker.shutdownNow();
    }

    private final Handler main = new Handler(Looper.getMainLooper());
    private final Map<String, String> paths = new ConcurrentHashMap<>();
    private File coverDir;
    private final ConcurrentLinkedQueue<String> coverQueue = new ConcurrentLinkedQueue<>();
    private final AtomicBoolean coverRunning = new AtomicBoolean(false);
    private AudioDeviceCallback deviceCb;

    // حذف
    private final ArrayDeque<String> delQueue = new ArrayDeque<>();
    private final List<String> delDone = new ArrayList<>();
    private List<String> delIds = new ArrayList<>();

    private static final String[] FOLDER_ART = {
            "cover.jpg", "Cover.jpg", "folder.jpg", "Folder.jpg", "front.jpg", "Front.jpg", "album.jpg", "Album.jpg",
            "AlbumArt.jpg", "albumart.jpg", "cover.jpeg", "folder.jpeg", "cover.png", "folder.png", "Cover.png"
    };

    @Override
    public void load() {
        coverDir = new File(getContext().getFilesDir(), "covers");
        //noinspection ResultOfMethodCallIgnored
        coverDir.mkdirs();
        PlayerHolder.setSink(this);
        try {
            AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
            deviceCb = new AudioDeviceCallback() {
                @Override
                public void onAudioDevicesAdded(AudioDeviceInfo[] addedDevices) {
                    emit("outputs", new JSObject());
                }

                @Override
                public void onAudioDevicesRemoved(AudioDeviceInfo[] removedDevices) {
                    emit("outputs", new JSObject());
                }
            };
            am.registerAudioDeviceCallback(deviceCb, main);
        } catch (Exception ignored) {
        }
    }

    @Override
    protected void handleOnDestroy() {
        closeSpectrumWorker();
        try {
            AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
            if (deviceCb != null) am.unregisterAudioDeviceCallback(deviceCb);
        } catch (Exception ignored) {
        }
        PlayerHolder.setSink(null);
    }

    @Override
    public void emit(String event, JSObject data) {
        notifyListeners(event, data);
    }

    private static Uri audioUri() {
        return Build.VERSION.SDK_INT >= 29
                ? Media.getContentUri(MediaStore.VOLUME_EXTERNAL)
                : Media.EXTERNAL_CONTENT_URI;
    }

    private Uri uriFor(String id) {
        return ContentUris.withAppendedId(audioUri(), Long.parseLong(id));
    }

    private void onMain(PluginCall call, Runnable r) {
        main.post(() -> {
            try {
                r.run();
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    // ------------------------------------------------------------------ مجوزها
    @PluginMethod
    public void permissionStatus(PluginCall call) {
        resolvePerms(call);
    }

    @PluginMethod
    public void ensurePermissions(PluginCall call) {
        List<String> need = new ArrayList<>();
        String audioAlias = Build.VERSION.SDK_INT >= 33 ? "audio" : "audioLegacy";
        if (getPermissionState(audioAlias) != PermissionState.GRANTED) need.add(audioAlias);
        if (Build.VERSION.SDK_INT >= 33) {
            if (getPermissionState("images") != PermissionState.GRANTED) need.add("images");
            if (getPermissionState("notifications") != PermissionState.GRANTED) need.add("notifications");
        }
        if (Build.VERSION.SDK_INT <= 28 && getPermissionState("write") != PermissionState.GRANTED) need.add("write");
        if (need.isEmpty()) {
            resolvePerms(call);
        } else {
            requestPermissionForAliases(need.toArray(new String[0]), call, "permsCallback");
        }
    }

    @PermissionCallback
    private void permsCallback(PluginCall call) {
        resolvePerms(call);
    }

    private void resolvePerms(PluginCall call) {
        String audioAlias = Build.VERSION.SDK_INT >= 33 ? "audio" : "audioLegacy";
        JSObject r = new JSObject();
        r.put("audio", getPermissionState(audioAlias) == PermissionState.GRANTED);
        r.put("notifications", Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED);
        call.resolve(r);
    }

    // ------------------------------------------------------------------ اسکن
    @PluginMethod
    public void scan(PluginCall call) {
        new Thread(() -> {
            try {
                JSArray out = new JSArray();
                Set<String> have = new HashSet<>();
                String[] ls = coverDir.list();
                if (ls != null) Collections.addAll(have, ls);

                List<String> proj = new ArrayList<>(Arrays.asList(
                        Media._ID, Media.TITLE, Media.ARTIST, Media.ALBUM, Media.DURATION, Media.SIZE,
                        Media.DISPLAY_NAME, Media.DATE_ADDED, Media.DATE_MODIFIED, Media.YEAR, Media.DATA));
                boolean hasRel = Build.VERSION.SDK_INT >= 29;
                boolean hasGenre = Build.VERSION.SDK_INT >= 30;
                if (hasRel) proj.add(Media.RELATIVE_PATH);
                if (hasGenre) proj.add(Media.GENRE);

                String sel = Media.IS_RINGTONE + "=0 AND " + Media.IS_NOTIFICATION + "=0 AND " + Media.IS_ALARM + "=0 AND "
                        + Media.DURATION + ">=5000";
                android.database.Cursor c = getContext().getContentResolver()
                        .query(audioUri(), proj.toArray(new String[0]), sel, null, null);
                if (c != null) {
                    try {
                        int iId = c.getColumnIndexOrThrow(Media._ID);
                        int iTitle = c.getColumnIndexOrThrow(Media.TITLE);
                        int iArtist = c.getColumnIndexOrThrow(Media.ARTIST);
                        int iAlbum = c.getColumnIndexOrThrow(Media.ALBUM);
                        int iDur = c.getColumnIndexOrThrow(Media.DURATION);
                        int iSize = c.getColumnIndexOrThrow(Media.SIZE);
                        int iName = c.getColumnIndexOrThrow(Media.DISPLAY_NAME);
                        int iAdded = c.getColumnIndexOrThrow(Media.DATE_ADDED);
                        int iMod = c.getColumnIndexOrThrow(Media.DATE_MODIFIED);
                        int iYear = c.getColumnIndexOrThrow(Media.YEAR);
                        int iData = c.getColumnIndexOrThrow(Media.DATA);
                        int iRel = hasRel ? c.getColumnIndexOrThrow(Media.RELATIVE_PATH) : -1;
                        int iGenre = hasGenre ? c.getColumnIndexOrThrow(Media.GENRE) : -1;
                        while (c.moveToNext()) {
                            String id = String.valueOf(c.getLong(iId));
                            String data = c.getString(iData);
                            String name = c.getString(iName);
                            String folder = null;
                            if (iRel >= 0) folder = c.getString(iRel);
                            if ((folder == null || folder.isEmpty()) && data != null) {
                                String d = data;
                                int cut = d.indexOf("/0/");
                                if (d.startsWith("/storage/") && cut > 0) d = d.substring(cut + 3);
                                int slash = d.lastIndexOf('/');
                                folder = slash >= 0 ? d.substring(0, slash + 1) : "";
                            }
                            if (folder == null) folder = "";
                            if (data != null) paths.put(id, data);

                            JSObject o = new JSObject();
                            o.put("id", id);
                            o.put("title", orEmpty(c.getString(iTitle)));
                            o.put("artist", unknownToEmpty(c.getString(iArtist)));
                            o.put("album", unknownToEmpty(c.getString(iAlbum)));
                            o.put("duration", c.getLong(iDur) / 1000.0);
                            o.put("size", c.getLong(iSize));
                            o.put("folder", folder);
                            o.put("fileName", orEmpty(name));
                            o.put("year", c.getInt(iYear));
                            o.put("genre", iGenre >= 0 ? orEmpty(c.getString(iGenre)) : "");
                            o.put("added", c.getLong(iAdded));
                            o.put("modified", c.getLong(iMod));
                            o.put("cover", have.contains(id + ".jpg") ? 1 : (have.contains(id + ".none") ? 0 : -1));
                            out.put(o);
                        }
                    } finally {
                        c.close();
                    }
                }
                JSObject ret = new JSObject();
                ret.put("tracks", out);
                ret.put("coverDir", coverDir.getAbsolutePath());
                call.resolve(ret);
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        }, "nava-scan").start();
    }

    private static String orEmpty(String s) {
        return s == null ? "" : s;
    }

    private static String unknownToEmpty(String s) {
        if (s == null) return "";
        if (s.equals(MediaStore.UNKNOWN_STRING) || s.equals("<unknown>")) return "";
        return s;
    }

    /** اسکن عمیق: فایل‌های صوتی جدیدی را که هنوز در MediaStore ثبت نشده‌اند پیدا و ثبت می‌کند */
    @PluginMethod
    public void rescanStorage(PluginCall call) {
        new Thread(() -> {
            try {
                Set<String> known = new HashSet<>(paths.values());
                List<String> found = new ArrayList<>();
                walk(Environment.getExternalStorageDirectory(), 0, found, known);
                int n = found.size();
                if (n > 0) {
                    CountDownLatch latch = new CountDownLatch(n);
                    MediaScannerConnection.scanFile(getContext(), found.toArray(new String[0]), null,
                            (path, uri) -> latch.countDown());
                    latch.await(120, TimeUnit.SECONDS);
                }
                JSObject r = new JSObject();
                r.put("scanned", n);
                call.resolve(r);
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        }, "nava-deepscan").start();
    }

    private static final Set<String> AUDIO_EXT = new HashSet<>(Arrays.asList(
            "mp3", "m4a", "aac", "flac", "wav", "ogg", "opus", "wma", "mka", "amr"));

    private void walk(File dir, int depth, List<String> out, Set<String> known) {
        if (dir == null || depth > 8 || out.size() > 20000) return;
        File[] fs = dir.listFiles();
        if (fs == null) return;
        for (File f : fs) {
            String name = f.getName();
            if (f.isDirectory()) {
                if (name.startsWith(".") || (depth == 0 && name.equals("Android"))) continue;
                walk(f, depth + 1, out, known);
            } else {
                int dot = name.lastIndexOf('.');
                if (dot > 0 && AUDIO_EXT.contains(name.substring(dot + 1).toLowerCase())) {
                    String p = f.getAbsolutePath();
                    if (!known.contains(p)) out.add(p);
                }
            }
        }
    }

    // ------------------------------------------------------------------ کاورها
    @PluginMethod
    public void extractCovers(PluginCall call) {
        JSArray ids = call.getArray("ids");
        try {
            for (int i = 0; ids != null && i < ids.length(); i++) coverQueue.add(ids.getString(i));
        } catch (Exception ignored) {
        }
        startCoverWorker();
        call.resolve();
    }

    private void startCoverWorker() {
        if (!coverRunning.compareAndSet(false, true)) return;
        new Thread(() -> {
            Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND);
            JSArray ok = new JSArray();
            JSArray none = new JSArray();
            long last = System.currentTimeMillis();
            try {
                String id;
                while ((id = coverQueue.poll()) != null) {
                    boolean got = false;
                    try {
                        got = extractOne(id);
                    } catch (Throwable ignored) {
                    }
                    if (got) ok.put(id);
                    else none.put(id);
                    long now = System.currentTimeMillis();
                    if (ok.length() + none.length() >= 30 || now - last > 800) {
                        flushCovers(ok, none);
                        ok = new JSArray();
                        none = new JSArray();
                        last = now;
                    }
                }
                flushCovers(ok, none);
            } finally {
                coverRunning.set(false);
                if (!coverQueue.isEmpty()) startCoverWorker();
            }
        }, "nava-covers").start();
    }

    private void flushCovers(JSArray ok, JSArray none) {
        if (ok.length() == 0 && none.length() == 0) return;
        JSObject d = new JSObject();
        d.put("ids", ok);
        d.put("none", none);
        d.put("pending", coverQueue.size());
        main.post(() -> notifyListeners("coverBatch", d));
    }

    private boolean extractOne(String id) {
        File big = new File(coverDir, id + ".jpg");
        File small = new File(coverDir, id + "_s.jpg");
        File none = new File(coverDir, id + ".none");
        Bitmap bmp = null;
        MediaMetadataRetriever r = new MediaMetadataRetriever();
        try {
            r.setDataSource(getContext(), uriFor(id));
            byte[] pic = r.getEmbeddedPicture();
            if (pic != null) bmp = decodeBytes(pic);
        } catch (Exception ignored) {
        } finally {
            try {
                r.release();
            } catch (Exception ignored) {
            }
        }
        if (bmp == null) {
            String p = paths.get(id);
            if (p != null) {
                File dir = new File(p).getParentFile();
                if (dir != null) {
                    for (String n : FOLDER_ART) {
                        File f = new File(dir, n);
                        if (f.exists() && f.canRead()) {
                            bmp = decodeFile(f);
                            if (bmp != null) break;
                        }
                    }
                }
            }
        }
        if (bmp == null) {
            try {
                //noinspection ResultOfMethodCallIgnored
                none.createNewFile();
            } catch (Exception ignored) {
            }
            return false;
        }
        saveSquare(bmp, 512, 85, big);
        saveSquare(bmp, 128, 80, small);
        bmp.recycle();
        return true;
    }

    private static Bitmap decodeBytes(byte[] b) {
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(b, 0, b.length, o);
        o.inSampleSize = sample(o.outWidth, o.outHeight, 1024);
        o.inJustDecodeBounds = false;
        return BitmapFactory.decodeByteArray(b, 0, b.length, o);
    }

    private static Bitmap decodeFile(File f) {
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(f.getAbsolutePath(), o);
        o.inSampleSize = sample(o.outWidth, o.outHeight, 1024);
        o.inJustDecodeBounds = false;
        return BitmapFactory.decodeFile(f.getAbsolutePath(), o);
    }

    private static int sample(int w, int h, int max) {
        int s = 1;
        while (w / (s * 2) >= max && h / (s * 2) >= max) s *= 2;
        return s;
    }

    private static void saveSquare(Bitmap src, int size, int quality, File out) {
        int side = Math.min(src.getWidth(), src.getHeight());
        Bitmap sq = Bitmap.createBitmap(src, (src.getWidth() - side) / 2, (src.getHeight() - side) / 2, side, side);
        Bitmap sc = side > size ? Bitmap.createScaledBitmap(sq, size, size, true) : sq;
        try (FileOutputStream fo = new FileOutputStream(out)) {
            sc.compress(Bitmap.CompressFormat.JPEG, quality, fo);
        } catch (Exception ignored) {
        }
        if (sc != sq) sc.recycle();
        if (sq != src) sq.recycle();
    }

    @PluginMethod
    public void saveCover(PluginCall call) {
        new Thread(() -> {
            try {
                String key = call.getString("key", "k");
                byte[] big = Base64.decode(call.getString("big", ""), Base64.DEFAULT);
                byte[] small = Base64.decode(call.getString("small", ""), Base64.DEFAULT);
                File dir = new File(getContext().getFilesDir(), "custom_covers");
                //noinspection ResultOfMethodCallIgnored
                dir.mkdirs();
                String base = Integer.toHexString(key.hashCode()) + "_" + System.currentTimeMillis();
                File fb = new File(dir, base + ".jpg");
                File fs = new File(dir, base + "_s.jpg");
                try (FileOutputStream o = new FileOutputStream(fb)) {
                    o.write(big);
                }
                try (FileOutputStream o = new FileOutputStream(fs)) {
                    o.write(small);
                }
                JSObject r = new JSObject();
                r.put("path", fb.getAbsolutePath());
                call.resolve(r);
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        }, "nava-savecover").start();
    }

    // ------------------------------------------------------------------ هش (تکراری‌ها)
    @PluginMethod
    public void hashTracks(PluginCall call) {
        final JSArray ids = call.getArray("ids");
        new Thread(() -> {
            try {
                JSObject hashes = new JSObject();
                int total = ids.length();
                ContentResolver cr = getContext().getContentResolver();
                byte[] buf = new byte[128 * 1024];
                for (int i = 0; i < total; i++) {
                    String id = ids.getString(i);
                    try (InputStream in = cr.openInputStream(uriFor(id))) {
                        if (in != null) {
                            MessageDigest md = MessageDigest.getInstance("SHA-1");
                            int n;
                            while ((n = in.read(buf)) > 0) md.update(buf, 0, n);
                            StringBuilder sb = new StringBuilder();
                            for (byte b : md.digest()) sb.append(String.format("%02x", b));
                            hashes.put(id, sb.toString());
                        }
                    } catch (Exception ignored) {
                    }
                    if (i % 4 == 0 || i == total - 1) {
                        JSObject p = new JSObject();
                        p.put("done", i + 1);
                        p.put("total", total);
                        main.post(() -> notifyListeners("hashProgress", p));
                    }
                }
                JSObject ret = new JSObject();
                ret.put("hashes", hashes);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        }, "nava-hash").start();
    }

    // ------------------------------------------------------------------ پخش
    private MediaItem buildItem(JSONObject o) throws Exception {
        String id = o.getString("id");
        MediaMetadata.Builder mm = new MediaMetadata.Builder()
                .setTitle(o.optString("title", ""))
                .setAlbumTitle(o.optString("album", ""))
                .setIsPlayable(true)
                .setIsBrowsable(false);
        String artist = o.optString("artist", "");
        if (!artist.isEmpty()) mm.setArtist(artist);
        String cover = o.optString("cover", "");
        if (!cover.isEmpty()) mm.setArtworkUri(Uri.fromFile(new File(cover)));
        return new MediaItem.Builder().setMediaId(id).setUri(uriFor(id)).setMediaMetadata(mm.build()).build();
    }

    private List<MediaItem> buildItems(JSArray arr) throws Exception {
        List<MediaItem> list = new ArrayList<>();
        for (int i = 0; arr != null && i < arr.length(); i++) list.add(buildItem(arr.getJSONObject(i)));
        return list;
    }

    @PluginMethod
    public void setQueue(PluginCall call) {
        final JSObject d = call.getData();
        onMain(call, () -> {
            try {
                List<MediaItem> list = buildItems(call.getArray("items"));
                int index = d.optInt("index", 0);
                long pos = d.optLong("position", 0);
                boolean play = d.optBoolean("play", true);
                Context ctx = getContext();
                ExoPlayer p = PlayerHolder.get(ctx);
                PlayerHolder.ensureService(ctx);
                p.setMediaItems(list, Math.max(0, Math.min(index, list.size() - 1)), pos);
                p.prepare();
                p.setPlayWhenReady(play);
                call.resolve();
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void replaceAround(PluginCall call) {
        onMain(call, () -> {
            try {
                ExoPlayer p = PlayerHolder.get(getContext());
                List<MediaItem> before = buildItems(call.getArray("before"));
                List<MediaItem> after = buildItems(call.getArray("after"));
                int cur = p.getCurrentMediaItemIndex();
                int n = p.getMediaItemCount();
                if (cur + 1 < n) p.removeMediaItems(cur + 1, n);
                if (cur > 0) p.removeMediaItems(0, cur);
                p.addMediaItems(0, before);
                p.addMediaItems(p.getMediaItemCount(), after);
                call.resolve();
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void addItems(PluginCall call) {
        final int at = call.getData().optInt("at", 0);
        onMain(call, () -> {
            try {
                ExoPlayer p = PlayerHolder.get(getContext());
                List<MediaItem> items = buildItems(call.getArray("items"));
                p.addMediaItems(Math.max(0, Math.min(at, p.getMediaItemCount())), items);
                call.resolve();
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void removeItem(PluginCall call) {
        final int index = call.getData().optInt("index", -1);
        onMain(call, () -> {
            ExoPlayer p = PlayerHolder.get(getContext());
            if (index >= 0 && index < p.getMediaItemCount()) p.removeMediaItem(index);
            call.resolve();
        });
    }

    @PluginMethod
    public void updateItem(PluginCall call) {
        final JSObject item = call.getObject("item");
        onMain(call, () -> {
            try {
                ExoPlayer p = PlayerHolder.get(getContext());
                String id = item.getString("id");
                for (int i = 0; i < p.getMediaItemCount(); i++) {
                    if (p.getMediaItemAt(i).mediaId.equals(id)) {
                        p.replaceMediaItem(i, buildItem(item));
                        break;
                    }
                }
                call.resolve();
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void play(PluginCall call) {
        onMain(call, () -> {
            Context ctx = getContext();
            ExoPlayer p = PlayerHolder.get(ctx);
            PlayerHolder.ensureService(ctx);
            if (p.getPlaybackState() == androidx.media3.common.Player.STATE_IDLE) p.prepare();
            if (p.getPlaybackState() == androidx.media3.common.Player.STATE_ENDED) p.seekTo(0, 0);
            p.play();
            call.resolve();
        });
    }

    @PluginMethod
    public void pause(PluginCall call) {
        onMain(call, () -> {
            PlayerHolder.get(getContext()).pause();
            call.resolve();
        });
    }

    @PluginMethod
    public void next(PluginCall call) {
        onMain(call, () -> {
            PlayerHolder.get(getContext()).seekToNext();
            call.resolve();
        });
    }

    @PluginMethod
    public void prev(PluginCall call) {
        onMain(call, () -> {
            PlayerHolder.get(getContext()).seekToPrevious();
            call.resolve();
        });
    }

    @PluginMethod
    public void seekTo(PluginCall call) {
        final long pos = call.getData().optLong("position", 0);
        onMain(call, () -> {
            PlayerHolder.get(getContext()).seekTo(pos);
            call.resolve();
        });
    }

    @PluginMethod
    public void skipTo(PluginCall call) {
        final int index = call.getData().optInt("index", 0);
        onMain(call, () -> {
            ExoPlayer p = PlayerHolder.get(getContext());
            if (index >= 0 && index < p.getMediaItemCount()) {
                p.seekTo(index, 0);
                p.play();
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setSpeed(PluginCall call) {
        final double speed = call.getData().optDouble("speed", 1.0);
        onMain(call, () -> {
            PlayerHolder.get(getContext()).setPlaybackParameters(new PlaybackParameters((float) speed, 1f));
            call.resolve();
        });
    }

    @PluginMethod
    public void setRepeat(PluginCall call) {
        final int mode = call.getData().optInt("mode", 0);
        onMain(call, () -> {
            PlayerHolder.get(getContext()).setRepeatMode(mode);
            call.resolve();
        });
    }

    @PluginMethod
    public void getState(PluginCall call) {
        onMain(call, () -> call.resolve(PlayerHolder.state()));
    }

    @PluginMethod
    public void getQueueIds(PluginCall call) {
        onMain(call, () -> {
            JSArray ids = new JSArray();
            ExoPlayer p = PlayerHolder.peek();
            if (p != null) for (int i = 0; i < p.getMediaItemCount(); i++) ids.put(p.getMediaItemAt(i).mediaId);
            JSObject r = new JSObject();
            r.put("ids", ids);
            call.resolve(r);
        });
    }

    @PluginMethod
    public void setSleep(PluginCall call) {
        final int minutes = call.getData().optInt("minutes", 0);
        final boolean end = call.getData().optBoolean("endOfTrack", false);
        onMain(call, () -> {
            PlayerHolder.get(getContext());
            long at = PlayerHolder.setSleep(minutes, end);
            JSObject r = new JSObject();
            r.put("sleepAt", at);
            call.resolve(r);
        });
    }

    @PluginMethod
    public void setNoisy(PluginCall call) {
        final boolean enabled = call.getData().optBoolean("enabled", true);
        onMain(call, () -> {
            PlayerHolder.setNoisy(getContext(), enabled);
            call.resolve();
        });
    }

    @PluginMethod
    public void drainPlayLog(PluginCall call) {
        JSArray entries = new JSArray();
        JSONArray a = PlayerHolder.drainLog(getContext());
        for (int i = 0; i < a.length(); i++) entries.put(a.opt(i));
        JSObject r = new JSObject();
        r.put("entries", entries);
        call.resolve(r);
    }

    // ------------------------------------------------------------------ خروجی صدا
    @PluginMethod
    public void getOutputs(PluginCall call) {
        try {
            AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
            AudioDeviceInfo[] devs = am.getDevices(AudioManager.GET_DEVICES_OUTPUTS);
            JSArray arr = new JSArray();
            int bestRank = -1;
            int bestId = -1;
            List<JSObject> list = new ArrayList<>();
            for (AudioDeviceInfo d : devs) {
                String kind = kindOf(d.getType());
                if (kind == null) continue;
                JSObject o = new JSObject();
                o.put("id", d.getId());
                CharSequence pn = d.getProductName();
                String name = pn != null ? pn.toString() : "";
                if (kind.equals("speaker")) name = "بلندگوی گوشی";
                else if (kind.equals("wired")) name = "هدفون سیمی";
                else if (name.isEmpty()) name = kind.toUpperCase();
                o.put("name", name);
                o.put("kind", kind);
                int rank = kind.equals("bluetooth") ? 5 : kind.equals("wired") ? 4 : kind.equals("usb") ? 3 : kind.equals("hdmi") ? 2 : 1;
                if (rank > bestRank) {
                    bestRank = rank;
                    bestId = d.getId();
                }
                list.add(o);
            }
            int active = PlayerHolder.preferredDeviceId != -1 ? PlayerHolder.preferredDeviceId : bestId;
            for (JSObject o : list) {
                o.put("active", o.optInt("id") == active);
                arr.put(o);
            }
            JSObject r = new JSObject();
            r.put("devices", arr);
            call.resolve(r);
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    private static String kindOf(int type) {
        switch (type) {
            case AudioDeviceInfo.TYPE_BUILTIN_SPEAKER:
                return "speaker";
            case AudioDeviceInfo.TYPE_BLUETOOTH_A2DP:
            case AudioDeviceInfo.TYPE_BLUETOOTH_SCO:
            case AudioDeviceInfo.TYPE_HEARING_AID:
                return "bluetooth";
            case AudioDeviceInfo.TYPE_WIRED_HEADPHONES:
            case AudioDeviceInfo.TYPE_WIRED_HEADSET:
            case AudioDeviceInfo.TYPE_LINE_ANALOG:
                return "wired";
            case AudioDeviceInfo.TYPE_USB_DEVICE:
            case AudioDeviceInfo.TYPE_USB_HEADSET:
            case AudioDeviceInfo.TYPE_USB_ACCESSORY:
                return "usb";
            case AudioDeviceInfo.TYPE_HDMI:
            case AudioDeviceInfo.TYPE_HDMI_ARC:
                return "hdmi";
            default:
                if (Build.VERSION.SDK_INT >= 31 && (type == AudioDeviceInfo.TYPE_BLE_HEADSET || type == AudioDeviceInfo.TYPE_BLE_SPEAKER))
                    return "bluetooth";
                return null;
        }
    }

    @PluginMethod
    public void setOutput(PluginCall call) {
        final int id = call.getData().optInt("id", -1);
        onMain(call, () -> {
            try {
                ExoPlayer p = PlayerHolder.get(getContext());
                AudioDeviceInfo target = null;
                if (id != -1) {
                    AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
                    for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
                        if (d.getId() == id) target = d;
                    }
                }
                p.setPreferredAudioDevice(target);
                PlayerHolder.preferredDeviceId = target != null ? id : -1;
                emit("outputs", new JSObject());
                call.resolve();
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    // ------------------------------------------------------------------ حذف دائمی
    @PluginMethod
    public void deleteTracks(PluginCall call) {
        try {
            JSArray ids = call.getArray("ids");
            delIds = new ArrayList<>();
            for (int i = 0; i < ids.length(); i++) delIds.add(ids.getString(i));
            ContentResolver cr = getContext().getContentResolver();
            if (Build.VERSION.SDK_INT >= 30) {
                List<Uri> uris = new ArrayList<>();
                for (String id : delIds) uris.add(uriFor(id));
                PendingIntent pi = MediaStore.createDeleteRequest(cr, uris);
                launchSender(call, pi.getIntentSender(), "deleteResult");
            } else {
                delQueue.clear();
                delDone.clear();
                delQueue.addAll(delIds);
                processLegacy(call);
            }
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    private void launchSender(PluginCall call, IntentSender sender, String cb) {
        Intent i = new Intent("androidx.activity.result.contract.action.INTENT_SENDER_REQUEST")
                .putExtra("androidx.activity.result.contract.extra.INTENT_SENDER_REQUEST",
                        new IntentSenderRequest.Builder(sender).build());
        startActivityForResult(call, i, cb);
    }

    @ActivityCallback
    private void deleteResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject r = new JSObject();
        JSArray done = new JSArray();
        if (result.getResultCode() == android.app.Activity.RESULT_OK) {
            for (String id : delIds) {
                done.put(id);
                new File(coverDir, id + ".jpg").delete();
                new File(coverDir, id + "_s.jpg").delete();
                paths.remove(id);
            }
        }
        r.put("deleted", done);
        call.resolve(r);
    }

    private void processLegacy(PluginCall call) {
        ContentResolver cr = getContext().getContentResolver();
        while (!delQueue.isEmpty()) {
            String id = delQueue.peek();
            try {
                int n = cr.delete(uriFor(id), null, null);
                if (n > 0) delDone.add(id);
                delQueue.poll();
            } catch (SecurityException e) {
                if (Build.VERSION.SDK_INT >= 29 && e instanceof RecoverableSecurityException) {
                    IntentSender s = ((RecoverableSecurityException) e).getUserAction().getActionIntent().getIntentSender();
                    launchSender(call, s, "legacyDeleteResult");
                    return;
                }
                delQueue.poll();
            }
        }
        JSArray done = new JSArray();
        for (String id : delDone) {
            done.put(id);
            paths.remove(id);
        }
        JSObject r = new JSObject();
        r.put("deleted", done);
        call.resolve(r);
    }

    @ActivityCallback
    private void legacyDeleteResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != android.app.Activity.RESULT_OK) delQueue.poll();
        processLegacy(call);
    }

    // ------------------------------------------------------------------ خروجی فایل
    @PluginMethod
    public void exportText(PluginCall call) {
        new Thread(() -> {
            try {
                String name = call.getString("fileName", "nava.txt");
                byte[] bytes = call.getString("text", "").getBytes("UTF-8");
                String shown;
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.Downloads.DISPLAY_NAME, name);
                    v.put(MediaStore.Downloads.MIME_TYPE, "application/octet-stream");
                    v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Nava");
                    ContentResolver cr = getContext().getContentResolver();
                    Uri u = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (u == null) throw new Exception("cannot create file");
                    try (OutputStream os = cr.openOutputStream(u)) {
                        os.write(bytes);
                    }
                    shown = "Download/Nava/" + name;
                } else {
                    File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "Nava");
                    //noinspection ResultOfMethodCallIgnored
                    dir.mkdirs();
                    File f = new File(dir, name);
                    try (FileOutputStream os = new FileOutputStream(f)) {
                        os.write(bytes);
                    }
                    shown = "Download/Nava/" + name;
                }
                JSObject r = new JSObject();
                r.put("path", shown);
                call.resolve(r);
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        }, "nava-export").start();
    }

    // ------------------------------------------------------------------ باتری
    @PluginMethod
    public void batteryStatus(PluginCall call) {
        PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        JSObject r = new JSObject();
        r.put("ignoring", pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName()));
        call.resolve(r);
    }

    @PluginMethod
    public void openBatterySettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
        } catch (Exception e) {
            try {
                Intent i = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(i);
            } catch (Exception ignored) {
            }
        }
        call.resolve();
    }
}
