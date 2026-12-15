# 第三方声明 / Third-party notices

本插件的 QQ 音乐接口调用、数据映射、二维码解码和红心写入加密，主要基于以下 MIT 协议的社区项目：

- [lymzzyh/ypm-plugin-qqmusic](https://github.com/lymzzyh/ypm-plugin-qqmusic)（MIT，Copyright (c) 2026 lymzzyh）  
  许可证：`LICENSE-UPSTREAM-QQMUSIC`。本插件的 `crypto.js`、`qr.js`、`models.js`、`client.js`、`index.js` 和 `login.js` 中都有据此改写的内容。
- [Linmord/ypm-plugin-lingaiyuelx](https://github.com/Linmord/ypm-plugin-lingaiyuelx)（MIT）  
  许可证：`LICENSE-UPSTREAM-MULTISOURCE`。其 QQ 音乐多账号与 QQ / 微信扫码登录实现为本插件的登录流程提供了参考。
- [Cosmosuperbaka/qqmusic-api-enhanced](https://github.com/Cosmosuperbaka/qqmusic-api-enhanced)（MIT，Copyright (c) 2026 BakaGame）  
  许可证：`LICENSE-UPSTREAM-ALGORITHM`。QQ 音乐的 `zzc` 请求签名算法经 lymzzyh 的插件转写后用于本插件。
- [jixunmoe/qmweb-sign](https://github.com/jixunmoe/qmweb-sign)（MIT，Copyright (c) 2024 Jixun Wu）  
  许可证：`LICENSE-UPSTREAM-QMWEB-SIGN`。网页写请求使用的 ag-1 协议（AES-128-GCM 请求体、固定密钥与响应异或）由 `ag1.js` 实现。

二维码解码和压缩使用了以下库：

- [cozmo/jsQR](https://github.com/cozmo/jsQR)（Apache-2.0，Copyright (c) 2017 Cozmo）  
  许可证：`vendor/jsqr.LICENSE`。随插件附带的 `vendor/jsqr.js` 是上游插件把 UMD 构建改成 ES Module 的版本，本插件未改动其算法。
- [101arrowz/fflate](https://github.com/101arrowz/fflate)（MIT，Copyright (c) 2023 Arjun Barrett）  
  许可证：`vendor/fflate.LICENSE`。`vendor/fflate.js` 用于解压 QQ 登录二维码 PNG。

`icon.png` 是本插件自行绘制的图标。QQ 音乐、QQ 和微信的名称及商标归其权利人所有；本插件是独立、非官方的第三方插件，与腾讯、YesPlayMusic 作者均无关联。

红心写入还核对了以下公开项目的接口行为与说明，仅用于确认 `IsSongFanByMid` 的返回结构、`AddSonglist` / `DelSonglist` 的参数以及 QQ 音乐 201 目录的写入流程；本插件不包含它们的源代码，其许可证不适用于本插件：

- [Yyyangshenghao/simple-music](https://github.com/Yyyangshenghao/simple-music)（GPL-3.0）
- [SoundFieldLab/WaveForge](https://github.com/SoundFieldLab/WaveForge)

本项目自身的代码以 MIT 协议发布，见 `LICENSE`。
