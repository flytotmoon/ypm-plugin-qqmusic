<p align="center">
  <img src="icon.png" width="112" alt="QQ 音乐 × YesPlayMusic 小插件图标">
</p>

# 🎧 QQ 音乐 × YesPlayMusic 小插件

![YesPlayMusic 3.0+](https://img.shields.io/badge/YesPlayMusic-3.0%2B-ff9ec4?style=flat-square)
![Latest release](https://img.shields.io/github/v/release/flytotmoon/ypm-plugin-qqmusic?style=flat-square&color=ffd3a5&label=release)
![License: MIT](https://img.shields.io/badge/license-MIT-a8dadc?style=flat-square)
![Pure JavaScript](https://img.shields.io/badge/JavaScript-pure%20JS-ffe680?style=flat-square&logo=javascript&logoColor=black)

> 把 QQ 音乐装进 YesPlayMusic 的小口袋 🎧✨

你好呀～这里是 QQ 音乐 × YesPlayMusic 的小小搬运工 (๑•̀ㅂ•́)و✧  
用手机 QQ 或微信扫个码，或者贴一段浏览器 Cookie，就能登录啦。登录以后可以逛自己的歌单、喜欢的歌曲和收藏的专辑，搜索歌曲 / 专辑 / 歌手 / 歌单，播放完整歌曲、看歌词，还会把红心同步回 QQ 音乐。

> 🍬 小提醒：这是非官方插件，和腾讯、QQ 音乐、微信、YesPlayMusic 作者都没有关系；使用时也请遵守各家的服务条款哦。

> 📚 申明：本插件仅供学习使用。

GitHub 仓库：<https://github.com/flytotmoon/ypm-plugin-qqmusic>  
🌏 [简体中文](README.md) · [English](README.en.md)

## ✨ 能做什么

- 🔐 **登录**：微信扫码、手机 QQ 扫码，或者在插件设置里贴 Cookie。
- 🫧 **会话**：启动时校验登录状态；接口返回刷新凭据时会自动续期。
- 🏠 **首页**：最近播放（登录后）、推荐歌单、新歌、新碟。
- 🧭 **发现**：推荐、新歌、新专辑、排行榜（分组列出全部榜单，可以点开）以及国语 / 英语 / 韩语 / 粤语 / 日语 / 流行 / 摇滚 / 民谣 / 电子 / ACG 分类歌单。
- 🔎 **搜索**：歌曲、专辑、歌手、歌单；搜索联想和热搜。
- 📚 **曲库**：喜欢的歌曲、收藏的专辑、创建的和收藏的歌单；专辑、歌手、歌单详情；最近播放。
- ❤️ **红心**：点红心 / 取消红心会写回 QQ 音乐；宿主查询红心时会显示 QQ 音乐上的真实状态。
- 🎧 **播放**：标准 / 高音质 / 无损，按插件设置或宿主传入的音质取址，不可用时自动降级；不会把试听片段当成完整歌曲。
- 📝 **歌词**：LRC 歌词与翻译歌词。
- 🖱️ **歌曲右键菜单**：在 QQ 音乐网页打开。
- 🌍 **界面语言**：简体中文（源文）、英文、繁体中文。

> 🍓 **小红心显示范围**：插件通过 `isLiked` 把 QQ 音乐上的红心状态提供给 YesPlayMusic。宿主会在它调用这个接口的界面显示红心；目前包括搜索结果、专辑 / 歌手 / 歌单页、播放队列 / 正在播放等。音乐库的「歌曲」页、首页卡片等位置是否批量查询红心由宿主决定，所以可能要在播放歌曲、打开详情页或重新查询之后才显示。插件不能直接控制宿主哪些页面调用 `isLiked`。

## 🧸 已知小限制

先把这个说在前面，免得你失望呀：

- 🙅 **不支持用 QQ 音乐 App 扫码**。QQ 音乐 App 的扫码状态通过 MQTT 长连接推送，需要插件启动一个本机程序；本插件是纯 JavaScript / QuickJS，不附带也不申请本机程序权限。请用手机 QQ 或微信扫码，或者用浏览器 Cookie 登录。只有手机号 / 密码登录方式、没有绑定 QQ / 微信的账号，也请使用 Cookie 登录。
- ✍️ **除红心外，曲库操作只读**。红心（喜欢 / 取消喜欢）会同步到 QQ 音乐；收藏专辑、收藏歌单、创建 / 删除 / 编辑歌单等其他写操作还没有实现。
- 🍃 歌单详情最多加载 300 首歌曲（为了不把宿主内存塞得太满）；这不会修改 QQ 音乐里的歌单。
- 🙈 没有实现评论、MV、电台、相似歌曲、听歌记录上报。
- 🪟 关闭扫码弹窗不会立刻通知插件，旧的登录流程会在后台自己结束，或者在你再次点击登录时停止。
- ⏳ 扫码登录的整个过程最多等待约 9 分钟；二维码过期会自动刷新。
- 🧩 需要 **YesPlayMusic 3.0.0 或更新版本**（接口参考 3.1.0 的插件文档；测试时使用的应用版本是 3.1.1）。

## 🚀 安装

前提：已经装好 YesPlayMusic 3.0.0 或更新版本啦。

### 🌐 从 GitHub 安装

在 **设置 → 插件 → 安装插件** 里粘贴仓库地址 <https://github.com/flytotmoon/ypm-plugin-qqmusic>，应用会安装最新 Release（当前 v0.2.2）里的插件；也可以使用 [最新 Release](https://github.com/flytotmoon/ypm-plugin-qqmusic/releases/latest) 的源码包。

### 🗂️ 本地安装

1. 如果拿到的是 ZIP，先解压。
2. 打开 YesPlayMusic → **设置 → 插件 → 安装插件 → 从本地文件夹安装…**。
3. 选择包含 `plugin.json` 的 `ypm-plugin-qqmusic` 文件夹。
4. 安装后在插件卡片菜单里确认已经启用；必要时点「重新加载」。
5. 右键左下角头像，或者在 **设置 → 插件 → 音乐来源** 里选择「QQ 音乐」。

也可以手动复制目录：把 `ypm-plugin-qqmusic` 整个文件夹放进
`~/Library/Application Support/YesPlayMusic/plugins/qqmusic/`（macOS），然后重启 YesPlayMusic。Windows 在 `%APPDATA%\YesPlayMusic\plugins\`，Linux 在 `$XDG_DATA_HOME/YesPlayMusic/plugins/`。

## 🔐 登录

### 📱 扫码登录

1. 点左下角头像 → **登录**。
2. 默认弹出微信二维码：用微信扫一扫，在手机上确认。  
   如果想用手机 QQ：先到 **设置 → 插件 → QQ 音乐 → 设置 → 扫码方式** 选择「手机 QQ 扫码」，再点登录。
3. 一定要用所选方式对应的 App 扫描；用错 App 不会成功哦。修改扫码方式后，从下一次登录开始生效。

### 🍪 Cookie 登录

1. 在浏览器打开 <https://y.qq.com/> 并登录。
2. 按 F12，在 Network（网络）里任选一个请求，复制 Request Headers（请求头）里的 `Cookie`；或者在 Application（应用）→ Cookies 里找到 `y.qq.com` 的整段 Cookie。
3. 粘贴到 **设置 → 插件 → QQ 音乐 → 设置 → Cookie**，再点一次登录。

Cookie 至少要包含 `qqmusic_uin`（或 `uin`）和 `qqmusic_key`（或 `qm_keyst`）；包含 `euin` 时曲库授权信息会更完整。填了 Cookie 后会优先使用它；退出登录只会在本插件里停用它，不会把浏览器里的登录踢掉。要彻底删除，清空设置里的 Cookie。

登录状态乖乖待在本机的插件数据目录（`plugin-data/qqmusic/storage.json`），只会发往 QQ 音乐（及登录时用到的 QQ / 微信登录域名），不会乱跑到别的地方。

## 🌐 权限

它只会和下面这些主机说话，不会偷偷跑去别的地方～

插件在 `plugin.json` 里声明的网络主机：

| 主机 | 用途 |
| --- | --- |
| `u.y.qq.com` | QQ 音乐主接口 |
| `u6.y.qq.com` | 红心写入（签名 + ag-1 加密的 musics 通道） |
| `c.y.qq.com` | 分类歌单、搜索联想 |
| `ssl.ptlogin2.qq.com` | 手机 QQ 二维码、扫码状态 |
| `ssl.ptlogin2.graph.qq.com`、`graph.qq.com` | 手机 QQ 授权 |
| `open.weixin.qq.com`、`lp.open.weixin.qq.com`、`long.open.weixin.qq.com` | 微信二维码、扫码状态 |
| `xui.ptlogin2.qq.com` | QQ 登录页的 Referer |

不申请运行本机程序（`permissions.process`）、本机通道（`permissions.ipc`）或播放器状态权限。音频、封面图片由 YesPlayMusic 宿主直接加载。

## ⚙️ 设置

- **扫码方式**：微信扫码 / 手机 QQ 扫码。
- **Cookie（可选）**：浏览器登录后复制的 Cookie；填了会优先用 Cookie。
- **音质**：跟随播放器、标准 128k、高音质 320k、无损。

## 🩹 常见问题

遇到小状况别急～先看看这里：

**扫码后没反应？**  
确认「扫码方式」和你用的 App 一致。微信二维码只认微信，手机 QQ 二维码只认手机 QQ。

**二维码一直过期？**  
插件会自动换新二维码。如果一直不成功，检查系统代理或防火墙有没有拦截 `ssl.ptlogin2.qq.com`、`open.weixin.qq.com`。

**输入 Cookie 后还是提示登录？**  
确认整段 Cookie 包含 `uin`（或 `qqmusic_uin`）与 `qqmusic_key`（或 `qm_keyst`），并且浏览器里 y.qq.com 仍然处于登录状态。可以先清空 Cookie 设置重新粘贴。

**只能手机号登录 QQ 音乐？**  
本插件没有短信验证码输入界面。请使用浏览器 Cookie 登录。

**登录后曲库为空或提示缺少授权信息？**  
重新登录一次。若用 Cookie，请带上 `euin`（浏览器里的完整 Cookie 通常会有）。部分账号的扫码登录结果可能不返回曲库所需的授权字段。

**某一首歌放不了？**  
看提示区分：没登录会提示登录；登录后仍不可用通常是会员、数字专辑、地区版权限制。插件不会用试听片段冒充完整歌曲。

**想看的歌单少了很多歌？**  
插件保护宿主内存，歌单详情最多加载 300 首。可以在 QQ 音乐里换小一点的歌单，或者等后续版本。

**红心点了没同步 / 又跳回去了？**  
先在 QQ 音乐里确认歌曲还能播放、账号没有被限制，再确认登录没有失效。插件写入前会先查询 QQ 音乐上的当前红心状态，已经在目标状态时不会重复写入；写入失败时会回滚界面上的红心。Cookie 登录的账号请确认浏览器里 y.qq.com 的登录仍然有效。

**为什么有的页面看不到 QQ 音乐的红心？**  
先确认是 0.2.1 或更新版本、已登录并重新加载过插件。YesPlayMusic 只在会调用 `isLiked` 的界面显示服务器红心；音乐库的「歌曲」页、首页卡片等位置当前由宿主决定是否查询，所以可能要先播放或者打开详情页。插件无法直接修改宿主界面；要让所有页面都显示，需要宿主在加载这些列表时也调用 `isLiked`。

**诊断日志在哪里？**  
**设置 → 插件 → QQ 音乐 的菜单 → 诊断日志**。日志只保存在内存里，退出应用后清空。

## 📁 目录结构

```
plugin.json       插件清单
index.js          插件接口（搜索、首页、曲库、播放……）
login.js          扫码 / Cookie 登录与账号校验
client.js         QQ 音乐请求、登录态存储、错误处理
models.js         QQ 音乐数据到宿主结构的映射
crypto.js         zzc 请求签名与 hash33
ag1.js            红心写入用的 AES-GCM 与响应解码
qr.js             QQ 二维码 PNG 解码
lyrics.js         LRC Base64 解码
vendor/           jsQR、fflate（附许可证）
locales/          en、zh-TW
```

## 🛠️ 开发说明

- 插件运行在 YesPlayMusic 的 QuickJS 环境中，没有 Node.js、DOM，不能直接读写文件或启动进程；所有网络请求走 `fetch`，登录态走 `host.storage`。
- 接口按 YesPlayMusic 3.x 的[插件开发指南](https://github.com/qier222/YesPlayMusic/blob/main/docs/plugins.zh-CN.md)编写，最低版本 3.0.0。
- 开发时在开发者终端运行 YesPlayMusic 可以看到插件 `console` 输出；二维码接口、手机 QQ / 微信 OAuth 流程和账号校验用模拟宿主和模拟登录响应做过测试，但**没有在真实账号上完成一遍扫码授权**。红心写入的签名加密通道用模拟服务器和真实 `u6.y.qq.com` 端点（无效凭据，返回鉴权错误）核对了协议，也没有在真实账号上实际写入过红心。如果真实使用时失败，请先看诊断日志。
- 没有构建步骤，改完代码后在 YesPlayMusic 里重新加载插件即可。

## 💝 许可证与致谢

这只小插件以 MIT 许可证发布，见 `LICENSE`。实现参考了以下 MIT 项目，详见 `THIRD_PARTY_NOTICES.md`：

- [lymzzyh/ypm-plugin-qqmusic](https://github.com/lymzzyh/ypm-plugin-qqmusic)
- [Linmord/ypm-plugin-lingaiyuelx](https://github.com/Linmord/ypm-plugin-lingaiyuelx)
- QQ 音乐签名算法来自 [Cosmosuperbaka/qqmusic-api-enhanced](https://github.com/Cosmosuperbaka/qqmusic-api-enhanced)（BakaGame），经上游插件转写。
- ag-1 加密协议来自 [jixunmoe/qmweb-sign](https://github.com/jixunmoe/qmweb-sign)（Jixun Wu）。
- 二维码解码使用 [jsQR](https://github.com/cozmo/jsQR)（Apache-2.0）与 [fflate](https://github.com/101arrowz/fflate)（MIT）。

红心写入的接口行为还核对了 [Yyyangshenghao/simple-music](https://github.com/Yyyangshenghao/simple-music) 与 [SoundFieldLab/WaveForge](https://github.com/SoundFieldLab/WaveForge) 的公开记录，未包含它们的代码；详见 `THIRD_PARTY_NOTICES.md`。

QQ 音乐、QQ、微信的名称和图标属于其权利人；本插件不是官方产品。

---

✨ 祝你听歌愉快；如果这只小插件帮到了你，给个 ⭐ 会让它开心很久～ 🐧
