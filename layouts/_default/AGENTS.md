# 基础布局与默认输出

`baseof.html` 定义页面骨架并在首屏恢复阅读状态。`partials/theme-assets.html` 返回
带内容指纹的公共资源。布局样式先于 `custom_css` 加载，阅读样式在字体和代码样式之后加载。
页头预加载的脚本地址应与 `partials/site-scripts.html` 实际引用的地址一致。

## 1. 桌面布局

- 左栏的页头与侧栏共用 `data-home-rail` ，右栏的正文与页脚共用 `data-home-pane` 。
  保留它们与 `data-home-shell` 的直接父子关系，方便脚本测量位置。
- 视口宽度达到 768 px 后，外层容器居中，最大宽度 98 rem 含左右各 4 rem 的内边距。
  可用宽度按 3∶7 分配，栏距为左栏的右内边距。根字号 16 px 时左右栏最宽分别为
  432 和 1008 px。四个直接子元素共用这一比例，不要单独设置最大栏宽。
- 短窗口先压缩菜单行距，仍放不下时页头单独滚动。`--home-aside-height` 为底部信息
  预留空间，文章页使用独立的目录高度。
- 词条总览也要加载单屏分页样式，确保直接进入总览后可以原地切换到首页和归档。
- `--chrome-top` 引用 `--aside-gap` ，保证站名上方和侧栏下方的留白相同。
  `partials/one-screen.html` 同时控制单屏样式与默认页脚。首页、归档与词条页共用分页器。
- `zz` 切换专注模式时，左栏退出，正文与页脚一起居中。文章标题滑到正文上方并随正文滚动。
  首屏提前恢复 `tokiwa.zen` 和 `tokiwa.tocOpen` ，避免刷新时短暂显示双栏或展开目录。
- `.zen-anim` 仅在显式切换时生效。表格和代码块一次排到目标宽度，展开时逐渐显示
  两侧内容，收起时淡入。系统选择减少动态效果时直接切换。
  检查长公式和列表中的长标识符，避免整个页面产生横向滚动条。

## 2. 模板与数据

- `single.html` 将带内容指纹的首键表地址写入 `data-cjk-src` 。首次使用 `Sneak` 时请求。
  `baseof.html` 与 `partials/site-scripts.html` 通过 `.IsPage` 区分文章和列表资源。

- `single.html` 和 `partials/page-header.html` 用同一个 `.Title` 输出正文上方和左栏的标题。
  两处共用 `.article-title` ，由 `assets/reading.css` 控制显示。保留 `[data-zen-title] + article`
  的相邻关系，供 `assets/article-title.js` 测量位置。`.c-rich-text` 内的一级标题全部隐藏，
  章节内容应从二级标题开始。
- `list.html` 用 Hugo 的 `.Paginator` 分页并按年分组。归档另走 `posts/list.html` 。
- `_markup/render-image.html` 为本地 Markdown 图片补充固有尺寸。宽度超过 768 px 的
  PNG 可生成 `srcset` 候选，保留原始 `src` 。桌面端的 `sizes` 按双栏比例计算，
  最大为 63 rem。改动正文宽度时同步更新图片的显示宽度提示。
- `terms.html` 输出词条总览，当前笔记站有同名覆盖。`taxonomy.html` 遍历单个词条的
  `.Pages` ，调用 `summary.html` 输出所有文章，交给单屏分页器处理。
- `index.json` 遍历本次构建的常规页面，索引标题、描述、标签、分类、系列、路径和全文。
  正文保留代码、表格和折叠答案，去除复制按钮、语言标签与批注编号，解码 HTML 实体。
  调整字段时同步核对 `assets/site-search.js` 。`list.xml` 输出 RSS，按
  `.Site.Config.Services.RSS.Limit` 控制条数，条目描述使用文章内容。

## 3. 验证

打开长文章和短列表，检查站名位置、侧栏底边及页脚。分别在文章开头和中段切换 `zz` ，
核对长标题换行、阅读位置和刷新后的标题位置。退出专注模式后，确认表格和代码块回到
正文宽度范围内。更改输出模板后，核对首页的 `index.json` 和 `index.xml` ，
用同一篇文章比对标题、路径和正文。
