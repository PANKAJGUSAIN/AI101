import stylistic from "@stylistic/eslint-plugin";
import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

const declarations = ["const", "let", "var"];

export default defineConfig(
  {
    files: ["src/**/*.ts", "tests/**/*.ts"],
    plugins: { "@stylistic": stylistic },
    rules: {
      curly: ["error", "all"],
      "no-nested-ternary": "error",
      "@stylistic/padding-line-between-statements": [
        "error",
        { blankLine: "always", prev: declarations, next: "*" },
        { blankLine: "any", prev: declarations, next: declarations },
        { blankLine: "always", prev: "*", next: "return" },
        { blankLine: "always", prev: ["if", "function", "for", "while", "try"], next: "*" },
        { blankLine: "always", prev: "*", next: "function" },
      ],
    },
    extends: [js.configs.recommended, tseslint.configs.recommended],
  },
  {
    files: ["tests/**/*.ts"],
    rules: {
      // Tests set up mock credentials before loading backend modules.
      "@typescript-eslint/no-require-imports": "off",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
);
