# 浏览器右键助手

在商品图片上右键，打开高清原图、复制当前地址、下载当前图片或查看遮罩下的图片。支持阿里 CDN 常用尺寸和格式后缀。网页接管菜单时可试 Shift + 右键。仅处理 HTTP(S) 图片，原图是否可用取决于网站。

## 在 Windows 上安装

1. [下载 ImageRight.cmd](https://raw.githubusercontent.com/yeqiu233/myservers/main/%E6%97%A5%E5%B8%B8%E5%B7%A5%E5%85%B7/%E6%B5%8F%E8%A7%88%E5%99%A8%E5%8F%B3%E9%94%AE%E5%8A%A9%E6%89%8B/ImageRight.cmd)（若浏览器显示文本，按 Ctrl+S 保存为 ImageRight.cmd，文件类型选所有文件）。脚本可在本目录查看，确认来源后双击。需要能访问 api.github.com 和 raw.githubusercontent.com。
2. 脚本读取 main 上的版本，确认后把扩展保存到 `%LOCALAPPDATA%\ImageRight\extension`，会打开文件夹。
3. 在 Chrome 地址栏输入 `chrome://extensions/`，开启开发者模式，点击「加载已解压的扩展程序」，选上面的 extension 文件夹。刷新已打开的网页。已装旧版的用户请先停用旧版，避免重复菜单。

## 升级

点击 Chrome 工具栏中的扩展图标，按「检查更新」。有新版时再次运行 ImageRight.cmd，确认版本后更新。到 `chrome://extensions/` 点击本扩展的重新加载按钮，刷新商品页即可。脚本会保留上一版在同级的 previous 目录（如已有备份则另存）。不要移走正在加载的目录。

普通 Windows Chrome 的 GitHub 版需要手动加载和重新加载。若要浏览器自动安装更新，需要另行发布到 Chrome 网上应用店。脚本不会修改 Chrome 策略，也不需要管理员权限。

## 维护

扩展源码在 extension 下。发布时一并提交代码并递增 manifest.json 的 version。安装器固定读取同一次提交中的 manifest.json、image.js、worker.js、popup.html、popup.js。新增文件时同步更新安装器。检查更新仅向 GitHub 请求公开版本信息，不上传浏览记录或图片地址。
