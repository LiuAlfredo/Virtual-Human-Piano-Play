# 棱镜 · 钢琴影室

## v2.0.2 背景美术升级

四种场景沿用原来的名称和位置。经典舞台现在有两层弧形包厢、木质舞台和分区照明。默认《星瀑》使用新音乐厅并保留星轨的青紫流光。星空银河使用世界坐标中的星云和星尘，月光湖面的镜像相机反射月亮、湖岸和木台，樱花庭院有分枝花簇、瓦檐木廊、青石和石灯。

在 **运镜、手部、音色与封面** 中切换场景。**预览封面** 和 **完整低清预览** 使用与导出相同的场景和时间。特效强度调为零时，额外飘粒和音乐闪光会关闭，场景、必要照明和演奏音符仍可见。新版会为当前设置重新生成画面。已有成片从 **我的作品** 播放、另存或重新编辑。

示例打包命令为 npm.cmd run desktop -- -OutputPath '..\交付\背景美术升级\钢琴影室.exe'。
## v2.0.1 质量修复

切换时长或音轨后，超出范围的手动起点会移至最近有效边界，界面显示原值和调整后的值。风格预设保留曲目、标题、音轨、起点和时长。整曲从曲首开始，进入整曲模式时会提示退出手动选段。

本地导入有会话、曲库副本和原文件引用三种模式。会话导入保留曲库中既有的持久化方式。作品的曲谱快照与曲库引用分别读取，移动原文件后仍可从「我的作品」恢复保存了快照的工程。迁移历史工作区时，请将原版的 `exports` 连同其中的 `.prism` 一起复制到新版 EXE 所在位置。

长曲按 10 秒骨骼区段和 12 秒音频区段处理，跨段沿用同一次编配、求解状态和录音余音。渲染通过本机连接传输 JPEG 二进制数据。选择自动编码时，只有硬件试编码通过才选用硬件，否则使用软件编码。

在 Windows 上双击 **钢琴影室.exe**。默认打开《星瀑》，使用星轨琴、原色、抖音竖屏和无缝循环。内置曲库可离线使用。

1. 点曲名选择作品，输入歌名搜索，或点 **导入 MIDI** 选择 `.mid` / `.midi`。也可从资源管理器拖到导入区。本地文件上限 2 MiB，可筛选音轨，导入的曲谱在当前会话内可重复使用。**试听** 使用当前时长和成片相同的编配与混音，可以拖动播放进度。
2. 外部曲谱的时间轴显示音符密度、力度与推荐片段。推荐卡片可试听或选用。点 **手动选段** 会沿用当前自动起点的原始精度，再通过输入框、时间轴或拍点按钮调整。内置短编曲会从下一组音符开始并在曲尾回绕。外部谱在固定时长模式下为尾音预留约 1 秒。选整曲时保留所选音轨的全曲时间范围。切换曲目会恢复自动选段。
3. 选择画幅和平台。竖屏 9:16 为 1440 × 2560，横屏 16:9 为 2560 × 1440，各自使用独立的三维取景。两个标题可分别编辑，抖音以中文为主，TikTok 交换主副标题。没有英文曲名时可自行补充。过长的标题会缩小或省略，发布前可点 **预览封面** 检查实际排版。
4. 任选琴型和视觉主题。星轨、夜曲、极光、月华均可搭配原色、樱雨、深海、焰舞、冰晶、月夜、雷鸣或秋忆。预览前的示意图用于选色或选琴，实际镜头会随曲谱改变。
5. 点 **预览前 3 秒** 或 **完整低清预览** 查看实际演奏、运镜、片头与声音。3 秒试片为 720p、24 fps，完整低清预览为 720p、30 fps。选择双平台时，通过预览区的平台菜单切换。试片保存在临时目录。
6. 在 **运镜、手部、音色与封面** 中选三维场景、手部材质、镜头、编配和采样音色。两张封面可分别设定时间，点预览封面查看实际排版。打开安全区域可检查文字。六种音色共用 Salamander 采样，通过滤波、触键包络与空间混响区分。外部 MIDI 带 CC64 时按谱面处理延音。
7. 选画质和时长后点 **生成**。快速分享为 1080p 30 fps，标准发布为 1080p 60 fps，高清发布和原画为 2K 60 fps，4K 为 3840 × 2160 或 2160 × 3840、60 fps。成片为 H.264、`yuv420p`，带 AAC 48 kHz 立体声。生成中可取消，清理后可以重试。双平台同时输出两条 MP4 和各自的封面。
8. **加入队列** 冻结当前曲谱与参数。队列串行运行，可以暂停后续项目、恢复和重试。**我的作品** 可播放、另存、复制配置或重新编辑。**我的预设** 可应用示例风格或保存自己的参数。应用预设保留当前曲目、标题和选段。
9. 导入时勾选 **复制到本机曲库** 可跨重启使用。选择 **引用原文件** 时，影室保存原路径与曲谱内容标识。文件移走后可重新关联同一内容。曲库的收藏和记录，作品配置、曲谱快照及队列保存在成片目录的 `.prism` 子目录。

