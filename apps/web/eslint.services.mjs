// Share the installed TypeScript rules without enabling Next's page rules
// for the Bun scripts and Node services.
import typescript from "eslint-config-next/typescript";

const config = [
  ...typescript,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { varsIgnorePattern: "^_$" },
      ],
    },
  },
];

export default config;
