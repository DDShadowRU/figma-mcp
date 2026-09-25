# figma-mcp

MCP-сервер для работы с Figma через Plugin API.

## Команды

```bash
pnpm install
pnpm figma-login # один раз: вход в Figma в отдельном профиле Chrome
pnpm build       # сборка в dist/
pnpm start       # запуск демона из dist/
pnpm dev         # node --watch src/index.ts с отладочным API, без сборки
pnpm typecheck   # tsc --noEmit
pnpm test        # vitest run, test:watch для перезапуска при изменениях
pnpm inspect     # MCP Inspector, подключается к запущенному демону
pnpm lint        # eslint, lint:fix с автоисправлением
pnpm format      # prettier --write, format:check только проверка
```

## Подключение

```json
{
  "mcpServers": {
    "figma-mcp": {
      "type": "http",
      "url": "http://127.0.0.1:3777/mcp"
    }
  }
}
```

## Отладочный API

Включается переменной `FIGMA_MCP_DEBUG=1`.

| Метод  | Путь                            | Описание                                                   |
| ------ | ------------------------------- | ---------------------------------------------------------- |
| GET    | `/api/health`                   | запущен ли Chrome, число вкладок                           |
| GET    | `/api/tabs`                     | список вкладок со временем последнего обращения            |
| POST   | `/api/tabs`                     | `{ "fileKey": "<fileKey>" }`: открыть или продлить         |
| DELETE | `/api/tabs`                     | закрыть все вкладки                                        |
| DELETE | `/api/tabs/:fileKey`            | закрыть вкладку                                            |
| POST   | `/api/tabs/:fileKey/eval`       | `{ "code": "return figma.root.name" }`: тело async-функции |
| GET    | `/api/tabs/:fileKey/screenshot` | PNG открытой вкладки                                       |

```bash
curl -s -X POST localhost:3777/api/tabs/<fileKey>/eval \
  -H 'content-type: application/json' \
  -d '{"code":"return figma.currentPage.children.map((n) => n.name)"}'
```
