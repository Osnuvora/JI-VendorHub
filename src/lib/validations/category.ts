import { z } from "zod";

import { optionalText, text } from "@/lib/validations/common";

export const categorySchema = z.object({
  name: text("Category name", 60, 2),
  description: optionalText("Description", 200),
});
export type CategoryInput = z.infer<typeof categorySchema>;
