# Markdown 渲染钩子

## 1. 围栏代码块

`render-codeblock.html` 输出保留空白和转义的代码文本。保留 `.Inner` 的默认转义，
避免代码中的 HTML 标签被解释为页面元素。`layouts/partials/code-theme.html` 通过正文中的
`code` 元素判断是否加载 TextMate，纯文本围栏也需要这个元素来启用复制按钮。

- `.Type` 原样写入 `data-lang` ，用于查找语法。徽标按小写名称查
  `hugo.Data` 中的 `code-langs` 映射，找不到时显示原名称。
  新增语言时同时核对 `data/code-langs.yaml` 和 `static/lib/grammars.json` 。
- `figure.tm-figure` 包含 `pre.tm-code` 、语言徽标 `.tm-lang` 与复制按钮 `.tm-copy` 。
  只让 `pre` 横向滚动，徽标与按钮固定在外框两角。间距和字体由
  `layouts/partials/code-theme.html` 控制。

用含尖括号、缩进和长行的 `cpp` 代码块验证。徽标应显示 C++，横向滚动时两个控件不移动，
复制内容保留源码和缩进，不带行号。再用未收录的语言检查徽标回退和原文可读性。

## 2. 文章图片

`render-image.html` 只输出 Markdown 图片的 `img` 元素，保留原路径、替代文本、标题和外层链接。
`assets/site-scripts.js` 用非空 `alt` 生成图注，钩子不额外插入 `figure` 。
原生 HTML 图片不经过该钩子。

- 每页首张 Markdown 图片的 `.Ordinal` 为 0，默认立即加载并提高请求优先级。其余图片交给
  浏览器按距离延迟加载。默认异步解码，作者指定的加载与解码属性优先。
- 根路径图片到 `static/` 查找，相对路径到文章源文件所在目录查找。查询参数和片段只在
  查找文件时忽略。位图用 `images.Config()` 获取宽高，SVG 只采纳根元素的整数像素宽高。
  保留 `max-width: 100%` 和 `height: auto` ，让图片在窄正文中等比缩小。
- 已指定宽、高、样式或 `srcset` 时跳过尺寸补全。外链、缺失文件和尺寸不明的图片也不补宽高。

## 3. 大图候选尺寸

仅对可测量且宽于 768 像素的普通本地 PNG 自动生成 `srcset` 。文章目录的图片用
`.PageInner.Resources.Get()` 读取，根路径图片用 `resources.FromString()` 将
`static/` 文件转成 Hugo 资源。保留原始 `src` 和固有宽高。作者设置了 `sizes` 或
上述任一尺寸、样式、候选属性时保留原配置。

- 候选宽度为 768、1536 和 2304 像素。仅用 `.Resize()` 缩小图片，达到原图宽度时
  直接用原图及其实际宽度作为最后一档。浏览器结合 `sizes` 和屏幕像素密度选图。
- 桌面外框宽度上限为 98 rem，两侧内边距各 4 rem，正文占可用宽度的 70%，
  最大 63 rem。调整列宽、外框或内边距时同步更新 `sizes` 。

## 4. HDR 与原图保留

需要保留原图时，在图片地址末尾加 `?hdr=true` ，已有查询参数时追加 `&hdr=true` 。
启用 Goldmark 块属性且关闭独立图片的段落包裹后，也可以在图片下一行写 `{hdr=true}` 。
该属性只控制 Hugo 的缩放，不写入 HTML。作者提供的 `srcset` 和 `sizes` 始终保留。

- 16 位 PNG 以及含 `cICP` 、`mDCV` 、`cLLI` 、`iCCP` 、`cHRM` 、动画或增益图标记的
  PNG 直接引用原图。构建时按字节检查标记，命中即跳过缩放，读取失败也保留原图。
  自定义或压缩的元数据可能无法识别，建议显式指定 `hdr=true` 。
- AVIF、JPEG 等格式直接引用原文件。保留源数据后，HDR 显示仍取决于浏览器、系统和屏幕。

## 5. 图片验证

在站点根目录用 `hugo -D --destination <临时目录>` 构建。检查含多张图的文章，核对首图和
后续图片的 `loading` 、`fetchpriority` 及 `decoding` 。分别检查两种来源的候选文件，
逐项核对像素宽度、文件大小和原图比例。再检查含链接、空替代文本和标题的图片，
确认链接可用、图注不重复。对照检查同尺寸的普通 PNG 和需保留的图片，后者应与源文件
逐字节一致，且无自动生成的候选地址。
