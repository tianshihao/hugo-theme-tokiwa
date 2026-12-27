# 页面入口与站点覆盖

首页与一级栏目共用导航。桌面上左栏显示站点信息，右栏显示当前页面的正文和页脚。
排查页面时，先检查使用主题的站点根目录是否有同名模板。站点模板优先于主题模板。

## 1. 页面入口

- `index.html` 从 `site.RegularPages` 中按 `site.Params.mainSections` 筛选文章。
  每篇文章由 `partials/summary.html` 渲染，浏览器根据可用高度分页。
- `posts/list.html` 生成归档，`_default/taxonomy.html` 生成单个词条下的文章列表。
  两者与首页共用 `data-home-posts-container` 和 `data-home-post-item` 标记。
- 当前笔记站的 `layouts/_default/terms.html` 覆盖主题中的同名文件。
  标签总览使用双栏，分类与系列总览使用单栏。词条显示名由站点的
  `layouts/partials/taxonomy-term-display.html` 处理。
- 站点的 `layouts/about/list.html` 和主题的 `404.html` 使用单屏布局。
  两者都用含 HTML 注释的 `footer` 块覆盖默认分页器，保留这个非空覆盖。
- `_default/single.html` 在正文前保留专注模式的文章标题。围栏代码块和图片分别由
  `_default/_markup/render-codeblock.html` 和 `_default/_markup/render-image.html` 渲染。
  折叠内容使用 `shortcodes/details.html` 或 `shortcodes/spoiler.html` 。

## 2. 导航验证

直接访问一级栏目时使用 Hugo 生成的页面。`partials/site-scripts.html` 加载公共脚本。
`assets/site-scripts.js` 在同站一级栏目间复用正文和页脚的子节点，保留页面外框。
`assets/navigation-motion.js` 管理光标、预览、翻页和进退动画。新增一级栏目时同步核对
站点菜单、`routes` 和首屏所需样式。

在桌面分别直接打开归档、从首页菜单进入归档，检查两次显示的内容与分页一致。
从标签总览进入词条，再打开文章，连续按两次 `h` ，检查能否逐级返回原来的行和卡片。
