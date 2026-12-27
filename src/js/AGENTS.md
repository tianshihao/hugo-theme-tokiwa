# 样式打包入口

`index.js` 只导入 `../sass/style.scss` 。webpack 将样式提取到 `static/dist/app.css` ，
当前提交的 `static/dist/app.js` 因此为空。删除这条导入会切断样式入口。

`layouts/partials/site-scripts.html` 跳过空的 `app.js` ，引用 Hugo 合并的公共脚本。
导航、目录和专注模式在 `assets/site-scripts.js` 中维护。给入口增加交互前，先核对
公共脚本已有的事件监听，避免重复绑定。

调整入口后检查打包结果是否仍包含正文样式。在桌面浏览器打开文章，检查控制台错误，
用 `za` 开合目录、用 `zz` 切换专注模式，确认每组按键只触发一次切换。
