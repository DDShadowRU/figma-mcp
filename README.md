# figma-mcp

MCP-сервер для работы с Figma

## Команды

```bash
pnpm install
pnpm build       # сборка в dist/index.js
pnpm dev         # node --watch src/index.ts, без сборки
pnpm typecheck   # tsc --noEmit
pnpm inspect     # MCP Inspector
pnpm lint        # eslint, lint:fix с автоисправлением
pnpm format      # prettier --write, format:check только проверка
```

## Подключение

```json
{
  "mcpServers": {
    "figma-mcp": {
      "command": "node",
      "args": ["/path/to/server/figma-mcp/dist/index.js"]
    }
  }
}
```
