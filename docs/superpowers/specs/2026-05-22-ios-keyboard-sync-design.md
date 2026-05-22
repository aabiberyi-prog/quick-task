# QuickTask iOS 键盘同步设计

日期：2026-05-22

## 目标

为 QuickTask 增加 iOS 端配套能力，让用户在 iPhone 的输入场景里使用 QuickTask 的复制内容，重点目标 App 包括微信、1688 商家版、拼多多商家版和抖店。

第一版必须同时支持三类内容来源：

- iPhone 当前剪贴板。
- 电脑端 QuickTask 复制内容列表。
- Windows 系统剪贴板当前文本或图片。

本阶段只交付设计方案和分阶段实施计划，不实现应用代码。

## 已确认需求

- iOS 形态：QuickTask iOS App + 第三方键盘扩展。
- 键盘权限：用户接受启用自定义键盘，并开启“允许完全访问”。
- 主要流程：在目标 App 输入时切到 QuickTask 键盘，搜索或选择复制内容，然后插入文字或复制图片。
- 文字行为：选中文字后，通过键盘扩展插入当前输入框。
- 图片行为：选中图片后复制到 iOS 剪贴板，用户在目标 App 手动粘贴或发送。
- 图文混合行为：点击一条同时包含文字和图片的内容时，先插入文字，再复制第一张图片到 iOS 剪贴板。
- 多图行为：键盘里显示图片缩略图，用户点哪张就复制哪张。
- 目标场景：客服/聊天窗口和表单图片上传都在第一版范围内。
- iOS 管理能力：iOS App 可以新增、编辑、删除复制内容；键盘只负责使用内容。
- 桌面平台：第一版先支持 Windows，架构保留以后扩展到 macOS/Linux 的可能。
- NAS 部署：同步服务部署在用户的群晖 DS225+，通过 Container Manager/Docker 运行。
- 公网访问：通过 Cloudflare Tunnel 和用户自己的域名提供 HTTPS 入口。
- 配对方式：不做完整账号系统，使用一次性配对码和设备 token。
- 数据保留：复制内容列表长期保存；系统剪贴板只保存最新一条共享值。
- 设备可见性：所有绑定设备共享同一套复制内容和最新剪贴板。
- 设备管理：iOS App 和桌面端都能查看已绑定设备并解绑。
- Windows 剪贴板同步：默认自动同步文本和图片，可在设置或托盘里关闭，并保留手动“同步当前剪贴板”入口。
- iOS 剪贴板同步：键盘打开时显示当前 iPhone 剪贴板卡片，并把 iPhone 当前剪贴板同步回共享剪贴板；第一版不做 iPhone 剪贴板历史。
- 搜索范围：只搜索标题和正文文本。
- 冲突处理：后保存覆盖先保存。
- 图片限制：沿用现有桌面端规则，单张最多 10 MB，每条最多 20 张。
- 数据规模：按复制内容 5000 条以内、图片总量 50 GB 以内设计。
- 离线能力：iOS 缓存最近 200 条文本和最近使用图片；没网时可继续使用已缓存内容。
- iOS 键盘 UI：优先紧凑，尽量像候选词栏/紧凑列表，少占屏幕。第一版只验收 iPhone，不专门验收 iPad。
- 云端存储安全：第一版不做端到端加密。必须使用 HTTPS 传输；服务端明文存储已被接受。

## 明确的 iOS 限制

iOS 第三方键盘通常可以向当前输入框插入文本，但不能通用地把图片直接发送到任意 App，也不能替目标 App 点击“发送”按钮。因此第一版采用可行流程：

1. 用户在 QuickTask 键盘里点击图片。
2. QuickTask 把图片写入 iOS 剪贴板。
3. 用户在目标 App 里手动粘贴或发送。

参考：Apple 的 Custom Keyboard 文档说明了键盘扩展模型和宿主 App 限制：  
https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/CustomKeyboard.html

## 总体架构

系统由四个主要部分组成：

