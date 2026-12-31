# 骗子酒馆

第一人称 3D 单机网页小游戏：一桌四人，你和三个电脑对手（也可以只选一两个）十字对坐出牌、说谎、互相质疑，输的人对自己扣动扳机，活到最后的获胜。

**运行**：直接用浏览器打开 `index.html`，不需要安装任何东西。

- `index.html`：界面、流程、音效
- `scene.js`：3D 牌桌、角色、手牌和镜头
- `gamblers-data.js`、`gamblers/*-seated.js`：四个原创对手（贺三溜、柳九章、罗大钟、胡一盹）的设定、台词、出牌性格和坐姿网格
- `rig.js`：骨架、材质和手臂反向求解，图鉴和牌局共用
- `tools/sculpt.py`：雕刻工具；`tools/gamblers.py`：四个角色，改完运行 `python3 tools/gamblers.py`（需要 numpy、scikit-image、fast-simplification）
- `three.min.js`：three.js 0.160.0（MIT 许可），已随仓库附带，可离线运行
- `engine.js`：规则和电脑玩家的决策（电脑看不到你的手牌）
- `engine.test.js`：规则测试，运行 `node --test`

## 原创角色图鉴「动物酒馆赌客」

打开 `gamblers.html`：四个原创角色，可拖动 360° 旋转，附四视图和服装配饰标注。

- `gamblers/*.js`（不带 `-seated`）：全身网格，由 `python3 tools/gamblers.py` 生成
