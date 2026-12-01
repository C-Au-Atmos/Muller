import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

const diagnosticsImport = {
  name: "@tauri-apps/plugin-log",
  message: "Use the allowlisted diagnostics facade instead.",
};
const featureImports = {
  group: ["**/features/**"],
  message: "Shared file infrastructure must be independent of feature modules.",
};

export default tseslint.config(
  {
    ignores: [
      ".cargo-target",
      "dist",
      "coverage",
      "playwright-report",
      "test-results",
      "src-tauri/target",
    ],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommendedTypeChecked],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.browser, ...globals.worker },
      parserOptions: {
        project: ["./tsconfig.app.json", "./tsconfig.node.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: [
      "src/diagnostics/diagnosticsClient.ts",
      "src/diagnostics/diagnosticsClient.test.ts",
    ],
    rules: {
      "no-restricted-imports": ["error", {
        paths: [diagnosticsImport],
      }],
    },
  },
  {
    files: ["src/ui/files/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", {
        paths: [diagnosticsImport],
        patterns: [featureImports],
      }],
    },
  },
  {
    files: ["src/core/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", {
        paths: [diagnosticsImport],
        patterns: [featureImports, {
          group: ["**/ui/**"],
          message: "Core file operations must be independent of UI components.",
        }],
      }],
    },
  },
);
