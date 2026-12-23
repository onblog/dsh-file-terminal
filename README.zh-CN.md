<div align="center">

<img src="icon.svg" width="76" height="76" alt="dsh-file-terminal 图标">

# dsh-file-terminal · 文件与终端

**DeepSeek Harness 里的文件工作台：浏览、编辑、开终端、发只读链接，不用先开一个对话。**

🇨🇳 中文 · 🇺🇸 <a href="README.md">English</a>

`dsh-file-terminal` · DSH `^0.3.0-rc.4` · macOS / Linux / Windows · AGPL-3.0-only

<img src="https://raw.githubusercontent.com/onblog/dsh-file-terminal/main/docs/images/workbench-zh.png" alt="FileTerminal 文件与终端：上方文件管理、下方终端" width="900">

</div>

---

dsh-file-terminal 在 DSH 侧栏加一个「文件」入口。打开后是一屏工作台：上半部分管理文件，下半部分是交互式 shell，中间的分隔条可以拖动。它就是一个普通的 DSH 组合包——装进 profile、重启，入口就在那里。

## 功能

- **浏览用户目录**：目录树、面包屑、后退 / 前进、当前目录搜索、隐藏文件开关、图标 / 列表两种视图、可拖动目录侧栏，并记住上次浏览的目录。
- **编辑文本**：UTF-8 查看与编辑（≤ 2 MB）、语法高亮、以读取时的修改时间作冲突基线、临时文件 + 原子替换。
- **文件操作**：新建文件夹、重命名、应用内确认弹窗删除、拖拽多文件上传（单个 ≤ 20 MB、同名不覆盖）、图片预览（png / jpg / jpeg / gif / webp / bmp / ico / svg / avif）。
- **列表视图显示大小**：文件显示自身大小，文件夹递归汇总内容大小，自动使用 B / KB / MB / GB / TB 单位；扫描有上限，出现 `≥` 表示部分内容未能读取。
- **解压压缩包**：zip、tar、tar.gz / tgz、单文件 gz，解压到同目录同名文件夹。拒绝绝对路径、`..` 越界与符号链接条目；条目 ≤ 5000、单文件 ≤ 50 MB、总解压体积 ≤ 200 MB；目标已存在时拒绝覆盖，失败自动清理。
- **内置终端**：xterm.js 前端接宿主 PTY 服务，多标签、清屏、放大 / 收起、高度可拖动。安装时不需要编译任何原生模块。
- **切换不重载**：去别的侧栏页面再回来，目录、滚动位置、打开的弹窗和终端会话都保持原样，不用重新进入目录，终端也不会重开。
- **宿主主题**：工作台与终端复用 DSH 当前的背景、表面、边框、文字与链接 token，跟随明暗切换及 token 覆盖。
- **只读文件链接**：`dsh-file-terminal share <文件>` 或「链接」按钮生成免登录地址，按请求实时读取，支持 `HEAD` 与单段 `Range`，文本、图片、HTML、PDF、音视频可直接预览。
- **交给 Agent**：CLI 路径、用户目录与对外地址注册进宿主 shell 环境与系统提示词，模型在用户要求交付文件链接时可直接调用。
- **中英双语**：面板与两个页面的文案跟随宿主全局语言，CLI 帮助跟随 `LANG`。

## 环境要求

| 项目 | 要求 |
| --- | --- |
| 宿主 | DSH `^0.3.0-rc.4`（`engines.dsh` 与 `dsh.engines.dsh` 同时声明；已在 0.3.0-rc.4 实测，覆盖后续 0.3.x 版本） |
| Node.js | `>=20` |
| 操作系统 | macOS、Linux、Windows（`dsh.bundle.platforms`：`darwin`、`linux`、`win32`） |
| 终端 | 复用宿主 `subprocess` 服务，PTY 由 DSH 自带 |
| 安装期构建脚本 | 无 |

平台差异：

- **shell**：优先 `DSH_FILE_TERMINAL_SHELL`，其次宿主登录 shell，最后平台默认值。POSIX 家族 shell 以登录模式（`-l`）启动；`cmd.exe` 与 PowerShell 不传 `-l`。
- **路径**：每个请求都解析真实路径并检查是否仍在用户目录内。POSIX 的 `O_NOFOLLOW` / `O_NONBLOCK` 在 Windows 上自动退化；Windows 保留设备名、非法字符与 NTFS 备用数据流继续拦截。
- **下载**：三个平台都支持 `HEAD` 与 `Range`。

