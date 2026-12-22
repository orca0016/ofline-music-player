package app.nava.player;

import android.app.PendingIntent;
import android.content.Intent;

import androidx.annotation.Nullable;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.session.DefaultMediaNotificationProvider;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;

/**
 * سرویس پیش‌زمینه‌ی رسمی پخش (Media3). اعلان، قفل‌صفحه، بلوتوث و دکمه‌های هدفون از طریق MediaSession کار می‌کنند.
 */
public class MusicService extends MediaSessionService {

    private MediaSession session;

    @Override
    public void onCreate() {
        super.onCreate();
        ExoPlayer player = PlayerHolder.get(this);

        Intent open = new Intent(this, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

        session = new MediaSession.Builder(this, player).setSessionActivity(pi).build();

        DefaultMediaNotificationProvider provider = new DefaultMediaNotificationProvider.Builder(this).build();
        provider.setSmallIcon(R.drawable.ic_stat_music);
        setMediaNotificationProvider(provider);
        // The app starts this service directly. Register the session so Media3
        // observes the player and publishes system media controls immediately.
        addSession(session);
    }

    @Nullable
    @Override
    public MediaSession onGetSession(MediaSession.ControllerInfo controllerInfo) {
        return session;
    }

    @Override
    public void onTaskRemoved(@Nullable Intent rootIntent) {
        // اگر برنامه از لیست اخیر پاک شد: اگر در حال پخش است ادامه بده، وگرنه سرویس را ببند
        Player p = session != null ? session.getPlayer() : null;
        if (p == null || !p.getPlayWhenReady() || p.getMediaItemCount() == 0) {
            stopSelf();
        }
    }

    @Override
    public void onDestroy() {
        if (session != null) {
            if (isSessionAdded(session)) removeSession(session);
            session.release();
            session = null;
        }
        PlayerHolder.release();
        super.onDestroy();
    }
}
