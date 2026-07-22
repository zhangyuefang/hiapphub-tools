import { useState, useCallback } from "react";

export default function App() {
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");

  const handlePaste = useCallback(async () => {
    try {
      const text = await window.hap.clipboard.readText();
      if (text) setInput(text);
    } catch {
      setInput("（剪贴板不可用，请检查权限）");
    }
  }, []);

  const handleCopy = useCallback(async () => {
    if (output) {
      await window.hap.ui.copyToClipboard(output);
    }
  }, [output]);

  const handleProcess = useCallback(() => {
    // 在此实现工具核心逻辑
    setOutput(input.toUpperCase());
  }, [input]);

  return (
    <div className="fs-plugin-container">
      <div className="fs-toolbar">
        <button className="fs-btn fs-btn-primary" onClick={handleProcess}>
          处理
        </button>
        <button className="fs-btn" onClick={handlePaste}>粘贴</button>
        <button className="fs-btn" onClick={handleCopy}>复制结果</button>
      </div>
      <div className="fs-split-panel">
        <div className="fs-panel">
          <label className="fs-panel-label">输入</label>
          <textarea
            className="fs-textarea"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="输入内容..."
            spellCheck={false}
          />
        </div>
        <div className="fs-panel">
          <label className="fs-panel-label">输出</label>
          <textarea className="fs-textarea" value={output} readOnly spellCheck={false} />
        </div>
      </div>
    </div>
  );
}
