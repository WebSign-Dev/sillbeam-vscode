import tseslint from "typescript-eslint";
export default tseslint.config(
  ...tseslint.configs.recommended,
  { ignores: ["dist/**", "node_modules/**", ".test-workspace/**"] },
  { rules: { "@typescript-eslint/no-explicit-any": "error" } },
);