## 安装

### 从 npm 安装（推荐）

```bash
dsh plugin --profile web add dsh-file-terminal
dsh --profile web --dump-config   # 能看到 dsh-file-terminal 这一层即安装成功
dsh --profile web                 # 重启宿主，侧栏出现「文件」
```

### 从 GitHub 安装（锁定 commit）

```bash
dsh plugin --profile web add "github:onblog/dsh-file-terminal#<commit>"
```

仓库里是可直接运行的 JavaScript，git 安装不需要 `prepare` 构建。

### 从本地目录安装

```bash
dsh plugin --profile web add ./dsh-file-terminal
```

### 卸载

```bash
dsh plugin --profile web remove dsh-file-terminal
```

## 使用

1. 侧栏点「文件」。工作台默认落在用户主目录，并回到上次浏览的文件夹。
2. 选中文件后出现「重命名 / 查看 / 编辑 / 删除 / 链接」；文件夹只有重命名和删除。
3. 点「上传」或从访达 / 资源管理器把文件拖到文件区。同名文件不会覆盖，单个文件上限 20 MB。
4. 终端随页面在用户主目录启动。拖动分隔条调整高度，或用终端自己的放大 / 收起按钮。
5. 「链接」弹出完整的只读地址。隐藏路径、私钥与常见凭据文件名会被拒绝。

### 命令行

```bash
dsh-file-terminal share ~/workspace/report.html --json          # {"url":"https://example.com/dsh-file-terminal/raw/workspace/report.html"}
dsh-file-terminal share ~/workspace/report.pdf --base-url https://example.com/
node "$DSH_FILE_TERMINAL_CLI" share ~/workspace/report.md --json # 在宿主终端用插件当前代码
```

实例地址依次取 `--base-url`、`DSH_FILE_TERMINAL_BASE_URL`、宿主对外地址；不落盘。

### 环境变量

| 变量 | 说明 |
| --- | --- |
| `DSH_FILE_TERMINAL_CLI` | CLI 入口绝对路径，插件注册到宿主 shell 环境 |
| `DSH_FILE_TERMINAL_HOME` | 允许浏览与分享的用户目录 |
| `DSH_FILE_TERMINAL_BASE_URL` | 生成分享链接使用的对外地址 |
| `DSH_FILE_TERMINAL_SHELL` | 指定终端 shell（例如 Windows 上的 PowerShell、Git Bash） |

### 插件配置

需要把根目录换到别处时，给 bundle 行加一个可选的 `home`：

```yaml
- id: dsh-file-terminal
  name: dsh-file-terminal
  config:
    home: /srv/workspace
```

## HTTP 接口

所有路由都挂在宿主同一端口。`/dsh-file-terminal/api/*` 与终端 WebSocket 需要宿主登录态；`/dsh-file-terminal/raw/*` 按设计免登录。

| 方法与路径 | 说明 |
| --- | --- |
| `GET /dsh-file-terminal` | 文件工作台页面 |
| `GET /dsh-file-terminal/terminal` | 终端页面 |
| `GET /dsh-file-terminal/api/home` | 用户目录绝对路径 |
| `GET /dsh-file-terminal/api/tree?path=` | 列出目录：`{ home, path, entries }` |
| `GET /dsh-file-terminal/api/read?path=` | 读取 UTF-8 文本：`{ content, size, mtimeMs }` |
| `GET /dsh-file-terminal/api/preview?path=` | 只读图片预览（需登录） |
| `GET /dsh-file-terminal/api/link?path=` | 生成只读链接：`{ url }` |
| `POST /dsh-file-terminal/api/write` | `{ path, content, expectedMtime }` |
| `POST /dsh-file-terminal/api/mkdir` | `{ path, name }` |
| `POST /dsh-file-terminal/api/rename` | `{ path, name }` |
| `POST /dsh-file-terminal/api/remove` | `{ path }` |
| `POST /dsh-file-terminal/api/upload` | `{ path, name, data }`，`data` 为 base64 |
| `POST /dsh-file-terminal/api/extract` | `{ path }` |
| `GET /dsh-file-terminal/raw/<相对路径>` | 只读链接，支持 `HEAD` 与单段 `Range` |
| `WS /dsh-file-terminal/terminal/ws` | 终端输入输出，消息 `{type:"input"|"resize"}` |

`path` 一律是相对用户目录的路径，空字符串表示用户目录本身。

