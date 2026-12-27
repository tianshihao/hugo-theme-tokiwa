# 示例站

示例站用少量英文文章检查主题独立运行时的默认输出。它有自己的 `hugo.toml` 、
内容和静态资源，不加载笔记站根目录的模板覆盖。

在主题根目录执行 `hugo --source exampleSite --themesDir ../..` 。
桌面预览可用 `hugo server --source exampleSite --themesDir ../.. --port 1314` 。
`--themesDir` 相对于示例站解析，目标目录应包含 `hugo-theme-tokiwa` 。

- 示例菜单指向 `/post/` ，About 是单篇文章。归档单屏分页、词条卡片和 About
  单屏布局需要回到笔记站检查。
- 首页输出 HTML、RSS 和 JSON。改动模板后，检查文章页、搜索索引与订阅源。
- `hugo.toml` 分别挂载内容、模板和静态资源，排除各层的 `AGENTS.md` 。
  在干净的输出目录检查无维护文档、无对应页面，搜索结果中也不应出现目录说明。
