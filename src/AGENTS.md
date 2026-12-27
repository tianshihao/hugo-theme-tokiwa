# 前端打包源文件

这里保留了生成基础样式的 webpack 工程。入口 `js/index.js` 引入 `sass/style.scss` ，
打包结果写入主题的 `static/dist/` 。笔记站的 Hugo 构建和 Pages 发布直接使用已提交的
静态文件，修改这里的源文件不会自动更新页面。

- 调整基础排版或 Tailwind 工具类时，检查 `sass/style.scss` 和主题根目录的
  `tailwind.config.js` 。
- 调整当前配色和页面布局时，检查 `static/css/tokens.css` 、`assets/layout.css`
  和 `assets/reading.css` 。代码块外观还要核对 `layouts/partials/code-theme.html` 。
- 调整键盘导航和阅读交互时，先查 `assets/site-scripts.js` 。Hugo 通过
  `layouts/partials/theme-assets.html` 合并公共资源。

需要重新打包时，先阅读 `webpack/AGENTS.md` 。检查新旧产物的差异，特别是已有的 CSS
变量引用。再从站点根目录运行 `hugo server -D` ，在桌面浏览器核对首页、标签页和文章页。
