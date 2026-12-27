# 浏览器端代码高亮

正文含 `code` 元素时，`layouts/partials/code-theme.html` 设置 `window.TM_LIB`
并延迟加载 `tm-highlight.min.js` 。脚本先把原文保存到 `code[data-src]` 并绑定复制按钮，
再读取正则引擎、语法清单和配色文件。复制结果必须保留源码缩进且不含行号。

- 代码块按 `pre.tm-code` 的 `data-lang` 选择语法。匹配后按逻辑行生成
  `.tm-line` 、行号 `.tm-gutter` 和正文 `.tm-line-code` 。未匹配的语言保留纯文本。
- `--tm-gutter-w` 控制行号列宽，`--code-badge-w` 让语言标识和复制按钮等宽。
  修改结构时要一起核对 `assets/site-scripts.js` 的宽度测量及滚动指示器。
- 正文行内代码使用 C++ 语法。新增语言或调整语法配色优先修改 `static/lib/` 下的文件。
  当前主题的 Webpack 入口不生成这个压缩脚本。

用包含多行注释、嵌套括号和长行的代码块验证高亮、复制和横向滚动。
同时检查行内代码及纯文本块，确认加载语法失败时仍能阅读原文。
首页和无代码的文章应跳过高亮脚本及其语法、配色和正则引擎请求。
