# dsh-protein-workbench

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

中文 | **[English](README.en.md)**

左侧栏新增一个「蛋白质工作台」入口：打开一块独立面板，在 DeepSeek Harness 里直接观察蛋白质的三维结构。

仓库：https://github.com/Constantine-mty/dsh-protein-workbench

> A protein structure viewer for DeepSeek Harness. One left-rail entry opens a panel with six bundled
> RCSB PDB entries, a WebGL renderer with figure-quality ribbons, sticks and spheres, residue picking,
> chain interfaces and an information sidebar. Everything runs locally: no network request, no
> session-log access.
>
> 完整使用说明见 [`docs/GUIDE.md`](docs/GUIDE.md)。

## 功能

| 区域 | 内容 |
|---|---|
| 结构库 | 6 个内置 PDB 结构（含 7 链的 1BMF）+ 导入本地 PDB 文件；显示分辨率、链数、残基数 |
| 三维视图 | 卡通带状 / 骨架 / 球棍 / 空间填充；圆角带状 + 环形线圈，配体与配位键按化学结构画成圆柱棒；打开与调整窗口时自动把整个结构框进视野（按实际投影取景、约填满 80%，手动缩放/平移后不再打扰，「适配/复位」可恢复）；拖动旋转、右键或 Shift 平移、滚轮缩放、双击或「复位」回正 |
| 风格 | 三档：「现代」（默认）白底 + 从 RFdiffusion3 图里取样的青/粉/蓝/藏青调色板；「论文」暖白画布 + IPD paper 调色板；「经典」跟随主题的画布 + Okabe–Ito。可随时切换，选择会记住 |
| 着色 | 链（默认，列表第一项）、二级结构、元素（CPK/Jmol）、残基序号、B 因子；水与配体始终按元素着色 |
| 悬停 | 鼠标停在结构上时，所在残基立即变色（浅色底压深、深色底提亮），并叠加一个带白/底色描边的环形光标，旁边显示 `A 175 HIS`；移开即消失 |
| 提问 | 「用智能体分析」会把当前工作区状态写进提示词（选中残基、4 Å 接触、焦点界面、测量值、隐藏链、显示设置）；残基卡片的「问这个位点」只针对该位点提问 |
| 水 | 晶体水随结构打包，默认隐藏；「水」开关按小水珠显示（这些条目只有氧原子，画法如实说明） |
| 链 | 链栏逐条显示 / 隐藏；隐藏的链同时退出拾取与界面计算 |
| 互作 | 「互作」页签列出 4 Å 内的链间界面（残基数、最近距离），点选后高亮界面残基、拉近视角，「只看」只保留这一对链；焦点状态在链栏以 `界面 A–B ×` 明示，可一键退出 |
| 概况 | 标题、PDB 编号、实验方法、分辨率、沉积日期、6 项统计、未建模残基、链与分子、配体 |
| 序列 | 每条链的实测序列，字母按二级结构着色，点击或方向键选残基，链头注明未建模数 |
| 残基 | 用 `A175`、`175`、`HIS87` 查询并聚焦；列出 4 Å 内邻居（含配体）与最短距离；显示全部原子坐标。在结构里再次点击同一残基会取消选中（珍珠灰球消失） |
| 测量 | 依次点两个原子读距离，画布上出现虚线与数值，Esc 取消 |
| 记录 | 「导出 PNG」保存当前画面（含测量标注）；视角 / 选择 / 着色 / 隐藏的链随结构保存在本机，重新打开自动恢复；「复制视图」得到状态 JSON，「恢复视图」从剪贴板或本机保存的状态还原 |
| 导出 | 「复制摘要」把结构摘要写进剪贴板；「用智能体分析」把它填进新会话草稿（不发送） |

内置结构：

| ID | 名称 | 分辨率 | 规模 |
|---|---|---|---|
| 1CRN | 克雷宾（植物种子蛋白） | 1.50 Å | 46 残基 / 1 链 |
| 1UBQ | 泛素 | 1.80 Å | 76 残基 / 1 链 |
| 4HHB | 人脱氧血红蛋白 | 1.74 Å | 574 残基 / 4 链 / 4 个血红素 / 5 对链界面 / 221 个水 |
| 6LU7 | SARS-CoV-2 主蛋白酶与 N3 | 2.16 Å | 306 残基 + 抑制剂片段 |
| 1YCR | MDM2 与 p53 肽复合物 | 2.60 Å | 98 残基 / 2 链 / 1 对界面 |
| 1BMF | 牛线粒体 F1-ATPase | 2.85 Å | 2987 残基 / 7 链（3α + 3β + γ） |

