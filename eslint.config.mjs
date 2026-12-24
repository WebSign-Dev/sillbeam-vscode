import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";
export default defineConfig(
  ...tseslint.configs.recommended,
  { ignores: ["dist/**", "node_modules/**", ".test-workspace/**"] },
  { rules: { "@typescript-eslint/no-explicit-any": "error" } },
);
