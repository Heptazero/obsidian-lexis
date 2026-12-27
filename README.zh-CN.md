# Lexis：Obsidian 个人词典、自动高亮与悬浮释义

[English](./README.md) · [在 Obsidian 中安装](https://obsidian.md/plugins?id=lexis) · [安装指南](#安装)

[![Obsidian 下载量，点击查看下载趋势](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json&query=%24%5B%27lexis%27%5D.downloads&label=Obsidian%20%E4%B8%8B%E8%BD%BD&color=7c5cff&style=flat-square)](https://www.moritzjung.dev/obsidian-stats/plugins/lexis/#downloads)
[![Latest Release](https://img.shields.io/github/v/release/Heptazero/obsidian-lexis?label=%E6%9C%80%E6%96%B0%E7%89%88%E6%9C%AC&style=flat-square&color=5b3fd9)](https://github.com/Heptazero/obsidian-lexis/releases/latest)
[![License](https://img.shields.io/github/license/Heptazero/obsidian-lexis?style=flat-square)](./LICENSE)

**Lexis 是一款本地优先的 Obsidian 个人词典插件。一篇 Markdown 笔记就是一个词条。** 文件名是词条名，正文是释义，`aliases` 可以放缩写、译名或人物别称。选好词典文件夹，Lexis 就会在全库自动高亮匹配的文字。悬停看释义，点击打开原笔记，无需手动插入 `[[双链]]`。

![在网页上选中 Rotary Position Embedding，点击 Add to Lexis，右侧的 Obsidian 里出现带出处的新笔记](./docs/media/lexis-add-term.gif)

*用 Lexis Web 在网页上划词，点「+」把术语和原句存进 Obsidian。已有笔记可以直接用，不需要浏览器扩展。*

[读论文查缩写](#读论文时怎么在-pdf-里查自己记过的术语) · [读小说查人名和地名](#读小说总忘记人名和地名能悬停看人物介绍吗) · [用原句背单词](#怎么用读过的英文原句背单词) · [用 FSRS 复习闪卡](#lexis-如何用-fsrs-安排复习)

<a id="快速开始"></a>

## 读论文时，怎么在 PDF 里查自己记过的术语？

论文里只写了 **RoPE**，你却把笔记存成了英文全称。把缩写和中文译名加为别名，下次不管遇到哪种写法，Lexis 都能显示同一篇笔记。

1. 在 **设置 → Lexis → 词库** 添加词典，选择已有的笔记文件夹，例如 `概念/`。
2. 打开 `概念/Rotary Position Embedding.md`，把缩写和中文名填进笔记属性 `aliases`。普通 Markdown 笔记就够了：

   ```md
   ---
   aliases: [RoPE, 旋转位置编码]
   ---

   读论文时可以把它想成给每个位置的向量转一个角度。比较两个向量时，角度差反映它们的相对位置。
   ```

3. 在另一篇笔记里写「这个模型使用 RoPE」，切到阅读视图或实时预览。悬停在 **RoPE** 上就能看到这段解释。写 **旋转位置编码** 或英文全称也能查到同一篇笔记。

打开带文字层的 PDF，在 Obsidian 内置阅读器里悬停 **RoPE**，也能看到这段解释。用 Zotero 读论文时，需要另装 [Lexis for Zotero](#zotero-插件) 并连接本机 Obsidian。

词条内容只需在原子笔记里改一次。高亮只改变显示，不会改写论文或笔记正文。

## 阅读时怎么收词？

| 遇到的情况 | 可以怎么做 |
| --- | --- |
| 第一次见到一个术语 | 划选文字，选词典，点「+」新建 Markdown 笔记。可以按模板填入原句和出处。 |
| 已经记过全称，又看到缩写或译名 | 划词后选「设为别名」，搜索已有词条，不必再建一篇笔记。 |
| 想保留一个新例句 | 把这次出现的位置和原句收藏为已有词条的出处。 |
| 手边没有可选中的文字 | 从 Lexis 主页、Obsidian 命令面板或浏览器扩展面板打开「添加词条」。在浏览器里可以勾选附上当前网页。 |

如果只想偶尔查词，把高亮的显示方式切换为**手动查询**。双击已有词条或划选短语即可查询，平时不显示整页高亮。

## 如何组织个人词典？

### 笔记分散在不同文件夹，必须搬到一起吗？

不用。一个词典可以合并文件夹、标签、单篇笔记和目录文件内的双链。比如给几篇分散的笔记加上 `#术语`，就能按标签收录。选目录文件时只收录它直接链接的有效笔记，不递归，也不包含目录文件本身。

每本词典可以单独开关高亮。**新词保存文件夹**决定划词时把新笔记放在哪里；留空的词典不会出现在新建目标中。

### 同一个缩写有两种含义，悬浮时显示哪一篇？

词典列表中排在前面的优先，拖动就能调整。同一本词典内，文件名优先于别名；仍然重名时按文件路径和词条位置选择。其他笔记不会被删除。

### 读小说总忘记人名和地名，能悬停看人物介绍吗？

可以。把人物、别称、地名和初次登场的章节写进同一篇 Markdown 笔记，每行一个词条。这种**单文件词典**也适合项目术语表和缩写表。

图里右侧的 `Novel Glossary.md` 有四个词条。在左侧正文里悬停 **Macondo**，只会弹出这个地名的释义。

![一篇 Obsidian 笔记收录四个词条，悬停在书中的 Macondo 上查看对应释义](./docs/media/lexis-single-file.gif)

演示里用的是 `::`，现在默认用 `=>`。把下面的内容复制到一篇空白笔记里，再到另一篇笔记中输入 `Macondo` 或「马孔多」，就能查到同一个词条。

```md
---
lexis-inline: true
---

## 人物与地点
Aureliano / 奥雷里亚诺 => 布恩迪亚家族的次子，内战中的上校。
Macondo / 马孔多 => 沼泽地里与世隔绝的河边小镇。
Melquíades / 梅尔基亚德斯 => 留下羊皮卷的流浪炼金术士。

## 生词
ephemeral => 短暂的，转瞬即逝的。
```

用 `/` 分隔别名，`\/` 表示斜杠本身。默认的 `::` 用于问答闪卡。自定义分隔符见「词库 → 内联条目库」。

<details>
<summary>给人物、地点和术语设置颜色与分类</summary>

可以用“词条颜色”帮助识别人名或概念，而不必记住颜色代码。在“内联条目库 → 词条颜色”中，一行可以写 `船长 / 指挥官 / ENTJ`；`/` 前后的空格可省略，三个名称都对应同一种颜色。内联词条末尾写 `{船长}`，输入 `{` 或把光标放进 `{}` 会模糊搜索已有颜色名称；文中使用但尚未配置的名称会列在“词条颜色”设置顶部。每篇笔记只写一个词条时在 frontmatter 写 `lexis-color: 船长`。悬浮卡会保留词条实际使用的名称。也可以直接写 `{#8b5cf6}` 或 `lexis-color: "#8b5cf6"`。词条颜色优先于分类、标签、词典和全局颜色。

内联词条可以按文件或标题分类。标题分类可使用最近标题，也可固定为一级至六级；例如选择 `##` 后，下面的 `### 性格`、`#### 经历`仍继承最近的二级标题，适合把“人物”“设定”等作为全局分类。在内联笔记中输入对应级别的标题标记和空格时，编辑器会模糊搜索所有内联笔记里的同级标题，便于跨小说复用统一分类。

</details>

## PDF、电子书和网页能共用这本词典吗？

| 阅读位置 | 需要什么 |
| --- | --- |
| Obsidian 阅读视图、实时预览、Canvas 节点和连线标签、Excalidraw 文本 | 启用 Lexis，打开相应词典的高亮。 |
| Obsidian 内置 PDF 阅读器、兼容 epub.js 的 EPUB 阅读器 | 文档要有可选择的文字。纯图片扫描件需要先做文字识别。 |
| Chrome、Edge、Firefox、Zen 和 Mac Safari 预览版 | 安装 [Lexis Web](#浏览器插件)。可以按网站切换词典，不影响 Obsidian 的设置。 |
| Zotero Reader | 安装 [Lexis for Zotero](#zotero-插件)，阅读论文时查同一批术语。 |

在 Obsidian 里查自己的笔记不需要账号或网络。浏览器和 Zotero 扩展通过本机桥接连接同一台电脑上运行的 Obsidian，需要配置端口和令牌。

## 怎么用读过的英文原句背单词？

读到 “The glow was ephemeral.”，划选 **ephemeral**，把它和原句一起保存到 `ephemeral.md`。在 **设置 → Lexis → 复习 → 卡片正面** 选择**出处填空**，复习这篇词条笔记时就会看到：

> The glow was ______.

翻面后可以对照自己的释义和出处。没有可用例句时，正面显示词条名。只想查词的话，不必创建复习计划。

## Lexis 如何用 FSRS 安排复习？

Lexis 支持整篇笔记、问答卡和挖空卡。**按排期复习**时，FSRS 间隔重复算法根据你的评分和距上次复习的时间，更新每张卡的难度和记忆稳定性，再结合目标记忆保留率计算下次复习日期。

考前只想把一章过两遍？在这篇笔记里写下闪卡，例如 `RoPE 的全称是什么？::Rotary Position Embedding`。在命令面板运行 **Lexis：复习当前文件**，选「临时突击」并把遍数设为 2。文件不必属于词典，练习也不会改变长期排期。

<details>
<summary>复习计划、记忆曲线和阅读回流</summary>

- 在词条笔记里用 [`curve` 代码块](#笔记代码块)查看记忆曲线；预测保留率是模型估计，不是实测正确率。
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

1. **Chrome / Edge：** 解压 [Chrome 版 ZIP](https://github.com/Heptazero/obsidian-lexis/releases/download/browser-v1.2.12/lexis-web-1.2.12.zip)，在扩展页打开“开发者模式”，选择“加载已解压的扩展程序”。
2. **Firefox / Zen：** 在 [GitHub Releases](https://github.com/Heptazero/obsidian-lexis/releases) 查找 Lexis Web 签名版 XPI，在 `about:addons` 里选择“从文件安装附加组件”。从签名版 1.2.11 起支持自动更新，无需在商店上架。
3. 在 Lexis 设置中启用“本机桥接”，把端口和访问令牌填入 Lexis Web。

开发者模式加载的 Chrome 扩展不会自动更新。新版本发布后，用新文件夹替换旧文件夹。

**Mac Safari 预览版：**运行 `sh pkg/browser-extension/scripts/build.sh` 后，在 Safari 26+ 的“添加临时扩展”中选择 `pkg/browser-extension/dist/safari/` 或 `dist/lexis-web-safari-<版本>.zip`。临时加载无需 Xcode 或开发者年费，详见 [Safari 安装说明](pkg/browser-extension/INSTALL-SAFARI.md)。这是待真实 Safari 验收的本地预览版，不是签名应用或 iPhone/iPad 安装包。

### Zotero 插件

1. [下载 Lexis for Zotero 0.2.2（`lexis-zotero-0.2.2.xpi`）](https://github.com/Heptazero/obsidian-lexis/releases/download/zotero-v0.2.2/lexis-zotero-0.2.2.xpi)。
2. 在 Zotero 中打开“工具 → 插件”，选择“从文件安装插件”。
3. 填入同一个本机桥接端口和令牌。

第一次手动安装后，Zotero 可以通过插件内的更新地址自动更新。

## 词典和复习数据存在哪里？

词条和释义是库里的 Markdown 文件。即使停用 Lexis，也能直接搜索和编辑。相遇记录、复习排程、计划和近期日志保存在「设置 → Lexis → 常规 → 数据存储」指定的可见文件夹，默认是 `Lexis-data`。详细历史默认保留 90 天，清理历史不会重置当前排程。

跨设备使用时，先把所有设备的 Lexis 更新到同一版本，再同步笔记、数据文件夹和插件配置。只同步隐藏目录里的 `data.json` 不会同步复习计划。详见[数据存储与迁移](docs/learning-storage.md)。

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

<details>
<summary>设计背景：阅读、记忆与复习</summary>

### 为什么是个人词典

Lexis 的出发点是：**词汇是基础设施，不是学习科目。** 每进入一个领域，术语就多一层；半懂不懂的词，恰好最容易在阅读时被眼睛略过。

- **随身的词典可以成为记忆的一部分**：[Clark 与 Chalmers 的延展心智论](https://www.alice.id.tue.nl/references/clark-chalmers-1998.pdf)讨论了一个持续可得、被稳定信任的外部存储如何像回忆一样工作。Lexis 追求的就是同一个词库、悬停即查、出现在每个阅读界面。
- **高亮负责让你注意到**：文本增强研究显示，视觉增强会吸引注意，并能改善相对未增强输入的学习效果（[眼动研究](https://www.cambridge.org/core/journals/applied-psycholinguistics/article/investigating-the-effects-of-prolonged-exposure-to-textual-enhancement-on-attention-and-learning-a-preposttest-measures-eyetracking-study/AC5C9DE823DEC3613B31C260393D32A8)、[词汇与语法研究](https://www.cambridge.org/core/journals/studies-in-second-language-acquisition/article/investigating-textual-enhancement-and-captions-in-l2-grammar-and-vocabulary/EF080D9AC64C7E2BFFB90AC799C38C69)）。它不能代替记忆提取。
- **词靠反复相遇学会**：查一次只是一个事件；在真实语境中反复遇到，才逐渐变成知识。全局高亮把普通阅读变成再相遇的来源。
- **注意到不等于记住**：因此 Lexis 把注意与复习分开。高亮让术语被看见，[FSRS](https://github.com/open-spaced-repetition/fsrs4anki/wiki/ABC-of-FSRS)负责安排提取练习。

Lexis 不承诺读得更快，也不承诺不费力地学习。

### 为什么高亮会渐隐、复习会回流、词条会被淘汰

- **显著性是稀缺资源**：重复的视觉提示会逐渐失效，与界面研究中的 [banner blindness](https://en.wikipedia.org/wiki/Banner_blindness) 属于同一类现象。FSRS 稳定度 `S` 增长后，高亮按 `最终透明度 = 基础透明度 × [1 - S/(S+20) × (1-渐隐下限)]` 淡向可调下限；技能内化后，辅助物应该退场。
- **悬停可能暴露回忆卡顿**：[测试效应](https://en.wikipedia.org/wiki/Testing_effect)与[合意难度](https://en.wikipedia.org/wiki/Desirable_difficulty)相关研究说明，尝试提取本身有信息量。悬停也可能只是好奇，所以 Lexis 最多把日期拉近，不把它计作复习，也不修改难度分数。
- **重要性只能从使用中显现**：添加时无法知道一个词会成为领域骨架，还是再也不会出现。Lexis 只摆出长期未相遇的证据，让你选择淘汰、留下或已掌握，从不自动裁决。
- **个人词典是只有一个读者的 OED**：[牛津英语词典](https://en.wikipedia.org/wiki/Oxford_English_Dictionary)曾依靠带日期和来源的引文卡片积累语料。Lexis 把同一种模式用于一个人的阅读史：释义和出处从真实相遇中长出来。

</details>

## 隐私与结构

Lexis Web 在浏览器本地保存设置、词库缓存和待发送的划词记录。可选的本机桥接只监听回环地址，并要求访问令牌。

设置右上角可重新加载插件、检查更新。只在点击时连接 GitHub；有适用的新版时先确认，再下载替换三个插件代码文件，失败会尝试恢复旧代码。开发目录可重载，不自动更新。

完整说明见 [Lexis 隐私政策](./PRIVACY.md)。

## 开发与贡献

[贡献指南](CONTRIBUTING.md) 介绍了本地搭建、测试命令和提交要求。[架构说明](docs/architecture.md) 介绍了 Obsidian 插件与各端如何共享逻辑。欢迎用中文或英文讨论，提交信息和 PR 标题请使用英文。

[反馈问题或建议功能](https://github.com/Heptazero/obsidian-lexis/issues/new/choose) · [私下报告安全问题](SECURITY.md)
