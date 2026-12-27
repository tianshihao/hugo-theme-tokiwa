# 网页字体

当前代码字体为 Fira Code 6.002。四个 WOFF2 文件的字体族均为 Fira Code，
字重依次为 Regular 400、Medium 500、SemiBold 600 和 Bold 700。
目录中没有 FiraCode Nerd Font Mono 字体文件。

- `layouts/partials/code-theme.html` 读取 `params.codeFont` ，应用于正文代码块和行内代码。
  配置值包含 `Fira` 时，模板始终用 Fira Code 这个族名注册四个文件。
  仅把配置值改成 FiraCode Nerd Font Mono 会依赖访客本机字体或后备字体。
- 启用 `params.useChineseFonts` 后，`layouts/_default/baseof.html` 用
  `params.bannerFont` 指定的无扩展名路径注册站名字体 `FancyTitleFont` ，
  另为 Noto Serif CJK SC 注册 300、400、500 三档字重。思源宋体可变字体的声明已注释。

更换字体时核对字体内部族名、字重、授权文件及模板声明。在桌面浏览器关闭缓存后，
分别检查站名、中文标题和代码实际使用的字体。等待 `document.fonts.ready` 完成，
切换 `zz` ，检查长代码、纯文本块的宽度和滚动条，防止沿用后备字体的测量值。
