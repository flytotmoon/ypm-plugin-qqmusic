<p align="center">
  <img src="icon.png" width="112" alt="QQ Music for YesPlayMusic icon">
</p>

# 🎧 QQ Music for YesPlayMusic

![YesPlayMusic 3.0+](https://img.shields.io/badge/YesPlayMusic-3.0%2B-ff9ec4?style=flat-square)
![Latest release](https://img.shields.io/github/v/release/flytotmoon/ypm-plugin-qqmusic?style=flat-square&color=ffd3a5&label=release)
![License: MIT](https://img.shields.io/badge/license-MIT-a8dadc?style=flat-square)
![Pure JavaScript](https://img.shields.io/badge/JavaScript-pure%20JS-ffe680?style=flat-square&logo=javascript&logoColor=black)

> Putting QQ Music into YesPlayMusic's little pocket ✨

Hi hi~ I'm a tiny QQ Music bridge for YesPlayMusic (๑•̀ㅂ•́)و✧  
Scan a QR code with mobile QQ or WeChat, or paste a browser cookie. Then browse your playlists, liked songs and saved albums, search tracks / albums / artists / playlists, play full songs with lyrics, and sync likes back to QQ Music.

> 🍬 Small note: this is an unofficial plugin, not affiliated with Tencent, QQ Music, WeChat, or the YesPlayMusic authors. Please follow each service's terms of use.

> 📚 Declaration: This plugin is for learning purposes only.

GitHub repository: <https://github.com/flytotmoon/ypm-plugin-qqmusic>  
🌏 [简体中文](README.md) · [English](README.en.md)

## ✨ What it can do

- 🔐 **Sign-in**: WeChat QR, mobile QQ QR, or a pasted browser cookie.
- 🫧 **Session**: validation at startup and automatic renewal when a refresh token is issued.
- 🏠 **Home**: recently played (after sign-in), recommended playlists, new songs, new albums.
- 🧭 **Discover**: tabs for recommended playlists, new songs, new albums, charts (grouped, openable) and categories.
- 🔎 **Search**: tracks, albums, artists, playlists, plus suggestions and hot searches.
- 📚 **Library**: liked songs, saved albums, created/saved playlists, album/artist/playlist pages, recently played.
- ❤️ **Likes**: toggling the like button writes back to QQ Music; views where the host queries likes show the server's like state.
- 🎧 **Playback**: standard / high / lossless, following the plugin setting or the quality the host requests, with automatic fallback. Preview clips are never treated as full songs.
- 📝 **Lyrics**: LRC and translated lyrics.
- 🖱️ **Track context menu**: open the song on the QQ Music website.
- 🌍 **Interface languages**: Simplified Chinese (source), English, Traditional Chinese.

> 🍓 **Where hearts show up**: the plugin exposes the server's like state through `isLiked`. YesPlayMusic shows hearts in the views where it calls that operation — currently search results, album/artist/playlist pages, the queue and now playing. Whether the host also queries likes for the Library → Songs tab, home cards and similar views is up to the host; there the heart may appear only after playing a track, opening a detail page or querying again. The plugin cannot change which host views call `isLiked`.

## 🧸 Known little limitations

A few things to know before we start~

- 🙅 **Scanning with the QQ Music mobile app is not supported.** The app's QR login state is delivered over an MQTT long connection and requires a native helper process. This plugin is pure JavaScript/QuickJS and does not ship or request a native program. Use mobile QQ, WeChat, or a browser cookie. Accounts that only use phone-number/password login should use the cookie method.
- ✍️ **Apart from likes, the library is read-only.** Liking/unliking syncs to QQ Music; saving albums/playlists, creating/deleting/editing playlists and other write operations are not implemented.
- 🍃 Playlist pages load at most 300 tracks to protect the host's memory.
- 🙈 Comments, MVs, radio, similar songs and scrobbling are not implemented.
- 🪟 Closing the QR dialog does not immediately notify the plugin; the old attempt ends on its own or when you start a new sign-in.
- ⏳ A QR sign-in attempt waits up to about 9 minutes; expired QR codes refresh automatically.
- 🧩 Requires **YesPlayMusic 3.0.0 or newer** (written against the 3.1.0 plugin interface; the app used for testing is 3.1.1).

## 🚀 Install

You'll need YesPlayMusic 3.0.0 or newer first.

### 🌐 Install from GitHub

Paste <https://github.com/flytotmoon/ypm-plugin-qqmusic> into **Settings → Plugins → Install plugin**. YesPlayMusic installs the plugin from the latest Release (currently v0.2.2), or you can use the [latest Release](https://github.com/flytotmoon/ypm-plugin-qqmusic/releases/latest) source archive.

### 🗂️ Install locally

1. Extract the ZIP if needed.
2. In YesPlayMusic open **Settings → Plugins → Install plugin → Install from local folder…**.
3. Pick the `ypm-plugin-qqmusic` folder that contains `plugin.json`.
4. Make sure the plugin is enabled; click Reload if the card offers it.
5. Right-click the avatar in the bottom-left corner, or use **Settings → Plugins → Music source**, and choose “QQ Music”.

You can also copy the folder to `~/Library/Application Support/YesPlayMusic/plugins/qqmusic/` on macOS, `%APPDATA%\YesPlayMusic\plugins\` on Windows, or `$XDG_DATA_HOME/YesPlayMusic/plugins/` on Linux, then restart YesPlayMusic.

## 🔐 Sign in

### 📱 QR code

1. Click the avatar → Sign in.
2. The default QR is for WeChat. To use mobile QQ, choose **Settings → Plugins → QQ Music → Settings → QR sign-in method → Mobile QQ QR** first.
3. Scan with the matching app and confirm on your phone. The QQ Music app cannot be used for this QR.

### 🍪 Cookie

1. Sign in at <https://y.qq.com/> in a browser.
2. Press F12 and copy the `Cookie` request header, or find the cookies for `y.qq.com` under Application → Cookies.
3. Paste the whole cookie into **Settings → Plugins → QQ Music → Settings → Cookie**, then click Sign in.

The cookie must contain `qqmusic_uin` (or `uin`) and `qqmusic_key` (or `qm_keyst`); including `euin` gives more complete library authorization. A pasted cookie takes priority; signing out only stops using it locally. Clear the setting to remove it.

Credentials are stored locally in `plugin-data/qqmusic/storage.json` and are only sent to QQ Music and the QQ/WeChat login hosts.

## 🌐 Permissions

It only talks to these hosts, no sneaky trips elsewhere~

Network hosts declared in `plugin.json`: `u.y.qq.com` and `c.y.qq.com` (music and search APIs); `u6.y.qq.com` (signed and encrypted music writes for likes); `ssl.ptlogin2.qq.com`, `ssl.ptlogin2.graph.qq.com` and `graph.qq.com` (mobile QQ login); `open.weixin.qq.com`, `lp.open.weixin.qq.com` and `long.open.weixin.qq.com` (WeChat login); `xui.ptlogin2.qq.com`.

No native programs, IPC channels or player permissions are requested. Audio and artwork are loaded by YesPlayMusic itself.

## ⚙️ Settings

- **QR sign-in method**: WeChat QR / Mobile QQ QR.
- **Cookie (optional)**: browser cookie; takes priority when set.
- **Audio quality**: follow player, standard 128k, high 320k, lossless.

## 🩹 Troubleshooting

Don't panic if something looks off~ check here first:

- **No reaction after scanning**: make sure the selected method matches the app you scanned with.
- **QR keeps expiring**: the plugin refreshes it automatically. Check that proxies or firewalls allow `ssl.ptlogin2.qq.com` and `open.weixin.qq.com`.
- **Cookie login still reports signed out**: check that `uin`/`qqmusic_uin` and `qqmusic_key`/`qm_keyst` are present, and that the browser is still signed in.
- **Only phone-number login is available**: use the cookie method; there is no SMS-code UI.
- **Library is empty or reports missing authorization**: sign in again; with a cookie, include `euin`.
- **A song cannot be played**: sign-in, membership, separate purchase, or regional licensing may be required. Preview clips are never used as full songs.
- **Missing songs in a playlist**: playlist pages are capped at 300 tracks.
- **A like does not stick or does not sync**: check that the account is still signed in and not restricted, and that the song is still available on QQ Music. The plugin reads the current like state before writing, skips duplicate writes, and reverts the heart if the server rejects the write.
- **No hearts on some pages**: make sure you use 0.2.1 or newer, are signed in, and reloaded the plugin. YesPlayMusic only shows server like state where it calls `isLiked`; the Library → Songs tab and home cards may not query it until you play a track or open a detail page. Making every page show hearts requires a host change.
- Diagnostics are available in the plugin's menu → Diagnostics log.

## 🛠️ Development

Pure QuickJS-compatible JavaScript; no build step. Run YesPlayMusic from a terminal to see `console` output, or use the diagnostics log in the plugin menu. The plugin follows the YesPlayMusic [plugin guide](https://github.com/qier222/YesPlayMusic/blob/main/docs/plugins.md).

The QR endpoints, QQ/WeChat OAuth steps and account validation were exercised with a simulated host and mocked login responses. The signed/encrypted like-write channel was verified with a mock server and against the real `u6.y.qq.com` endpoint using invalid credentials (which returned the expected authentication error code). A real-account QR authorization and a real like write were not completed in this environment; check the diagnostics log if something fails.

## 💝 Credits and license

MIT licensed; see `LICENSE`. Based on [lymzzyh/ypm-plugin-qqmusic](https://github.com/lymzzyh/ypm-plugin-qqmusic) and informed by [Linmord/ypm-plugin-lingaiyuelx](https://github.com/Linmord/ypm-plugin-lingaiyuelx). The QQ Music request signing algorithm comes from [Cosmosuperbaka/qqmusic-api-enhanced](https://github.com/Cosmosuperbaka/qqmusic-api-enhanced) (BakaGame) via the upstream plugin. The ag-1 encryption protocol comes from [jixunmoe/qmweb-sign](https://github.com/jixunmoe/qmweb-sign) (Jixun Wu). QR decoding uses [jsQR](https://github.com/cozmo/jsQR) (Apache-2.0) and [fflate](https://github.com/101arrowz/fflate) (MIT). Like-write behavior was cross-checked against public records in [Yyyangshenghao/simple-music](https://github.com/Yyyangshenghao/simple-music) and [SoundFieldLab/WaveForge](https://github.com/SoundFieldLab/WaveForge); no code from those projects is included. See `THIRD_PARTY_NOTICES.md`.

QQ Music, QQ and WeChat names and marks belong to their owners.

---

✨ Happy listening! If this little plugin helps, a star would make it very happy~ 🐧
