import { transformAsync } from '@babel/core';
import { defineConfig } from 'vitest/config';

const FIXTURE = /[\\/]test[\\/]react[\\/]fixtures[\\/][^?]*\.tsx$/;

// Runs React Compiler over the test components. Any bail-out fails the import,
// and the names it did compile are exported so that a test can check them.
function reactCompiler() {
  return {
    name: 're-runes:react-compiler',
    enforce: 'pre' as const,
    async transform(code: string, id: string) {
      if (!FIXTURE.test(id)) return null;
      const compiled: string[] = [];
      const out = await transformAsync(code, {
        filename: id,
        babelrc: false,
        configFile: false,
        sourceMaps: true,
        parserOpts: { plugins: ['jsx', 'typescript'] },
        plugins: [
          [
            'babel-plugin-react-compiler',
            {
              panicThreshold: 'all_errors',
              logger: {
                logEvent(_file: string, event: { kind: string; fnName?: string | null }) {
                  if (event.kind === 'CompileSuccess' && event.fnName) compiled.push(event.fnName);
                },
              },
            },
          ],
        ],
      });
      return {
        code: `${out!.code}\nexport const __reactCompiler = ${JSON.stringify(compiled)};\n`,
        map: out!.map,
      };
    },
  };
}

const react = (name: string, compiler: boolean) => ({
  plugins: compiler ? [reactCompiler()] : [],
  oxc: { jsx: { runtime: 'automatic' as const } },
  test: {
    name,
    include: ['test/react/**/*.test.tsx'],
    environment: 'jsdom',
    setupFiles: ['test/react/setup.ts'],
    provide: { compiler },
  },
});

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'core',
          include: ['test/*.test.ts', 'test/conformance/*.test.ts'],
          environment: 'node',
          // For the garbage collection tests.
          execArgv: ['--expose-gc'],
        },
      },
      react('react', false),
      react('react-compiler', true),
    ],
  },
});