- Windows QuickTask 桌面端。
- 群晖 NAS 上的 QuickTask 同步服务。
- QuickTask iOS 宿主 App。
- QuickTask iOS 键盘扩展。

Cloudflare Tunnel 提供公网 HTTPS 入口。同步服务用 SQLite 保存元数据，用 NAS 文件目录保存图片原图和缩略图。

```mermaid
flowchart LR
  Desktop["Windows QuickTask"] --> Tunnel["Cloudflare Tunnel HTTPS"]
  IOSApp["QuickTask iOS App"] --> Tunnel
  Keyboard["iOS Keyboard Extension"] --> AppGroup["iOS App Group Cache"]
  IOSApp --> AppGroup
  Tunnel --> API["NAS Sync Service"]
  API --> DB["SQLite Metadata"]
  API --> Files["Image Files on NAS"]
  Desktop --> PCClip["Windows Clipboard"]
  Keyboard --> IOSClip["iOS Clipboard"]
```

## 组件职责

### Windows QuickTask

- 保留现有任务和复制内容 UI。
- 增加同步配置和配对流程。
- 增加设备列表和解绑操作。
- 同步复制内容的新建、更新、删除、排序。
- 上传复制内容里的图片到 NAS 服务。
- 读取 Windows 系统剪贴板文本和图片。
- 默认自动同步最新 Windows 剪贴板。
- 提供手动同步当前 Windows 剪贴板的入口。
- 允许从设置或托盘菜单关闭自动剪贴板同步。
- 同步服务不可用时，保留本地桌面端可用性。

当前 Tauri 剪贴板插件已经支持读取文本和图片，后续 Windows 剪贴板同步可以基于它扩展：  
https://v2.tauri.app/plugin/clipboard/

### NAS 同步服务

- 通过 Docker 运行在群晖 Container Manager。
- 只通过 Cloudflare Tunnel 暴露 HTTPS 访问。
- 管理一次性配对码。
- 签发和吊销设备 token。
- 保存复制内容、图片元数据、设备记录、同步游标和最新共享剪贴板。
- 在 NAS 文件系统保存图片原图和缩略图。
- 提供分页列表、搜索、增删改、图片上传下载、设备管理、最新剪贴板接口。
- 强制校验上传限制：单张图片 10 MB，每条最多 20 张。
- 非配对接口全部要求设备 token。
- 存储布局要方便备份和恢复。

### iOS 宿主 App

- 引导用户启用键盘和“允许完全访问”。
- 使用一次性配对码绑定 NAS 同步服务。
- 显示同步状态和最近同步时间。
- 支持复制内容的新建、编辑、删除和搜索。
- 支持图片上传和下载。
- 支持查看设备列表和解绑设备。
- 管理离线缓存和最近使用图片缓存。
- 通过 App Group 与键盘扩展共享缓存数据。

### iOS 键盘扩展

- 从 App Group 共享容器读取已缓存复制内容。
- 在有网络且允许完全访问时，机会性刷新同步数据。
- 展示紧凑搜索框和结果列表。
- 每条内容展示标题、正文预览和图片数量。
- 展示当前 iPhone 剪贴板卡片。
- 将选中文字插入当前输入框。
- 将选中的图片缩略图对应原图复制到 iOS 剪贴板。
- 对图文混合内容执行“插入文字 + 复制第一张图片”。
- 离线时继续使用已缓存文本和已缓存图片。

## 数据模型

### Device

- `id`：服务端稳定 id。
- `name`：用户可见设备名。
- `platform`：`windows`、`ios_app` 或 `ios_keyboard`。
- `tokenHash`：服务端保存的 token 哈希。
- `pairedAt`：配对时间。
- `lastSeenAt`：最近一次认证请求时间。
- `revokedAt`：解绑时间；为空表示仍有效。

### CopyItem

- `id`：稳定 id。
- `title`：必填标题。
- `text`：可选正文。
- `order`：排序值。
- `images`：图片元数据列表。
- `createdAt`：创建时间。
- `updatedAt`：最近更新时间。
- `deletedAt`：软删除标记，用于同步删除。
- `lastUsedAt`：最近使用时间，用于排序和缓存策略。

