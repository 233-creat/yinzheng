# 印证 · 图像版权保护与篡改检测系统

用浏览器离线登记图像，验证签名清单，读取作品编号，并在有变化的图像块上画出红框。

## 运行

下载并解压整个项目，用桌面版 Chrome 或 Edge 打开根目录的 **index.html**。离线演示不需要安装 Node.js 或 Python。页面已包含用于演示的登记图、清单和公钥。开发模板 `src/page.html` 需要构建后使用。

1. 在“实验演示”中看“登记原图”，确认差异块为 0 / 280。
2. 选择“局部改图”，对照图中六个红框和右侧的编号读数。再单独选“改动一个像素”，观察右下角的边缘块。
3. 选择“改写署名”与“错误公钥”，比较“未通过”与“未确认”。两种情况下都停止定位。
4. 如需自行登记，保存含水印的 PNG、签名清单 JSON 和 SPKI 公钥。用“独立核验”重新导入三个文件。实际使用时应通过独立渠道核对公钥指纹。

## 源码导读

| 文件 | 内容 |
| --- | --- |
| [src/core.js](src/core.js) | `transform` 用 8×8 亮度块的 DCT 系数差写入和提取 128 位编号，`hashes` 计算 32×32 块摘要，`issue` 与 `verify` 负责签发和核验 |
| [src/ui.js](src/ui.js) | 图片解码、PNG 回读自检、文件导入、异常处理、定位图与结果导出 |
| [src/page.html](src/page.html) | 页面结构与样式 |
| [build.cjs](build.cjs) | 将脚本和签名样例合并为单文件网页 |
| [tests](tests) | 核心断言、页面模拟测试、Python 独立验证 |
| [samples](samples) | 实验图片及来源说明 |
| [results](results) | 签名清单、公钥、实验图片、[处理结果](results/metrics.csv)和[步长对照](results/steps.csv) |

## 开发与复现

使用 Node.js 22 或更高版本。在项目根目录运行以下命令。只需重建单页时可直接执行 `node build.cjs`。

```sh
npm install
npm test
npm run build
```

测试会在 `retest/` 生成复测文件。固定编号方便比较，密钥、签名和时间随运行变化。另可使用 Python 3.12 在虚拟环境中复核随包的登记清单、三幅 PNG 的差异坐标和修改署名的负例。

```sh
python -m pip install -r requirements-test.txt
python tests/independent.py
```

## 适用范围

原图和待检图应按同一尺寸对齐。摘要覆盖解码后的 RGBA 像素，重编码可能造成大范围差异。水印只关联作品编号。验签用于验证清单与所选公钥的关系，无法单独证明署名人的真实身份、创作时间或版权归属。项目只保留演示公钥，网页不导出签名私钥。

操作步骤、实验输入和样图来源见[使用说明](使用说明.md)。数据格式与安全边界见[技术说明](技术说明.md)。两张样图及其处理副本按 [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) 标注，详见[原始署名记录](samples/README.txt)。实验使用的登记署名用于课堂演示。