## 安装

要求：DeepSeek Harness 桌面版（客户端插件，Web 端）。`client.js` 与内置结构已随仓库提交，克隆后无需构建。

```bash
git clone https://github.com/Constantine-mty/dsh-protein-workbench.git
```

1. 把仓库放在任意目录，例如 `~/plugins/dsh-protein-workbench`；
2. 在 DSH 当前 profile 的 `package.json` 中加入依赖，并把插件登记为 bundle：

   ```json
   {
     "dependencies": {
       "dsh-protein-workbench": "link:/absolute/path/to/dsh-protein-workbench"
     },
     "dsh": {
       "profile": {
         "bundles": ["...", "dsh-protein-workbench"]
       }
     }
   }
   ```

3. 在该 profile 目录执行 `pnpm install`（或 `pnpm add link:/absolute/path/to/dsh-protein-workbench`），
   然后重启 DeepSeek Harness。

> 如果当前版本的插件管理界面提供「从本地目录安装」，也可以直接选择仓库目录。
> 插件自己的 `cordis.patch.yml` 会插入左栏入口，无需手动改路由。

## 打开方式

安装并启用 `dsh-protein-workbench` 后，左侧栏出现一个折线状图标；
点它即可打开面板，再点侧栏其他图标即可离开。

## 配色与视觉规范

数据色与界面色分开：界面只用宿主主题 token，科学数据用固定调色板。三档风格共用同一套渲染管线。

| 用途 | 现代（默认）/ 论文 | 经典（可选） | 依据 |
|---|---|---|---|
| 链（现代，默认） | `#50B8AE` `#FCACB6` `#6686C4` `#485488` `#C8A4B8` `#8DCAC5` `#9A9EBD` `#DEA5B5` | — | 直接从 RFdiffusion3 图里取样（青/粉/蓝/藏青/藕紫/浅青），命名保持通用 |
| 链（论文） | `#4FB9AF` `#FFE0AC` `#FFC6B2` `#FFACB7` `#D59AB5` `#9596C6` `#6686C5` `#4B5FAA` | Okabe–Ito `#0072B2` `#D55E00` `#009E73` `#CC79A7` `#56B4E9` `#E69F00` | 前者是 RosettaCommons/atomworks 里的 `IPD_PYMOL_COLORS`；后者色盲安全 |
| 元素 / 配体 | CPK / Jmol：C 灰、N 蓝、O 红、S 黄、P 橙、Fe 锈 | 同左 | 结构生物学习惯，跨工具一致 |
| 二级结构 | 玫瑰 `#E07A94`、琥珀 `#E3AD5C`、石板灰 `#A3ADB8` | 更深一档的玫瑰/琥珀/石板 | 保留"暖=有序、冷=无序"的读法 |
| 水 | 柔蓝，小水珠 | 暗红 | 与氧原子区分，又不像血迹 |
| 界面 | 金色 Cα 标记 + 其余残基向画布色淡化 68% | 同左 | 形状与颜色双通道，不与链色/二级结构色撞车 |
| 画布 | 纯白径向渐变 + 接触阴影（现代）；暖白渐变（论文） | 跟随主题的深/浅渐变 | 现代/论文模仿论文里的白底柔光，经典适合长时间深色界面 |
| 选中标记 | 珠光灰球（浅底压深、深底提亮），保留体积光影 | 同左 | 不再用品牌色，避免浅色主题下变成"黑球" |
| 悬停 | 残基整体变色（浅底加深、深底提亮）+ 光标标签 | 同左 | 明暗两向的高亮，保证任何底都能看见 |

