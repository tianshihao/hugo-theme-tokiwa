# 新建内容的默认模板

`default.md` 为新文章生成 TOML 页首。标题取自 `.TranslationBaseName` ，将连字符换成空格后
转换为标题大小写。日期取自 `.Date` ，标签和描述初始为空。模板没有设置 `draft` ，新稿需要
保留为草稿时，应检查生成文件中的草稿标记。

当前笔记站的 `archetypes/default.md` 优先于主题同名文件。站点模板用
`.File.ContentBaseName` 生成标题并默认设置 `draft = true` 。
调整该站的新稿默认值时，先检查站点目录。

验证主题模板时，在启用了本主题且没有同名覆盖的临时站点运行
`hugo new content posts/sample-note.md` ，检查标题、日期、标签数组、描述和草稿状态。
新建内容才会套用模板，重建已有文章无法验证这项改动。
