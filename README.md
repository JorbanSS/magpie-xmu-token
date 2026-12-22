# ![厦门大学校徽](./xmu.png) XMU Token

供应商名称为 **XMU Token**，图标取自[厦门大学官网校标](https://www.xmu.edu.cn/images/logo2.png)的校徽部分。Magpie 将模型标记为免费，供免费优先路由使用。平台仍按实际用量扣减额度，累计消费照常统计。

通过厦门大学统一身份认证登录[南强智枢词元服务平台](https://token.xmu.edu.cn/console)，在 [Magpie](https://github.com/yetone/magpie) 菜单栏的额度窗口查看余额与累计消费。查询额度只需要校园登录。绑定 API Key 后还可以发现和调用模型。

## 安装

需要支持 `auth.usage`、卡片操作和插件选项的 Magpie。在项目根目录执行命令。Magpie 会直接加载这个目录，请保留源文件。

### macOS

需要 macOS 14 或更新版本和 Swift 6 命令行工具。可通过 `xcode-select --install` 安装开发工具。macOS 登录使用系统 WebKit，无需安装 npm 依赖。

```sh
MAGPIE=/Applications/magpie.app/Contents/MacOS/magpie
"$MAGPIE" plugin add "$PWD"
"$MAGPIE" plugin login xmu-token --no-open
```

### Windows

需要 Node.js 22 或更新版本、Microsoft Edge、Windows PowerShell 和可从命令行运行的 Magpie。在 PowerShell 中安装 `playwright-core` 并加载插件。插件使用本机 Edge，无需下载浏览器。

```powershell
npm ci --ignore-scripts
magpie plugin add "$PWD"
magpie plugin login xmu-token --no-open
```

Windows 路径已通过模拟回调测试，尚待 Windows 实机验证。

## 账号与额度

在弹出的 `ids.xmu.edu.cn` 页面扫码或输入校园账号。登录成功后窗口会自动关闭。插件 ID 为 `xmu-token`。在 Magpie 的「XMU Token」中添加账号时，选择「校园 SSO 登录并绑定 API Key」或「校园 SSO 登录（仅查额度）」。

- **可用余额**与控制台首页一致，等于个人剩余金额加课题组共享余额。钱包余额单独列出。
- **个人周额度**默认 ¥30。在账号额度卡片点击「设置周额度」，可为每个用户单独修改金额。该设置只控制显示和比例计算。实际余额取自平台，倒计时按北京时间周一零点计算。
- **显示方式**默认使用人民币。在插件供应商设置中开启「显示剩余百分比」后刷新额度。个人比例按个人余额除以设置的周额度计算，课题组按共享总额计算。Magpie 部分视图还会在剩余比例旁显示已用比例。
- **累计消费**按平台保留的调用历史汇总 `chargeAmount`，包括当前账号不同密钥的调用。插件先核对近六个月的消费汇总与记录总数，再补算更早的记录。数据不全或超时时暂时隐藏该项，避免把部分金额当作累计金额。

命令行可用 `magpie quota refresh xmu-token` 刷新。Magpie 可能在 30 秒内返回上一次的结果。

## 绑定 API Key 和获取模型

已登录的账号可以直接运行以下命令打开密钥输入框，无需再次登录。请勿把密钥写在命令行中。

```sh
# macOS
/Applications/magpie.app/Contents/MacOS/magpie quota action xmu-token bind

# Windows 或已配置 PATH 的 macOS
magpie quota action xmu-token bind
```

1. 在[控制台密钥管理](https://token.xmu.edu.cn/console/keys)复制当前账号的 API Key。
2. 在 Magpie 对应账号的额度卡片点击「绑定 API Key」，将密钥粘贴到安全输入框。插件核对密钥记录所属用户、状态和前缀，并通过 `GET /v1/models` 验证密钥可用。平台列表只提供前缀，无法据此逐字验证整把密钥的归属。
3. 在供应商设置中刷新模型列表。插件使用 `https://token.xmu.edu.cn/v1`，只注册当前密钥返回的模型 ID，并从控制台目录补充上下文和输出限制。
4. 如有多个用户，请分别添加校园账号并绑定各自的密钥。每个用户同时绑定一把密钥。账号显示名和更换密钥按钮会显示密钥末四位，例如 `••••1234`，可在卡片上更换或解除绑定。解除本机绑定不影响平台上的密钥。

## 登录过期与本地数据

平台返回 401 时，插件会尝试复用该用户独立的校园会话静默续登一次。学校要求交互验证时，使用额度卡片上的「重新登录校园账号」保留原有密钥和周额度。重新添加同一账号可能需要重新绑定和配置。

### 系统凭据管理器

API Key 和平台登录 Token 由系统凭据管理器保存。macOS 使用登录钥匙串中的 `Magpie XMU Token`，首次使用时在 `~/Library/Application Support/MagpieXmuToken/` 编译本地辅助程序。Windows 使用凭据管理器中的 `Magpie XMU Token/<UUID>` 通用凭据。每个账号使用独立条目。

旧版账号在首次刷新额度或加载调用凭据时自动迁移。插件写入并回读验证后，通过 Magpie 更新 `plugin-auth.json` 及其 `.bak` 备份。账号标识、周额度设置和凭据引用仍保留在本机配置中。系统凭据管理器不可用时会停止保存，迁移失败时原有明文可能仍在，请解锁后再次刷新。更早的外部备份不会自动更新。

解除绑定会移除当前条目中的 API Key，保留登录会话。直接从 Magpie 删除账号或重新添加同一账号时，插件没有收到旧凭据的清理回调，系统中可能留有旧条目。跨设备恢复 Magpie 配置后，需要在新设备上重新登录和绑定。密钥在发起请求时会短暂出现在进程内存中。请勿分享系统凭据或本机配置文件。

插件不保存校园密码，也不读取其他浏览器的凭据。macOS 使用独立 WebKit 数据存储，Windows 使用 `%LOCALAPPDATA%\MagpieXmuToken` 下的独立 Edge 用户目录。站点数据可能在 Magpie 退出账号后保留。

## 开发验证

`npm test` 运行不依赖真实账号的 Node.js 测试。macOS 上另运行 `npm run test:swift` 检查 WebKit 和输入窗口代码。`npm pack --dry-run` 可检查发布文件清单。
