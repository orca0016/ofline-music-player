package app.nava.player;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.media.AudioFormat;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaRecorder;
import android.net.Uri;
import android.os.Build;
import android.util.Base64;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.DataOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

@CapacitorPlugin(name = "MusicFinder", permissions = {
        @Permission(alias = "microphone", strings = {Manifest.permission.RECORD_AUDIO})
})
public class MusicFinderPlugin extends Plugin {
    private static final int SECONDS = 12;
    private static final int MAX_BYTES = 4_000_000;
    private boolean recording = false;

    @PluginMethod
    public void record(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "recordPermission");
            return;
        }
        beginRecording(call);
    }

    @PermissionCallback
    private void recordPermission(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            call.reject("Microphone permission denied");
            return;
        }
        beginRecording(call);
    }

    private synchronized void beginRecording(PluginCall call) {
        if (recording) { call.reject("Recording already active"); return; }
        recording = true;
        new Thread(() -> {
            File temp = null;
            MediaRecorder recorder = null;
            try {
                temp = File.createTempFile("finder-", ".m4a", getContext().getCacheDir());
                recorder = Build.VERSION.SDK_INT >= 31 ? new MediaRecorder(getContext()) : new MediaRecorder();
                recorder.setAudioSource(MediaRecorder.AudioSource.MIC);
                recorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
                recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
                recorder.setAudioSamplingRate(44100);
                recorder.setAudioEncodingBitRate(128000);
                recorder.setOutputFile(temp.getAbsolutePath());
                recorder.prepare();
                recorder.start();
                Thread.sleep(SECONDS * 1000L);
                recorder.stop();
                resolveSample(call, readFile(temp), "sample.m4a", "audio/mp4");
            } catch (Exception e) {
                call.reject("Recording failed: " + e.getMessage());
            } finally {
                if (recorder != null) recorder.release();
                if (temp != null) temp.delete();
                synchronized (this) { recording = false; }
            }
        }, "finder-record").start();
    }

    @PluginMethod
    public void pickSample(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"audio/*", "video/*"});
        startActivityForResult(call, intent, "samplePicked");
    }

    @ActivityCallback
    private void samplePicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("Selection cancelled");
            return;
        }
        Uri uri = result.getData().getData();
        int offset = Math.max(0, Math.min(86400, call.getInt("offset", 0)));
        new Thread(() -> {
            try {
                resolveSample(call, decode(uri, offset), "sample.wav", "audio/wav");
            } catch (Exception e) {
                call.reject("Audio extraction failed: " + e.getMessage());
            }
        }, "finder-decode").start();
    }

    private byte[] readFile(File file) throws Exception {
        try (InputStream in = new FileInputStream(file); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) != -1) {
                out.write(buf, 0, n);
                if (out.size() > MAX_BYTES) throw new Exception("Sample too large");
            }
            return out.toByteArray();
        }
    }

    private void resolveSample(PluginCall call, byte[] bytes, String name, String mime) {
        JSObject result = new JSObject();
        result.put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP));
        result.put("name", name);
        result.put("mime", mime);
        call.resolve(result);
    }

    private byte[] decode(Uri uri, int offset) throws Exception {
        MediaExtractor extractor = new MediaExtractor();
        MediaCodec codec = null;
        try {
            extractor.setDataSource(getContext(), uri, null);
            MediaFormat format = null;
            String mime = null;
            for (int i = 0; i < extractor.getTrackCount(); i++) {
                MediaFormat f = extractor.getTrackFormat(i);
                String m = f.getString(MediaFormat.KEY_MIME);
                if (m != null && m.startsWith("audio/")) {
                    format = f; mime = m; extractor.selectTrack(i); break;
                }
            }
            if (format == null) throw new Exception("No audio track");
            if (offset > 0) extractor.seekTo(offset * 1_000_000L, MediaExtractor.SEEK_TO_CLOSEST_SYNC);
            codec = MediaCodec.createDecoderByType(mime);
            codec.configure(format, null, null, 0);
            codec.start();
            MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
            ByteArrayOutputStream pcm = new ByteArrayOutputStream();
            int rate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE);
            int channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
            int encoding = AudioFormat.ENCODING_PCM_16BIT;
            boolean inputDone = false, outputDone = false;
            long first = -1, deadline = android.os.SystemClock.elapsedRealtime() + 45000;
            while (!outputDone && android.os.SystemClock.elapsedRealtime() < deadline) {
                if (!inputDone) {
                    int inIndex = codec.dequeueInputBuffer(10000);
                    if (inIndex >= 0) {
                        ByteBuffer input = codec.getInputBuffer(inIndex);
                        int size = extractor.readSampleData(input, 0);
                        if (size < 0) {
                            codec.queueInputBuffer(inIndex, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                            inputDone = true;
                        } else {
                            codec.queueInputBuffer(inIndex, 0, size, extractor.getSampleTime(), 0);
                            extractor.advance();
                        }
                    }
                }
                int outIndex = codec.dequeueOutputBuffer(info, 10000);
                if (outIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    MediaFormat out = codec.getOutputFormat();
                    rate = out.getInteger(MediaFormat.KEY_SAMPLE_RATE);
                    channels = out.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
                    if (Build.VERSION.SDK_INT >= 24 && out.containsKey(MediaFormat.KEY_PCM_ENCODING))
                        encoding = out.getInteger(MediaFormat.KEY_PCM_ENCODING);
                } else if (outIndex >= 0) {
                    if (info.size > 0) {
                        if (first < 0) first = info.presentationTimeUs;
                        if (info.presentationTimeUs - first >= SECONDS * 1_000_000L) outputDone = true;
                        else {
                            ByteBuffer buf = codec.getOutputBuffer(outIndex);
                            if (buf != null) {
                                buf.position(info.offset); buf.limit(info.offset + info.size);
                                buf.order(ByteOrder.LITTLE_ENDIAN);
                                if (encoding == AudioFormat.ENCODING_PCM_FLOAT) {
                                    while (buf.remaining() >= 4) {
                                        int v = Math.max(-32768, Math.min(32767, (int)(buf.getFloat() * 32768)));
                                        pcm.write(v & 255); pcm.write((v >> 8) & 255);
                                    }
                                } else if (encoding == AudioFormat.ENCODING_PCM_16BIT) {
                                    byte[] chunk = new byte[buf.remaining()]; buf.get(chunk); pcm.write(chunk);
                                } else throw new Exception("Unsupported PCM encoding");
                                if (pcm.size() > MAX_BYTES - 44) throw new Exception("Audio sample too large");
                            }
                        }
                    }
                    if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) outputDone = true;
                    codec.releaseOutputBuffer(outIndex, false);
                }
            }
            if (!outputDone || pcm.size() == 0) throw new Exception("Could not decode audio");
            byte[] data = pcm.toByteArray();
            ByteBuffer wav = ByteBuffer.allocate(44 + data.length).order(ByteOrder.LITTLE_ENDIAN);
            wav.put("RIFF".getBytes(StandardCharsets.US_ASCII)).putInt(36 + data.length);
            wav.put("WAVEfmt ".getBytes(StandardCharsets.US_ASCII)).putInt(16).putShort((short)1);
            wav.putShort((short)channels).putInt(rate).putInt(rate * channels * 2);
            wav.putShort((short)(channels * 2)).putShort((short)16);
            wav.put("data".getBytes(StandardCharsets.US_ASCII)).putInt(data.length).put(data);
            return wav.array();
        } finally {
            if (codec != null) { try { codec.stop(); } catch (Exception ignored) {} codec.release(); }
            extractor.release();
        }
    }

    @PluginMethod
    public void lookupLinks(PluginCall call) {
        String query = call.getString("query", "");
        String youtubeKey = call.getString("youtubeKey", "");
        String soundcloudToken = call.getString("soundcloudToken", "");
        new Thread(() -> {
            JSObject result = new JSObject();
            String term;
            try { term = java.net.URLEncoder.encode(query, "UTF-8"); }
            catch (Exception e) { call.reject("Invalid query"); return; }
            if (!youtubeKey.isEmpty()) {
                try {
                    String key = java.net.URLEncoder.encode(youtubeKey, "UTF-8");
                    result.put("youtube", getJson("https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=10&q=" + term + "&key=" + key, ""));
                } catch (Exception ignored) {}
            }
            if (!soundcloudToken.isEmpty()) {
                try {
                    result.put("soundcloud", getJson("https://api.soundcloud.com/tracks?q=" + term + "&limit=15", "OAuth " + soundcloudToken));
                } catch (Exception ignored) {}
            }
            call.resolve(result);
        }, "finder-links").start();
    }

    private org.json.JSONArray getJson(String address, String authorization) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(address).openConnection();
        conn.setConnectTimeout(12000); conn.setReadTimeout(15000);
        conn.setInstanceFollowRedirects(false);
        if (!authorization.isEmpty()) conn.setRequestProperty("Authorization", authorization);
        conn.setRequestProperty("Accept", "application/json");
        try {
            if (conn.getResponseCode() != 200) throw new Exception("Lookup unavailable");
            try (InputStream in = conn.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buf = new byte[8192]; int n;
                while ((n = in.read(buf)) != -1) {
                    out.write(buf, 0, n);
                    if (out.size() > 2_000_000) throw new Exception("Response too large");
                }
                Object parsed = new org.json.JSONTokener(out.toString("UTF-8")).nextValue();
                if (parsed instanceof org.json.JSONArray) return (org.json.JSONArray) parsed;
                if (parsed instanceof JSONObject) return new org.json.JSONArray().put(parsed);
                throw new Exception("Invalid response");
            }
        } finally { conn.disconnect(); }
    }

    @PluginMethod
    public void openLink(PluginCall call) {
        String link = call.getString("url", "");
        Uri uri = Uri.parse(link);
        if (!"https".equals(uri.getScheme()) || uri.getHost() == null) {
            call.reject("Invalid link");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                getActivity().startActivity(new Intent(Intent.ACTION_VIEW, uri));
                call.resolve();
            } catch (Exception e) { call.reject("No app can open this link"); }
        });
    }

    @PluginMethod
    public void identify(PluginCall call) {
        String provider = call.getString("provider", "audd");
        String token = call.getString("token", "");
        String secret = call.getString("secret", "");
        String host = call.getString("host", "");
        String encoded = call.getString("base64", "");
        String name = call.getString("name", "sample.wav");
        String mime = call.getString("mime", "audio/wav");
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                if (token.isEmpty()) throw new Exception("API key required");
                if (encoded.length() > 5_500_000) throw new Exception("Sample too large");
                byte[] sample = Base64.decode(encoded, Base64.DEFAULT);
                if (sample.length == 0 || sample.length > MAX_BYTES) throw new Exception("Invalid sample");
                boolean acr = "acrcloud".equals(provider);
                if (acr && (!host.matches("identify-[a-z0-9-]+\\.acrcloud\\.com") || secret.isEmpty()))
                    throw new Exception("Invalid ACRCloud configuration");
                if (!acr && !"audd".equals(provider)) throw new Exception("Unknown provider");
                String endpoint = acr ? "https://" + host + "/v1/identify" : "https://api.audd.io/";
                String boundary = "Nava" + java.util.UUID.randomUUID().toString();
                conn = (HttpURLConnection) new URL(endpoint).openConnection();
                conn.setRequestMethod("POST");
                conn.setConnectTimeout(15000); conn.setReadTimeout(35000);
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + boundary);
                try (DataOutputStream out = new DataOutputStream(conn.getOutputStream())) {
                    if (acr) {
                        String ts = String.valueOf(System.currentTimeMillis() / 1000);
                        String signText = "POST\n/v1/identify\n" + token + "\naudio\n1\n" + ts;
                        Mac mac = Mac.getInstance("HmacSHA1");
                        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA1"));
                        String signature = Base64.encodeToString(mac.doFinal(signText.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
                        field(out, boundary, "access_key", token);
                        field(out, boundary, "timestamp", ts);
                        field(out, boundary, "signature", signature);
                        field(out, boundary, "data_type", "audio");
                        field(out, boundary, "signature_version", "1");
                        field(out, boundary, "sample_bytes", String.valueOf(sample.length));
                    } else {
                        field(out, boundary, "api_token", token);
                        field(out, boundary, "return", "spotify,apple_music");
                    }
                    String safeName = name.replaceAll("[^a-zA-Z0-9._-]", "_");
                    String safeMime = mime.matches("audio/[a-zA-Z0-9.+-]+") ? mime : "application/octet-stream";
                    String part = acr ? "sample" : "file";
                    out.write(("--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + part +
                            "\"; filename=\"" + safeName + "\"\r\nContent-Type: " + safeMime + "\r\n\r\n").getBytes(StandardCharsets.UTF_8));
                    out.write(sample);
                    out.write(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
                }
                int status = conn.getResponseCode();
                InputStream stream = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
                if (stream == null) throw new Exception("HTTP " + status);
                String body;
                try (InputStream in = stream; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                    byte[] buf = new byte[8192]; int n;
                    while ((n = in.read(buf)) != -1) {
                        out.write(buf, 0, n);
                        if (out.size() > 2_000_000) throw new Exception("Response too large");
                    }
                    body = out.toString("UTF-8");
                }
                if (status >= 400) throw new Exception("HTTP " + status);
                call.resolve(new JSObject(body));
            } catch (Exception e) {
                call.reject("Recognition failed: " + e.getMessage());
            } finally { if (conn != null) conn.disconnect(); }
        }, "finder-identify").start();
    }

    private static void field(DataOutputStream out, String boundary, String name, String value) throws Exception {
        out.write(("--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + name +
                "\"\r\n\r\n" + value + "\r\n").getBytes(StandardCharsets.UTF_8));
    }
}
