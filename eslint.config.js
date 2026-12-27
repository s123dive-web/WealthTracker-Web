import js from "@eslint/js";
import tseslint from "typescript-eslint";

const noImport = (patterns, message) => ({
  "no-restricted-imports": ["error", { patterns: [{ group: patterns, message }] }],
});

export default tseslint.config(
  { ignores: ["dist", "node_modules", ".wrangler", "test-results", "playwright-report"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
  // One-way imports: money <- sheets <- api. The UI imports money only and calls /api over HTTP.
  {
    files: ["src/money/**"],
    rules: noImport(["**/sheets/**", "**/api/**", "**/ui/**", "react", "react-dom"], "money is pure: no adapter, Worker or UI imports."),
  },
  { files: ["src/sheets/**"], rules: noImport(["**/api/**", "**/ui/**", "react"], "sheets may import money only.") },
  { files: ["src/api/**"], rules: noImport(["**/ui/**", "react"], "api may import sheets and money only.") },
  { files: ["src/ui/**"], rules: noImport(["**/sheets/**", "**/api/**"], "The UI imports money and calls /api.") },
  { files: ["scripts/**"], languageOptions: { globals: { process: "readonly", console: "readonly" } } },
);
