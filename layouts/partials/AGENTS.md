# 公共模板与页面交互

站点页头由 `site-header.html` 和 `site-navigation.html` 组成。文章改用
`page-header.html` 显示标题、目录和返回入口。两者的站名都链接到根路径 `/` ，
供导航脚本按路径识别首页。默认侧栏由 `site-aside.html` 渲染。

## 1. 资源加载

- `theme-assets.html` 按语言和 `.IsPage` 缓存构建结果，返回布局样式、阅读样式和公共脚本。
  `site-scripts.html` 引用公共脚本。`assets/frame-clock.js` 先于动画和交互模块加载，
  为普通阅读、对象导航及原生过渡提供统一的目标节奏。页面交互在
  `assets/site-scripts.js` 中维护。
- `resource-content.html` 只检查模板实际使用的正文。检测到 `code` 元素时，
  `code-theme.html` 才引入 TextMate。启用 `math` 后，`math.html` 先排除代码等
  自动渲染会跳过的内容，检测到公式起始符再请求 KaTeX。
- 启用 `params.fuse` 时，`theme-assets.html` 将 `assets/site-search.js` 合入列表和
  文章各自带指纹的脚本，包含 `assets/site-search.css` 样式。`site-scripts.html` 提供首页
  JSON 地址，首次聚焦侧栏或顶部搜索框才请求索引。两处 `partialCached` 的缓存键要一致，
  保证预加载的资源和实际执行的相同。

## 2. 导航与分页

- `readPane()` 保存一级栏目的正文和页脚子节点。`applyPreview()` 先解除旧页面的分页
  和定位，再把目标节点放回原有外框。同一列表容器可以复用已测的行高和分页结果。
- `prefetchFirstLevel()` 在浏览器空闲时逐个低优先级请求其余一级栏目。页面不可见时
  暂停，检测到省流量或 2G 时跳过。预取、预览和确认共用请求，过期响应不能覆盖新选择。
- 左栏中用 `j` 和 `k` 预览，`l` 、回车或单击确认。当前页颜色只在确认后出现。
- 进入左栏前用 `captureView()` 保存 `originView` 。预览改变 `effectivePath` ，
  确认时 `commitSection()` 更新 `committedPath` 、地址和标题。`Esc` 撤回预览。
- `rememberView()` 分别记录栏目最近位置和单次访问位置。`restoreView()` 按文章链接、
  词条路径与标题链接还原，索引作为后备。刷新、前进和后退优先使用对应的访问记录。
- `tokiwa.vimReturn` 在跨文档导航间传递来源，文章把来源存入 `history.state.tokiwaSource` 。
  词条页根据自身路径恢复上级卡片。预览和翻页不新增浏览器历史记录。
- `assets/navigation-motion.js` 的 `move()` 负责光标，`pane()` 负责预览和进入或返回，
  `page()` 负责用户翻页。普通光标在滚动时清除临时高亮，文章对象高亮随正文移动。
  窗口尺寸变化时清理光标动效，连续翻页时中断上一次动效。正文切换只移动子节点，
  保留专注模式对外框的平移。
- `one-screen.html` 根据页面类型判断单屏布局。`home-pager.html` 提供首尾页、
  前后页和中间页码区。`data-home-page-status` 用于播报页码。通用列表走
  `list-footer.html` 和 `pagination.html` 。
- `buildPagesByHeight()` 按可用高度分页，`pinBottomRails()` 按未平移的坐标定位侧栏和页脚。
  翻页只更新涉及的行。容器宽度、字体或内容变化时重新测量，分页后按选中的文章定位。
  首页和词条列表按最小间距 1.25 rem 测算容量，均分剩余高度，
  常规页间距上限 2.5 rem，尾页 2 rem。

## 3. 排版与阅读

- `syncLabelFontSize()` 根据实际字形高度计算归档年份和词条标签字号，使其占两行标题。
  字形比例和标签宽度可复用，字体加载后清空缓存。`fitLongTags()` 批量测量标签原名和
  缩略名，变宽后可恢复原名。卡片按上下分隔线对齐。`align()` 和 `taxMeasureBounds()` 共用
  `TAXONOMY_DESIGN` 的 13 px 间距与 2 px 高亮留白。标签高亮随标签平移，保持原尺寸。
- 文章启用 `toc` 时，`toc.html` 渲染目录，`za` 与三叶草按钮控制折叠。
  `page-footer.html` 保留前后篇的两个外框，使仅有一个相邻条目时仍靠对应边缘对齐。
- `page-header.html` 的 `.article-title` 与正文前的 `data-zen-title` 共用文章标题。
  `assets/article-title.js` 在专注模式切换时衔接两处位置。进入后标题随正文滚动，
  已滚到中段时不让标题划过正在阅读的段落。进入导航时恢复左栏，顶部搜索保持当前布局。
- `code-theme.html` 读取 `params.codeFont` ，默认注册 Fira Code 的四个字重。
  行内代码和代码块共用字体。语法配色由 `params.codeScheme` 选择。
  语言徽标和复制按钮使用半透明青绿色底，保持等宽，不做背景模糊。
  `pre.tm-code` 使用 `--block-shadow` ，与正文图片和批注框保持一致。
  修改字体后检查 `document.fonts.ready` 触发的重新测量，避免专注模式出现多余的滚动条。
- `fitContent()` 先读取容器尺寸，再批量设置表格和代码块宽度。只缓存内容的固有宽度，
  字体加载、表内图片加载、高亮改写内容时重新测量。折叠区域在打开后参与测量。
- `zz` 切换后，宽表格和代码块按需扩展到 `--tbl-spread-max` 以内，窄表格保持居中。
  常规模式下宽度不得超过直接容器，长代码在块内滚动。宽度一次确定，仅视口内
  宽度变化的块参与裁切展开或淡入。`keepReadingPosition()` 按所在表格行内的比例
  或上方表格的底边补偿阅读位置。切换结束后刷新目录和滚动条。

## 4. 验证

在桌面连续切换归档、标签和首页，检查同一路径的请求次数、页码和键盘高亮。
预览后按 `Esc` ，确认原行和页码恢复。打开带目录、宽表格和长代码行的文章，
切换 `za` 和 `zz` 后刷新，检查标题位置、正文居中与横向滚动。用返回按钮和 `h`
分别检查来源页和选中项。
