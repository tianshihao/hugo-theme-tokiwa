# Webpack 构建产物

`src/js/index.js` 仅导入 `src/sass/style.scss` 。生产构建提取出 `app.css` ，
当前 `app.js` 为空文件，`layouts/partials/site-scripts.html` 跳过加载。
页面交互主要在 `assets/site-scripts.js` 中实现。

`layouts/partials/theme-assets.html` 将这里的 `app.css` 并入公共布局样式。
调整基础样式时，在主题根目录运行 `npm run build` ，
检查产物与 `data/webpack_assets.json` 的文件名是否一致。构建可能覆盖现有样式，
逐项审查差异，尤其留意颜色变量、字体栈以及模板和脚本动态添加的类。

用 Hugo 预览首页、归档和文章，检查双栏布局、链接颜色、代码字号和键盘选中状态。
单独验证 Webpack 成功出包无法确认这些样式实际生效。
