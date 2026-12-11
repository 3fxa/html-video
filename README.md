# html-video

为 HTML 视频提供横竖屏预览、镜头时间轴、同步口播稿，以及按当前倍速导出 MP4 的按钮。

**把这句话发给你的 Agent 即可安装**（需要仓库访问权限）。

> 帮我从 https://github.com/3fxa/html-video 安装 html-video 到你的个人技能目录，并确认能加载它。

装好后可以说「用 html-video 做一个带中文口播的 30 秒竖屏视频」。

## 安装位置

将整个仓库克隆或解压为技能目录下的 `html-video/`。使用 Agent 所在系统的主目录，自定义目录或活动 profile 优先。

| Agent | 默认用户技能目录 |
| --- | --- |
| [Codex](https://developers.openai.com/codex/skills) | `~/.agents/skills/` |
| [Claude Code](https://code.claude.com/docs/en/skills) | `~/.claude/skills/` |
| [OpenCode](https://opencode.ai/docs/skills/) | `~/.config/opencode/skills/`，也支持 `~/.agents/skills/` |
| [Hermes](https://hermesagent.com/docs/user-guide/features/skills) | `~/.hermes/skills/` |

安装后在宿主技能列表确认 `html-video`，必要时新开会话。同源且无本地改动的 Git 副本可用 `git pull --ff-only` 更新。

本地热更新预览需要 Python 3.9+（Windows 可用 `py -3`），制作 MP4 导出数据还需要 FFmpeg 和 ffprobe。播放和下载已打包的影片只需现代浏览器。[接入说明](SKILL.md) · [MIT 许可证](LICENSE)
