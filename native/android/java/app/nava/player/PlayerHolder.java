package app.nava.player;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;

import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;

import com.getcapacitor.JSObject;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * نگه‌دارنده‌ی یگانه‌ی ExoPlayer. هم سرویس پخش (MusicService)، هم پلاگین و هم ویجت از همین نمونه استفاده می‌کنند.
 * همه‌ی دسترسی‌ها باید روی Main thread باشند.
 */
public final class PlayerHolder {

    public interface Sink {
        void emit(String event, JSObject data);
    }

    private static ExoPlayer player;
    private static Context app;
    private static Sink sink;
    private static final Handler main = new Handler(Looper.getMainLooper());

    private static long sleepAt = 0;
    private static boolean sleepEnd = false;
    private static Runnable sleepRunnable;
    private static Runnable fadeRunnable;
    public static int preferredDeviceId = -1;

    // شمارش پخش
    private static String logId = "";
    private static long accum = 0;
    private static boolean logged = false;

    private PlayerHolder() {}

    public static void setSink(Sink s) {
        sink = s;
    }

    public static ExoPlayer peek() {
        return player;
    }

    public static synchronized ExoPlayer get(Context ctx) {
        if (player == null) {
            app = ctx.getApplicationContext();
            SharedPreferences sp = app.getSharedPreferences("nava", 0);
            AudioAttributes aa = new AudioAttributes.Builder()
                    .setUsage(C.USAGE_MEDIA)
                    .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                    .build();
            player = new ExoPlayer.Builder(app, new CoverAudioRenderer(app))
                    .setAudioAttributes(aa, true)
                    .setHandleAudioBecomingNoisy(sp.getBoolean("noisy", true))
                    .setWakeMode(C.WAKE_MODE_LOCAL)
                    .setLooper(Looper.getMainLooper())
                    .build();
            player.addListener(listener);
        }
        return player;
    }

    public static void ensureService(Context ctx) {
        try {
            ctx.getApplicationContext().startService(new Intent(ctx.getApplicationContext(), MusicService.class));
        } catch (Exception ignored) {
            // پس‌زمینه‌ی محدودشده؛ هنگام پخش، Media3 خودش سرویس را بالا می‌آورد
        }
    }

    public static synchronized void release() {
        cancelSleep();
        main.removeCallbacks(ticker);
        if (player != null) {
            try {
                player.release();
            } catch (Exception ignored) {
            }
            player = null;
        }
        if (app != null) {
            app.getSharedPreferences("nava", 0).edit().putBoolean("w_playing", false).apply();
            PlayerWidget.refresh(app);
        }
    }

    public static void setNoisy(Context ctx, boolean enabled) {
        ctx.getApplicationContext().getSharedPreferences("nava", 0).edit().putBoolean("noisy", enabled).apply();
        if (player != null) player.setHandleAudioBecomingNoisy(enabled);
    }

    // ------------------------------------------------------------ state
    public static JSObject state() {
        JSObject o = new JSObject();
        ExoPlayer p = player;
        if (p == null) {
            o.put("playing", false);
            o.put("buffering", false);
            o.put("index", -1);
            o.put("mediaId", "");
            o.put("position", 0);
            o.put("duration", 0);
            o.put("speed", 1.0);
            o.put("repeat", 0);
            o.put("count", 0);
            o.put("sleepAt", 0);
            o.put("sleepEnd", false);
            return o;
        }
        MediaItem mi = p.getCurrentMediaItem();
        long dur = p.getDuration();
        o.put("playing", p.isPlaying());
        o.put("buffering", p.getPlaybackState() == Player.STATE_BUFFERING);
        o.put("index", p.getCurrentMediaItemIndex());
        o.put("mediaId", mi != null ? mi.mediaId : "");
        o.put("position", p.getCurrentPosition());
        o.put("duration", dur == C.TIME_UNSET ? 0 : dur);
        o.put("speed", (double) p.getPlaybackParameters().speed);
        o.put("repeat", p.getRepeatMode());
        o.put("count", p.getMediaItemCount());
        o.put("sleepAt", sleepAt);
        o.put("sleepEnd", sleepEnd);
        return o;
    }

    private static void emitState() {
        if (sink != null && player != null) sink.emit("state", state());
    }

    // ------------------------------------------------------------ sleep timer
    public static long setSleep(int minutes, boolean endOfTrack) {
        cancelSleep();
        if (player == null) return 0;
        if (endOfTrack) {
            sleepEnd = true;
            player.setPauseAtEndOfMediaItems(true);
        } else if (minutes > 0) {
            long total = minutes * 60000L;
            sleepAt = System.currentTimeMillis() + total;
            sleepRunnable = () -> fadeStep(0);
            main.postDelayed(sleepRunnable, Math.max(0, total - 8000));
        }
        emitState();
        return sleepAt;
    }

