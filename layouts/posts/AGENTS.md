# 文章归档

`list.html` 筛选 `site.Params.mainSections` 中的常规页面，完整输出所有归档行。
浏览器按可用高度分页。每行都保留年份和分隔线，供翻页或窗口尺寸变化后重新分组。

- `data-home-post-year` 保存原始年份。`assets/site-scripts.js` 中的 `showItem()`
  只在当前页首行及年份变化处显示年份和分隔线。同一年跨页时，下一页重新显示年份。
- `syncDescriptionRows()` 批量测量年份与日期列宽，用描述行中两个隐藏的 `span`
  对齐描述与标题。保留 `data-home-archive-year` 、`data-home-archive-date` 及
  `data-home-archive-divider` ，用于计算列宽和分隔线到文字的距离。
- `measureRows()` 分别测量每行作为页首和接续行时的高度，结果随列表容器保留。
  仅可用高度变化时复用行高计算分页。宽度、字体或内容变化后重新测量。
- 保留标题链接的 `data-home-archive-title` 和描述的 `data-home-post-desc` ，
  键盘导航用它们确定高亮范围，打开文章时只使用标题链接。
  年份字号与词条标签共用 `--label-font-size` 。

在桌面改变窗口高度，核对跨年、同年跨页、有无描述的归档行。用逗号和句号翻页，
切换栏目后再回到归档。打开文章并按 `h` 返回，确认页码、年份和选中行都正确。
