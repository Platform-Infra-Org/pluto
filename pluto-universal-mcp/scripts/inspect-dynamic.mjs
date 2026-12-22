/** Inspect safe structural metadata without printing any option values or secrets. */
import { BackstageClient } from '../src/backstage-client.mjs';
import { inspectShape } from '../src/tree-options.mjs';

if (!process.env.BACKSTAGE_USER_TOKEN) {
  console.error('BACKSTAGE_USER_TOKEN is not set in this terminal. Run this from the MCP server terminal.');
  process.exit(2);
}
const client = new BackstageClient({tokenProvider: () => process.env.BACKSTAGE_USER_TOKEN});
// Fixed paths. This script does not accept paths or URLs from CLI, prompts, or models.
for (const [label, path] of [
  ['demo-resource.region', '/api/proxy/demo-options/regions'],
  ['coordinate-demo tree', '/api/proxy/demo-options/coordinate-tree']
]) {
  try {
    const response = await client.json(path);
    console.log(`${label} response shape:`);
    console.log(JSON.stringify(inspectShape(response), null, 2));
    if (label === 'coordinate-demo tree') {
      console.log('coordinates subtree shape:');
      console.log(JSON.stringify(inspectShape(response?.coordinates), null, 2));
    }
  } catch (error) {
    console.error(`${label} error:`, error.message);
    process.exitCode = 1;
  }
}
console.log('Note: no option values, credential values, labels or map identifiers are printed.');
