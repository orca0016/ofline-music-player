package app.nava.player;

import android.content.Context;
import android.os.SystemClock;
import androidx.media3.common.C;
import androidx.media3.common.audio.BaseAudioProcessor;
import androidx.media3.common.audio.AudioProcessor;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.audio.AudioSink;
import androidx.media3.exoplayer.audio.DefaultAudioSink;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;

/** Measures a small sample of decoded PCM while passing it through unchanged. */
public final class CoverAudioRenderer extends DefaultRenderersFactory {
    public static volatile boolean active;
    public static volatile float level;
    private static volatile long measuredAt;

    public CoverAudioRenderer(Context context) { super(context); }

    public static float currentLevel() {
        return active && SystemClock.elapsedRealtime() - measuredAt < 400 ? level : 0f;
    }

    @Override
    protected AudioSink buildAudioSink(Context context, boolean floatOutput, boolean playbackParams) {
        return new DefaultAudioSink.Builder(context)
            .setEnableFloatOutput(false)
            .setEnableAudioTrackPlaybackParams(playbackParams)
            .setAudioProcessors(new AudioProcessor[] { new Meter() })
            .build();
    }

    private static final class Meter extends BaseAudioProcessor {
        private long lastMeasure;
        @Override
        protected AudioFormat onConfigure(AudioFormat format) {
            return format.encoding == C.ENCODING_PCM_16BIT || format.encoding == C.ENCODING_PCM_FLOAT
                ? format : AudioFormat.NOT_SET;
        }

        @Override
        public void queueInput(ByteBuffer input) {
            int length = input.remaining();
            long now = SystemClock.elapsedRealtime();
            if (active && now - lastMeasure >= 70 && length >= 2) {
                ByteBuffer samples = input.duplicate().order(ByteOrder.nativeOrder());
                boolean floating = inputAudioFormat.encoding == C.ENCODING_PCM_FLOAT;
                int stride = floating ? 64 : 32;
                double sum = 0;
                int count = 0;
                for (int i = samples.position(); i + (floating ? 4 : 2) <= samples.limit(); i += stride) {
                    float v = floating ? samples.getFloat(i) : samples.getShort(i) / 32768f;
                    if (Float.isFinite(v)) { sum += v * v; count++; }
                }
                float rms = count == 0 ? 0f : (float) Math.sqrt(sum / count);
                float normalized = Math.min(1f, (float) Math.sqrt(rms) * 1.65f);
                level = level * .35f + normalized * .65f;
                measuredAt = now;
                lastMeasure = now;
            }
            ByteBuffer output = replaceOutputBuffer(length);
            output.put(input);
            output.flip();
        }

        @Override
        protected void onFlush() {
            level = 0f;
            lastMeasure = 0;
        }
    }
}
