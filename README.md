# Obsidian Inspector

[English Documentation](./README.en.md)

让 **Antigravity**（以及 Cursor、Claude Code 等支持 MCP 的 AI 编程助手）直接连上正在运行的 **Obsidian 桌面端**，彻底告别“盲猜调 UI”。

用 AI 开发 Obsidian 插件或主题时，AI 默认看不到 Obsidian 里的真实界面和报错，改样式往往要反复截图贴给它。装上 **Obsidian Inspector** 后，AI 写完代码能自己完成完整闭环：

1. **热重载插件**：不用你手动去设置里开关插件，AI 改完代码直接让 Obsidian 重新加载目标插件。
2. **查 DOM 结构与实际 CSS**：抓取任意插件面板/弹窗的实时 DOM 树、元素坐标尺寸（`width` / `height` / `visible`）、计算样式、Obsidian CSS 变量（如 `--background-primary`），以及**具体是哪条样式表规则命中并覆盖了当前元素**。
3. **读控制台报错与警告**：实时捕获 `console.error`、`console.warn`、未捕获运行时异常（`window.error`）和未处理的异步 Promise 报错（`unhandledrejection`）。
4. **精准区域截图**：基于 Electron 原生渲染帧捕获（自动换算界面缩放比），对**指定插件区域**（或整个窗口）像素级截图，直接把图片传回给 AI 自己验收视觉效果。

---

## 为什么这么轻量？工作原理是什么？

```text
Antigravity / AI 编程助手
   │  MCP 标准协议 (Stdio JSON-RPC) 或 CLI 命令行
   ▼
mcp/server.mjs  （零 npm 依赖，单个原生 Node.js 脚本）
   │  本地回环 HTTP (127.0.0.1:27123，通过 ~/.obsidian-inspector/instances.json 自动发现)
   ▼
plugin/main.js  （运行在 Obsidian 内部的轻量探针插件）
```

- **零 `node_modules` 依赖**：不需要 `npm install`，不装几百 MB 的 Puppeteer/Playwright。
- **无需修改 Obsidian 启动方式**：平时怎么从桌面图标或 Mac Dock 打开 Obsidian 就怎么开，无需加 `--remote-debugging-port` 等调试启动参数。
- **仅限本机安全通信**：严格绑定 `127.0.0.1` 本地回环地址，绝不暴露到局域网；多开多个 Vault 窗口时会自动分配 `27123`～`27133` 空闲端口并按库名自动匹配。

---

## 快速安装指南（Windows & macOS）

> **前置条件**：电脑上已安装 **Node.js (v18 及以上)** 和 **Obsidian 桌面版**。

### Windows 安装步骤

1. **克隆仓库并运行一键安装脚本**（打开 PowerShell）：
   ```powershell
   git clone https://github.com/ethanpixar/Obsidian-Inspector.git
   cd Obsidian-Inspector

   # 自动识别当前打开的 Obsidian 库、复制并启用插件、同时写入 Antigravity 全局配置：
   .\scripts\install.ps1
   ```
   *(如果你有多个库，想手动指定某个 Vault 路径)*：
   ```powershell
   node .\scripts\install.mjs --vault "D:\MyObsidianVault" --antigravity
   ```

2. **在 Obsidian 中确认生效（仅首次需要）**：
   - 打开 Obsidian → **设置（Settings）→ 第三方插件（Community plugins）**，确保已关闭“安全模式”。
   - 按 `Ctrl + R` 重载一次 Obsidian（或在插件列表里确认 **Obsidian Inspector** 开关已打开）。
   - 看到 Obsidian 右下角状态栏出现绿点 **`● Inspector :27123`**，即表示内部桥接已启动。

3. **测试连接是否打通**：
   ```powershell
   node .\mcp\cli.mjs status
   ```
   输出包含 `"ok": true` 和你的 Vault 名称即代表大功告成！

---

### macOS 安装步骤

1. **克隆仓库并运行一键安装脚本**（打开终端 Terminal）：
   ```bash
   git clone https://github.com/ethanpixar/Obsidian-Inspector.git
   cd Obsidian-Inspector

   chmod +x scripts/install.sh
   ./scripts/install.sh
   ```
   - 脚本会自动读取 `~/Library/Application Support/obsidian/obsidian.json` 找到你在 Mac 上打开的库，完成插件安装与 Antigravity 全局配置。
   - 手动指定库路径：`node ./scripts/install.mjs --vault "$HOME/Documents/MyVault" --antigravity`
   - **多端同步库提示**：如果你的 Obsidian 库通过 Git / iCloud 在 Windows 和 Mac 间同步，`.obsidian/plugins/obsidian-inspector` 会随库自动同步（且已标记 `"isDesktopOnly": true`，在 iPad / 手机端会自动跳过不报错）。在另一台电脑上只需拉下本仓库跑一次 `./scripts/install.sh` 注册本地 MCP 路径即可。

