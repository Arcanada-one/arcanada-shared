/** Write schema/aivss-evidence-v1.schema.json from the built Zod schema. */
import { writeFile } from "node:fs/promises";
import { z } from "zod";
import { evidenceSchema } from "../dist/index.js";

await writeFile(
  new URL("../schema/aivss-evidence-v1.schema.json", import.meta.url),
  `${JSON.stringify(z.toJSONSchema(evidenceSchema), null, 2)}\n`,
);
