# 主题资源打包

## 1. 入口和输出

`base.config.js` 以 `src/` 为工作目录，入口 `app` 指向 `js/index.js` 。
JavaScript 经 Babel 处理。样式先由 Sass 编译，再经 PostCSS 和 `css-loader` 处理，
最后由 `MiniCssExtractPlugin` 提取。输出目录为主题的 `static/dist/` 。

Hugo 通过 `data/webpack_assets.json` 定位 `app.css` 和 `app.js` 。
改动入口名、输出路径或文件名时，同时检查清单和模板中的 `dist/` 前缀。
笔记站的 Pages 工作流直接构建 Hugo 站点，不会运行这里的打包命令。

## 2. 开发与生产

需要重建资源时，在主题根目录用 `npm ci` 安装锁定依赖。两种模式都会写入同一输出目录。

- `npm run dev` 使用 `dev.config.js` ，持续监听改动并启用 `eval-source-map` 。
  生成生产文件前先停止监听。
- `npm run build` 设置 `NODE_ENV=production` 并使用 `prod.config.js` ，分别压缩 CSS
  和 JavaScript。执行 `npm start` 也会触发这一构建。

生产模式下的 PurgeCSS 由 `postcss.config.js` 启用，只扫描主题的
`src/` 和 `layouts/` 中指定的文件。站点覆盖模板独有的类和动态拼接的类可能被移除。

## 3. 产物验证

1. 在主题根目录运行 `git diff -- static/dist` 。已提交的 CSS 做过颜色变量替换，
   当前打包配置没有这一步。逐项核对并恢复需要的变量引用，保留 Vim 高亮的透明度。
2. 从站点根目录运行 `hugo server -D` ，检查带内容指纹的布局样式。`theme-assets.html`
   应先合并 `static/css/tokens.css` ，再合并 `static/dist/app.css` 和 `assets/layout.css` 。
   当前 `app.js` 为空，页面应跳过该请求。
3. 在桌面浏览器检查首页导航高亮、标签分栏、文章目录和代码块，尤其留意站点覆盖模板
   使用的工具类是否仍有效。