2. **在 Obsidian 中确认生效（仅首次需要）**：
   - 在 Obsidian 中按 `Cmd + R` 重载窗口（或在 **Settings → Community plugins** 中确认 **Obsidian Inspector** 已开启），底部状态栏会出现 **`● Inspector :27123`**。
   - **macOS 权限说明**：本插件采用 Electron 内部渲染帧捕获（`webContents.capturePage`），**不需要**申请 macOS 的“屏幕录制”系统权限；截图时只要别用 `Cmd + H` 把 Obsidian 完全隐藏即可（放在后台被编辑器挡住也能正常截图和热重载）。

3. **测试连接是否打通**：
   ```bash
   node ./mcp/cli.mjs status
   ```

---

## 平时开发新插件时怎么用？

### 1. 新建的 Antigravity 项目需要重新配置吗？
**完全不需要。**  
安装脚本已经把 MCP 服务和工作流技能（Skill）装到了 Antigravity 的**全局配置目录**（`~/.gemini/config/`）：
- 全局 MCP 配置：`~/.gemini/config/mcp_config.json`
- 全局工作流技能：`~/.gemini/config/skills/obsidian-inspector/SKILL.md`

以后你在电脑任何位置新建插件项目，Antigravity 都会自动带上这 9 个 `obsidian_*` 工具和调试流程。

### 2. 开发新插件的推荐目录配合方式
Obsidian 加载插件时读取的是 `<你的库>/.obsidian/plugins/<你的插件ID>/`。你在开发自己的插件（比如 `my-plugin`）时，可以任选以下一种方式：
- **方式 A**：直接在 `<你的库>/.obsidian/plugins/my-plugin/` 里开发或把 `esbuild` / `vite` 输出目录指到这里；
- **方式 B**：代码放在独立目录（如 `D:\Code\my-plugin`），通过软链接（Windows `mklink /J` 或 macOS `ln -s`）链到 `.obsidian/plugins/my-plugin`。

### 3. 直接这样对 AI 说话即可
> “帮我把 `my-plugin` 设置面板里的按钮改成紧凑横排，改完构建后你自己热重载插件，看看控制台有没有报错，抓一下 DOM/CSS 和截图确认对齐没问题再告诉我。”

AI 就会自己依次调用：
`obsidian_reload_plugin` → `obsidian_get_logs` → `obsidian_get_workspace` / `obsidian_inspect_dom` / `obsidian_inspect_css` → `obsidian_screenshot`。

---

## 在其他 AI 客户端中使用（Cursor / Claude Desktop 等）

如果你不用一键脚本，或者想在 Cursor、Claude Desktop、Windsurf 中接入，只需在对应客户端的 MCP 配置文件中加入：

```json
{
  "mcpServers": {
    "obsidian-inspector": {
      "command": "node",
      "args": ["/你的绝对路径/Obsidian-Inspector/mcp/server.mjs"]
    }
  }
}
```
*(Windows JSON 路径示例：`"D:\\Code\\Obsidian-Inspector\\mcp\\server.mjs"`)*

---

## 提供的 MCP 工具一览（共 9 个）

| MCP 工具名 | 作用说明 |
| :--- | :--- |
| `obsidian_status` | 查看当前连接的 Vault 名称/路径、监听端口、视口尺寸、已缓存报错/警告数量 |
| `obsidian_list_plugins` | 列出当前库里安装的所有第三方插件及启用/加载状态 |
| `obsidian_reload_plugin` | 按 `pluginId` 热重载指定插件（自动识别新加的插件目录，并返回重载瞬间的报错日志） |
| `obsidian_get_workspace` | 列出当前打开的所有面板视图（View）、弹窗（Modal）、侧边栏按钮、状态栏元素及其 CSS 选择器 |
| `obsidian_inspect_dom` | 按 CSS 选择器抓取插件区域的 DOM 层级结构、属性、坐标宽高（是否可见）与核心计算样式 |
| `obsidian_inspect_css` | 查看目标元素的精确计算样式、CSS 变量值，以及所有命中的样式表规则（排查样式覆盖神器） |
| `obsidian_get_logs` | 读取或清空控制台 `error` / `warn` / `info` / `log` 及未捕获异常堆栈，支持按序号增量拉取 |
| `obsidian_screenshot` | 按 CSS 选择器对某个插件区域（支持 `padding` 留边）或整个窗口截图，同时保存 PNG 并向 AI 返回内联图片 |
| `obsidian_command` | 搜索或直接触发执行 Obsidian 命令（例如热重载后自动执行命令打开你的插件弹窗再截图） |