### CopyImage

- `id`：稳定 id。
- `copyItemId`：所属复制内容 id。
- `fileName`：清洗后的原始文件名。
- `mimeType`：支持的图片 MIME 类型。
- `sizeBytes`：原图大小。
- `width`：图片宽度，能获取时保存。
- `height`：图片高度，能获取时保存。
- `sha256`：可选哈希，用于去重和完整性检查。
- `storagePath`：相对图片根目录的 NAS 存储路径。
- `thumbnailPath`：可选缩略图路径。
- `createdAt`：上传时间。

### LatestSharedClipboard

- `id`：单条共享剪贴板记录的稳定 id。
- `sourceDeviceId`：最后更新它的设备。
- `kind`：`text` 或 `image`。
- `text`：文本剪贴板内容。
- `imageId`：图片剪贴板对应图片 id。
- `updatedAt`：最近更新时间。

最新共享剪贴板是所有绑定设备共享的一条值，不按设备拆分。

## API 形态

具体路由名称可在实现阶段微调，但服务端需要提供这些能力：

- `POST /pairing-codes`：桌面端或 iOS App 创建短期配对码。
- `POST /devices/pair`：设备用配对码换取 token。
- `GET /devices`：列出有效设备。
- `DELETE /devices/{id}`：解绑设备。
- `GET /copy-items`：分页获取复制内容，支持游标和变更时间。
- `GET /copy-items/search?q=`：按标题和正文搜索。
- `POST /copy-items`：创建复制内容。
- `PATCH /copy-items/{id}`：更新复制内容。
- `DELETE /copy-items/{id}`：软删除复制内容。
- `POST /copy-items/reorder`：更新排序。
- `POST /copy-items/{id}/images`：上传图片元数据和图片字节。
- `GET /images/{id}`：下载原图。
- `GET /images/{id}/thumbnail`：下载缩略图。
- `GET /clipboard/latest`：读取最新共享剪贴板。
- `PUT /clipboard/latest`：更新最新共享剪贴板。
- `GET /sync/changes?since=`：获取增量变更。

除配对接口外，所有接口都必须带设备 token。服务端只保存 token 哈希。

## 同步规则

- 在线时服务端是事实来源。
- 客户端保留本地缓存，离线时继续可用。
- 复制内容冲突按服务端接受的 `updatedAt` 后写覆盖。
- 删除先软删除，让离线客户端能收到删除变更。
- 桌面端和 iOS App 应优先上传本地变更，再拉取远端变更。
- 键盘扩展优先读取缓存以保证打开速度，再后台刷新。
- iOS 键盘懒下载图片；最近 200 条文本主动缓存。
- 最近使用图片保留在缓存内，达到缓存上限后优先清理最久未使用图片。

## UI 方向

界面应该偏实用、紧凑和高频使用友好。

- 桌面端保留当前透明小面板和 Ant Design 使用方式，不做大范围视觉重做。
- iOS App 使用标准 iOS 导航、分组设置、紧凑表单和清晰状态行。
- 键盘 UI 避免大卡片，在有限键盘高度里放下搜索、当前剪贴板和短列表。
- 使用中性表面、清晰分隔线、紧凑字号和明确焦点状态。
- 不做营销页、超大 hero、装饰渐变或无关视觉重设计。

设计参考只作为方向，不复制品牌、图标或文案：

- Apple：iOS 原生感和克制的系统界面。
- Airtable：结构化记录和高密度列表体验。
- Notion：轻量生产力编辑和可读预览。

## 安全和隐私

第一版接受服务端明文存储，但仍需要基础保护：

