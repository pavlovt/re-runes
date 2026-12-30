// M68 (A-6 and A-7 of the audit of 0.17.1): `ng add` gives an app with a server the request guard.
import { describe, expect, it } from 'vitest';
import { ngAdd } from '../src/schematics/ng-add.ts';

const ANGULAR = (builder = '@angular/build:application') =>
  JSON.stringify({
    projects: {
      app: {
        sourceRoot: 'src',
        architect: { build: { builder, options: { browser: 'src/main.ts', server: 'src/main.server.ts', ssr: { entry: 'src/server.ts' } } } },
      },
    },
  });

// What `ng new --ssr` writes.
const MAIN = `import { BootstrapContext, bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { config } from './app/app.config.server';

const bootstrap = (context: BootstrapContext) => bootstrapApplication(App, config, context);

export default bootstrap;
`;
const CONFIG = `import { mergeApplicationConfig, ApplicationConfig } from '@angular/core';
import { provideServerRendering, withRoutes } from '@angular/ssr';
import { appConfig } from './app.config';
import { serverRoutes } from './app.routes.server';

const serverConfig: ApplicationConfig = {
  providers: [
    provideServerRendering(withRoutes(serverRoutes))
  ]
};

export const config = mergeApplicationConfig(appConfig, serverConfig);
`;
const IMPORT = `import { provideRunesServer } from '@re-runes/angular/server';`;

function tree(files: Record<string, string>) {
  const messages: string[] = [];
  return {
    files,
    messages,
    exists: (path: string) => path.replace(/^\//, '') in files,
    read: (path: string) => (path.replace(/^\//, '') in files ? Buffer.from(files[path.replace(/^\//, '')]!) : null),
    overwrite: (path: string, text: string) => void (files[path.replace(/^\//, '')] = text),
    context: { logger: { info: (message: string) => void messages.push(message), warn: (message: string) => void messages.push(message) } },
  };
}

const run = (t: ReturnType<typeof tree>) => ngAdd()(t, t.context);

describe('ng add, for an app with a server', () => {
  it('adds provideRunesServer() to the config that has provideServerRendering, found from the server entry', () => {
    const t = tree({ 'angular.json': ANGULAR(), 'src/main.server.ts': MAIN, 'src/app/app.config.server.ts': CONFIG });
    run(t);
    const config = t.files['src/app/app.config.server.ts']!;
    expect(config).toContain(`import { serverRoutes } from './app.routes.server';\n${IMPORT}\n`);
    expect(config).toContain('    provideServerRendering(withRoutes(serverRoutes)), provideRunesServer()\n  ]');
    expect(t.files['src/main.server.ts']).toBe(MAIN);
    expect(t.messages.join('\n')).toContain('src/app/app.config.server.ts');
  });

  it('adds it once: a second run changes nothing', () => {
    const t = tree({ 'angular.json': ANGULAR(), 'src/main.server.ts': MAIN, 'src/app/app.config.server.ts': CONFIG });
    run(t);
    const first = { ...t.files };
    run(t);
    expect(t.files).toEqual(first);
    expect(t.files['src/app/app.config.server.ts']!.match(/provideRunesServer\(\)/g)).toHaveLength(1);
  });

  it('adds it on a second run to an app whose builders were changed before', () => {
    const t = tree({ 'angular.json': ANGULAR('@re-runes/angular:application'), 'src/main.server.ts': MAIN, 'src/app/app.config.server.ts': CONFIG });
    run(t);
    expect(t.files['src/app/app.config.server.ts']).toContain('provideRunesServer()');
  });

  it('keeps a byte order mark, Windows line ends, and a call over several lines', () => {
    const config =
      '\uFEFF' +
      CONFIG.replace('provideServerRendering(withRoutes(serverRoutes))', 'provideServerRendering(\n      withRoutes(serverRoutes), // ")" in a comment\n    ),').replaceAll('\n', '\r\n');
    const t = tree({ 'angular.json': ANGULAR(), 'src/main.server.ts': MAIN, 'src/app/app.config.server.ts': config });
    run(t);
    const out = t.files['src/app/app.config.server.ts']!;
    expect(out.startsWith('\uFEFFimport')).toBe(true);
    expect(out).toContain(`${IMPORT}\r\n`);
    expect(out).not.toMatch(/[^\r]\n/);
    expect(out).toContain('    ), provideRunesServer(),\r\n  ]');
  });

  it('finds the config in the server entry itself', () => {
    const main = `import { bootstrapApplication } from '@angular/platform-browser';\nimport { provideServerRendering } from '@angular/ssr';\nimport { App } from './app/app';\n\nexport default () => bootstrapApplication(App, { providers: [provideServerRendering()] });\n`;
    const t = tree({ 'angular.json': ANGULAR(), 'src/main.server.ts': main });
    run(t);
    expect(t.files['src/main.server.ts']).toContain('providers: [provideServerRendering(), provideRunesServer()]');
    expect(t.files['src/main.server.ts']).toContain(IMPORT);
  });

  it('changes no file that it does not recognise, and prints the two lines to add', () => {
    const odd = `import { config } from './app/app.config.server';\nexport default config;\n`;
    const custom = `export const config = makeConfig();\n`;
    const t = tree({ 'angular.json': ANGULAR(), 'src/main.server.ts': odd, 'src/app/app.config.server.ts': custom });
    run(t);
    expect(t.files['src/main.server.ts']).toBe(odd);
    expect(t.files['src/app/app.config.server.ts']).toBe(custom);
    const said = t.messages.join('\n');
    expect(said).toContain(IMPORT);
    expect(said).toContain('provideRunesServer()');
  });

  it('does nothing and says nothing for an app with no server', () => {
    const angular = JSON.stringify({ projects: { app: { architect: { build: { builder: '@angular/build:application', options: { browser: 'src/main.ts' } } } } } });
    const t = tree({ 'angular.json': angular, 'src/main.ts': 'export {};\n' });
    run(t);
    expect(Object.keys(t.files)).toEqual(['angular.json', 'src/main.ts']);
    expect(t.messages).toEqual([]);
  });

  it('runs without a context, as a rule that is called with the tree alone', () => {
    const t = tree({ 'angular.json': ANGULAR(), 'src/main.server.ts': MAIN, 'src/app/app.config.server.ts': CONFIG });
    ngAdd()(t);
    expect(t.files['src/app/app.config.server.ts']).toContain('provideRunesServer()');
  });
});
