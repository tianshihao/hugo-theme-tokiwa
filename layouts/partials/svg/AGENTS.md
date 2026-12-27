# 社交图标

`layouts/partials/social-follow.html` 遍历 `params.social` ，按配置键拼出
`svg/<键名>-line.svg` 并直接嵌入页面。例如 `github` 对应 `github-line.svg` 。
新增图标时核对文件名与配置键的大小写，保留 `README.md` 中的来源说明。

沿用相邻图标的 24 × 24 视图框，由外层的 `fill-current` 控制颜色。
链接或按钮提供可访问名称。RSS 图标对应 `data-rss-copy` 按钮，
由 `assets/site-scripts.js` 读取并复制首页订阅源的 XML。

修改后在侧栏检查图标大小、悬停和键盘焦点。分别验证普通链接打开目标、RSS 按钮复制内容。
