import { createWriteStream, readFileSync, existsSync, copyFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import archiver from "archiver";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const dist = join(root, "dist");
const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf-8"));
const outName = `${manifest.id}-${manifest.version}.hap`;

if (!existsSync(dist)) {
  console.error("dist/ 不存在，请先执行 npm run build");
  process.exit(1);
}

copyFileSync(join(root, "manifest.json"), join(dist, "manifest.json"));

const output = createWriteStream(join(root, outName));
const archive = archiver("zip", { zlib: { level: 9 } });

archive.pipe(output);
archive.directory(dist, false);

output.on("close", () => {
  console.log(`✅ 打包完成: ${outName} (${(archive.pointer() / 1024).toFixed(1)} KB)`);
});

archive.on("error", (err) => {
  throw err;
});

archive.finalize();
