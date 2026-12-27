# 浏览器资源

Hugo 将这里的资源按相对路径复制到发布目录。模板引用资源时省去
`static/` 前缀。改名或移动文件时，同时核对模板生成的路径和浏览器脚本发起的请求。

- `layouts/partials/theme-assets.html` 按顺序合并 `static/css/tokens.css` 、
  `data/webpack_assets.json` 指定的基础样式和 `assets/layout.css` 。
  浏览器直接请求带内容指纹的布局样式，无需单独请求这三个源文件。
- 字体声明分布在基础模板和 `layouts/partials/code-theme.html` 。
  `fonts/` 中的文件只有被声明且匹配页面文字时才会被浏览器使用。
- 正文含代码时，`js/tm-highlight.min.js` 在浏览器端读取 `lib/` 中的语法和配色文件。
  `layouts/partials/theme-assets.html` 按站点配置把 `lib/` 中的中西文间距脚本
  合入带指纹的页面脚本。全文搜索由 `assets/site-search.js` 处理。

从站点根目录构建到空目录，检查资源路径和大小，确保各级维护说明均未进入发布目录。
在桌面浏览器禁用缓存，分别打开首页和深层文章，核对样式、字形、高亮和搜索请求。
