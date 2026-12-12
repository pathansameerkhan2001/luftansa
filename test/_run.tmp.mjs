import { createJiti } from "jiti";
import path from "node:path";
const root = "E:/Luftansa";
const jiti = createJiti(path.join(root, "test", "x.mjs"), { alias: { "server-only": path.join(root, "test", "empty.js"), "@": path.join(root, "src") } });
await jiti.import(path.resolve(process.argv[2]));
