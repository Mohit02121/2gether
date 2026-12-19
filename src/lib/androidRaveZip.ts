import { buildZipBlob } from './netflixExtensionZip';

export async function downloadCowatchAndroidRaveZip(): Promise<void> {
  const folder = 'cowatch-android-rave';
  const appUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://your-cowatch-domain.com';

  const buildApkWorkflow = `name: Build cowatch Android APK

on:
  workflow_dispatch:
  push:
    branches: [ main, master ]

jobs:
  build-apk:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up JDK 17
        uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: 17

      - name: Set up Gradle 8.7
        uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '8.7'

      - name: Build Debug APK
        run: gradle assembleDebug --no-daemon

      - name: Upload cowatch APK artifact
        uses: actions/upload-artifact@v4
        with:
          name: cowatch-android-apk
          path: app/build/outputs/apk/debug/app-debug.apk
          retention-days: 30
`;

  const settingsGradle = `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "cowatch"
include(":app")
`;

  const rootBuildGradle = `plugins {
    id("com.android.application") version "8.5.2" apply false
    id("org.jetbrains.kotlin.android") version "1.9.24" apply false
}
`;

  const gradleProperties = `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true
`;

  const appBuildGradle = `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "app.cowatch.rave"
    compileSdk = 34

    defaultConfig {
        applicationId = "app.cowatch.rave"
        minSdk = 24
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.webkit:webkit:1.11.0")
}
`;

  const androidManifest = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.CAMERA" />
    <uses-permission android:name="android.permission.RECORD_AUDIO" />
    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />

    <uses-feature android:name="android.hardware.camera" android:required="false" />
    <uses-feature android:name="android.hardware.microphone" android:required="false" />

    <application
        android:allowBackup="true"
        android:hardwareAccelerated="true"
        android:icon="@mipmap/ic_launcher"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:label="@string/app_name"
        android:supportsRtl="true"
        android:theme="@style/Theme.Cowatch"
        android:usesCleartextTraffic="false">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:supportsPictureInPicture="true"
            android:configChanges="keyboard|keyboardHidden|orientation|screenSize|smallestScreenSize|screenLayout|uiMode"
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

    </application>
</manifest>
`;

  const colorsXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="cw_bg">#0B0C0E</color>
    <color name="cw_surface">#131519</color>
    <color name="cw_amber">#E5A93B</color>
    <color name="cw_text">#F4F4F5</color>
    <color name="cw_muted">#9CA3AF</color>
    <color name="cw_netflix">#E50914</color>
    <color name="cw_prime">#00A8E1</color>
    <color name="cw_hotstar">#1F80E0</color>
    <color name="cw_youtube">#FF0000</color>
</resources>
`;

  const stringsXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">cowatch</string>
</resources>
`;

  const themesXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="Theme.Cowatch" parent="Theme.MaterialComponents.DayNight.NoActionBar">
        <item name="colorPrimary">@color/cw_amber</item>
        <item name="colorPrimaryVariant">@color/cw_amber</item>
        <item name="colorOnPrimary">@color/cw_bg</item>
        <item name="android:windowBackground">@color/cw_bg</item>
        <item name="android:statusBarColor">@color/cw_bg</item>
        <item name="android:navigationBarColor">@color/cw_bg</item>
    </style>
</resources>
`;

  const activityMainXml = `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:orientation="vertical"
    android:background="@color/cw_bg">

    <!-- Top Rave-style Streaming App Picker & Sync Toolbar -->
    <HorizontalScrollView
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:background="@color/cw_surface"
        android:scrollbars="none"
        android:paddingStart="8dp"
        android:paddingEnd="8dp"
        android:paddingTop="6dp"
        android:paddingBottom="6dp">

        <LinearLayout
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:orientation="horizontal"
            android:gravity="center_vertical">

            <Button
                android:id="@+id/btnNetflix"
                style="?android:attr/buttonBarButtonStyle"
                android:layout_width="wrap_content"
                android:layout_height="36dp"
                android:layout_marginEnd="6dp"
                android:backgroundTint="@color/cw_netflix"
                android:text="Netflix"
                android:textAllCaps="false"
                android:textColor="@color/cw_text"
                android:textSize="12sp"
                android:minWidth="0dp"
                android:paddingStart="12dp"
                android:paddingEnd="12dp" />

            <Button
                android:id="@+id/btnPrime"
                style="?android:attr/buttonBarButtonStyle"
                android:layout_width="wrap_content"
                android:layout_height="36dp"
                android:layout_marginEnd="6dp"
                android:backgroundTint="@color/cw_prime"
                android:text="Prime"
                android:textAllCaps="false"
                android:textColor="@color/cw_text"
                android:textSize="12sp"
                android:minWidth="0dp"
                android:paddingStart="12dp"
                android:paddingEnd="12dp" />

            <Button
                android:id="@+id/btnHotstar"
                style="?android:attr/buttonBarButtonStyle"
                android:layout_width="wrap_content"
                android:layout_height="36dp"
                android:layout_marginEnd="6dp"
                android:backgroundTint="@color/cw_hotstar"
                android:text="Hotstar"
                android:textAllCaps="false"
                android:textColor="@color/cw_text"
                android:textSize="12sp"
                android:minWidth="0dp"
                android:paddingStart="12dp"
                android:paddingEnd="12dp" />

            <Button
                android:id="@+id/btnYouTube"
                style="?android:attr/buttonBarButtonStyle"
                android:layout_width="wrap_content"
                android:layout_height="36dp"
                android:layout_marginEnd="6dp"
                android:backgroundTint="@color/cw_youtube"
                android:text="YouTube"
                android:textAllCaps="false"
                android:textColor="@color/cw_text"
                android:textSize="12sp"
                android:minWidth="0dp"
                android:paddingStart="12dp"
                android:paddingEnd="12dp" />

            <Button
                android:id="@+id/btnUrl"
                style="?android:attr/buttonBarButtonStyle"
                android:layout_width="wrap_content"
                android:layout_height="36dp"
                android:layout_marginEnd="6dp"
                android:text="URL"
                android:textAllCaps="false"
                android:textColor="@color/cw_text"
                android:textSize="12sp"
                android:minWidth="0dp"
                android:paddingStart="10dp"
                android:paddingEnd="10dp" />

            <Button
                android:id="@+id/btnDesktopUa"
                style="?android:attr/buttonBarButtonStyle"
                android:layout_width="wrap_content"
                android:layout_height="36dp"
                android:layout_marginEnd="6dp"
                android:text="Desktop UA: ON"
                android:textAllCaps="false"
                android:textColor="@color/cw_amber"
                android:textSize="11sp"
                android:minWidth="0dp"
                android:paddingStart="10dp"
                android:paddingEnd="10dp" />

            <Button
                android:id="@+id/btnToggleLayout"
                style="?android:attr/buttonBarButtonStyle"
                android:layout_width="wrap_content"
                android:layout_height="36dp"
                android:layout_marginEnd="6dp"
                android:text="Hide Room"
                android:textAllCaps="false"
                android:textColor="@color/cw_text"
                android:textSize="11sp"
                android:minWidth="0dp"
                android:paddingStart="10dp"
                android:paddingEnd="10dp" />

            <Button
                android:id="@+id/btnPip"
                style="?android:attr/buttonBarButtonStyle"
                android:layout_width="wrap_content"
                android:layout_height="36dp"
                android:layout_marginEnd="6dp"
                android:text="PiP"
                android:textAllCaps="false"
                android:textColor="@color/cw_text"
                android:textSize="11sp"
                android:minWidth="0dp"
                android:paddingStart="10dp"
                android:paddingEnd="10dp" />

            <Button
                android:id="@+id/btnReload"
                style="?android:attr/buttonBarButtonStyle"
                android:layout_width="wrap_content"
                android:layout_height="36dp"
                android:text="Reload"
                android:textAllCaps="false"
                android:textColor="@color/cw_muted"
                android:textSize="11sp"
                android:minWidth="0dp"
                android:paddingStart="10dp"
                android:paddingEnd="10dp" />
        </LinearLayout>
    </HorizontalScrollView>

    <!-- Status Strip -->
    <TextView
        android:id="@+id/txtStatus"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:background="#101216"
        android:paddingStart="10dp"
        android:paddingEnd="10dp"
        android:paddingTop="3dp"
        android:paddingBottom="3dp"
        android:text="cowatch ready · Widevine DRM + JS Auto-Sync Bridge active"
        android:textColor="@color/cw_muted"
        android:textSize="10sp"
        android:singleLine="true"
        android:ellipsize="end" />

    <!-- Embedded Streaming WebView (Netflix / Prime / Hotstar / YouTube) -->
    <WebView
        android:id="@+id/streamWebView"
        android:layout_width="match_parent"
        android:layout_height="0dp"
        android:layout_weight="52"
        android:background="#000000" />

    <!-- Subtle Divider -->
    <View
        android:id="@+id/splitDivider"
        android:layout_width="match_parent"
        android:layout_height="2dp"
        android:background="@color/cw_amber" />

    <!-- Embedded cowatch Party Room (8-digit Code, Video Call Cards, Chat, Sync) -->
    <WebView
        android:id="@+id/cowatchWebView"
        android:layout_width="match_parent"
        android:layout_height="0dp"
        android:layout_weight="48"
        android:background="@color/cw_bg" />

</LinearLayout>
`;

  const syncBridgeJs = `(function () {
  if (window.__COWATCH_ANDROID_BRIDGE_INSTALLED__) return;
  window.__COWATCH_ANDROID_BRIDGE_INSTALLED__ = true;

  var suppressingRemote = false;
  var suppressTimer = null;
  var lastTickAt = 0;
  var attachedVideo = null;
  var savedVolumes = new WeakMap();
  var duckTimer = null;

  function findPrimaryVideo() {
    var vids = Array.prototype.slice.call(document.querySelectorAll('video'));
    if (vids.length === 0) return null;
    vids.sort(function (a, b) {
      var ra = a.getBoundingClientRect();
      var rb = b.getBoundingClientRect();
      return rb.width * rb.height - ra.width * ra.height;
    });
    return vids[0];
  }

  function getNetflixPlayer() {
    try {
      var api = window.netflix && window.netflix.appContext && window.netflix.appContext.state && window.netflix.appContext.state.playerApp && window.netflix.appContext.state.playerApp.getAPI && window.netflix.appContext.state.playerApp.getAPI().videoPlayer;
      if (!api) return null;
      var ids = api.getAllPlayerSessionIds ? api.getAllPlayerSessionIds() : [];
      if (!ids || ids.length === 0) return null;
      return api.getVideoPlayerBySessionId(ids[0]) || null;
    } catch (e) {
      return null;
    }
  }

  function emit(action, video) {
    if (!video || !window.CowatchStreamBridge || typeof window.CowatchStreamBridge.onVideoEvent !== 'function') return;
    try {
      var payload = {
        action: action,
        isPlaying: !video.paused && !video.ended,
        currentTime: Number(video.currentTime || 0),
        duration: Number.isFinite(video.duration) ? Number(video.duration) : 0,
        playbackRate: Number(video.playbackRate || 1),
        title: document.title || '',
        url: location.href
      };
      window.CowatchStreamBridge.onVideoEvent(JSON.stringify(payload));
    } catch (e) {}
  }

  function attachVideoListeners(video) {
    if (!video || attachedVideo === video) return;
    attachedVideo = video;

    ['play', 'pause', 'seeked', 'ratechange'].forEach(function (evtName) {
      video.addEventListener(evtName, function () {
        if (suppressingRemote) return;
        var mapped = evtName === 'seeked' ? 'seek' : evtName === 'ratechange' ? 'rate' : evtName;
        emit(mapped, video);
      }, true);
    });

    video.addEventListener('timeupdate', function () {
      var now = Date.now();
      if (now - lastTickAt < 1200) return;
      lastTickAt = now;
      emit('tick', video);
    }, true);

    emit('tick', video);
  }

  window.__COWATCH_APPLY_CMD__ = function (rawJson) {
    try {
      var cmd = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
      var video = findPrimaryVideo();
      if (!video) return;

      suppressingRemote = true;
      if (suppressTimer) clearTimeout(suppressTimer);
      suppressTimer = setTimeout(function () {
        suppressingRemote = false;
      }, 900);

      if (typeof cmd.currentTime === 'number' && Number.isFinite(cmd.currentTime)) {
        var drift = Math.abs((video.currentTime || 0) - cmd.currentTime);
        if (drift > 1.25 || cmd.action === 'seek' || cmd.action === 'cue') {
          var nf = getNetflixPlayer();
          if (nf && typeof nf.seek === 'function') {
            nf.seek(Math.round(cmd.currentTime * 1000));
          } else {
            video.currentTime = cmd.currentTime;
          }
        }
      }

      if (typeof cmd.playbackRate === 'number' && Number.isFinite(cmd.playbackRate)) {
        video.playbackRate = cmd.playbackRate;
      }

      if (typeof cmd.isPlaying === 'boolean') {
        if (cmd.isPlaying && video.paused) {
          var p = video.play();
          if (p && typeof p.catch === 'function') p.catch(function () {});
        } else if (!cmd.isPlaying && !video.paused) {
          video.pause();
        }
      }
    } catch (e) {}
  };

  window.__COWATCH_DUCK_MEDIA__ = function (factor, durationMs) {
    try {
      var vids = Array.prototype.slice.call(document.querySelectorAll('video, audio'));
      vids.forEach(function (el) {
        if (el.muted || el.paused) return;
        if (!savedVolumes.has(el)) {
          savedVolumes.set(el, el.volume);
        }
        el.volume = Math.max(0, Math.min(1, el.volume * (factor || 0.5)));
      });
      if (duckTimer) clearTimeout(duckTimer);
      duckTimer = setTimeout(function () {
        vids.forEach(function (el) {
          if (savedVolumes.has(el)) {
            el.volume = savedVolumes.get(el);
            savedVolumes.delete(el);
          }
        });
      }, durationMs || 1050);
    } catch (e) {}
  };

  setInterval(function () {
    var v = findPrimaryVideo();
    if (v && v !== attachedVideo) {
      attachVideoListeners(v);
    }
  }, 1500);
})();
`;

  const mainActivityKt = `package app.cowatch.rave

import android.Manifest
import android.annotation.SuppressLint
import android.app.PictureInPictureParams
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Rational
import android.view.View
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject

class MainActivity : AppCompatActivity() {

    private lateinit var streamWebView: WebView
    private lateinit var cowatchWebView: WebView
    private lateinit var splitDivider: View
    private lateinit var txtStatus: TextView
    private lateinit var btnDesktopUa: Button
    private lateinit var btnToggleLayout: Button

    private var desktopUaEnabled = true
    private var roomVisible = true
    private var syncBridgeScript: String = ""

    private val cowatchRoomUrl = "${appUrl}"

    private val desktopUserAgent =
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"

    private val mobileUserAgent =
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36"

    companion object {
        private const val REQ_MEDIA_PERMS = 1001
        private const val URL_NETFLIX = "https://www.netflix.com"
        private const val URL_PRIME = "https://www.primevideo.com"
        private const val URL_HOTSTAR = "https://www.hotstar.com"
        private const val URL_YOUTUBE = "https://m.youtube.com"
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        streamWebView = findViewById(R.id.streamWebView)
        cowatchWebView = findViewById(R.id.cowatchWebView)
        splitDivider = findViewById(R.id.splitDivider)
        txtStatus = findViewById(R.id.txtStatus)
        btnDesktopUa = findViewById(R.id.btnDesktopUa)
        btnToggleLayout = findViewById(R.id.btnToggleLayout)

        syncBridgeScript = assets.open("sync-bridge.js").bufferedReader().use { it.readText() }

        requestMediaPermissionsIfNeeded()
        setupStreamWebView()
        setupCowatchWebView()
        setupControls()

        streamWebView.loadUrl(URL_NETFLIX)
        cowatchWebView.loadUrl(cowatchRoomUrl)
    }

    private fun requestMediaPermissionsIfNeeded() {
        val needed = mutableListOf<String>()
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.CAMERA)
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.RECORD_AUDIO)
        }
        if (needed.isNotEmpty()) {
            ActivityCompat.requestPermissions(this, needed.toTypedArray(), REQ_MEDIA_PERMS)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupStreamWebView() {
        val settings = streamWebView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        settings.setSupportZoom(true)
        settings.builtInZoomControls = true
        settings.displayZoomControls = false
        settings.userAgentString = if (desktopUaEnabled) desktopUserAgent else mobileUserAgent

        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(streamWebView, true)

        streamWebView.addJavascriptInterface(StreamBridge(), "CowatchStreamBridge")

        streamWebView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val url = request?.url?.toString() ?: return false
                if (url.startsWith("http://") || url.startsWith("https://")) {
                    return false
                }
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                    true
                } catch (_: Exception) {
                    true
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                view?.evaluateJavascript(syncBridgeScript, null)
                txtStatus.text = "Synced browser · \${url ?: "ready"}"
            }
        }

        streamWebView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest?) {
                request ?: return
                runOnUiThread {
                    val granted = request.resources.filter {
                        it == PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID
                    }.toTypedArray()
                    if (granted.isNotEmpty()) {
                        request.grant(granted)
                    } else {
                        request.deny()
                    }
                }
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupCowatchWebView() {
        val settings = cowatchWebView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true

        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(cowatchWebView, true)

        cowatchWebView.addJavascriptInterface(CowatchRoomBridge(), "CowatchAndroid")

        cowatchWebView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val url = request?.url?.toString() ?: return false
                val host = Uri.parse(url).host?.lowercase() ?: ""
                if (host.contains("netflix.") || host.contains("primevideo.") || host.contains("amazon.") || host.contains("hotstar.") || host.contains("jiohotstar.")) {
                    streamWebView.loadUrl(url)
                    return true
                }
                return false
            }
        }

        cowatchWebView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest?) {
                request ?: return
                runOnUiThread {
                    request.grant(request.resources)
                }
            }
        }
    }

    private fun setupControls() {
        findViewById<Button>(R.id.btnNetflix).setOnClickListener {
            streamWebView.loadUrl(URL_NETFLIX)
        }
        findViewById<Button>(R.id.btnPrime).setOnClickListener {
            streamWebView.loadUrl(URL_PRIME)
        }
        findViewById<Button>(R.id.btnHotstar).setOnClickListener {
            streamWebView.loadUrl(URL_HOTSTAR)
        }
        findViewById<Button>(R.id.btnYouTube).setOnClickListener {
            streamWebView.loadUrl(URL_YOUTUBE)
        }
        findViewById<Button>(R.id.btnUrl).setOnClickListener {
            showOpenUrlDialog()
        }
        btnDesktopUa.setOnClickListener {
            desktopUaEnabled = !desktopUaEnabled
            streamWebView.settings.userAgentString = if (desktopUaEnabled) desktopUserAgent else mobileUserAgent
            btnDesktopUa.text = if (desktopUaEnabled) "Desktop UA: ON" else "Desktop UA: OFF"
            streamWebView.reload()
        }
        btnToggleLayout.setOnClickListener {
            roomVisible = !roomVisible
            cowatchWebView.visibility = if (roomVisible) View.VISIBLE else View.GONE
            splitDivider.visibility = if (roomVisible) View.VISIBLE else View.GONE
            btnToggleLayout.text = if (roomVisible) "Hide Room" else "Show Room"
        }
        findViewById<Button>(R.id.btnPip).setOnClickListener {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val params = PictureInPictureParams.Builder()
                    .setAspectRatio(Rational(16, 9))
                    .build()
                enterPictureInPictureMode(params)
            }
        }
        findViewById<Button>(R.id.btnReload).setOnClickListener {
            streamWebView.reload()
        }
    }

    private fun showOpenUrlDialog() {
        val input = EditText(this)
        input.hint = "https://www.netflix.com/watch/..."
        AlertDialog.Builder(this)
            .setTitle("Open Streaming URL")
            .setView(input)
            .setPositiveButton("Open") { _, _ ->
                var url = input.text.toString().trim()
                if (url.isNotEmpty() && !url.startsWith("http")) {
                    url = "https://\$url"
                }
                if (url.isNotEmpty()) {
                    streamWebView.loadUrl(url)
                }
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    inner class StreamBridge {
        @JavascriptInterface
        fun onVideoEvent(jsonPayload: String) {
            runOnUiThread {
                val quoted = JSONObject.quote(jsonPayload)
                cowatchWebView.evaluateJavascript(
                    "if (window.__COWATCH_ANDROID_EVENT__) window.__COWATCH_ANDROID_EVENT__(JSON.parse(\$quoted));",
                    null
                )
            }
        }
    }

    inner class CowatchRoomBridge {
        @JavascriptInterface
        fun sendSyncCommand(jsonCommand: String) {
            runOnUiThread {
                val quoted = JSONObject.quote(jsonCommand)
                streamWebView.evaluateJavascript(
                    "if (window.__COWATCH_APPLY_CMD__) window.__COWATCH_APPLY_CMD__(JSON.parse(\$quoted));",
                    null
                )
            }
        }

        @JavascriptInterface
        fun duckMedia(factor: Double, durationMs: Int) {
            runOnUiThread {
                streamWebView.evaluateJavascript(
                    "if (window.__COWATCH_DUCK_MEDIA__) window.__COWATCH_DUCK_MEDIA__(\$factor, \$durationMs);",
                    null
                )
            }
        }

        @JavascriptInterface
        fun openStreamUrl(url: String) {
            runOnUiThread {
                streamWebView.loadUrl(url)
            }
        }

        @JavascriptInterface
        fun isAndroidNative(): Boolean = true
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (streamWebView.canGoBack()) {
            streamWebView.goBack()
        } else if (cowatchWebView.canGoBack()) {
            cowatchWebView.goBack()
        } else {
            super.onBackPressed()
        }
    }
}
`;

  const readmeMd = `# cowatch Android (Rave-Style Native App)

A native Android (Kotlin) app that runs **Netflix, Amazon Prime Video, Hotstar / JioHotstar, and YouTube** inside a **Widevine DRM-enabled WebView** right above your live **cowatch Room** (8-digit room code, floating video call cards, voice/video chat, 50% audio ducking chimes, and automatic Play / Pause / Seek sync).

## Easiest Way to Get the \`.apk\` (No Android Studio Needed!)

1. Extract \`cowatch-android-rave.zip\`.
2. Create a new GitHub repository and upload all extracted files (including the \`.github/workflows/build-apk.yml\` folder).
3. On GitHub, open the **Actions** tab → click **Build cowatch Android APK**.
4. Wait ~2–3 minutes for the build to finish, then click **\`cowatch-android-apk\`** under **Artifacts** to download \`app-debug.apk\`.
5. Install \`app-debug.apk\` on your Android phone (allow "Install unknown apps" when prompted).

## Alternative: Build in Android Studio

1. Open this folder in Android Studio.
2. Let Gradle sync.
3. Click **Build → Build Bundle(s) / APK(s) → Build APK(s)**.

## How Auto-Sync Works

- Log into your own **Netflix, Prime Video, Hotstar, or YouTube** account in the top pane.
- Join or create the same **8-digit Room Code** in the bottom **cowatch** pane.
- \`sync-bridge.js\` automatically attaches to the active \`<video>\` player (and Netflix Cadmium player), forwarding Play, Pause, and Seek events directly to every friend in your cowatch room over WebRTC PeerJS.
- Tap **Hide Room** anytime for fullscreen movie watching, **Desktop UA: ON/OFF** if a streaming site refuses playback, or **PiP** for Picture-in-Picture.
- When a chat notification plays inside cowatch, the show's audio volume ducks to **50%** until the chime finishes.

## Honest Notes & Limitations

- Because streaming sites periodically update their player code and Widevine WebView checks, Netflix or Prime Video may reject playback on certain Android devices or require toggling **Desktop UA**.
- Make sure \`cowatchRoomUrl\` inside \`MainActivity.kt\` points to your live HTTPS cowatch URL (currently pre-filled to \`${appUrl}\`).
- On **iOS**, Apple and FairPlay DRM prevent unrestricted third-party embedded Netflix/Prime browsers; use the **cowatch-mobile.zip** Capacitor project with Xcode + Split View / 3-2-1 Sync Cue instead.
`;

  const entries: Array<{ name: string; content: string | Uint8Array }> = [
    { name: `${folder}/.github/workflows/build-apk.yml`, content: buildApkWorkflow },
    { name: `${folder}/settings.gradle.kts`, content: settingsGradle },
    { name: `${folder}/build.gradle.kts`, content: rootBuildGradle },
    { name: `${folder}/gradle.properties`, content: gradleProperties },
    { name: `${folder}/app/build.gradle.kts`, content: appBuildGradle },
    { name: `${folder}/app/src/main/AndroidManifest.xml`, content: androidManifest },
    { name: `${folder}/app/src/main/res/values/colors.xml`, content: colorsXml },
    { name: `${folder}/app/src/main/res/values/strings.xml`, content: stringsXml },
    { name: `${folder}/app/src/main/res/values/themes.xml`, content: themesXml },
    { name: `${folder}/app/src/main/res/layout/activity_main.xml`, content: activityMainXml },
    { name: `${folder}/app/src/main/assets/sync-bridge.js`, content: syncBridgeJs },
    { name: `${folder}/app/src/main/java/app/cowatch/rave/MainActivity.kt`, content: mainActivityKt },
    { name: `${folder}/README.md`, content: readmeMd },
  ];

  const iconTargets = [
    { url: '/pwa-512x512.png', dest: `${folder}/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png` },
    { url: '/pwa-maskable-512x512.png', dest: `${folder}/app/src/main/res/mipmap-xxxhdpi/ic_launcher_round.png` },
  ];

  await Promise.all(
    iconTargets.map(async ({ url, dest }) => {
      try {
        const resp = await fetch(url);
        if (resp.ok) {
          entries.push({ name: dest, content: new Uint8Array(await resp.arrayBuffer()) });
        }
      } catch {
        // ignore icon fetch failures in offline mode
      }
    })
  );

  const blob = buildZipBlob(entries);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'cowatch-android-rave.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
