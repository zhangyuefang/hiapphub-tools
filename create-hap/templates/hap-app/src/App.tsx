import { useState } from "react";

export default function App() {
  const [result, setResult] = useState<string>("");

  const testBridge = async () => {
    if (!window.hap) {
      setResult("Bridge not available (running outside HiAppHub Shell)");
      return;
    }
    try {
      const platform = await window.hap.system.platform();
      const arch = await window.hap.system.arch();
      setResult(`Platform: ${platform}\nArch: ${arch}`);
    } catch (e) {
      setResult(`Error: ${e}`);
    }
  };

  const saveData = async () => {
    if (!window.hap) return;
    await window.hap.db.set("greeting", "Hello from {{name}}!");
    const val = await window.hap.db.get("greeting");
    setResult(`Saved & loaded: ${val}`);
  };

  return (
    <div style={{ padding: 24, fontFamily: "system-ui" }}>
      <h1>{{name}}</h1>
      <p>{{description}}</p>
      <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
        <button onClick={testBridge}>Test System Info</button>
        <button onClick={saveData}>Test DB Storage</button>
      </div>
      {result && (
        <pre style={{ marginTop: 16, padding: 12, background: "#f5f5f5", borderRadius: 8, whiteSpace: "pre-wrap" }}>
          {result}
        </pre>
      )}
    </div>
  );
}
