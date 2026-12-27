# 示例站静态资源

`fonts/` 存放站名字体，`img/` 存放标签页图标。Hugo 将这里的文件与主题
`static/` 合并到发布根目录，示例站的同路径文件优先。

资源改名时同步检查示例站 `hugo.toml` 的 `params.bannerFont` 和
`params.favicon` 。构建后核对相对路径，确认两类资源均存在且没有输出维护说明。
