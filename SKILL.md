---
name: html-video
description: 制作或改造 HTML 视频播放器。适用于横竖屏预览、倍速和 MP4 导出、镜头时间轴、同步口播稿，以及自动刷新与进度恢复。
---

# HTML Video

用项目已有的影片时钟、字体和素材。交付时默认在 Codex 右侧打开 `localhost` 预览，优先复用同一项目的端口和页面路径。

```sh
python3 scripts/preview.py /path/to/project/video.html --port 8765
```

保存项目文件后，打开的预览自动刷新并恢复进度和倍速。横竖屏可用同一端口下的不同页面。MP4 仍从预览页点击导出。保留独立的纯画面渲染入口。

## 接入

复制 `assets/player.js` 与 `assets/player.css`，使用相对路径。离线 MP4 导出额外复制 `assets/packed-export.js` 到同一目录，播放器在点击导出时加载它。

```js
const ui = HVP.mount(root, {
  frame, title, duration, shots, cues,
  seek: t => seekSource(t),
  toggle: () => togglePlayback(),
  rate: n => changePlaybackRate(n),
  exportVideo: HVP.packedExport('./export-data/')
})
// 媒体和素材就绪后调用。播放、暂停、跳转和结束时更新。
ui.ready()
ui.update(sourceSeconds, isPlaying)
```

- 所有时间使用原片秒数。以口播或媒体的 `currentTime` 为时钟，无媒体时用单调时钟。倍率只作用一次，音频使用 `preservesPitch`。播放器挂载时会同步调用 `rate(n)`。
- 按页面路径和播放器 ID 保存进度与倍速，可传稳定的 `storageKey`。刷新后暂停在上次位置，显式的 `startTime` 优先。若须先显示恢复后的首帧，先定位媒体并绘制 `ui.initialTime`，再调用 `ui.ready(ui.initialTime)`。
- `shots` 是连续覆盖整片的 `{start,end,thumb,focus?}` 数组，`thumb` 选用真实稳定画面。默认点到镜头起点，`focus` 可指定跳转时间。相邻项有相同 `sceneId` 时合并，也可用 `section`、`layout`、`action` 三项描述同一场景。项目卡片轮播、字幕或高亮变化沿用场景。需要另起一镜时设 `newShot: true`。外部可调用 `HVP.groupShots` 获取相同的合并结果。
- `cues` 是完整且升序的 `{start,end,text}` 口播稿。根据录音时间戳或停顿校准。点击句子跳转，播放或拖动时高亮当前句。无口播传空数组。

## 共享区域与布局

播放器使用共用的画面容器、控制栏、时间轴、口播稿和导出按钮，CSS 决定各区域位置。按 Canvas 像素尺寸或视频原生宽高比适配。纯 DOM 动画用 `aspectRatio` 指定，默认 16:9。

- 横屏与方形画面在上，口播稿在时间轴下。竖屏画面在左，口播稿在右，控制栏与时间轴通栏。拖动竖线或聚焦后按左右键调宽度。横屏可上下拖动画面下沿调高度。全屏和无口播时收起稿件区。
- 口播区直接显示正文，当前句用蓝色高亮，播放和暂停时均显示其起始时间。其他句子的时间仅在悬停或键盘聚焦时显示。镜头轴用按时长分配宽度的连续缩略图，当前镜头用蓝色细边标示，悬停显示精确时间。竖屏镜头条加高，保持缩略图原始比例并完整显示。拖动镜头条边缘可调高度，竖屏手柄在上沿，横屏在下沿。聚焦手柄后也可用上下键。同一镜头内可更换缩略图。用滚轮以指针为中心缩放，保留拖动定位与横向浏览。
- 画面内用触摸板或滚轮缩放，放大后可拖动，并可恢复完整画面。导出始终采用原始画幅。
- 点击画面或按空格播放和暂停。控制栏保留回到片头、时间、倍速和全屏。
- 控制栏顶部的进度条始终对应整片，显示播放位置并支持点击或拖动定位。聚焦后左右键按 5 秒跳转。
- 控制栏的倍速按钮显示当前倍速，如「1×」。点击在上方展开滑杆，松开滑块、点击刻度或按 Enter 确认后自动收起。方向键可连续微调，再点按钮、点击外部或按 Esc 也可收起。滑杆前 75% 为 1× 至 2×，以 0.05× 吸附。后段为 2×、2.5×、3×。仅标 1×、2×、3× 主刻度，操作时显示精确倍速，按钮同步显示「导出 MP4 · 02:03」样式的预计时长。

## 导出

横屏和竖屏使用同一个 `exportVideo(rate, report)` 接口，返回真实的 `video/mp4` Blob。按点击时的倍速从第一帧导出整片，保留预览位置。有录音时同步变速并保音调。

离线方案使用 FFmpeg。先用原始画幅和项目字体按固定帧率渲染无界面的 H.264 母版并设置 `-bf 0`，再生成共享画面和各倍率的音轨与封装数据。

```sh
python3 scripts/pack_export.py --video master.mp4 --voice narration.wav --output ./export-data
```

无口播时省略 `--voice`。数据放在影片目录，路径与 `HVP.packedExport()` 一致。修改画面、时长、字体或配音后，重建相应母版、导出数据、缩略图及时间点。大型影片也可接入现有导出器。

验证横竖屏及窄窗布局、拖动与口播同步、刷新恢复、倍速吸附和实际下载。用 ffprobe 检查导出画幅、音轨和时长，时长应为原片时长除以所选倍速。
