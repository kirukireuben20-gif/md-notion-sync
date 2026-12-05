import { MarkdownNotionSync } from './sync.js';
import type { SyncConfig, SyncOptions } from './types.js';

function parseArgs(): { config: SyncConfig; options: SyncOptions } {
  const args = process.argv.slice(2);
  const config: SyncConfig = {
    notionToken: '',
    notionDatabaseId: '',
    markdownDir: '',
  };
  const options: SyncOptions = {};

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    switch (arg) {
      case '--token':
      case '-t':
        config.notionToken = args[++i] ?? '';
        break;
      case '--database':
      case '-d':
        config.notionDatabaseId = args[++i] ?? '';
        break;
      case '--dir':
      case '-D':
        config.markdownDir = args[++i] ?? '';
        break;
      case '--dry-run':
        options.dryRun = true;
        break;
      case '--direction':
        options.direction = args[++i] as SyncOptions['direction'];
        break;
      case '--force':
        options.force = true;
        break;
      case '--help':
      case '-h':
        printHelp();
        process.exit(0);
        break;
      case '--version':
      case '-v':
        console.log('1.0.0');
        process.exit(0);
        break;
    }
  }

  // Also check environment variables
  if (!config.notionToken) config.notionToken = process.env.NOTION_TOKEN || '';
  if (!config.notionDatabaseId) config.notionDatabaseId = process.env.NOTION_DATABASE_ID || '';
  if (!config.markdownDir) config.markdownDir = process.env.MARKDOWN_DIR || './notes';

  return { config, options };
}

function printHelp(): void {
  console.log(`
md-notion-sync - Bidirectional Markdown ↔ Notion sync

Usage:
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

Environment variables:
  NOTION_TOKEN               Notion integration token
  NOTION_DATABASE_ID         Notion database ID
  MARKDOWN_DIR               Local markdown directory

Example:
  md-notion-sync --token secret_xxx --database abc123 --dir ./my-notes
  NOTION_TOKEN=secret_xxx NOTION_DATABASE_ID=abc123 md-notion-sync --dry-run
`);
}

async function main(): Promise<void> {
  const { config, options } = parseArgs();

  if (!config.notionToken) {
    console.error('Error: Notion token required. Use --token or NOTION_TOKEN env var.');
    process.exit(1);
  }

  if (!config.notionDatabaseId) {
    console.error('Error: Notion database ID required. Use --database or NOTION_DATABASE_ID env var.');
    process.exit(1);
  }

  console.log('Starting sync...');
  console.log(`Direction: ${options.direction || 'bidirectional'}`);
  console.log(`Markdown dir: ${config.markdownDir}`);
  console.log(`Dry run: ${options.dryRun ? 'yes' : 'no'}`);

  const sync = new MarkdownNotionSync(config);
  const result = await sync.sync(options);

  console.log('\nSync complete!');
  console.log(`  Synced: ${result.synced}`);
  console.log(`  Created: ${result.created}`);
  console.log(`  Updated: ${result.updated}`);
  console.log(`  Deleted: ${result.deleted}`);
  if (result.errors.length > 0) {
    console.log(`  Errors: ${result.errors.length}`);
    for (const error of result.errors) {
      console.log(`    - ${error}`);
    }
  }

  if (result.errors.length > 0 && !options.dryRun) {
    process.exit(1);
  }
}

main().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});