package app.nava.player;

import android.content.Context;
import android.media.AudioFormat;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.net.Uri;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;

/** Decodes a short window of a library file independently of the active player. */
final class CoverSpectrum {
    static final int FRAMES = 80;
    static final int BANDS = 24;
    private static final int N = 256;

    private CoverSpectrum() {}
    interface Cancel { boolean getAsBoolean(); }

    static float[][] analyze(Context context, Uri uri, long startMs, Cancel cancelled) {
        MediaExtractor extractor = new MediaExtractor();
        MediaCodec codec = null;
        try {
            extractor.setDataSource(context, uri, null);
            MediaFormat format = null;
            String mime = null;
            for (int i = 0; i < extractor.getTrackCount(); i++) {
                MediaFormat candidate = extractor.getTrackFormat(i);
                String type = candidate.getString(MediaFormat.KEY_MIME);
                if (type != null && type.startsWith("audio/")) {
                    format = candidate; mime = type; extractor.selectTrack(i); break;
                }
            }
            if (format == null || mime == null) return null;
            long startUs = Math.max(0, startMs) * 1000;
            long endUs = startUs + FRAMES * 100000L;
            extractor.seekTo(startUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC);
            codec = MediaCodec.createDecoderByType(mime);
            codec.configure(format, null, null, 0);
            codec.start();
            float[][] samples = new float[FRAMES][N];
            int[] counts = new int[FRAMES];
            MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
            int rate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE);
            int channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
            int encoding = AudioFormat.ENCODING_PCM_16BIT;
            boolean inputEnded = false;
            boolean outputEnded = false;
            int idle = 0;
            long sampleIndex = 0;
            while (!outputEnded && !cancelled.getAsBoolean() && idle < 500) {
                boolean progress = false;
                if (!inputEnded) {
                    int inIndex = codec.dequeueInputBuffer(10000);
                    if (inIndex >= 0) {
                        ByteBuffer in = codec.getInputBuffer(inIndex);
                        if (in == null) break;
                        in.clear();
                        int size = extractor.readSampleData(in, 0);
                        long time = extractor.getSampleTime();
                        if (size < 0 || time < 0 || time >= endUs + 1000000) {
                            codec.queueInputBuffer(inIndex, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                            inputEnded = true;
                        } else {
                            codec.queueInputBuffer(inIndex, 0, size, time, 0);
                            extractor.advance();
                        }
                        progress = true;
                    }
                }
                int outIndex = codec.dequeueOutputBuffer(info, 10000);
                if (outIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    MediaFormat out = codec.getOutputFormat();
                    if (out.containsKey(MediaFormat.KEY_SAMPLE_RATE)) rate = out.getInteger(MediaFormat.KEY_SAMPLE_RATE);
                    if (out.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) channels = out.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
                    if (out.containsKey(MediaFormat.KEY_PCM_ENCODING)) encoding = out.getInteger(MediaFormat.KEY_PCM_ENCODING);
                    progress = true;
                } else if (outIndex >= 0) {
                    ByteBuffer out = codec.getOutputBuffer(outIndex);
                    if (out != null && info.size > 0 && rate > 0 && channels > 0) {
                        out.order(ByteOrder.nativeOrder());
                        int bytes = encoding == AudioFormat.ENCODING_PCM_FLOAT ? 4 : encoding == AudioFormat.ENCODING_PCM_16BIT ? 2 : 0;
                        if (bytes > 0) {
                            int frameBytes = bytes * channels;
                            int frames = info.size / frameBytes;
                            long bufferStart = info.presentationTimeUs;
                            long bufferEnd = bufferStart + frames * 1000000L / rate;
                            if (startUs + sampleIndex * 1000000L / 12000 < bufferStart) {
                                sampleIndex = Math.max(0, (bufferStart - startUs) * 12000 / 1000000L);
                            }
                            while (startUs + sampleIndex * 1000000L / 12000 < bufferEnd) {
                                long time = startUs + sampleIndex * 1000000L / 12000;
                                int n = (int) Math.max(0, (time - bufferStart) * rate / 1000000L);
                                sampleIndex++;
                                if (time >= endUs) { outputEnded = true; break; }
                                if (time < startUs) continue;
                                int bucket = (int) ((time - startUs) / 100000);
                                if (bucket < 0 || bucket >= FRAMES || counts[bucket] >= N) continue;
                                int offset = info.offset + n * frameBytes;
                                float v = 0;
                                int used = Math.min(channels, 2);
                                for (int ch = 0; ch < used; ch++) {
                                    int at = offset + ch * bytes;
                                    v += bytes == 4 ? out.getFloat(at) : out.getShort(at) / 32768f;
                                }
                                samples[bucket][counts[bucket]++] = v / used;
                            }
                        }
                    }
                    if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) outputEnded = true;
                    codec.releaseOutputBuffer(outIndex, false);
                    progress = true;
                }
                idle = progress ? 0 : idle + 1;
            }
            if (cancelled.getAsBoolean() || idle >= 500) return null;
            return spectrum(samples, counts);
        } catch (Exception ignored) {
            return null;
        } finally {
            if (codec != null) {
                try { codec.stop(); } catch (Exception ignored) {}
                try { codec.release(); } catch (Exception ignored) {}
            }
            try { extractor.release(); } catch (Exception ignored) {}
        }
    }

    private static float[][] spectrum(float[][] samples, int[] counts) {
        double[][] cos = new double[BANDS][N], sin = new double[BANDS][N];
        for (int b = 0; b < BANDS; b++) {
            double frequency = 55 * Math.pow(110, b / (double) (BANDS - 1));
            for (int n = 0; n < N; n++) {
                double window = .5 - .5 * Math.cos(2 * Math.PI * n / (N - 1));
                double phase = 2 * Math.PI * frequency * n / 12000;
                cos[b][n] = window * Math.cos(phase);
                sin[b][n] = window * Math.sin(phase);
            }
        }
        float[][] result = new float[FRAMES][BANDS];
        for (int f = 0; f < FRAMES; f++) {
            if (counts[f] < 32) continue;
            for (int b = 0; b < BANDS; b++) {
                double re = 0, im = 0;
                for (int n = 0; n < counts[f]; n++) {
                    re += samples[f][n] * cos[b][n];
                    im += samples[f][n] * sin[b][n];
                }
                double magnitude = Math.sqrt(re * re + im * im) / counts[f];
                result[f][b] = (float) Math.min(1, Math.log1p(65 * magnitude) / 3.2);
            }
        }
        return result;
    }
}