---

## CLI 命令行手动调试速查（可选）

除了通过 MCP 让 AI 自动调用，你或 AI 也可以随时在终端直接跑 `mcp/cli.mjs`：

```bash
# 1. 查看连接状态与已打开的 Vault 实例
node mcp/cli.mjs status

# 2. 热重载某个插件（顺带重载 CSS 代码片段可加 --css）
node mcp/cli.mjs reload my-plugin-id

# 3. 查看当前工作区打开了哪些视图与对应选择器
node mcp/cli.mjs workspace

# 4. 检查某个插件容器的 DOM 树（--depth 控制层级，--html 输出原始 HTML）
node mcp/cli.mjs dom ".workspace-leaf.mod-active" --depth 3

# 5. 检查元素的 CSS 属性、CSS 变量与样式表覆盖规则
node mcp/cli.mjs css ".my-plugin-view" --props "display,gap,padding,--background-primary"

# 6. 查看最近的报错与警告（加 --clear 可清空历史日志）
node mcp/cli.mjs logs --levels error,warn

# 7. 对指定插件区域截图（外扩 8px 留边，保存到 ./preview.png）
node mcp/cli.mjs screenshot ".my-plugin-view" --padding 8 --out ./preview.png

# 8. 搜索或执行 Obsidian 命令
node mcp/cli.mjs command --filter "my-plugin"
node mcp/cli.mjs command "my-plugin:open-modal"
```

---

## 如何彻底卸载 / 清理？

本工具不写系统注册表、不装开机自启后台服务，全部文件只涉及 3 处位置。想卸载时一键运行脚本即可全自动清干净：

### 一键卸载命令

**Windows (PowerShell)**：
```powershell
cd D:\Code\Obsidian-Inspector
.\scripts\uninstall.ps1
```

**macOS / Linux (Terminal)**：
```bash
cd Obsidian-Inspector
chmod +x scripts/uninstall.sh
./scripts/uninstall.sh
```
*(想先预览会删哪些文件而不真正执行，可加 `--dry-run`：`node scripts/uninstall.mjs --dry-run`)*

### 手动清理对照清单（共 3 处）

1. **Obsidian 插件目录**：在 Obsidian **设置 → 第三方插件** 中找到 **Obsidian Inspector** 点卸载（或直接删除 `<你的库>/.obsidian/plugins/obsidian-inspector/`）。
2. **Antigravity 全局配置**：
   - 删除 `~/.gemini/config/mcp_config.json` 里的 `"obsidian-inspector"` 字段；
   - 删除 `~/.gemini/config/skills/obsidian-inspector/` 文件夹。
3. **端口记录小文件 & 源码目录**：删除 `~/.obsidian-inspector/` 文件夹以及本地克隆的 `Obsidian-Inspector` 仓库目录即可。

---

## 常见问题（FAQ）

- **Q：提示 `Cannot connect to Obsidian Inspector at http://127.0.0.1:27123` 怎么办？**  
  A：确认 Obsidian 桌面端正处于打开状态，且在 **设置 → 第三方插件** 中已开启 **Obsidian Inspector**（右下角状态栏有 `● Inspector :27123`）。首次用脚本安装后按一次 `Ctrl + R`（Mac 为 `Cmd + R`）即可加载。
- **Q：同时打开了两个 Obsidian 库会冲突吗？**  
  A：不会。第二个库会自动顺延绑定到 `27124` 端口，并登记在 `~/.obsidian-inspector/instances.json` 中；MCP 工具支持传 `vault: "库名"`（CLI 支持 `--vault "库名"`）精准指定目标库，不传时默认连接最近活跃的库。
- **Q：截图出来是空白或报错元素尺寸为 0？**  
  A：请确保目标插件面板当前已在界面上展开（如果插件需要点命令才能打开，可先让 AI 调 `obsidian_command` 打开它），且 Obsidian 窗口没有被彻底隐藏（若处于最小化状态，插件截图时会自动恢复窗口完成渲染捕获）。

---

## License

MIT
