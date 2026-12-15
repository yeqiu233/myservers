# 图片右键助手 · v1.4.0

**[下载最新版 ImageRight.zip](https://raw.githubusercontent.com/yeqiu233/myservers/main/%E6%97%A5%E5%B8%B8%E5%B7%A5%E5%85%B7/%E6%B5%8F%E8%A7%88%E5%99%A8%E5%8F%B3%E9%94%AE%E5%8A%A9%E6%89%8B/ImageRight.zip)**

适用于桌面版 Chrome。压缩包根目录直接包含 manifest.json，无需运行脚本。

### v1.4 新增商品 ID 复制

在淘宝或天猫商品链接、商品详情页右键，在「查看遮罩下的图片」下方点击商品 ID 即可复制纯数字。优先使用右键链接中的 id，其次使用详情页地址。忽略 skuId。菜单标题有时会因 Chrome 刷新时机稍有延迟，点击时按本次右键地址重新识别。

### 首次安装

1. 解压到固定文件夹，例如 D:\Tools\ImageRight。请保留这个文件夹。
2. 在地址栏打开 `chrome://extensions/`，开启开发者模式，点击「加载已解压的扩展程序」，选择包含 manifest.json 的文件夹。
3. 刷新商品页，在图片上右键。网页拦截时可试 Shift + 右键。

### 更新已安装版本

1. v1.2 及更早版本请从本页下载。v1.3 起可点击工具栏的「图片右键助手」→「检查更新」→「下载更新」，也可随时直接下载最新版。
2. 将 ZIP 内的五个文件解压覆盖到当前扩展目录。原来用 CMD 安装的目录为 `%LOCALAPPDATA%\ImageRight\extension`。手动安装的请使用当时加载的文件夹，避免多套一层目录。
3. 在 `chrome://extensions/` 点击扩展卡片上的重新加载按钮，确认版本号并刷新网页。无需卸载。

### 使用与维护

支持打开图片、高清原图、复制地址、下载当前图片和查看遮罩下的图片。支持阿里 CDN 常见缩略图后缀，原图可用性取决于网站。只识别 HTTP(S) 地址。检查版本与下载更新包会访问 GitHub，不上传浏览记录或图片地址。

源码在 extension 目录。发布时递增 manifest.json 版本，压缩 extension 内的文件（不包含外层目录）为 ImageRight.zip，同一次提交更新源码、ZIP 和本说明。