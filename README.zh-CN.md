# Lexis：Obsidian 的 Markdown 原子词条与全库自动高亮插件

[English](./README.md)

[![Obsidian Downloads](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json&query=%24%5B%27lexis%27%5D.downloads&label=Obsidian%20%E4%B8%8B%E8%BD%BD&color=7c5cff&style=flat-square)](https://obsidian.md/plugins?id=lexis)
[![Latest Release](https://img.shields.io/github/v/release/Heptazero/obsidian-lexis?label=%E6%9C%80%E6%96%B0%E7%89%88%E6%9C%AC&style=flat-square&color=5b3fd9)](https://github.com/Heptazero/obsidian-lexis/releases/latest)
[![License](https://img.shields.io/github/license/Heptazero/obsidian-lexis?style=flat-square)](./LICENSE)

![Lexis 演示 — 在网页、论文与书籍中自动高亮术语并实时联动 Obsidian 笔记库](./docs/media/lexis-demo.gif)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/stats/downloads-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./docs/stats/downloads-light.svg">
  <img alt="Lexis Obsidian 社区下载趋势" src="./docs/stats/downloads-light.svg" width="100%">
</picture>

**Lexis 把普通 Markdown 原子笔记变成阅读时随处可见的个人词典。** 笔记标题和别名就是词条。以后再次遇到这个术语时，Lexis 会自动高亮；悬浮直接查看原子笔记，点击则可以回到原笔记阅读完整内容。

主要工作流很简单：为一个概念、人物、方法或名称写一次原子笔记，以后在任何阅读内容中重新认出它。Markdown、PDF、兼容的 EPUB 阅读器、浏览器和 Zotero 都可以继续使用同一套笔记。

如果某个词不值得单独建立原子笔记，也可以在一篇 Markdown 中集中写多个轻量的“单文件词典词条”。小说人物表、缩写表或小型项目术语表只是这种次要存储形式的例子。

以后如果有少数词条确实需要刻意记忆，可以顺手把同一批笔记用于 FSRS。复习只是附加层；不启用复习，也能完整使用词典、高亮和悬浮卡片。

Obsidian 库就是数据库，不需要账号、云服务或专有词典格式。

## 用自己的笔记组成词典

| 如果你需要 | Lexis 提供 |
| --- | --- |
| 重新遇到已经记录过的术语 | 自动高亮笔记标题或别名；悬浮查看原子笔记，点击打开原笔记 |
| 纯 Markdown 个人词典或术语库 | 默认一个原子笔记一个词条，也支持别名、文件夹、标签与目录笔记双链 |
| 一篇文件保存多个轻量词条 | 集中记录不值得拆成独立笔记的小说人物、缩写或项目术语 |
| 在不同阅读工具中共用词典 | PDF、EPUB、浏览器、Zotero、Canvas 与 Excalidraw 都以 Obsidian 词库为唯一数据源 |
| 阅读后的可选复习 | 只把需要刻意记忆的词条用于 FSRS，不复制到第二套数据库 |

## 常见问题

### Obsidian 能否在再次遇到术语时，直接显示对应的原子笔记？

可以。Lexis 把笔记标题和别名索引为词条。它们再次出现在支持的阅读界面时会自动高亮；悬浮显示来源笔记，点击可以打开原笔记。解释始终保存在 Markdown 原子笔记中，不会复制进插件专有数据库。

### 有没有纯 Markdown 的 Obsidian 个人词典插件？

有。Lexis 可以把普通笔记文件夹、标签、单个文件、目录笔记的直接双链，或一篇笔记里的多个内联词条作为词典。释义不会被锁在 JSON 或专有数据库里。

### 一篇 Markdown 能否保存多个词典词条？

可以。“单文件词典词条”是原子笔记之外的紧凑形式，适合小说人物、缩写或其他不值得单独建文件的小词条，仍然支持别名、分类与词条颜色。

### 有没有能在全库自动高亮词条、悬浮显示释义的 Obsidian 插件？

有。Lexis 会在支持的界面中匹配笔记标题与别名，在原文中高亮，并用悬浮卡直接展示词条笔记。每个词典都能独立控制是否显示。

### PDF、EPUB、网页和 Zotero 能否共用同一个 Obsidian 词典？

可以。Lexis 支持 Obsidian 内置 PDF 阅读器和兼容的 EPUB 阅读器；可选的 Lexis Web 与 Lexis for Zotero 继续读取同一套本地 Markdown 词典。文档需要具有可选择的文字层。

### Markdown 个人词典能否直接用来背诵？

可以。Lexis 内置 FSRS，支持整篇笔记、问答语法与挖空卡。复习并非必选；只使用全库高亮和悬浮释义，也不需要把每个词条变成卡片。

## 核心工作流

### 把原子笔记直接作为词条

让 Lexis 读取一个或多个文件夹、标签、单个文件或目录笔记双链。每篇原子笔记的标题就是词条，frontmatter 别名是额外的匹配名称，正文仍是解释。这是默认工作流：遇到术语、查看原子笔记，需要更多上下文时再打开它。

词条名或别名冲突时，设置列表中靠上的词典优先。同一词典内，词条名优先于别名；仍有重名时，按文件路径和词条位置稳定选择。拖动词典即可调整优先级，不会删除其他词条。

### 在一篇文件中保存多个轻量词条

给笔记添加 `lexis-inline: true`，再写 `主词 / 别名=> 批注`。`/` 前后空格可省略，分隔符可在设置中修改，`\/` 表示字面斜杠。旧设置若仍与闪卡语法相同，内联词条文件会优先识别为词条。适合记录小说人物、缩写、地名、物品，以及其他不需要单独原子笔记的小词条。

```md
---
lexis-inline: true
---

## 人物
叶尔达 / 亚尔 {船长}:: 画师，在不同章节使用过多个名字。
奥托:: 用笔记本保存别人会忘记的信息。
```

可以用“词条颜色”帮助识别人名或概念，而不必记住颜色代码。在“内联条目库 → 词条颜色”中，一行可以写 `船长 / 指挥官 / ENTJ`；`/` 前后的空格可省略，三个名称都对应同一种颜色。内联词条末尾写 `{船长}`，输入 `{` 或把光标放进 `{}` 会模糊搜索已有颜色名称；文中使用但尚未配置的名称会列在“词条颜色”设置顶部。一个文件一个词条时在 frontmatter 写 `lexis-color: 船长`。悬浮卡会保留词条实际使用的名称。也可以直接写 `{#8b5cf6}` 或 `lexis-color: "#8b5cf6"`。词条颜色优先于分类、标签、词典和全局颜色。

内联词条可以按文件或标题分类。标题分类可使用最近标题，也可固定为一级至六级；例如选择 `##` 后，下面的 `### 性格`、`#### 经历`仍继承最近的二级标题，适合把“人物”“设定”等作为全局分类。在内联笔记中输入对应级别的标题标记和空格时，编辑器会模糊搜索所有内联笔记里的同级标题，便于跨小说复用统一分类。

### 在不同阅读界面使用同一个词库

Lexis 会高亮已收录的词，悬停显示笔记。支持：

- Obsidian Markdown、实时预览、Canvas 节点与连线标签，以及内置 PDF 阅读器
- 兼容的 epub.js EPUB 阅读器
- 通过 **Lexis Web** 支持 Chromium 浏览器
- 通过 **Lexis for Zotero** 支持 Zotero Reader

划词后可以加入指定词典、收藏出处或设为已有词条的别名。Obsidian 始终是唯一数据源；浏览器与 Zotero 通过带令牌的本机回环桥接访问数据。

Obsidian 中每个词典都有独立高亮开关。Lexis Web 则按网站单独保存词典显示状态：从扩展弹窗控制当前网站显示哪些词典。浏览器选择不会覆盖 Obsidian 设置，切换后当前页面立即更新。

### 可选：复习少数需要刻意记忆的词条

Lexis 不启用复习也能作为完整的阅读词典。如果少数词条值得刻意练习，可以继续复用原来的 Markdown 笔记和词典结构：

<details>
<summary>复习功能</summary>

- FSRS 间隔重复：整篇笔记卡和出处填空卡
- 词典可组合文件夹、标签、单个文件和目录文件内双链；内容可选整篇笔记、语法卡或两者
- 多挖空卡可当场选择显示一个或全部答案，也可搁置卡片而不删除笔记或高亮
- 每日最低目标与完整目标、去重后的完成数、可点击查看日志的七日记录
- 复习计划统一选择一个或多个词典；重复收录的卡片共用一份进度，不会重复背诵
- 未背过与已背过共用词典筛选；可按词典、文件夹、标签、目录文件内双链、来源笔记或所在标题分类
- 背诵顶部进度条：绿色已完成、红色待重试、浅色剩余；支持撤销和跳过
- 可折叠的长期复习热力图
- 高亮随记忆稳定度提高而渐隐
- 真实阅读中的悬停可以把较远的复习日期拉近
- 按“长期没有自然相遇”列出淘汰候选，最终决定始终由你做

</details>

## 安装

### Obsidian

在“设置 → 第三方插件 → 浏览”中搜索 **Lexis**。手动安装时，从[最新 Obsidian release](https://github.com/Heptazero/obsidian-lexis/releases/latest)下载 `main.js`、`manifest.json`、`styles.css`，放入 `<vault>/.obsidian/plugins/lexis/`。

### 浏览器插件

1. 下载 [Chrome 版 Lexis Web 1.2.7](https://github.com/Heptazero/obsidian-lexis/releases/download/browser-v1.2.7/lexis-web-1.2.7.zip)或 [Firefox 版 Lexis Web 1.2.7](https://github.com/Heptazero/obsidian-lexis/releases/download/browser-v1.2.7/lexis-web-firefox-1.2.7.zip)，然后解压。
2. 打开 `chrome://extensions`，启用“开发者模式”，选择“加载已解压的扩展程序”。
3. 在 Lexis 设置中启用“本机桥接”，把端口和访问令牌填入 Lexis Web。

开发者模式加载的 Chrome 扩展不会自动更新。新版本发布后，用新文件夹替换旧文件夹。

**Mac Safari 预览版：**运行 `sh pkg/browser-extension/scripts/build.sh` 后，在 Safari 26+ 的“添加临时扩展”中选择 `pkg/browser-extension/dist/safari/` 或 `dist/lexis-web-safari-<版本>.zip`。临时加载无需 Xcode 或开发者年费，详见 [Safari 安装说明](pkg/browser-extension/INSTALL-SAFARI.md)。这是待真实 Safari 验收的本地预览版，不是签名应用或 iPhone/iPad 安装包。

### Zotero 插件

1. [下载 Lexis for Zotero 0.2.2（`lexis-zotero-0.2.2.xpi`）](https://github.com/Heptazero/obsidian-lexis/releases/download/zotero-v0.2.2/lexis-zotero-0.2.2.xpi)。
2. 在 Zotero 中打开“工具 → 插件”，选择“从文件安装插件”。
3. 填入同一个本机桥接端口和令牌。

第一次手动安装后，Zotero 可以通过插件内的更新地址自动更新。

## 快速开始

1. 在“设置 → Lexis”中添加词典文件夹。
2. 阅读 Markdown、PDF 或 EPUB。命中的词会高亮，悬停显示卡片。
3. 划词加入词典；Lexis 可以把所在句子一起保存为出处。
4. 不划词也能收词：在 Lexis 主页、Obsidian 命令面板或浏览器扩展面板使用「添加词条」。在浏览器里可以勾选把当前网页附为出处。

设置页可切换中文和 English。翻译按消息键集中在 `src/i18n.ts`，每句中英文挨在一起；新增语言不需要在界面代码中到处找文字，也不依赖 AI 记住旧翻译的位置。

### 数据存在哪里

词条和整篇笔记的 FSRS 属性仍在库内 Markdown 中。相遇、复习状态、计划与近期日志统一保存在“设置 → Lexis → 数据存储 → **数据文件夹**”指定的非隐藏目录，默认 `Lexis-data`；已有可见的相遇目录会沿用。输入路径后点勾才迁移，点还原撤销草稿。详细历史默认保留 90 天，可以调整；清理不重置当前排程。隐藏的 `.obsidian/plugins/lexis/data.json` 只留配置，不保存学习记录。浏览器设置与临时词库缓存仍在扩展本地存储中。[新数据格式](docs/learning-storage.md)需要各设备统一更新，并同步配置与可见数据文件夹，不要混用旧版继续复习。

## 笔记代码块

在词条笔记中使用 `lexis` 代码块：

- `curve`：记忆保留曲线
- `rel`：按标题分组展示正向和反向引用
- `rel {{标题}}`：补全指定标题下的反向引用；把占位符换成实际标题，不保留花括号
- `occ`：尚未收藏的出处
- `derived`：词典中引用当前词条的笔记，不按标题筛选；不判断构词派生
- 留空：显示适用的全部区块

关系类型取自标题文字，不限定“近义词”等预设名称；`#` 到 `######` 都能识别。比如：

`cold.md`：

````md
## 反义词
[[warm]]

```lexis
rel
```
````

`warm.md`：

````md
```rel
反义词
```
````

第一篇展示 `warm`，第二篇自动展示引用它的 `cold`。不必在第二篇手写 `[[cold]]`。“反义词”只是 `{{标题}}` 的示例，可以换成任意标题。代码块只补全反向链接；已有的正向链接不会重复显示。

`lexis-home` 用于嵌入主页摘要，`lexis-heatmap` 只显示热力图。

每日目标在“设置 → Lexis → 复习 → 复习目标”中调整。当天首次打开主页摘要时确定目标，修改从明天生效。每个挖空单独计一张，不受“逐个显示 / 全部显示”影响；记住后每天只计一次完成，换一个复习入口也不会清零。

在 Lexis 主页添加常用复习计划；`lexis-home` 可按名称展示某个计划：

````md
```lexis-home
plan: 数学
```
````

不写 `plan:` 时显示所有计划的合并范围；没有计划则显示词典。目标、计划和当天目标快照统一保存在指定的数据文件夹中。

## 为什么是个人词典

Lexis 的出发点是：**词汇是基础设施，不是学习科目。** 每进入一个领域，术语就多一层；半懂不懂的词，恰好最容易在阅读时被眼睛略过。

- **随身的词典可以成为记忆的一部分**：[Clark 与 Chalmers 的延展心智论](https://www.alice.id.tue.nl/references/clark-chalmers-1998.pdf)讨论了一个持续可得、被稳定信任的外部存储如何像回忆一样工作。Lexis 追求的就是同一个词库、悬停即查、出现在每个阅读界面。
- **高亮负责让你注意到**：文本增强研究显示，视觉增强会吸引注意，并能改善相对未增强输入的学习效果（[眼动研究](https://www.cambridge.org/core/journals/applied-psycholinguistics/article/investigating-the-effects-of-prolonged-exposure-to-textual-enhancement-on-attention-and-learning-a-preposttest-measures-eyetracking-study/AC5C9DE823DEC3613B31C260393D32A8)、[词汇与语法研究](https://www.cambridge.org/core/journals/studies-in-second-language-acquisition/article/investigating-textual-enhancement-and-captions-in-l2-grammar-and-vocabulary/EF080D9AC64C7E2BFFB90AC799C38C69)）。它不能代替记忆提取。
- **词靠反复相遇学会**：查一次只是一个事件；在真实语境中反复遇到，才逐渐变成知识。全局高亮把普通阅读变成再相遇的来源。
- **注意到不等于记住**：因此 Lexis 把注意与复习分开。高亮让术语被看见，[FSRS](https://github.com/open-spaced-repetition/fsrs4anki/wiki/ABC-of-FSRS)负责安排提取练习。

Lexis 不承诺读得更快，也不承诺不费力地学习。

## 为什么高亮会渐隐、复习会回流、词条会被淘汰

- **显著性是稀缺资源**：重复的视觉提示会逐渐失效，与界面研究中的 [banner blindness](https://en.wikipedia.org/wiki/Banner_blindness) 属于同一类现象。FSRS 稳定度 `S` 增长后，高亮按 `最终透明度 = 基础透明度 × [1 - S/(S+20) × (1-渐隐下限)]` 淡向可调下限；技能内化后，辅助物应该退场。
- **悬停可能暴露回忆卡顿**：[测试效应](https://en.wikipedia.org/wiki/Testing_effect)与[合意难度](https://en.wikipedia.org/wiki/Desirable_difficulty)相关研究说明，尝试提取本身有信息量。悬停也可能只是好奇，所以 Lexis 最多把日期拉近，不把它计作复习，也不修改难度分数。
- **重要性只能从使用中显现**：添加时无法知道一个词会成为领域骨架，还是再也不会出现。Lexis 只摆出长期未相遇的证据，让你选择淘汰、留下或已掌握，从不自动裁决。
- **个人词典是只有一个读者的 OED**：[牛津英语词典](https://en.wikipedia.org/wiki/Oxford_English_Dictionary)曾依靠带日期和来源的引文卡片积累语料。Lexis 把同一种模式用于一个人的阅读史：释义和出处从真实相遇中长出来。

## 隐私与结构

- 词典数据保存在库内普通 Markdown 文件中。
- 复习状态保存在 `lexis-*` frontmatter 字段中。
- 可选桥接只监听可配置的本机回环端口，并要求令牌。
- 浏览器和 Zotero 伴侣端不会形成另一套数据库。
- 没有文字层的扫描版 PDF 无法高亮。
- 设置右上角可重新加载插件、检查更新。只在点击时连接 GitHub；有适用的新版时先确认，再下载替换三个插件代码文件，失败会尝试恢复旧代码。开发目录可重载，不自动更新。

完整说明见 [Lexis 隐私政策](./PRIVACY.md)。

## 开发

仓库同时包含三个端：

- Obsidian：`src/`，构建为 `main.js`
- 浏览器：`pkg/browser-extension/`
- Zotero：`pkg/zotero-extension/`

Obsidian 源码使用 TypeScript。首次运行 `npm install`，之后可用 `npm run typecheck`、`npm run build` 和 `npm run dev`。发布包仍只有移动端可用的 `main.js`、`manifest.json`、`styles.css`。

问题与贡献请提交到 [GitHub 仓库](https://github.com/Heptazero/obsidian-lexis)。
