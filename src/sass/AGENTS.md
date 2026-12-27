# 基础样式

`style.scss` 依次引入 Tailwind 基础层、组件层和工具类。自定义规则位于组件层与工具类
之间，覆盖标题、分隔线、链接、`.c-rich-text` 正文、分页、标签分栏和目录。
`_normalize.scss` 的导入已注释，当前基础重置由 Tailwind 提供。

- 保留 `purgecss start ignore` 和 `purgecss end ignore` 的配对及作用范围。正文中的
  列表、引用和表格由 Hugo 生成，生产构建扫描模板时可能找不到这些标签。
- `theme()` 和 `@apply` 依赖主题根目录的 `tailwind.config.js` 。已提交的
  `static/dist/app.css` 另做过颜色变量替换。重新编译后核对
  `static/css/tokens.css` 中的变量引用，避免旧色值覆盖当前配色。
- 排查样式冲突时检查浏览器的计算样式。普通 `pre` 的右下圆角来自这里，文章代码块由
  `layouts/partials/code-theme.html` 覆盖为直角。

验证生产产物时，用桌面浏览器检查文章的嵌套列表、表格、引用和长代码块。将窗口宽度
调至 1024 像素两侧，检查标签页的 `.waterfall` 分栏和 `.pin` 卡片是否按预期排列。