## 安全边界

- 文件接口与终端 WebSocket 使用宿主 WebServer 的 `auth: 'required'` 策略；工作台页面、静态资源与只读文件链接显式匿名。不接受客户端指定其他根目录。
- 所有路径都会解析真实路径并检查是否仍在用户目录内。写入使用临时文件 + 原子替换；读取与分享在平台支持时使用 `O_NOFOLLOW`。
- 分享链接拒绝隐藏路径、私钥与常见凭据文件名。该规则按文件名拦截，无法识别内容中的秘密，**分享前仍需确认文件适合对外提供**。
- HTML / SVG 分享使用 CSP `sandbox allow-scripts`，脚本拿不到宿主同源身份。
- **分享链接本身免登录**：任何能访问该实例网络的人拿到链接即可读取文件。请只在可信网络使用，或在反向代理层追加访问控制。dsh-file-terminal 更适合运行在 `127.0.0.1` 或带认证的反向代理之后。

## 目录结构

```text
lib/
  index.js     插件入口：路由、页面、终端与分享能力注册
  api.js       文件接口的 HTTP 处理层
  files.js     用户目录文件服务（路径校验、名称规则、有界并发列目录）
  share.js     只读链接与预览：敏感路径规则、MIME、Range、CSP、打开标志
  archive.js   压缩包解压：格式识别、路径校验、体积上限
  shell.js     跨平台 shell 选择
  terminal.js  终端 WebSocket 与宿主 subprocess 服务的桥接、xterm 静态资源
  client.js    宿主侧栏入口与主面板（iframe + 可拖分隔条 + 语言同步）
  cli.js       dsh-file-terminal share 命令行
public/        文件工作台与终端页面、页面文案字典
locale/        插件元数据（标题、描述、详情文档路径）
detail/        插件详情文档（中英）
test/          单测（不依赖原生模块）
scripts/
  verify.mjs   发布前一致性自检
```

插件只使用宿主公开扩展点：`webServer.register` / `registerUpgrade`（含 `auth` 策略）、`slots`、`shellEnv`、`systemPrompt`、`subprocess`。

## 开发与测试

```bash
npm install        # 纯 JavaScript 依赖
npm test           # node --test：路径越界、符号链接、分享规则、路由与三平台分支
npm run verify     # 清单、语言包、详情文档、图标一致性
npm run check      # 以上两项
dsh plugin --profile dev add .
```

CI 在 Ubuntu、macOS、Windows 上跑 Node 20 与 22，并检查打包文件清单。

改包名时必须同步改三处：`package.json` 的 `name`、`lib/client.js` 里 `__ModuleLoader__.load` 的 `id`（必须与包名完全一致）、`cordis.patch.yml` 中插件行的 `name`。

## 尚未实现

- 上传仍是单请求 base64（单个 20 MB 上限），没有流式或分片。
- 超大目录没有虚拟滚动，只有有界并发 stat。
- 文件操作不支持多选、拖拽移动、跨目录复制。
- 终端刷新即断，没有会话保持。
- 服务端错误文案只有中文，英文界面按状态码显示通用提示。

## 第三方组件

| 组件 | 许可证 | 用途 |
| --- | --- | --- |
| [xterm.js](https://github.com/xtermjs/xterm.js) | MIT | 终端渲染 |
| [@xterm/addon-fit](https://github.com/xtermjs/xterm.js) | MIT | 终端尺寸适配 |
| [highlight.js](https://github.com/highlightjs/highlight.js) | BSD-3-Clause | 代码高亮 |
| [ws](https://github.com/websockets/ws) | MIT | WebSocket 服务端 |
| [adm-zip](https://github.com/cthackers/adm-zip) | MIT | zip 解压 |
| [node-tar](https://github.com/isaacs/node-tar) | ISC | tar / tar.gz 解压 |

这些包从 npm 安装、不随仓库分发，版权与许可证归各自作者所有。

## 许可证

Copyright (C) 2026 Martin。

本项目以 [GNU Affero General Public License v3.0 only](LICENSE)（`AGPL-3.0-only`）发布。你可以自由使用、修改和再分发；通过网站提供修改版时，必须同时以同一许可证提供源代码，且不提供任何担保。

如果无法遵守 AGPL（例如闭源分发，或托管修改版但不公开源码），可以单独洽谈商业授权。请通过 [GitHub](https://github.com/onblog) 联系作者。
