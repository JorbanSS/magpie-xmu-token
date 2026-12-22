<div align="center">
  <img src="./xmu.png" width="72" alt="厦门大学校徽">
  <h1>XMU Token for Magpie</h1>
  <p>在 Magpie 菜单栏看厦大 AI 额度，随时知道这周还剩多少钱。</p>
  <p><a href="#安装">安装</a> · <a href="#登录校园账号">校园登录</a> · <a href="#绑定-api-key">绑定 API Key</a> · <a href="#常见问题">常见问题</a></p>
</div>

<p align="center">
  <img src="./docs/menu-bar.png" width="280" alt="macOS 菜单栏中，厦大校徽旁显示剩余金额">
</p>

<p align="center">
  <img src="./docs/quota.png" width="720" alt="展开 Magpie 额度卡片，查看本周个人额度、钱包余额和累计消费">
</p>

**只看额度，用校园账号登录就够了。** 绑定 API Key 后，还能在 [Magpie](https://github.com/yetone/magpie) 里选择和调用[南强智枢词元服务平台](https://token.xmu.edu.cn/console)的模型。多个校园账号可以分别设置周额度、绑定密钥，账号旁的末四位用来区分密钥。

## 安装

先安装 [Magpie](https://github.com/yetone/magpie) 和 Git，再按系统选择一组命令。Magpie 直接从本地目录加载插件，请把它放在准备长期保留的位置。

### macOS

需要 macOS 14+ 和 Swift 6。运行 `swift --version` 可检查版本。若尚未安装开发工具，先运行 `xcode-select --install`。macOS 使用系统 WebKit 登录，无需安装 Node.js。

```sh
git clone https://github.com/JorbanSS/magpie-xmu-token.git
cd magpie-xmu-token
/Applications/magpie.app/Contents/MacOS/magpie plugin add "$PWD"
```

<details>
<summary><strong>Windows · PowerShell 安装步骤</strong></summary>

需要 Node.js 22+、Microsoft Edge、Windows PowerShell，以及能在终端中运行的 `magpie` 命令。插件使用本机 Edge，首次登录会打开独立窗口。Windows 登录回调已做模拟测试，完整流程尚待 Windows 实机验证。

```powershell
git clone https://github.com/JorbanSS/magpie-xmu-token.git
cd magpie-xmu-token
npm ci --ignore-scripts
magpie plugin add "$PWD"
```

</details>

## 登录校园账号

1. 在 Magpie 的供应商列表中找到 **XMU Token**，添加账号。
2. 选择 **校园 SSO 登录（仅查额度）**。如果已准备好密钥，也可以选 **校园 SSO 登录并绑定 API Key**。
3. 在 `ids.xmu.edu.cn` 窗口扫码或输入校园账号。认证完成后窗口自动关闭。
4. 点击菜单栏的 Magpie 图标，打开额度窗口。找到 **XMU Token**，即可查看本周余额和累计消费。

## 绑定 API Key

已登录的账号可以直接绑定，无需再次扫码。

1. 打开[平台密钥管理](https://token.xmu.edu.cn/console/keys)，复制当前校园账号的 API Key。
2. 在对应账号的额度卡片上点击 **绑定 API Key**，把密钥粘贴到弹出的安全输入框。
3. 回到 **XMU Token** 供应商设置，刷新模型列表。看到账号旁的 `••••1234` 一类尾号，即可核对当前密钥。

**找不到绑定按钮？** 运行下面的命令直接打开输入框。密钥只在弹窗中填写。

```sh
# macOS
/Applications/magpie.app/Contents/MacOS/magpie quota action xmu-token bind
```

```powershell
# Windows
magpie quota action xmu-token bind
```

每个账号同时绑定一把密钥。要切换密钥，点击 **更换 API Key**。要添加其他用户，请为每位用户单独登录。插件自动配置 `https://token.xmu.edu.cn/v1`，根据当前密钥的 `GET /v1/models` 响应生成模型列表。

> [!NOTE]
> Magpie 将这些模型归入「免费优先」路由。调用仍会消耗厦大平台额度，实际费用以平台账单为准。

## 额度怎么看

默认显示人民币金额。若想看比例，在 **XMU Token** 的插件选项中打开 **显示剩余百分比**，再刷新额度。

| 显示项 | 含义 |
| --- | --- |
| 本周个人额度 | 个人实时余额 / 自定义周额度。默认每周 ¥30，可在账号卡片点击 **设置周额度** 修改。 |
| 可用余额 | 个人余额与课题组共享余额之和，和平台首页的「我的可用额度」一致。 |
| 钱包余额 | 单独显示，未计入可用额度。 |
| 累计消费 | 当前账号在平台保留的全部调用记录中产生的费用，涵盖不同密钥，跨周累计。 |

例如，个人余额为 ¥22.50，周额度设为 ¥30 时，剩余比例为 **75%**。修改周额度只会改变显示和比例计算。倒计时按北京时间周一零点计算，实际到账金额和时间由平台决定。

## 常见问题

<details>
<summary><strong>能看到余额，为什么没有模型？</strong></summary>

先看账号旁有没有密钥尾号。没有尾号时，请先绑定密钥。已有尾号时，确认密钥仍启用、当前网络符合密钥的 IP 限制，再刷新模型列表。不同密钥的可用模型可能不同。

</details>

<details>
<summary><strong>校园登录过期了，需要重新绑定吗？</strong></summary>

插件会先尝试用原校园会话自动续登。若学校要求再次验证，点击原账号卡片上的 **重新登录校园账号**，用同一账号认证即可保留密钥和周额度设置。

</details>

<details>
<summary><strong>余额没更新，或暂时看不到累计消费？</strong></summary>

Magpie 可能在 30 秒内复用上次的查询结果。稍后刷新即可。插件会核对近六个月的消费汇总和历史调用总数，再补算更早的费用。记录不全或查询超时时，累计消费会暂时隐藏，余额仍可查看。

</details>

<details>
<summary><strong>账号凭据保存在哪里？如何移除？</strong></summary>

API Key 和平台登录 Token 保存在 macOS 登录钥匙串或 Windows 凭据管理器中，条目名以 `Magpie XMU Token` 开头。Magpie 保存账号标识、设置和凭据引用。插件不保存校园密码。换设备后需要重新登录和绑定。

点击 **解除绑定** 可删除本机保存的 API Key 并保留校园登录。若要彻底停用密钥，请到[平台密钥管理](https://token.xmu.edu.cn/console/keys)撤销。直接删除 Magpie 账号后，系统凭据和独立浏览器会话可能仍会保留。

旧版用户首次刷新额度时会自动迁移凭据，并更新 Magpie 的主配置及 `.bak` 备份。迁移失败时，请解锁系统凭据管理器后重试。更早的外部备份可能仍含明文。

</details>

## 更新与测试

在插件目录运行 `git pull --ff-only`，然后重新打开 Magpie。Windows 用户更新后还需运行 `npm ci --ignore-scripts`。

开发者可用 Node.js 22+ 运行 `npm test`。测试使用模拟账号，无需校园凭据。macOS 另可运行 `npm run test:swift` 检查登录窗口和钥匙串代码。

---

本项目是社区维护的 Magpie 插件。校徽取自[厦门大学官网](https://www.xmu.edu.cn/images/logo2.png)。
