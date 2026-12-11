---
name: html-video-preview
description: 制作或改造带横竖屏预览、同步口播稿和倍速 MP4 导出的 HTML 视频播放器。
---

# html-video-preview

复用项目的字体、素材和影片时钟，给现有画面接入随包播放器。横竖屏共用一套控件，布局、缩放、倍速吸附、镜头条和进度恢复均由播放器处理。

## 接入画面和口播

把 `assets/` 复制到影片目录，在 HTML 中引入 `assets/player.css` 和 `assets/player.js`。传入的 `frame` 是包住画面的元素；播放器读取其中 Canvas 或视频的原生宽高。纯 DOM 动画传 `aspectRatio`，如 `9/16`。

```js
const ui = HVP.mount(root, {
  frame, title, duration, shots, cues,
  seek: t => seekSource(t),
  toggle: () => togglePlayback(),
  rate: n => changePlaybackRate(n),
  exportVideo: HVP.packedExport('./export-data/')
})
// 等媒体、字体和首帧就绪后调用
ui.ready()
// 在播放、暂停、跳转和结束时同步
ui.update(sourceSeconds, isPlaying)
```

- 时间统一用原片秒数。有口播时以音频的 `currentTime` 为准，静音动画可用单调时钟。倍率只应用一次，音频保持音调。`rate` 会在挂载期间调用。
- `shots` 按顺序覆盖全片，每项为 `{start,end,thumb}`，缩略图取自真实画面。连续项目滚动等同一场景共用 `sceneId`，字幕或卡片变化沿用该镜头。需要切镜时设置 `newShot: true`。
- `cues` 是按实际录音对齐并升序排列的 `{start,end,text}`，覆盖完整口播；无口播传 `[]`。
- 保持页面路径和播放器 ID 稳定以恢复上次进度，也可指定 `storageKey`。需要先绘制恢复帧时，定位并绘制 `ui.initialTime`，再调用 `ui.ready(ui.initialTime)`。

## 预览与导出

以下命令从技能安装目录运行，将 `/path/to/project` 换为影片目录。用 Python 3.9+ 启动 localhost 热更新预览，沿用同一项目的端口和页面地址。默认在宿主预览面板打开（Codex 桌面端用右侧），终端提供 URL，远程会话使用转发地址。

```sh
python3 scripts/preview.py "/path/to/project/video.html" --port 8765
```

保留独立的纯画面渲染入口。按原始画幅和固定帧率生成从零开始、无界面的 H.264 静音母版（`-bf 0`）。在影片目录生成与上面路径对应的导出数据，无口播时省略 `--voice`。

```sh
python3 scripts/pack_export.py --video "/path/to/project/master.mp4" --voice "/path/to/project/narration.wav" --output "/path/to/project/export-data"
```

也可接入项目已有的 `exportVideo(rate, report)`，从第一帧按所选倍速导出完整画幅，返回 `video/mp4` Blob。修改影片后同步更新受影响的母版、导出数据、缩略图和时间点。验证跳转与口播同步，并实际下载 MP4，用 ffprobe 核对画幅、音轨和时长（原片时长 ÷ 倍速）。
