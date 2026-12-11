# html-video

给 HTML 视频加上可拖动的进度条、按镜头排列的缩略图、同步口播稿和按当前倍速导出的 MP4 按钮。播放器按素材宽高比选择布局，刷新后恢复进度、倍速和区域尺寸。适用于支持本地 Agent Skills 的工具。

## 发给你的 Agent

> 帮我从 https://github.com/3fxa/html-video 安装 html-video Skill 到你当前使用的个人技能目录，确认你能发现并使用它。

安装完成后可以说「用 html-video 做一个带中文口播的 30 秒竖屏视频」。预览、播放和成片生成的接入方式见 [SKILL.md](SKILL.md)。

## Agent 安装步骤

1. 根据当前运行的工具和配置确定用户级技能目录。自定义目录或活动 profile 优先。在 WSL、容器或远程会话中，使用 **Agent 所在环境**的目录。
2. 将本仓库完整安装为该目录下的 `html-video`。有 Git 时，创建父目录后执行 `git clone https://github.com/3fxa/html-video.git "<目标绝对路径>"`。也可以下载 GitHub 的源码 ZIP，解压并将含 `SKILL.md` 的那层目录命名为 `html-video`。在 Windows 使用实际用户主目录展开后的路径。
3. 若已安装，检查目标目录和来源。来自本仓库且工作区干净时可运行 `git -C "<目标绝对路径>" pull --ff-only`。已有本地修改或来源不同时先向用户说明，保留其文件。
4. 确认 `<技能目录>/html-video/SKILL.md`、`assets/player.js` 和 `scripts/preview.py` 可读，再通过当前工具的技能列表或技能加载机制检查 `html-video`。宿主需要重新发现技能时刷新列表或新开会话。

| 当前 Agent | 常见的用户级安装位置 | 官方说明 |
| --- | --- | --- |
| Claude Code | `~/.claude/skills/html-video/` | [Claude Code skills](https://code.claude.com/docs/en/skills) |
| Codex | `~/.agents/skills/html-video/` | [Codex skills](https://developers.openai.com/codex/skills) |
| OpenCode | `~/.config/opencode/skills/html-video/`，也可复用已装在 `~/.agents/skills/` 的副本 | [OpenCode skills](https://opencode.ai/docs/skills/) |
| Hermes Agent | 活动 profile 的 `skills/html-video/`，默认 `~/.hermes/skills/html-video/` | [Hermes skills](https://hermesagent.com/docs/user-guide/features/skills) |

仓库根目录就是技能目录。请保留 `assets/` 和 `scripts/`。其他支持 `SKILL.md` 的宿主可按各自的技能发现规则安装。

## 运行环境

- **安装技能**只需 Git 或 ZIP 解压工具。生成的播放器使用现代浏览器的 HTML、CSS 和 JavaScript。
- **本地预览与热更新**使用 Python 3.9 或更高版本，只依赖标准库。macOS 和 Linux 通常用 `python3`，原生 Windows 可用 `py -3` 或指向 Python 3 的 `python`。服务输出预览链接，Agent 可在宿主预览面板或浏览器打开。远程运行时可通过宿主的端口转发访问。
- **制作 MP4 导出数据**另需 PATH 中可用的 FFmpeg、ffprobe 和影片的 H.264 母版。可用 `ffmpeg -version` 和 `ffprobe -version` 检查。观看已生成的预览、下载已打包的 MP4 只需浏览器。

本项目使用 [MIT 许可证](LICENSE)。
