# 模板数据

## 1. 代码块语言名

`layouts/_default/_markup/render-codeblock.html` 将围栏语言名转成小写，再通过
`hugo.Data` 查询 `code-langs.yaml` 。键使用小写短名，值为徽标显示名。未命中时保留
`.Type` 原值。代码块的 `data-lang` 也保留原值，供浏览器选择 TextMate 语法。

新增别名时，分别检查徽标和语法支持。若需高亮，还要核对
`static/lib/grammars.json` 中的语言映射和语法文件。用 `cpp` 和一个未知语言名
构建示例，检查前者显示 C++ 且
`data-lang` 仍为 `cpp` ，后者显示原名。

## 2. 前端资源清单

`webpack_assets.json` 只记录文件名。现有 webpack 配置不会重写清单。
`layouts/partials/theme-assets.html` 从 `static/dist/` 读取 `app.css` 对应的文件，
并入公共布局样式。`layouts/partials/site-scripts.html` 只引用有内容的 `app.js` 。

调整文件名后，在站点根目录执行 `hugo -D` ，核对输出目录的 `dist/` 静态文件和
`tokiwa/` 下带内容指纹的布局样式。当前 `app.js` 为空，页面不应发起对应请求。
