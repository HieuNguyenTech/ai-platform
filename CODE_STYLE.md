# Code style

Project code must be formatted before commit.

- Use Prettier with the root `.prettierrc.json` configuration.
- Keep JSX, object literals and function calls on multiple lines when they exceed the configured print width.
- Do not intentionally compress component logic or JSX into one line.
- Run `npx prettier --write <files>` before committing frontend changes.
