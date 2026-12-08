import { withReRunes } from '@re-runes/react/next';

export default withReRunes({
  reactCompiler: true,
  // For the test that errors point to the original line.
  productionBrowserSourceMaps: true,
  // Without the last two, `next dev` writes an AGENTS.md into this folder.
  agentRules: false,
  experimental: { serverSourceMaps: true, agentUpgrade: false },
  // The Playwright tests build each mode into its own folder.
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  // This folder, not the repository around it, is the app.
  turbopack: { root: __dirname },
  outputFileTracingRoot: __dirname,
});
