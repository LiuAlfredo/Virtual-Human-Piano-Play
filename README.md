# 棱镜 · 钢琴影室

在 Windows 上双击 **钢琴影室.exe**。默认打开《星瀑》，使用星轨琴、原色、抖音竖屏和无缝循环。内置曲库可离线使用。

1. 点曲名选择作品，也可以输入歌名搜索。**试听 20 秒** 使用成片相同的钢琴采样、力度、乐句和混响，可以拖动播放进度。
2. 点 **手动选段**，拖动滑块或输入起点秒数，再试听。内置曲目是短编曲，从下一组音符开始，曲尾接回开头补足一轮。网络曲谱按可下载的实际时长选段，从起点向后取最多 19 秒的起音，保留余音。过短或有效音符不足时可换起点或版本。切换曲目会恢复自动选段。
3. 选择画幅和平台。竖屏 9:16 为 1440 × 2560，横屏 16:9 为 2560 × 1440，各自使用独立的三维取景。两个标题可分别编辑，抖音以中文为主，TikTok 交换主副标题。没有英文曲名时可自行补充。过长的标题会缩小或省略，发布前可点 **预览封面** 检查实际排版。
4. 任选琴型和视觉主题。星轨、夜曲、极光、月华均可搭配原色、樱雨、深海、焰舞、冰晶、月夜、雷鸣或秋忆。预览前的示意图用于选色或选琴，实际镜头会随曲谱改变。
5. 点 **生成** 并保持影室开启。成片为 H.264、60 fps、20 秒、1200 帧，AAC 48 kHz 立体声。可直接播放、拖动进度、另存 MP4 和两张 JPG 封面，或打开成片文件夹。每次生成一个所选平台的 MP4，并同时按两个平台的主副标题和重音位置生成两张封面。需要两种片头时切换平台再生成一次。

勾选 **无缝循环** 时，结尾镜头和双手回到开场位置，光束提前接入下一轮，尾音及混响延续到开头。播放器会自动重复。关闭后使用普通淡出。循环能衔接画面和声音，旋律是否自然回到首拍还取决于选段。成片不会自动发布。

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
| 星瀑 | 原创高速琶音与双手重音，演示星轨运镜 | cascade |
| 自心深处 | BWV 269 最后约 19 秒及尾音 | bach |

前三首是专为短片写的钢琴节选编配，巴赫使用 Mutopia 的 MIDI 尾段。修改或增加曲目时，编辑 `src/music.mjs` 的 `library` 和 `score`，使用毫秒、MIDI 音高和 0 到 1 的力度。指法 1 至 5 依次为拇指到小指，可用 printed 指定。用 `node render.mjs canon orbit --still 10.25` 输出预览到 `.work`，将图片按 `曲目代码-琴型代码.jpg` 放入 `assets/covers`。

## 本机命令

在项目目录运行以下命令。默认使用星轨。琴型代码为 orbit 星轨、lyra 夜曲、aurora 极光、selene 月华。命令行保留横屏、普通淡出、原色和抖音标题的默认值。主题代码为 original、sakura、ocean、flame、ice、moon、storm 和 autumn。可加 `--portrait`、`--loop`、`--platform douyin` 或 `--platform tiktok`。以 `--start` 指定起点秒数，省略时自动选段。`--still` 放在最后，可指定多个时间点，输出 720 × 1280 或 1280 × 720 到 `.work`。

星轨使用黑漆三角琴与青紫光瀑。微距开场根据首音指法选择机位，约 0.1 秒首次触键，约 1.5 秒展开双手。钢琴按乐句改变速度、音色、力度和延音。手腕随重音起伏，指尖和指节投下接触阴影。光环、粒子和环境亮度随音符与和弦强度变化。景深使用场景深度，玻璃手采用屏幕空间折射。烤漆表面用单次反射射线求交，音束用平面、指节用胶囊体近似，不包含全场景多次反弹路径追踪。

```powershell
npm.cmd start
node render.mjs cascade orbit
node render.mjs cascade orbit --portrait --loop --platform douyin
node render.mjs cascade orbit --portrait --loop --platform tiktok --theme ocean
node render.mjs canon lyra --portrait --theme sakura --start 6.2 --still 0.1 1.5 10
node render.mjs canon orbit
node render.mjs elise lyra
node render.mjs bach selene
npm.cmd test
```

`render.mjs` 在独立的无头浏览器中，用 WebGL 绘制每一帧，离线混音后交给 FFmpeg 编码。手的落键、琴键转动、指尖光、音符和音频都以同一份乐谱时间为准。每条成片有独立时间戳、同名触键明细 JSON 及以 `-douyin.jpg`、`-tiktok.jpg` 结尾的封面。旧版横屏 MP4 仍可在横屏、原色、抖音、自动选段并关闭循环时查看。

几何测试检查每个音的指尖位置（误差小于 3 毫米）、指定指法和同指占用。对每首内置曲逐帧检查手指关节角、接触修正后的网格顶点与琴键的侵入，并检查全景段的双手取景。顶点检测不覆盖所有三角面之间的碰撞。手型采用骨骼和逆向运动学。测试无法证明指法是唯一标准答案，也不等同于钢琴教师审谱。

## 代码与素材

- [Étude](https://github.com/knervous/Etude) 的手部运动、指法、键盘尺寸、碰撞检查及求解内核取自 b32d6e51b151b144e0e458f536b29ea13133ca49。保留必要模块，精简 scene.ts、score/build.ts，改成本地加载内核。代码 MIT-0，许可见 vendor/etude。assets/hand.glb 来自该项目，基于 Meta MHR，Apache-2.0。运行时调整手宽、前臂几何与透明度，重新生成材质及粒子体积。原始模型和 AssemblyScript 声明见 vendor/etude/third-party-notices.txt。
- [VRM Piano](https://github.com/kaazu/vrm-piano) 的分手引擎取自 0ab712162f336f5d8e85218beddf01918736676e，MIT，见 vendor/vrm/LICENSE。library/bach.mid 来自该项目的 [Mutopia BWV 269](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=378)，Public Domain。
- 钢琴采样为 Alexander Holm 的 [Salamander Grand Piano](https://github.com/Tonejs/audio/tree/master/salamander)，[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)。本项目对采样作移调、力度包络、混响和混音。成片保留署名元数据，发布平台若会移除元数据，请在说明中保留以上采样署名、来源、改动及许可链接。
- [马善政毛笔字](https://github.com/google/fonts/tree/main/ofl/mashanzheng) 和 [Great Vibes](https://github.com/google/fonts/tree/main/ofl/greatvibes) 的字体与 SIL OFL 1.1 许可在 assets/fonts。
- 其余参考包括 Piano Simulator 的三维键盘与音符、Mechanical Pianist 的运镜、Hand-thesia 的指法标注、Hand-thesia 3D 的逐帧输出、RoboPianist 的触键验证思路。四款琴体、运镜、星光粒子和音符材质都在本项目内绘制。未复制这五个项目的代码或模型。