- 只通过 HTTPS 访问。
- 所有数据接口要求设备 token。
- 配对码短期有效且一次性使用。
- 服务端只保存 token 哈希，不保存明文 token。
- 支持从桌面端和 iOS App 吊销设备。
- 限制请求体大小和上传大小。
- 校验 MIME 类型和图片字节大小。
- 日志不记录剪贴板正文或图片内容。
- 桌面端自动剪贴板同步必须有清晰开关。
- 请求用户开启 iOS 键盘“允许完全访问”前，必须明确说明用途和风险。

端到端加密不属于第一版范围。

## NAS 部署

第一版需要提供：

- 同步服务 Docker 镜像。
- 同步服务和 Cloudflare Tunnel 的 Docker Compose，或明确的 tunnel 命令说明。
- 可配置的数据目录，用于 SQLite 和图片文件。
- 环境变量配置：公网基础 URL、token secret、图片根目录、上传限制、数据库路径。
- 健康检查接口。
- 备份说明：SQLite 数据库和图片目录必须作为一组备份和恢复。

推荐 Cloudflare Tunnel 的原因是 iOS 键盘需要稳定 HTTPS 地址，不应依赖用户每次先连接 VPN。

参考：  
https://developers.cloudflare.com/tunnel/

## 分阶段实施计划

### 阶段 0：规格和环境准备

范围：

- 确认最终域名和 Cloudflare 账号状态。
- 确认 Apple Developer Program 申请计划。
- 确认 NAS 数据目录和备份位置。
- 在编码前确定同步服务技术栈。
- 输出 API 契约、数据库迁移计划和测试矩阵。

验收：

- 最终规格没有未解决的产品歧义。
- NAS、域名、Cloudflare、Apple 账号前置条件已列清楚。
- 本阶段不改应用代码。

### 阶段 1：NAS 同步服务

范围：

- 创建同步服务项目。
- 实现 SQLite schema 和迁移。
- 实现配对码流程和设备 token。
- 实现复制内容增删改查、搜索、排序和软删除。
- 实现图片上传、校验、存储、原图下载、缩略图下载。
- 实现最新共享剪贴板的文本/图片读写。
- 增加 Dockerfile、Docker Compose、健康检查和配置文档。

验收：

- 服务能在本地 Docker 和群晖 Container Manager 中运行。
- 配对流程能生成可用设备 token。
- 认证客户端能创建、搜索、更新、删除、列出复制内容。
- 图片限制被正确执行。
- 最新剪贴板能保存文本和图片。
- 基础 API 测试通过。

### 阶段 2：Windows QuickTask 同步集成

范围：

- 增加同步配置 UI 和配对流程。
- 增加设备列表和解绑操作。
- 按需增加本地同步状态和远端 id。
- 将现有复制内容列表同步到 NAS 服务。
- 上传和下载复制内容图片。
- 增加 Windows 剪贴板文本/图片自动同步。
- 增加关闭自动剪贴板同步的设置。
- 增加“同步当前剪贴板”手动入口。
- 保持现有复制行为不被破坏。

验收：

- Windows QuickTask 可以配对 NAS 服务。
- 已有复制内容能出现在服务端。
- 远端变更能同步回桌面端。
- Windows 剪贴板文本和图片能更新最新共享剪贴板。
- 自动剪贴板同步可以关闭。
- 现有桌面端测试继续通过，或只因同步行为变化做窄范围更新。

### 阶段 3：iOS 宿主 App

范围：

- 创建 iOS App 项目并启用 App Group。
- 实现一次性配对码绑定。
- 实现复制内容列表、搜索、新建、编辑、删除和图片管理。
- 实现设备列表和解绑。
- 实现同步状态和错误状态。
- 实现写入键盘扩展共享缓存。
- 实现最近使用图片缓存元数据。
- 增加启用键盘和“允许完全访问”的引导界面。

验收：

- iOS App 可以配对 NAS 服务。
- iOS App 可以新增、编辑、删除、搜索复制内容。
- iOS App 可以上传和下载图片。
- 设备解绑有效。
- 缓存数据写入 App Group 后，键盘扩展可读取。

### 阶段 4：iOS 键盘扩展

范围：

