import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(__dirname, '..');

function parseToolJson(result) {
  assert.ok(!result.isError, `Tool call returned error: ${JSON.stringify(result)}`);
  assert.ok(Array.isArray(result.content) && result.content.length > 0, 'Missing tool content');
  const first = result.content[0];
  assert.equal(first.type, 'text');
  return JSON.parse(first.text);
}

async function main() {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(PKG_ROOT, 'dist/index.js')],
    cwd: PKG_ROOT,
    env: {
      ...process.env,
      SITE_URL: 'https://jellytools.qiwihui.com',
      BRAND_NAME: 'Jelly Tools',
    },
  });

  const client = new Client({ name: 'jellytools-mcp-test-client', version: '1.0.0' });
  await client.connect(transport);

  try {
    const listed = await client.listTools();
    assert.equal(listed.tools.length, 24, `Expected 24 tools, got ${listed.tools.length}`);
    console.log(`PASS listTools: ${listed.tools.length} tools registered`);

    // 1. catalog_search
    const cat = parseToolJson(
      await client.callTool({ name: 'catalog_search', arguments: { query: 'subnet', limit: 5 } })
    );
    assert.equal(cat.totalCatalogTools, 546);
    assert.ok(cat.results.some((r) => r.slug === 'subnet-calculator' && r.mcpTool === 'subnet_calculate'));
    assert.ok(cat.results[0].url.startsWith('https://jellytools.qiwihui.com/tools/'));
    console.log('PASS catalog_search');

    // 2. json_transform (to_yaml + jsonpath + to_typescript)
    const jYaml = parseToolJson(
      await client.callTool({
        name: 'json_transform',
        arguments: { input: '{"user":{"name":"Ada","roles":["admin","dev"]}}', operation: 'to_yaml' },
      })
    );
    assert.ok(jYaml.result.includes('name: Ada'));
    const jPath = parseToolJson(
      await client.callTool({
        name: 'json_transform',
        arguments: {
          input: '{"items":[{"id":1,"name":"alpha"},{"id":2,"name":"beta"}]}',
          operation: 'jsonpath',
          path: '$.items[*].name',
        },
      })
    );
    assert.deepEqual(jPath.matches, ['alpha', 'beta']);
    console.log('PASS json_transform');

    // 3. csv_transform
    const csvRes = parseToolJson(
      await client.callTool({
        name: 'csv_transform',
        arguments: { input: 'name,score\nAda,100\nAda,100\nBob,85', operation: 'deduplicate' },
      })
    );
    assert.equal(csvRes.uniqueRows, 2);
    assert.equal(csvRes.removedRows, 1);
    console.log('PASS csv_transform');

    // 4. text_clean_extract
    const textRes = parseToolJson(
      await client.callTool({
        name: 'text_clean_extract',
        arguments: { text: 'Contact ops@qiwihui.com or visit https://jellytools.qiwihui.com #mcp', operation: 'extract_emails' },
      })
    );
    assert.deepEqual(textRes.matches, ['ops@qiwihui.com']);
    console.log('PASS text_clean_extract');

    // 5. case_convert
    const caseRes = parseToolJson(
      await client.callTool({
        name: 'case_convert',
        arguments: { text: 'helloWorld_test-case', target: 'snake' },
      })
    );
    assert.equal(caseRes.result, 'hello_world_test_case');
    console.log('PASS case_convert');

    // 6. encoding_convert
    const encRes = parseToolJson(
      await client.callTool({
        name: 'encoding_convert',
        arguments: { input: 'Jelly Tools MCP', format: 'base64', direction: 'encode' },
      })
    );
    assert.equal(encRes.result, 'SmVsbHkgVG9vbHMgTUNQ');
    console.log('PASS encoding_convert');

    // 7. regex_test
    const rxRes = parseToolJson(
      await client.callTool({
        name: 'regex_test',
        arguments: { pattern: '(\\w+)=(\\d+)', flags: 'g', text: 'a=10 b=20', replacement: '$1:$2' },
      })
    );
    assert.equal(rxRes.matchCount, 2);
    assert.equal(rxRes.replaced, 'a:10 b:20');
    console.log('PASS regex_test');

    // 8. hash_compute
    const hashRes = parseToolJson(
      await client.callTool({
        name: 'hash_compute',
        arguments: { text: 'hello', algorithm: 'sha256' },
      })
    );
    assert.equal(hashRes.digest, '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824');
    console.log('PASS hash_compute');

    // 9. crypto_aes_gcm roundtrip
    const encrypted = parseToolJson(
      await client.callTool({
        name: 'crypto_aes_gcm',
        arguments: { operation: 'encrypt', text: 'secret-jellytools-payload', passphrase: 'correct-horse-battery' },
      })
    );
    assert.equal(encrypted.format, 'JTL1');
    assert.ok(Buffer.from(encrypted.payload, 'base64').subarray(0, 4).toString('ascii') === 'JTL1');
    const decrypted = parseToolJson(
      await client.callTool({
        name: 'crypto_aes_gcm',
        arguments: { operation: 'decrypt', text: encrypted.payload, passphrase: 'correct-horse-battery' },
      })
    );
    assert.equal(decrypted.plaintext, 'secret-jellytools-payload');
    console.log('PASS crypto_aes_gcm');

    // 10. password_generate
    const pwRes = parseToolJson(
      await client.callTool({
        name: 'password_generate',
        arguments: { mode: 'password', length: 20, count: 2 },
      })
    );
    assert.equal(pwRes.values.length, 2);
    assert.equal(pwRes.value.length, 20);
    assert.ok(pwRes.entropyBits > 100);
    console.log('PASS password_generate');

    // 11. jwt_inspect_sign
    const signedJwt = parseToolJson(
      await client.callTool({
        name: 'jwt_inspect_sign',
        arguments: { operation: 'sign', payload: { sub: 'user_42', role: 'admin' }, secret: 'top-secret', expiresInSeconds: 600 },
      })
    );
    const verifiedJwt = parseToolJson(
      await client.callTool({
        name: 'jwt_inspect_sign',
        arguments: { operation: 'verify', token: signedJwt.token, secret: 'top-secret' },
      })
    );
    assert.equal(verifiedJwt.valid, true);
    assert.equal(verifiedJwt.payload.sub, 'user_42');
    console.log('PASS jwt_inspect_sign');

    // 12. totp_generate (RFC 6238 test vector for ASCII "12345678901234567890" at 59s -> 94287082 -> 6 digits 287082)
    const totpRes = parseToolJson(
      await client.callTool({
        name: 'totp_generate',
        arguments: { secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', digits: 6, period: 30, timestampMs: 59_000 },
      })
    );
    assert.equal(totpRes.code, '287082');
    assert.equal(totpRes.secondsRemaining, 1);
    console.log('PASS totp_generate');

    // 13. uuid_nanoid_generate
    const idRes = parseToolJson(
      await client.callTool({
        name: 'uuid_nanoid_generate',
        arguments: { version: 'v7', count: 3 },
      })
    );
    assert.equal(idRes.ids.length, 3);
    assert.match(idRes.id, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    console.log('PASS uuid_nanoid_generate');

    // 14. unit_convert
    const unitRes = parseToolJson(
      await client.callTool({
        name: 'unit_convert',
        arguments: { category: 'Temperature', value: 100, from: 'C', to: 'F' },
      })
    );
    assert.equal(unitRes.output.value, 212);
    console.log('PASS unit_convert');

    // 15. finance_calculate
    const finRes = parseToolJson(
      await client.callTool({
        name: 'finance_calculate',
        arguments: { mode: 'compound_interest', principal: 1000, annualRatePercent: 10, years: 2, compoundsPerYear: 1 },
      })
    );
    assert.equal(finRes.futureValue, 1210);
    console.log('PASS finance_calculate');

    // 16. subnet_calculate
    const subRes = parseToolJson(
      await client.callTool({
        name: 'subnet_calculate',
        arguments: { cidr: '192.168.10.42/24' },
      })
    );
    assert.equal(subRes.network, '192.168.10.0');
    assert.equal(subRes.broadcast, '192.168.10.255');
    assert.equal(subRes.mask, '255.255.255.0');
    assert.equal(subRes.usableHosts, 254);
    console.log('PASS subnet_calculate');

    // 17. chmod_calculate
    const chmodRes = parseToolJson(
      await client.callTool({
        name: 'chmod_calculate',
        arguments: { input: '755' },
      })
    );
    assert.equal(chmodRes.symbolic, 'rwxr-xr-x');
    assert.equal(chmodRes.owner.octal, 7);
    console.log('PASS chmod_calculate');

    // 18. cron_explain
    const cronRes = parseToolJson(
      await client.callTool({
        name: 'cron_explain',
        arguments: { expression: '0 9 * * 1-5', count: 3, from: '2026-01-02T08:00:00.000Z' },
      })
    );
    assert.equal(cronRes.nextRuns.length, 3);
    assert.equal(cronRes.nextRuns[0], '2026-01-02T09:00:00.000Z');
    console.log('PASS cron_explain');

    // 19. semver_compare
    const semRes = parseToolJson(
      await client.callTool({
        name: 'semver_compare',
        arguments: { operation: 'compare', version: '1.2.0-beta.1', compareTo: '1.2.0' },
      })
    );
    assert.equal(semRes.relation, 'less');
    console.log('PASS semver_compare');

    // 20. color_convert_contrast
    const colRes = parseToolJson(
      await client.callTool({
        name: 'color_convert_contrast',
        arguments: { color: '#000000', background: '#ffffff' },
      })
    );
    assert.equal(colRes.contrastRatio, 21);
    assert.equal(colRes.wcag.AAA_normal, true);
    console.log('PASS color_convert_contrast');

    // 21. qr_generate
    const qrRes = parseToolJson(
      await client.callTool({
        name: 'qr_generate',
        arguments: { content: 'https://jellytools.qiwihui.com', format: 'svg' },
      })
    );
    assert.ok(qrRes.svg.includes('<svg'));
    console.log('PASS qr_generate');

    // 22. markdown_convert
    const mdRes = parseToolJson(
      await client.callTool({
        name: 'markdown_convert',
        arguments: { markdown: '# Title\n\n[Jelly Tools](https://jellytools.qiwihui.com)', operation: 'extract_links' },
      })
    );
    assert.equal(mdRes.count, 1);
    assert.equal(mdRes.links[0].href, 'https://jellytools.qiwihui.com');
    console.log('PASS markdown_convert');

    // 23. text_diff
    const diffRes = parseToolJson(
      await client.callTool({
        name: 'text_diff',
        arguments: { original: 'line1\nline2', modified: 'line1\nline3', mode: 'unified' },
      })
    );
    assert.equal(diffRes.identical, false);
    assert.ok(diffRes.patch.includes('-line2') && diffRes.patch.includes('+line3'));
    console.log('PASS text_diff');

    // 24. sql_format
    const sqlRes = parseToolJson(
      await client.callTool({
        name: 'sql_format',
        arguments: { sql: 'select id, name from users where active = 1', operation: 'format' },
      })
    );
    assert.ok(sqlRes.result.includes('SELECT') && sqlRes.result.includes('FROM'));
    console.log('PASS sql_format');

    console.log('\nALL 24 MCP TOOLS VERIFIED SUCCESSFULLY');
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error('MCP verification failed:', err);
  process.exit(1);
});