渲染细节：球体是解析求交的 impostor（精确视线 + 真实法线 + 逐像素深度），棒是屏幕空间四边形里做射线–圆柱
求交的圆柱，带状截面是椭圆（不再是有棱的四边形），环区是圆管；光照为「主光 + 半球环境光 + 轮廓压暗 + 柔和高光」，
背景带一层跟随结构的柔和接触阴影，并用 1.5× 起的超采样缓解 impostor 边缘的锯齿。字号与间距：
18/14/12.5/11/10.5px，间距 6/8/10/14 的倍数，等宽字体只用于编号、坐标与距离。
想再调风格：改 `src/client/40-viewer.js` 顶部的三档调色板与光照常量即可，界面色仍随主题走。

## 数据

结构文件取自 [RCSB PDB](https://www.rcsb.org/)，按 PDB 文本打包（仅去掉 ANISOU/SIGATM/SIGUIJ/MASTER 等
与可视化无关的记录，保留晶体水），因此面板离线可用。来源、许可与逐条链接见 [`data/README.md`](data/README.md)。

## 构建与测试

```bash
node scripts/build.mjs   # src/ + data/ → client.js（单文件、内嵌压缩结构）
npm test                 # core 205 + render 124 + artifact 132 = 461 项检查
```

- `test/core.test.mjs`：用真实 PDB 文件校验解析、二级结构、键连、网格生成、相机、平移/聚焦与拾取，以及残基查询、未建模残基、链间界面、邻居搜索与晶体水；
- `test/render.test.mjs`：用一个极简 React 替身渲染随包发布的 `client.js`，检查中英两种文案下的链栏、四个页签、序列、残基邻居、界面列表、测量读数、三套调色板、风格/水开关与问位点按钮；
- `test/artifact.test.mjs`：解压 6 条内嵌结构复核计数，并检查清单、补丁、图标、详情文档与词典完整性。

WebGL 的实际像素输出不在自动化覆盖范围内（本机无浏览器控制），渲染器带 WebGL2 不可用时的二维示意回退；
浅色/深色主题、界面高亮与测量标注的观感需要在应用窗口里实际确认。

## 结构

```
package.json      dsh.bundle.patch + dsh.client
cordis.patch.yml  插入 protein-workbench 插件行
LICENSE           MIT
.gitignore        node_modules、DS_Store 等
index.js          Host 半边（空实现，保留插件身份）
client.js         构建产物：左栏图标 + 主面板 + WebGL 渲染器 + 内嵌结构
src/core/         纯函数：PDB 解析、几何与相机、界面与邻居搜索（测试直接引用）
src/client/       分段的 Client 源码（图标、文案、工具、视图、装配）
data/             构建用的 PDB 文本与元数据
scripts/build.mjs 把上面两者拼成 client.js
docs/             插件详情页、配图与完整使用说明（GUIDE.md）
test/             解析、渲染、产物自检
```

## 限制

- 渲染是简化的卡通/球棍表示：不带氢键或分子表面，没有光线追踪阴影/SSAO，也没有片层箭头；带状—环区接头是
  对接的（不是渐变过渡），长螺旋的截面标架不做二级结构对齐，个别角度会显得"转"向侧视；
- 晶体水只有氧原子（这些条目未建模氢），所以水以单个小球显示，不伪造 O–H 方向；
- 界面按 4 Å 内任意重原子接触定义（不是 SASA 或 ΔG），残基编号沿用 PDB 作者编号，不是 UniProt 编号；
- 未建模残基由 SEQRES 与实测坐标数推算，内部缺口来自编号跳号；
- 只读取 PDB 文本格式（mmCIF 未支持），只取多模型文件的第一个模型，不联网取结构；
- 不提供叠合/RMSD、突变映射、结构域注释、PAE 或电子密度；这些请在会话里交给智能体；
- 渲染大型结构（1BMF 约 23k 原子）在低端显卡上可能掉帧，可切「骨架」或隐藏链；PNG 为当前画布的位图，不含元数据；
- 面板不读取会话日志、不上传任何数据，只把视角状态写进本机 `localStorage`。

## 许可

代码以 **MIT** 许可发布，见 [LICENSE](LICENSE)。内置结构来自 [RCSB PDB](https://www.rcsb.org/)（CC0），
色板来源与逐条结构链接见 [`data/README.md`](data/README.md) 与 [`docs/GUIDE.md`](docs/GUIDE.md)。