    private static void fadeStep(int n) {
        if (player == null) return;
        if (n >= 40) {
            player.pause();
            player.setVolume(1f);
            sleepAt = 0;
            emitState();
            return;
        }
        player.setVolume(1f - n / 40f);
        fadeRunnable = () -> fadeStep(n + 1);
        main.postDelayed(fadeRunnable, 200);
    }

    private static void cancelSleep() {
        if (sleepRunnable != null) main.removeCallbacks(sleepRunnable);
        if (fadeRunnable != null) main.removeCallbacks(fadeRunnable);
        sleepRunnable = null;
        fadeRunnable = null;
        sleepAt = 0;
        sleepEnd = false;
        if (player != null) {
            player.setVolume(1f);
            player.setPauseAtEndOfMediaItems(false);
        }
    }

    // ------------------------------------------------------------ play log (آمار پخش)
    private static final Runnable ticker = new Runnable() {
        @Override
        public void run() {
            if (player != null && player.isPlaying()) {
                accum += 2000;
                checkLog();
                main.postDelayed(this, 2000);
            }
        }
    };

    private static void checkLog() {
        if (logged || logId.isEmpty() || player == null) return;
        long dur = player.getDuration();
        long need = (dur == C.TIME_UNSET || dur <= 0) ? 30000 : Math.min(30000, dur / 2);
        if (accum >= need) {
            logged = true;
            appendLog(logId);
        }
    }

    private static synchronized void appendLog(String id) {
        if (app == null) return;
        try {
            SharedPreferences sp = app.getSharedPreferences("nava", 0);
            JSONArray a = new JSONArray(sp.getString("playlog", "[]"));
            JSONObject o = new JSONObject();
            o.put("id", id);
            o.put("ts", System.currentTimeMillis());
            a.put(o);
            sp.edit().putString("playlog", a.toString()).apply();
        } catch (Exception ignored) {
        }
    }

    public static synchronized JSONArray drainLog(Context ctx) {
        try {
            SharedPreferences sp = ctx.getApplicationContext().getSharedPreferences("nava", 0);
            JSONArray a = new JSONArray(sp.getString("playlog", "[]"));
            sp.edit().putString("playlog", "[]").apply();
            return a;
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    // ------------------------------------------------------------ widget
    private static void updateWidget() {
        if (app == null || player == null) return;
        MediaItem mi = player.getCurrentMediaItem();
        String title = "";
        String artist = "";
        String art = "";
        if (mi != null) {
            if (mi.mediaMetadata.title != null) title = mi.mediaMetadata.title.toString();
            if (mi.mediaMetadata.artist != null) artist = mi.mediaMetadata.artist.toString();
            Uri au = mi.mediaMetadata.artworkUri;
            if (au != null && au.getPath() != null) art = au.getPath();
        }
        app.getSharedPreferences("nava", 0).edit()
                .putString("w_title", title)
                .putString("w_artist", artist)
                .putString("w_art", art)
                .putBoolean("w_playing", player.isPlaying())
                .apply();
        PlayerWidget.refresh(app);
    }

    // ------------------------------------------------------------ listener
    private static final Player.Listener listener = new Player.Listener() {
        @Override
        public void onIsPlayingChanged(boolean isPlaying) {
            main.removeCallbacks(ticker);
            if (isPlaying) main.postDelayed(ticker, 2000);
            emitState();
            updateWidget();
        }

        @Override
        public void onMediaItemTransition(MediaItem item, int reason) {
            logId = item != null ? item.mediaId : "";
            accum = 0;
            logged = false;
            emitState();
            updateWidget();
        }

        @Override
        public void onPlaybackStateChanged(int state) {
            emitState();
        }

        @Override
        public void onPlayWhenReadyChanged(boolean playWhenReady, int reason) {
            if (reason == Player.PLAY_WHEN_READY_CHANGE_REASON_END_OF_MEDIA_ITEM && sleepEnd) {
                sleepEnd = false;
                sleepAt = 0;
                if (player != null) player.setPauseAtEndOfMediaItems(false);
            }
            emitState();
        }

        @Override
        public void onPlaybackParametersChanged(androidx.media3.common.PlaybackParameters p) {
            emitState();
        }

        @Override
        public void onRepeatModeChanged(int repeatMode) {
            emitState();
        }

        @Override
        public void onPositionDiscontinuity(Player.PositionInfo oldPos, Player.PositionInfo newPos, int reason) {
            emitState();
        }

        @Override
        public void onMediaMetadataChanged(androidx.media3.common.MediaMetadata md) {
            updateWidget();
        }

        @Override
        public void onPlayerError(PlaybackException error) {
            // فایل خراب یا حذف‌شده: برو آهنگ بعدی
            if (player == null) return;
            if (player.hasNextMediaItem()) {
                player.seekToNextMediaItem();
                player.prepare();
                player.play();
            }
            if (sink != null) {
                JSObject o = new JSObject();
                o.put("message", String.valueOf(error.getMessage()));
                sink.emit("error", o);
            }
        }
    };
}
