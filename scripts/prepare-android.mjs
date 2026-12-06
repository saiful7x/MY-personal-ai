import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const ANDROID_DIR = path.join(ROOT, 'android');
const DIST_DIR = path.join(ROOT, 'dist');

function run(cmd) {
  console.log(`> ${cmd}`);
  execSync(cmd, { cwd: ROOT, stdio: 'inherit' });
}

if (!fs.existsSync(DIST_DIR)) {
  run('npm run build');
}

if (!fs.existsSync(ANDROID_DIR)) {
  run('npx cap add android');
}

run('npx cap sync android');

// 1. Patch AndroidManifest.xml with Audio/Camera/Network permissions (idempotent)
const manifestPath = path.join(ANDROID_DIR, 'app/src/main/AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');
  const requiredPermissions = [
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
    '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
    '<uses-permission android:name="android.permission.CAMERA" />',
  ];

  const missingPerms = requiredPermissions.filter((perm) => !manifest.includes(perm));
  if (missingPerms.length > 0) {
    manifest = manifest.replace(
      '</manifest>',
      `    ${missingPerms.join('\n    ')}\n</manifest>`
    );
  }

  const optionalFeatures = [
    '<uses-feature android:name="android.hardware.microphone" android:required="false" />',
    '<uses-feature android:name="android.hardware.camera" android:required="false" />',
  ];
  const missingFeatures = optionalFeatures.filter((feat) => !manifest.includes(feat));
  if (missingFeatures.length > 0) {
    manifest = manifest.replace(
      '</manifest>',
      `    ${missingFeatures.join('\n    ')}\n</manifest>`
    );
  }

  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log('Updated AndroidManifest.xml permissions.');
}

// 2. Patch strings.xml with SAIFUL 69X branding
const stringsPath = path.join(ANDROID_DIR, 'app/src/main/res/values/strings.xml');
if (fs.existsSync(stringsPath)) {
  const stringsXml = `<?xml version='1.0' encoding='utf-8'?>
<resources>
    <string name="app_name">SAIFUL 69X</string>
    <string name="title_activity_main">SAIFUL 69X</string>
    <string name="package_name">com.saiful69x.app</string>
    <string name="custom_url_scheme">com.saiful69x.app</string>
</resources>
`;
  fs.writeFileSync(stringsPath, stringsXml, 'utf8');
  console.log('Updated Android strings.xml.');
}

// 3. Apply dark royal obsidian & gold vector adaptive launcher icon
const bgDrawablePath = path.join(
  ANDROID_DIR,
  'app/src/main/res/drawable/ic_launcher_background.xml'
);
if (fs.existsSync(path.dirname(bgDrawablePath))) {
  const bgXml = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="#080B13"
        android:pathData="M0,0h108v108h-108z" />
    <path
        android:fillColor="#111827"
        android:pathData="M54,12 A42,42 0 1,1 53.9,12 Z" />
</vector>
`;
  fs.writeFileSync(bgDrawablePath, bgXml, 'utf8');
}

const fgDrawablePath = path.join(
  ANDROID_DIR,
  'app/src/main/res/drawable-v24/ic_launcher_foreground.xml'
);
if (fs.existsSync(path.dirname(fgDrawablePath))) {
  const fgXml = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="#00000000"
        android:strokeColor="#FBBF24"
        android:strokeWidth="2.8"
        android:pathData="M54,23 L81,38.5 L81,69.5 L54,85 L27,69.5 L27,38.5 Z" />
    <path
        android:fillColor="#10B981"
        android:pathData="M54,32 L72,42.5 L72,65.5 L54,76 L36,65.5 L36,42.5 Z" />
    <path
        android:fillColor="#FDE68A"
        android:pathData="M43,43 L65,65 M65,43 L43,65"
        android:strokeColor="#FEF3C7"
        android:strokeWidth="5"
        android:strokeLineCap="round" />
</vector>
`;
  fs.writeFileSync(fgDrawablePath, fgXml, 'utf8');
}

// 4. Patch MainActivity.java to support dark background, cookies, DOM storage & WebView audio capture
const mainActivityPath = path.join(
  ANDROID_DIR,
  'app/src/main/java/com/saiful69x/app/MainActivity.java'
);
if (fs.existsSync(mainActivityPath)) {
  const javaCode = `package com.saiful69x.app;

import android.os.Bundle;
import android.graphics.Color;
import android.webkit.CookieManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().getDecorView().setBackgroundColor(Color.parseColor("#080B13"));
    }

    @Override
    public void onStart() {
        super.onStart();
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            CookieManager cookieManager = CookieManager.getInstance();
            cookieManager.setAcceptCookie(true);
            cookieManager.setAcceptThirdPartyCookies(webView, true);
            WebSettings settings = webView.getSettings();
            settings.setDomStorageEnabled(true);
            settings.setMediaPlaybackRequiresUserGesture(false);
        }
    }
}
`;
  fs.writeFileSync(mainActivityPath, javaCode, 'utf8');
  console.log('Updated MainActivity.java.');
}

console.log('SAIFUL 69X Android project is ready for Gradle APK build.');
