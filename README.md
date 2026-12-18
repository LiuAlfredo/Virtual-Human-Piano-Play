# 棱镜 · 钢琴影室

在 Windows 上双击 **钢琴影室.exe**。输入歌名，按回车或点 **搜索**，再点结果右侧的 **生成**。默认使用星轨，也可先切换琴型。生成期间保持影室开启。完成后可直接播放、拖动进度条、另存视频或点击 **打开成片文件夹**。每次生成独立的 MP4，页面默认显示当前组合的最新一版。

画面为 1920 × 1080、60 fps，共 1200 帧。视频用 H.264，音频用 AAC 48 kHz 立体声。渲染速度取决于显卡和 CPU，播放长度固定。内置曲库可离线使用。

## Windows 桌面版

- 可单独复制 EXE 到其他目录。使用 Windows x64、.NET Framework 4.8、[WebView2 运行时](https://developer.microsoft.com/microsoft-edge/webview2/) 以及标准安装位置的 Edge 或 Chrome。程序已内置 Node.js、FFmpeg、FFprobe、钢琴采样、模型及字体。
- 第一次启动自动将运行文件解压到 `%LOCALAPPDATA%\PrismPiano`。视频保存在 EXE 同级的 `exports`。如果该位置不可写，则使用用户视频目录下的 `钢琴影室\exports`。移动 EXE 时，想保留历史列表可一起移动 `exports`。
- 关闭桌面窗口会结束对应的本机服务和渲染进程。取谱和渲染错误保存在 `%LOCALAPPDATA%\PrismPiano\studio.log`。当前 EXE 未做代码签名。
- 从源码运行可双击 **启动钢琴影室.cmd**，需要 Node.js，首次缺依赖时通过 npm ci 恢复。重新打包使用 Windows x64、PowerShell 7.5+、Node.js 26 和系统 .NET Framework 编译器，在项目目录运行 `npm.cmd ci` 和 `npm.cmd run desktop`。首次打包会联网获取 WebView2 SDK 和许可文件。打包不包含历史成片。

## 网络搜索

「全部」同时查内置曲库、[MIDI云](https://www.midiclouds.com/)、[BitMidi](https://bitmidi.com/) 和 [HamieNET](https://www.hamienet.com/)。也可点站名限定来源。输入的关键词或对应的外文别名会发送给所选站点，来源链接可打开原页面。每站最多展示 12 条，优先列出名称含钢琴或 Piano 的版本。点清空可回内置曲库。

网络结果按曲谱站和编号区分。生成时才取公开 MIDI，原始文件在内存里解析。MIDI云使用公开试听谱，可能仅有开头约 30 秒。未开放的附件、曲集、失效链接和无有效旋律的文件可能无法生成，请换同名版本。仅使用自己有权使用的曲谱，发布前请确认原曲与编曲授权。

程序按音符密度、力度与持续性自动选段，无法保证每次选到副歌。多乐器谱会去除鼓轨，提取高低声部，按双手跨度简化和弦与快音。单旋律会补低音。最终使用本机钢琴采样配音。已知别名使用中英文标题，其余保留曲谱名，副标题用 Piano Solo。内置曲目仍使用预先编配的指法和片段。

## 内置曲库

| 曲目 | 片段 | 代码 |
| --- | --- | --- |
| D大调卡农 | 主题与快速变奏，最后回到主和弦 | canon |
| 致爱丽丝 | 两次回旋主题 | elise |
| 欢乐颂 | 主旋律及双声部再现 | joy |
| 自心深处 | BWV 269 最后约 19 秒及尾音 | bach |

前三首是专为短片写的钢琴节选编配，巴赫使用 Mutopia 的 MIDI 尾段。曲库固定选段，未实现对任意录音的副歌识别。修改或增加曲目时，编辑 `src/music.mjs` 的 `library` 和 `score`，使用毫秒、MIDI 音高和 0 到 1 的力度。指法 1 至 5 依次为拇指到小指，可用 printed 指定。用 `node render.mjs canon orbit --still 1.2` 输出预览到 `.work`，将图片按 `曲目代码-琴型代码.jpg` 放入 `assets/covers`。

## 本机命令

在项目目录运行以下命令。默认使用星轨。琴型代码为 orbit 星轨、lyra 夜曲、aurora 极光、selene 月华。星轨使用高动态范围辉光，先按 2880 × 1620 绘制再缩至 1080p。

```powershell
npm.cmd start
node render.mjs canon orbit
node render.mjs elise lyra
node render.mjs bach selene
npm.cmd test
```

`render.mjs` 在独立的无头浏览器中，用 WebGL 绘制每一帧，离线混音后交给 FFmpeg 编码。手的落键、琴键转动、指尖光、音符和音频都以同一份乐谱时间为准。每首曲子的触键明细随成片写入 `exports/曲目代码.json`。同一曲目的不同琴型共用键位和指法。

几何测试检查每个音的指尖位置、指定指法、同指占用和每帧对相邻琴键的侵入，3 毫米是此项目的网格检查阈值。手型采用骨骼和逆向运动学。测试无法证明指法是唯一标准答案，也不等同于钢琴教师审谱。

## 代码与素材

- [Étude](https://github.com/knervous/Etude) 的手部运动、指法、键盘尺寸、碰撞检查及求解内核取自 b32d6e51b151b144e0e458f536b29ea13133ca49。保留必要模块，精简 scene.ts、score/build.ts，改成本地加载内核。代码 MIT-0，许可见 vendor/etude。assets/hand.glb 来自该项目，基于 Meta MHR，Apache-2.0。运行时调整手宽、前臂几何与透明度，重新生成材质及粒子体积。原始模型和 AssemblyScript 声明见 vendor/etude/third-party-notices.txt。
- [VRM Piano](https://github.com/kaazu/vrm-piano) 的分手引擎取自 0ab712162f336f5d8e85218beddf01918736676e，MIT，见 vendor/vrm/LICENSE。library/bach.mid 来自该项目的 [Mutopia BWV 269](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=378)，Public Domain。
- 钢琴采样为 Alexander Holm 的 [Salamander Grand Piano](https://github.com/Tonejs/audio/tree/master/salamander)，[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)。本项目对采样作移调、力度包络、混响和混音。成片保留署名元数据，发布平台若会移除元数据，请在说明中保留以上采样署名、来源、改动及许可链接。
- [马善政毛笔字](https://github.com/google/fonts/tree/main/ofl/mashanzheng) 和 [Great Vibes](https://github.com/google/fonts/tree/main/ofl/greatvibes) 的字体与 SIL OFL 1.1 许可在 assets/fonts。
- 其余参考包括 Piano Simulator 的三维键盘与音符、Mechanical Pianist 的运镜、Hand-thesia 的指法标注、Hand-thesia 3D 的逐帧输出、RoboPianist 的触键验证思路。四款琴体、运镜、星光粒子和音符材质都在本项目内绘制。未复制这五个项目的代码或模型。

