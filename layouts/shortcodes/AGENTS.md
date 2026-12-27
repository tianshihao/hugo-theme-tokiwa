# 折叠内容与图片

## 1. Markdown 正文

`details.html` 输出原生 `details` 和 `summary` 。用一个位置参数写标题。

```markdown
{{< details "展开答案" >}}
1. 代入 $x = 2$ 。
2. 得到 **结果** $x + 1 = 3$ 。
{{< /details >}}
```

需要默认展开时改用命名参数。位置参数和命名参数不能混用。省略标题或传入空字符串时
显示“展开详情”。仅 `open=true` 或 `open="true"` 会输出 `open` 属性。关闭时省略该属性，
浏览器会把 `open="false"` 也视作展开。

```markdown
{{< details label="补充" summary="计算步骤" open=true >}}
先看输入，再展开代码。

{{< details "查看代码" >}}
计算表达式为 `x + 1` 。
{{< /details >}}
{{< /details >}}
```

可选的 `label` 单独显示在问题左侧。已有文章中，标题开头的二至四个汉字与全角空格
也可形成标签。标签和标题均按纯文本转义。
仅最外层 `details` 调用 `.Page.RenderString()` 按块渲染正文，
以保留单段的段落标签，并避免重复解析内层代码。围栏代码走主题的代码块模板。
使用尖括号短代码，嵌套块与相邻段落之间留空行。保留模板中正文前后的空行，
让 Markdown 解析器能识别内层块的边界。嵌套内容中的 HTML 需要站点启用
`markup.goldmark.renderer.unsafe` 。

外观在 `assets/details.css` 中维护。`assets/site-scripts.js` 监听文章内的 `toggle` 事件，
等折叠区域展开后再测量表格与代码块。修改结构后，在普通模式和专注模式下分别检查宽度。

用 `hugo server -D` 检查默认关闭、初始展开和嵌套切换。核对标题中的尖括号按原文
显示，列表层级、公式编号和代码缩进保留，折叠块之后的段落仍可见。
嵌套代码块里放一个空行，确认其后的 `**literal**` 仍按代码原文显示。

## 2. 既有短代码

`spoiler.html` 使用原生 `details` 和 `summary` 。第一个位置参数作为标题，
未传入或为空时显示 `click to expand` 。折叠正文直接输出 `.Inner` 。

需要 Markdown 解析时，使用 Hugo 的百分号短代码语法，用一对 `spoiler` 标签包裹内容。
改动时保留原生键盘操作，分别检查默认标题、自定义标题、展开后的段落和行内代码。

## 3. HDR 插图

`hdr.html` 让浏览器在下载前选择一份图片。`src` 为普通版本，`hdr` 为同一构图的
高动态范围原图。两者必填，推荐使用文章目录中的图片，保持两份图的宽高比一致。
`alt` 写替代文本，`caption` 可选，默认沿用 `alt` 。可以提供 `width` 和 `height`
预留空间。普通版本是文章资源时，模板尝试自动读取尺寸。

```markdown
{{< hdr src="scene.jpg" hdr="scene-hdr.avif" alt="夜景中的灯光和暗部细节" >}}
```

保留原生 `picture` 元素、`source` 的媒体条件和格式声明。普通屏幕或不支持候选格式时
应显示 `img` 的普通版本。两个版本均直接引用原文件，避免在构建中丢失色彩描述和增益图。
核对 `currentSrc` 与网络请求，亮度和色调映射需用支持 HDR 的设备与真实素材实测。
