# 公共颜色与列表间距

`tokens.css` 用 CSS 自定义属性向基础样式和模板提供配色、列表缩进与符号尺寸。
新增颜色时先找用途相同的变量。调整配色时同步核对 `DESIGN.md` 第 9 节。

- 正文使用 `--color-text` ，标题使用 `--color-heading` 。链接和文章标签各有常态与交互色。
- Vim 列表、卡片高亮用 `--highlight-soft` ，不透明度为 7%。
  导航和目录等小范围高亮用 `--highlight` ，不透明度为 14%。保留两者的透明通道。
- `--note-mark` 和 `--note-paper` 分别用于原文高亮和批注底色。
  `--note-line` 统一控制边框与实线引线，`--note-ink` 用于原文编号和键盘焦点框。
  这些颜色在指针经过时保持不变。
- `--block-shadow` 统一正文插图、代码块和批注框的双层阴影。插图在
  `src/sass/style.scss` 和 `static/dist/app.css` 中都要保留对此变量的引用。
- `body` 的配色类选择 `--code-bg` 和 `--code-fg` 。
  `--br0` 至 `--br5` 按嵌套深度循环，语法着色规则另存于 `static/lib/` 。
- `--list-gap` 控制标记到正文的间距。无序列表另计 `--list-symbol-size` ，
  有序列表默认使用 `--list-gutter` ，多位序号由脚本测宽并设置 `--ol-indent` 。

在桌面端用 `j` 和 `k` 检查高亮下的文本可读性。对照第 9、10 项确认序号左边缘对齐，
再检查多层括号的左右配对和代码底色。
