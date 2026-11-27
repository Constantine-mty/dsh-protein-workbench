# Release notes · 发行说明

## v0.1.0 — 2026-11-27

### 中文

**蛋白质工作台**首个公开版本：在 DeepSeek Harness 左侧栏加入一个完全离线的结构观察面板。

**亮点**

- 6 个内置 RCSB PDB 结构：1CRN、1UBQ、4HHB、6LU7、1YCR 与 7 链的 1BMF（F1-ATPase，2.85 Å）
- 四种表示（卡通 / 骨架 / 球棍 / 空间填充）；圆角带状、圆环、圆柱棒与解析球体；半球光照 + 接触阴影
- 三档风格：现代（默认，白底 + RFdiffusion3 取样色板）、论文（IPD paper 色板）、经典（Okabe–Ito）
- 链显示 / 隐藏；4 Å 链间界面列表与高亮 / 聚焦 / 只看；跨链距离测量
- 残基查询（`A175`、`HIS87`）、4 Å 邻居、未建模残基、晶体水开关
- 悬停高亮 + 环形光标；再次点击同一残基取消选中；珍珠灰选中球
- 打开与调整窗口时按实际投影自动适配（约填满 80%），手动缩放 / 平移后不再打扰
- PNG 导出、视图状态复制 / 恢复、结构摘要复制、按位点向智能体提问
- 461 项自动化检查（core 205 / render 124 / artifact 132）

**说明**

- 结构来自 RCSB PDB（CC0），随包离线；这些条目中的水只含氧原子
- 链间界面按 4 Å 重原子接触定义；残基编号为 PDB 作者编号
- 需要 WebGL2（不可用时回退二维示意）
- 在 DeepSeek Harness 0.2.x（macOS 桌面端）上测试

**安装**：见 [README](../README.md) / [English README](../README.en.md)。

### English

First public release of the **protein workbench**: a fully offline structure viewer panel for DeepSeek Harness.

**Highlights**

- Six bundled RCSB PDB entries: 1CRN, 1UBQ, 4HHB, 6LU7, 1YCR and the 7-chain 1BMF (F1-ATPase, 2.85 Å)
- Four representations (cartoon / backbone / ball-and-stick / spacefill); rounded ribbons, tube loops,
  cylinder sticks and analytic sphere impostors; hemisphere lighting + contact shadow
- Three styles: Modern (default, white canvas with the RFdiffusion3-sampled palette), Paper (IPD paper
  palette), Classic (Okabe–Ito)
- Chain show/hide; interfaces within 4 Å with highlight / focus / isolate; cross-chain distance measurement
- Residue search (`A175`, `HIS87`), 4 Å neighbours, unmodelled residues, crystal-water toggle
- Hover highlight with a ring cursor; clicking the selected residue again clears it; pearl-grey selection sphere
- Automatic framing on open and resize using the real projected bounds (~80% fill), paused once you zoom or pan
- PNG export, copy / restore view state, copy summary, ask the agent about a site
- 461 automated checks (core 205 / render 124 / artifact 132)

**Notes**

- Structures from RCSB PDB (CC0), bundled for offline use; waters in these entries model oxygen only
- Interfaces use any heavy-atom contact within 4 Å; residue numbers are PDB author numbering
- Requires WebGL2 (falls back to a 2D schematic otherwise)
- Tested with DeepSeek Harness 0.2.x on macOS desktop

**Install**: see the [Chinese README](../README.md) / [English README](../README.en.md).