- 实现紧凑键盘 UI。
- 展示搜索框、当前 iPhone 剪贴板卡片和结果列表。
- 从 App Group 读取已缓存复制内容。
- 通过键盘 text proxy 插入文本。
- 将选中图片复制到 iOS 剪贴板。
- 对图文混合内容执行“插入文字 + 复制第一张图片”。
- 展示多图缩略图，并允许选择具体图片。
- 有网络时机会性刷新缓存。
- 支持离线使用已缓存文本和已缓存图片。

验收：

- 在微信、1688 商家版、拼多多商家版和抖店里，选择文本能插入当前输入框。
- 选择图片能写入 iOS 剪贴板。
- 在目标 App 支持粘贴图片的场景里，用户手动粘贴/发送流程可用。
- 搜索能匹配缓存里的标题和正文。
- 离线时可使用最近 200 条缓存文本和最近使用图片。

### 阶段 5：可靠性、性能和数据规模

范围：

- 针对 5000 条复制内容增加分页和增量同步检查。
- 增加 iOS 图片缓存淘汰策略。
- 增加上传和同步失败的重试与退避。
- 在合适位置用哈希减少重复上传。
- 处理大图和慢网络。
- 增加软删除图片文件的延迟清理。
- 增加不含剪贴板内容的运行日志。

验收：

- 5000 条内容下列表和搜索仍然可用。
- 图片存储能支撑 50 GB 目标。
- 断网后恢复同步。
- iOS 键盘使用缓存时打开速度稳定。
- 上传失败不会破坏复制内容元数据。

### 阶段 6：发布和用户验收

范围：

- 打包 Windows 版本。
- 通过 Cloudflare Tunnel 部署 NAS 服务。
- 在 iPhone 真机测试键盘流程。
- Apple Developer Program 完成后，确定 TestFlight 或开发安装路径。
- 编写用户安装和配置说明。
- 编写隐私提示和已知限制说明。

验收：

- 桌面端、NAS 服务、iOS App、iOS 键盘可以端到端使用。
- 桌面端和 iOS App 都能配对、查看设备、解绑设备。
- 文本和图片流程在目标 App 中通过手动验收。
- iOS 图片限制被清楚记录。
- 备份和恢复步骤已记录。

## 第一版非目标

- 不实现任意 App 内图片一键直接发送。
- 不做 iPad 专门布局优化。
- 不做端到端加密。
- 不做多账号系统。
- 不做 iPhone 剪贴板历史。
- 不做拼音或中文模糊搜索。
- 不使用用户 NAS 之外的托管云后端。
- 不做 macOS 或 Linux 桌面端支持。

## 验证计划

进入实现后，每个阶段优先运行最小有效检查：

- 同步服务：API 单元测试、数据库迁移测试、Docker 健康检查、图片上传下载检查。
- 桌面端：现有 domain 测试、聚焦同步测试、可行范围内的 Tauri 命令测试、Windows 手动剪贴板同步检查。
- iOS App：配对、CRUD、图片上传、设备管理、缓存写入测试。
- iOS 键盘：在微信、1688 商家版、拼多多商家版和抖店中做 iPhone 真机测试。
- 部署：NAS Docker 启动、Cloudflare Tunnel HTTPS 可访问、带 token 的 API 冒烟测试。

## 剩余风险

- 目标 App 对粘贴图片的支持可能不同。键盘能复制图片到剪贴板，但最终粘贴和发送行为取决于目标 App。
- iOS 读取剪贴板可能触发系统隐私提示，或因系统版本要求用户意图。实现时应避免频繁、隐式读取。
- 键盘扩展有内存和运行时间限制，大图必须通过缩略图和懒加载处理。
- 服务端明文存储意味着拥有 NAS 文件系统或数据库访问权限的人可以读取同步内容。
- Cloudflare Tunnel 和域名配置是外部前置条件，端到端测试前必须验证。
- Apple Developer Program 对长期真机安装和 TestFlight 分发基本是必要条件。
