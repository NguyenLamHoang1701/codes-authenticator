// End-to-end tests: load the extension into separate Braves and use it like a person would.
// The scenarios are independent and run side by side.
//   node tests/e2e/run.js [--shots=folder] [scenario …]
import { mkdirSync } from 'node:fs';
import { runScenario } from './harness.js';

const names = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const shots = process.argv.find((arg) => arg.startsWith('--shots='))?.slice(8);
if (shots) mkdirSync(shots, { recursive: true });

const results = await Promise.all((names.length ? names : ['adding', 'list', 'details', 'data', 'stock', 'small']).map(async (name) => {
  const started = Date.now();
  const { default: scenario } = await import(`./${name}.js`);
  const result = await runScenario(name, scenario, { shots });
  console.log(`${result.passed ? '✔' : '✖'} ${name} (${((Date.now() - started) / 1000).toFixed(1)} s)\n${result.log.join('\n')}`);
  return result;
}));
process.exit(results.every((r) => r.passed) ? 0 : 1);
