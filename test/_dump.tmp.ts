import { getDataServices } from "@/lib/db/client";
import { listEntries } from "@/lib/cms/service";
import { HERO_MODULE } from "@/lib/cms/modules/hero";
import { HERO_SETTINGS_MODULE, HERO_SLIDES_MODULE } from "@/lib/cms/modules/hero-slides";
import { HERO_HEIGHT_MODULE } from "@/lib/cms/modules/hero-height";
const data = getDataServices();
if (!data) { console.log("no data services"); process.exit(0); }
const out: Record<string, unknown> = {};
for (const def of [HERO_MODULE, HERO_SLIDES_MODULE, HERO_SETTINGS_MODULE, HERO_HEIGHT_MODULE]) out[def.id] = await listEntries(data.repo, def);
console.log(JSON.stringify(out, null, 1));
