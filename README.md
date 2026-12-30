<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/readme/cover-night.webp">
    <img src="assets/readme/cover-day.webp" alt="CollabDocs · 一起写，就在此刻" width="100%">
  </picture>
</h1>

**CollabDocs** 是免登录的在线文档工作室。和朋友一起写游记，做成配音短片，再用手机遥控放映。

[在线体验](https://150.158.48.172/) · [本地运行](#本地运行) · [协作写作](#一起写一篇旅行手记) · [制作短片](#把文档做成短片) · [多人放映](#多人放映) · [分支阅读](#沉浸阅读)

## 一起写一篇旅行手记

1. 点「新建文档」，输入《三城手记》，按 Enter。把第一站的城市名设为标题，写下一句旅途见闻。
2. 打开「分享」，选「可编辑」，点「生成可编辑链接」。把链接复制到同一台电脑的隐私窗口，就能体验第二位访客的视角。
3. 等两个窗口都显示「实时协作已连接」，在第二个窗口补一句话。回到第一个窗口，正文会同步更新，无需刷新。

只有空间所有者和管理员能生成分享链接，链接七天内有效。只想让朋友阅读时，选「仅查看」并生成只读链接。拿到链接的人拥有相应权限，请只发给可信的人。

![两位作者协作编辑《三城手记》，橙色光标标出苏木正在编辑的位置](assets/readme/collaboration.webp)

## 把文档做成短片

打开文档，点击「演示与成片」。用标题划分场景，每幕可设置 2 到 15 秒，全片最多 12 幕、60 秒。调整顺序、文字、转场和字幕都不会改动原文。

![《三城手记》按标题分成三幕，旅行地球显示杭州到东京的航线，右侧可编辑分镜和录制配音](assets/readme/travel-film.webp)

- 图文和 3D 展厅可展示文档插图。3D 立体书使用山景插画。旅行地球可从标题和正文节选识别城市，也能在「本幕地点」指定城市。相邻两幕都有地点时，默认转场会显示航线。
- 「全文提词器」滚动显示原文。「录制配音」按幕录音，需要浏览器麦克风权限。动态字幕按每幕时长显示正文节选，不会转写语音。
- 「保存草稿」在当前浏览器按访客和文档保存一份草稿，包含配音，再次保存会覆盖同一份。换设备或清除站点数据后无法取回。下载视频可用支持编码的 Chrome 或 Edge，输出 MP4 或 WebM。

## 多人放映

在同一篇文档中打开「演示与成片」→「同步演示」。编辑者可开始主讲，其他人可跟随观看。用手机打开可编辑链接，申请遥控。主讲人核对手机编号并允许后，即可遥控翻页、播放或用触控板指示位置。

<p align="center">
  <img src="assets/readme/gallery.webp" width="520" alt="主讲画面中的 3D 展厅，红色激光点指向画中的山峰">
  <img src="assets/readme/remote.webp" width="282" alt="已配对的手机遥控面板，包含翻页、播放按钮和激光笔触控板">
</p>

跟随时，各设备用打开演示时的原文绘制画面。同步内容包括模板、画面方向、视角、进度和激光笔位置。主讲人修改的分镜文字、手选地点和配音留在本机。要完整分享这些修改，请导出视频。

## 沉浸阅读

点击「沉浸阅读」，按标题浏览章节。给故事加一个岔路口，读者就能决定下一章去哪儿。

把「森林」设为章节标题，再在另一章单独写一行 `【循着铃声去森林】→ 森林`。重新打开阅读，点击「循着铃声去森林」即可跳转，也可以返回上次选择。

<p align="center">
  <img src="assets/readme/story-choice.webp" width="396" alt="浅色阅读模式下的「山口的岔路」，读者可选择去森林或小镇">
  <img src="assets/readme/story-forest.webp" width="396" alt="跳转到「森林」后的夜间阅读界面，右上角可返回上次选择">
</p>

## 本地运行

准备 Node.js 22.12 或更高版本、pnpm 9.15.9 和 Docker Compose。在全新克隆的仓库根目录用 Bash 运行以下命令。示例配置仅供本地开发，迁移命令会初始化本机的 CollabDocs 数据库。

```bash
pnpm install --frozen-lockfile
docker compose --env-file .env.example build minio minio-init
docker compose --env-file .env.example up -d --wait postgres minio
docker compose --env-file .env.example run --rm minio-init

set -a
source .env.example
set +a
export INTERNAL_WEB_URL=http://localhost:3000
pnpm --filter @collabdocs/shared build
pnpm --filter @collabdocs/db build
pnpm --filter @collabdocs/db db:migrate:deploy
pnpm --parallel --filter @collabdocs/web --filter @collabdocs/realtime dev
```

打开 [本地工作区](http://localhost:3000)，首次进入会看到「欢迎来到 CollabDocs」。如果能打开页面却看不到同伴的输入，先检查[实时服务](http://localhost:1234/health/ready)是否就绪。默认本机地址只适合同一台电脑上的两个窗口，手机遥控需要手机也能访问的站点。

## 作者

念安 / dandan1232

## 许可证

本项目采用 [MIT License](LICENSE) 开源许可证。

## 自动交付

GitHub Actions 会在拉取请求和 `main` 分支提交上运行完整质量检查。发布和部署
需要在 Actions 的 Delivery 工作流中手动点击 Run workflow（`workflow_dispatch`）。
手动运行的检查通过后，工作流会把 `web`、`realtime` 和 `migrate` 镜像发布到 GHCR，
再由 GitHub 下载带 Git commit SHA 的固定版本，通过 SSH 传送到生产服务器并导入。
传送使用 8 路并行连接，导入前校验完整归档，导入后核对各镜像 ID。
服务器已导入该版本时不会重复下载；手动部署缺少的版本时仍会从 GHCR 拉取。

MinIO 的官方预编译镜像已无法下载。首次在没有旧镜像的环境运行时，先执行
`docker compose build minio minio-init`，从官方源码构建项目锁定的 MinIO 和 mc
版本。自动测试会执行这一步；现有生产服务器继续使用已缓存的同版本镜像。

在 GitHub 的 `production` Environment 中配置以下 5 个必需 Secrets：

- `DEPLOY_HOST`：生产服务器地址。
- `DEPLOY_USER`：拥有部署目录和 Docker 权限的 SSH 用户。
- `DEPLOY_SSH_KEY`：部署专用私钥。
- `DEPLOY_KNOWN_HOSTS`：由 `ssh-keyscan` 获取并人工核验的服务器主机指纹。
- `COLLABDOCS_BASE_URL`：生产站点 HTTPS 地址，用于部署后冒烟检查。

当前 GHCR 镜像公开，服务器可以匿名拉取。私有镜像需要同时配置以下可选 Secrets，
只填写其中一项会使配置检查失败：

- `GHCR_USERNAME`：服务器拉取 GHCR 镜像所使用的 GitHub 用户名。
- `GHCR_READ_TOKEN`：仅授予 `read:packages` 的 GitHub token。

可选 Variables：`DEPLOY_PATH`（默认 `/opt/collabdocs`）和
`DEPLOY_SSH_PORT`（默认 `22`）。现有生产服务器应设置
`DEPLOY_PATH=/home/ubuntu/collab-docs`，与实际部署目录一致。
服务器的 `DEPLOY_PATH/.env` 继续保存生产环境变量和数据库、对象存储凭据，
不上传到 GitHub。

首次从本地镜像切换到 GHCR 前，先备份原 Compose 配置并记录现有镜像 ID。
首次部署没有上一 GHCR 版本可自动回滚，失败时应使用原配置和本地镜像手动恢复。
部署流程保留服务器上的旧镜像和 `CollabDocs-*.tar`、`CollabDocs-*.tar.gz` 归档，
不自动清理。
确认无需旧备份后，可手动运行 `scripts/deploy-production.sh cleanup`。
GHCR 每周自动保留每个服务最近 10 个镜像版本。
