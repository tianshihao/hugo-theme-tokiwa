# 语法、配色与页面脚本

## 1. TextMate 数据

`tm-highlight.min.js` 从 `window.TM_LIB` 指定的目录读取 `onig.wasm` 和
`grammars.json` 。清单含行注释，直接用严格 JSON 解析器读取会失败。

新增语言时，把围栏名和别名以小写加入 `languages` ，再用 `grammars` 将语法作用域映射到
JSON 或 plist 文件。多个作用域可以共用一个文件，例如汇编语法的 `x86_64.tmLanguage.json` 。
语言标识显示名另由 `data/code-langs.yaml` 提供。用完整名称和别名分别检查着色与标识。

`params.codeScheme` 通过页面类选择 `quiet-light.json` 或 `night-owl-light.json` 。
调整 `tokenColors` 后检查函数、字符串、注释和行内代码。核对最终颜色时还要考虑
`code-theme.html` 的代码块滤镜和括号样式。

## 2. 搜索与间距

启用 `params.fuse` 时，非单篇页面依次延迟加载 `fuse.min.js` 和 `fastsearch.js` 。
首次聚焦搜索框时请求 `/index.json` ，按 `permalink` 、`title` 、`tags` 和
`contents` 建索引。修改字段时同步核对 `layouts/_default/index.json` 。
索引返回后按最新输入查询，加载失败可再次聚焦重试。中文输入法组词期间不抢占按键。

点击侧栏保留原位搜索，按 `Esc` 清空退焦。全局按键通过 `window.tokiwaSearch.handle()`
将 `/` 交给 `fastsearch.js` ，返回真时调用方阻止默认操作。顶部浮层复用 `.tk-find` ，
候选列表样式在 `assets/site-search.css` 。每次显示至多六个不同地址，输入时上下键选择，
按 `Enter` 锁定查询后用 `n` 和 `N` 循环选择，再按 `Enter` 打开。点击候选直接打开。
按 `/` 返回编辑，按 `Esc` 关闭并恢复原焦点。检查首次输入、连续修改、请求中关闭、
中文选词和鼠标切换结果，确认文章页不请求这两个脚本。
`layouts/partials/site-scripts.html` 按 `fastsearch.js` 文件内容生成版本参数，
修改脚本后核对请求地址。

站点语言区域值不等于 `en` 时，`theme-assets.html` 打包 `pangu.min.js` ，初始化时调用
`pangu.spacingPage()` 。`assets/site-scripts.js` 复用栏目节点时，通过
`pangu.spacingNode()` 在测量前处理正文，同一缓存条目只处理一次。对比直达和预览时的
中西文间距、归档换行及代码原文。
