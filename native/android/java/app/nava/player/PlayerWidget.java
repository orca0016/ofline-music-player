package app.nava.player;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Shader;
import android.widget.RemoteViews;

import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;

import java.io.File;

/** ویجت صفحه‌ی اصلی: کاور، نام آهنگ و دکمه‌های قبلی/پخش/بعدی */
public class PlayerWidget extends AppWidgetProvider {

    static final String A_TOGGLE = "app.nava.player.W_TOGGLE";
    static final String A_NEXT = "app.nava.player.W_NEXT";
    static final String A_PREV = "app.nava.player.W_PREV";

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        RemoteViews v = build(ctx);
        for (int id : ids) mgr.updateAppWidget(id, v);
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        String a = intent.getAction();
        if (A_TOGGLE.equals(a) || A_NEXT.equals(a) || A_PREV.equals(a)) {
            handle(ctx, a);
            return;
        }
        super.onReceive(ctx, intent);
    }

    private static void handle(Context ctx, String action) {
        ExoPlayer p = PlayerHolder.peek();
        if (p == null || p.getMediaItemCount() == 0) {
            openApp(ctx);
            return;
        }
        PlayerHolder.ensureService(ctx);
        if (A_TOGGLE.equals(action)) {
            if (p.isPlaying()) {
                p.pause();
            } else {
                if (p.getPlaybackState() == Player.STATE_IDLE) p.prepare();
                p.play();
            }
        } else if (A_NEXT.equals(action)) {
            p.seekToNext();
        } else {
            p.seekToPrevious();
        }
    }

    private static void openApp(Context ctx) {
        Intent i = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (i != null) {
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                ctx.startActivity(i);
            } catch (Exception ignored) {
            }
        }
    }

    public static void refresh(Context ctx) {
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
            int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, PlayerWidget.class));
            if (ids == null || ids.length == 0) return;
            RemoteViews v = build(ctx);
            for (int id : ids) mgr.updateAppWidget(id, v);
        } catch (Exception ignored) {
        }
    }

    private static PendingIntent action(Context ctx, String a, int code) {
        Intent i = new Intent(ctx, PlayerWidget.class).setAction(a);
        return PendingIntent.getBroadcast(ctx, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static RemoteViews build(Context ctx) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_player);
        SharedPreferences sp = ctx.getSharedPreferences("nava", 0);
        String title = sp.getString("w_title", "");
        String artist = sp.getString("w_artist", "");
        String art = sp.getString("w_art", "");
        boolean playing = sp.getBoolean("w_playing", false);

        v.setTextViewText(R.id.w_title, title.isEmpty() ? "نوا" : title);
        v.setTextViewText(R.id.w_artist, artist.isEmpty() ? (title.isEmpty() ? "برای شروع، برنامه را باز کنید" : "") : artist);

        Bitmap b = art.isEmpty() ? null : loadRounded(art, 256);
        if (b != null) v.setImageViewBitmap(R.id.w_cover, b);
        else v.setImageViewResource(R.id.w_cover, R.drawable.widget_cover_placeholder);

        v.setImageViewResource(R.id.w_play, playing ? R.drawable.ic_w_pause : R.drawable.ic_w_play);
        v.setOnClickPendingIntent(R.id.w_play, action(ctx, A_TOGGLE, 1));
        v.setOnClickPendingIntent(R.id.w_next, action(ctx, A_NEXT, 2));
        v.setOnClickPendingIntent(R.id.w_prev, action(ctx, A_PREV, 3));

        Intent open = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (open != null) {
            PendingIntent pi = PendingIntent.getActivity(ctx, 4, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            v.setOnClickPendingIntent(R.id.w_root, pi);
        }
        return v;
    }

    private static Bitmap loadRounded(String path, int max) {
        try {
            File f = new File(path);
            if (!f.exists()) return null;
            BitmapFactory.Options o = new BitmapFactory.Options();
            o.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(path, o);
            int s = 1;
            while (o.outWidth / (s * 2) >= max && o.outHeight / (s * 2) >= max) s *= 2;
            o = new BitmapFactory.Options();
            o.inSampleSize = s;
            Bitmap src = BitmapFactory.decodeFile(path, o);
            if (src == null) return null;
            int size = Math.min(src.getWidth(), src.getHeight());
            Bitmap sq = Bitmap.createBitmap(src, (src.getWidth() - size) / 2, (src.getHeight() - size) / 2, size, size);
            Bitmap out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
            Canvas c = new Canvas(out);
            Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
            p.setShader(new BitmapShader(sq, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP));
            float r = size * 0.2f;
            c.drawRoundRect(new RectF(0, 0, size, size), r, r, p);
            return out;
        } catch (Throwable t) {
            return null;
        }
    }
}