外部 MIDI 支持 15、20、30、60 秒和整曲。整曲使用当前所选音轨，当前整曲上限为 10 分钟。内置库是短编曲，延长时由短编曲回绕。试听谱的长度以时间轴所示的源谱为准。4K 遇到磁盘、显卡或编码限制时可从画质菜单选择较低档位重试。展开高级设置可选择试用硬件编码，驱动或编码器不支持时使用 libx264。

勾选 **无缝循环** 时，结尾镜头和双手回到开场位置，光束提前接入下一轮，尾音及混响延续到开头。播放器会自动重复。关闭后使用普通淡出。循环能衔接画面和声音，旋律是否自然回到首拍还取决于选段。成片不会自动发布。

## Windows 桌面版

- 可单独复制 EXE 到其他目录。使用 Windows x64、.NET Framework 4.8、[WebView2 运行时](https://developer.microsoft.com/microsoft-edge/webview2/) 以及标准安装位置的 Edge 或 Chrome。程序已内置 Node.js、FFmpeg、FFprobe、钢琴采样、模型及字体。
- 第一次启动自动将运行文件解压到 `%LOCALAPPDATA%\PrismPiano`。视频保存在 EXE 同级的 `exports`。如果该位置不可写，则使用用户视频目录下的 `钢琴影室\exports`。移动 EXE 时，想保留历史列表可一起移动 `exports`。
- 关闭桌面窗口会结束对应的本机服务和渲染进程。取谱和渲染错误保存在 `%LOCALAPPDATA%\PrismPiano\studio.log`。当前 EXE 未做代码签名。
- 从源码运行可双击 **启动钢琴影室.cmd**，需要 Node.js，首次缺依赖时通过 npm ci 恢复。重新打包使用 Windows x64、PowerShell 7.5+、Node.js 26 和系统 .NET Framework 编译器。在项目目录运行 `npm.cmd ci`，再用 `npm.cmd run desktop -- -OutputPath '..\交付\背景美术升级\钢琴影室.exe'` 输出到独立位置。省略 `-OutputPath` 会沿用旧脚本的默认 EXE 路径。首次打包会联网获取 WebView2 SDK 和许可文件。打包不包含历史成片或用户 MIDI。

## 网络搜索

「全部」同时查内置曲库、[MIDI云](https://www.midiclouds.com/)、[BitMidi](https://bitmidi.com/) 和 [HamieNET](https://www.hamienet.com/)。也可点站名限定来源。输入的关键词或对应的外文别名会发送给所选站点，来源链接可打开原页面。每站最多展示 12 条，优先列出名称含钢琴或 Piano 的版本。点清空可回内置曲库。

网络结果按曲谱站和编号区分。生成时才取公开 MIDI，原始文件在内存里解析。MIDI云使用公开试听谱，可能仅有开头约 30 秒。未开放的附件、曲集、失效链接和无有效旋律的文件可能无法生成，请换同名版本。仅使用自己有权使用的曲谱，发布前请确认原曲与编曲授权。

程序结合音符分布、力度、乐句、双手编配和衔接推荐片段，并用真实指法与触键检查过滤不可用的片段。钢琴谱优先保留原音、和弦内声部和快速旋律。多乐器谱排除鼓轨，优先保留高低声部及可演奏的和声。单旋律可补低音。已知别名使用中英文标题，其余保留曲谱名。内置曲目继续使用预先编配的指法和片段。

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

在项目目录运行以下命令。默认使用星轨。琴型代码为 orbit 星轨、lyra 夜曲、aurora 极光、selene 月华。命令行保留横屏、普通淡出、原色和抖音标题的默认值。主题代码为 original、sakura、ocean、flame、ice、moon、storm 和 autumn。可加 `--portrait`、`--loop`、`--platform douyin|tiktok|both` 或 `--quality quick|standard|high|original`。以 `--start` 指定起点秒数，省略时自动选段。`--still` 放在最后，可指定多个时间点，输出 720 × 1280 或 1280 × 720 到 `.work`。

星轨使用黑漆三角琴与青紫光瀑。微距开场根据首音指法选择机位，约 0.1 秒首次触键，约 1.5 秒展开双手。钢琴按乐句改变速度、音色、力度和延音。手腕随重音起伏，指尖和指节投下接触阴影。光环、粒子和环境亮度随音符与和弦强度变化。景深使用场景深度，玻璃手采用屏幕空间折射。烤漆表面用单次反射射线求交，音束用平面、指节用胶囊体近似，不包含全场景多次反弹路径追踪。

```powershell
npm.cmd start
node render.mjs cascade orbit
node render.mjs cascade orbit --portrait --loop --platform douyin
node render.mjs cascade orbit --portrait --loop --platform tiktok --theme ocean
node render.mjs cascade orbit --portrait --loop --quality ultra --length 15 --encoder auto --platform both
node render.mjs canon lyra --camera smart --scene lake --hand soft --tone felt --length 30
node render.mjs canon lyra --portrait --theme sakura --start 6.2 --still 0.1 1.5 10
node render.mjs canon orbit
node render.mjs elise lyra
node render.mjs bach selene
npm.cmd test
```

`render.mjs` 在独立的无头浏览器中，用 WebGL 绘制每一帧，离线混音后交给 FFmpeg 编码。手的落键、琴键转动、指尖光、音符和音频使用同一份演奏事件。双平台共用基础画面、音轨和指法，分别合成片头。每批保存带配置的作品元数据、触键 JSON 和平台封面。旧版横屏 MP4 仍可在横屏、原色、抖音、自动选段并关闭循环时查看。匹配当前配置的 v1.1 成片标为旧版视频。

几何测试检查每个音的指尖位置（误差小于 3 毫米）、指定指法和同指占用。对每首内置曲逐帧检查手指关节角、接触修正后的网格顶点与琴键的侵入，并检查全景段的双手取景。顶点检测不覆盖所有三角面之间的碰撞。手型采用骨骼和逆向运动学。测试无法证明指法是唯一标准答案，也不等同于钢琴教师审谱。

## 代码与素材

- [Étude](https://github.com/knervous/Etude) 的手部运动、指法、键盘尺寸、碰撞检查及求解内核取自 b32d6e51b151b144e0e458f536b29ea13133ca49。保留必要模块，精简 scene.ts、score/build.ts，改成本地加载内核。代码 MIT-0，许可见 vendor/etude。assets/hand.glb 来自该项目，基于 Meta MHR，Apache-2.0。运行时调整手宽、前臂几何与透明度，重新生成材质及粒子体积。原始模型和 AssemblyScript 声明见 vendor/etude/third-party-notices.txt。
- [VRM Piano](https://github.com/kaazu/vrm-piano) 的分手引擎取自 0ab712162f336f5d8e85218beddf01918736676e，MIT，见 vendor/vrm/LICENSE。library/bach.mid 来自该项目的 [Mutopia BWV 269](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=378)，Public Domain。
- 钢琴采样为 Alexander Holm 的 [Salamander Grand Piano](https://github.com/Tonejs/audio/tree/master/salamander)，[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)。本项目对采样作移调、力度包络、混响和混音。成片保留署名元数据，发布平台若会移除元数据，请在说明中保留以上采样署名、来源、改动及许可链接。
- [马善政毛笔字](https://github.com/google/fonts/tree/main/ofl/mashanzheng) 和 [Great Vibes](https://github.com/google/fonts/tree/main/ofl/greatvibes) 的字体与 SIL OFL 1.1 许可在 assets/fonts。
- 其余参考包括 Piano Simulator 的三维键盘与音符、Mechanical Pianist 的运镜、Hand-thesia 的指法标注、Hand-thesia 3D 的逐帧输出、RoboPianist 的触键验证思路。四款琴体、运镜、星光粒子和音符材质都在本项目内绘制。未复制这五个项目的代码或模型。
