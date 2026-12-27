# 示例站图标

`favicon-32x32.png` 是示例站的 32 × 32 像素标签页图标。
`layouts/partials/site-favicon.html` 将 `params.favicon` 解析为图标地址。

保留 PNG 格式。变更文件名时同步修改示例配置，构建后确认页面头部的地址能取到图标。
笔记站单独使用站点 `static/favicon.png` 。
