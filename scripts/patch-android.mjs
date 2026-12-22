// پس از «npx cap add android» اجرا می‌شود و کد بومی پخش‌کننده را به پروژه‌ی اندروید اضافه می‌کند.
// کاملاً idempotent است؛ چند بار اجرا کردن مشکلی ایجاد نمی‌کند.
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const android = path.join(root, 'android');
const app = path.join(android, 'app');
const native = path.join(root, 'native', 'android');

function must(cond, msg) {
  if (!cond) {
    console.error('✖ ' + msg);
    process.exit(1);
  }
}
must(fs.existsSync(app), 'پوشه‌ی android پیدا نشد. اول `npx cap add android` را اجرا کنید.');

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name);
    const d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

// ---- 1) فایل‌های جاوا و منابع
copyDir(path.join(native, 'java'), path.join(app, 'src', 'main', 'java'));
copyDir(path.join(native, 'res'), path.join(app, 'src', 'main', 'res'));
console.log('✔ کدهای بومی و منابع کپی شد');

// ---- 2) AndroidManifest
const manifestPath = path.join(app, 'src', 'main', 'AndroidManifest.xml');
let m = fs.readFileSync(manifestPath, 'utf8');
if (!m.includes('nava-patched')) {
  const perms = [
    '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />',
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
    '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" />',
    '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />',
    '<uses-permission android:name="android.permission.WAKE_LOCK" />',
    '<uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" />',
  ]
    .filter((p) => !m.includes(p.match(/android:name="([^"]+)"/)[1]))
    .join('\n    ');

  must(m.includes('<application'), 'تگ <application> در Manifest پیدا نشد');
  m = m.replace('<application', `<!-- nava-patched -->\n    ${perms}\n\n    <application android:requestLegacyExternalStorage="true"`);

  const components = `
        <service
            android:name=".MusicService"
            android:exported="true"
            android:foregroundServiceType="mediaPlayback">
            <intent-filter>
                <action android:name="androidx.media3.session.MediaSessionService" />
                <action android:name="android.media.browse.MediaBrowserService" />
            </intent-filter>
        </service>

        <receiver
            android:name=".PlayerWidget"
            android:exported="true"
            android:label="نوا">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/player_widget_info" />
        </receiver>
`;
  must(m.includes('</application>'), 'تگ </application> پیدا نشد');
  m = m.replace('</application>', `${components}    </application>`);

  must(m.includes('android:name=".MainActivity"'), 'MainActivity در Manifest پیدا نشد');
  m = m.replace('android:name=".MainActivity"', 'android:name=".MainActivity"\n            android:screenOrientation="portrait"');
  fs.writeFileSync(manifestPath, m);
  console.log('✔ AndroidManifest اصلاح شد');
}

// ---- 3) build.gradle (وابستگی‌ها + امضا)
const gradlePath = path.join(app, 'build.gradle');
let g = fs.readFileSync(gradlePath, 'utf8');
if (!g.includes('nava-patched')) {
  must(g.includes('buildTypes {'), 'buildTypes در build.gradle پیدا نشد');
  must(g.includes('minifyEnabled false'), 'minifyEnabled در build.gradle پیدا نشد');
  g = g.replace(
    'buildTypes {',
    `lint {
        abortOnError false
        checkReleaseBuilds false
    }
    signingConfigs {
        release {
            def ksPath = System.getenv("NAVA_KEYSTORE")
            if (ksPath) {
                storeFile file(ksPath)
                storePassword System.getenv("NAVA_STORE_PASS")
                keyAlias System.getenv("NAVA_KEY_ALIAS")
                keyPassword System.getenv("NAVA_KEY_PASS")
            }
        }
    }
    buildTypes {`,
  );
  g = g.replace('minifyEnabled false', 'minifyEnabled false\n            signingConfig signingConfigs.release');
  g += `

// nava-patched
dependencies {
    implementation "androidx.media3:media3-exoplayer:1.5.1"
    implementation "androidx.media3:media3-session:1.5.1"
    implementation "androidx.media3:media3-common:1.5.1"
}
`;
  fs.writeFileSync(gradlePath, g);
  console.log('✔ build.gradle اصلاح شد');
}

// ---- 4) نام برنامه و حافظه‌ی گریدل
const strings = path.join(app, 'src', 'main', 'res', 'values', 'strings.xml');
if (fs.existsSync(strings)) {
  let s = fs.readFileSync(strings, 'utf8');
  s = s.replace(/<string name="app_name">[^<]*<\/string>/, '<string name="app_name">نوا</string>');
  s = s.replace(/<string name="title_activity_main">[^<]*<\/string>/, '<string name="title_activity_main">نوا</string>');
  fs.writeFileSync(strings, s);
}
const gp = path.join(android, 'gradle.properties');
if (fs.existsSync(gp)) {
  let p = fs.readFileSync(gp, 'utf8');
  if (!p.includes('nava-patched')) {
    p = p.replace(/org\.gradle\.jvmargs=.*/g, '');
    p += '\n# nava-patched\norg.gradle.jvmargs=-Xmx3g -Dfile.encoding=UTF-8\norg.gradle.daemon=false\n';
    fs.writeFileSync(gp, p);
  }
}
console.log('✔ پروژه‌ی اندروید آماده‌ی ساخت است');
