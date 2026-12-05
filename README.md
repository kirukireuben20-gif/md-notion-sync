# md-notion-sync

Bidirectional Markdown ↔ Notion sync tool. Keep your local markdown files and Notion database pages in sync.

## Features

- **Bidirectional sync** - Markdown → Notion and Notion → Markdown
- **Front matter support** - Track Notion IDs, timestamps, and metadata in YAML front matter
- **Rich content conversion** - Headings, paragraphs, code blocks, quotes, lists, and horizontal rules
- **TypeScript SDK** - Full type safety with zero runtime dependencies
- **CLI** - Simple command-line interface with dry-run, direction control, and force options

## Installation

```bash
npm install @kirukireuben20-gif/md-notion-sync
```

## Quick Start

### 1. Create a Notion Integration

1. Go to [notion.so/my-integrations](https://www.notion.so/my-integrations)
2. Create a new integration
3. Copy the **Internal Integration Token** (starts with `secret_`)

### 2. Create a Notion Database

1. Create a new database in Notion
2. Add the integration to the database (Share → Invite → your integration)
3. Copy the database ID from the URL: `https://notion.so/<workspace>/<database-id>?v=...`

### 3. Configure and Run

```bash
# Using CLI arguments
md-notion-sync --token secret_xxx --database abc123 --dir ./notes

# Using environment variables
export NOTION_TOKEN=secret_xxx
export NOTION_DATABASE_ID=abc123
export MARKDOWN_DIR=./notes
md-notion-sync
```

## CLI Options

```
md-notion-sync [options]

Options:
  -t, --token <token>        Notion integration token (or NOTION_TOKEN env)
  -d, --database <id>        Notion database ID (or NOTION_DATABASE_ID env)
  -D, --dir <path>           Markdown directory (or MARKDOWN_DIR env, default: ./notes)
  --dry-run                  Preview changes without writing
  --direction <dir>          Sync direction: markdown-to-notion | notion-to-markdown | bidirectional (default)
  --force                    Force sync even if timestamps suggest no changes
  -h, --help                 Show this help
  -v, --version              Show version
```

## Programmatic Usage

```typescript
import { MarkdownNotionSync } from '@kirukireuben20-gif/md-notion-sync';

const sync = new MarkdownNotionSync({
  notionToken: 'secret_xxx',
  notionDatabaseId: 'abc123',
  markdownDir: './notes',
});

// Bidirectional sync
const result = await sync.sync();

// One-way sync
const result = await sync.sync({ direction: 'markdown-to-notion' });

// Dry run
const result = await sync.sync({ dryRun: true });

console.log(result);
// { synced: 5, created: 2, updated: 3, deleted: 0, errors: [] }
```

## Front Matter

Each markdown file tracks sync metadata in YAML front matter:

```markdown
---
title: "My Page"
notionId: "abc123..."
createdTime: "2024-01-15T10:30:00.000Z"
lastEditedTime: "2024-01-15T10:30:00.000Z"
notionUrl: "https://notion.so/abc123..."
---

# My Page

Content here...
```

## Supported Markdown Elements

| Markdown | Notion Block |
|----------|--------------|
| `# Heading` | Heading 1 |
| `## Heading` | Heading 2 |
| `### Heading` | Heading 3 |
| `Paragraph` | Paragraph |
| ```` ```code``` ```` | Code block |
| `> Quote` | Quote |
| `- Item` | Bulleted list item |
| `---` | Divider |

## License

MIT