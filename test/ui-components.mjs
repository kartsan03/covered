// Test loader for the ObsidianUI components copied into app/_components/ui (plain JSX) and the packages they use.
// The app's own JSX tests run components in a vm with an import allowlist; this resolves the ui files and packages.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';

const require = createRequire(import.meta.url);
const PACKAGES = new Set([
  'motion/react', 'clsx', 'tailwind-merge', 'class-variance-authority', 'lucide-react', 'next-themes',
  '@radix-ui/react-slot', '@radix-ui/react-label', '@radix-ui/react-separator',
]);
const cache = new Map();

// Returns the module for an import written in app code, or undefined when it is neither a ui file nor an allowed package.
export function uiModule(name) {
  if (PACKAGES.has(name)) return require(name);
  const match = /(?:^|\/)ui\/([a-z-]+\.jsx?)$/.exec(name);
  if (!match) return undefined;
  const file = match[1];
  if (!cache.has(file)) {
    const { code } = require('next/dist/compiled/babel/core').transformSync(
      readFileSync(new URL(`../app/_components/ui/${file}`, import.meta.url), 'utf8'),
      {
        babelrc: false, configFile: false,
        presets: [[require('next/dist/compiled/babel/preset-react'), { runtime: 'automatic' }]],
        plugins: [require('next/dist/compiled/babel/plugin-transform-modules-commonjs')],
      },
    );
    const module = { exports: {} };
    cache.set(file, module.exports);
    try {
    runInNewContext(code, {
      module, exports: module.exports, console, document: undefined, window: undefined,
      require(dep) {
        if (dep === 'react') return React;
        if (dep === 'react/jsx-runtime') return jsxRuntime;
        const found = uiModule(dep.startsWith('./') ? `ui/${dep.slice(2)}` : dep);
        if (found) return found;
        throw new Error(`Unexpected import in ui/${file}: ${dep}`);
      },
    });
    } catch (error) {
      cache.delete(file);
      throw error;
    }
    cache.set(file, module.exports);
  }
  return cache.get(file);
}

// A native <button> or the ObsidianUI Button that renders one (asChild buttons render their child instead).
export function isButton(node) {
  return node?.type === 'button' || (node?.type?.name === 'Button' && !node.props?.asChild);
}

// The visible text of a tree of elements, skipping icons and spinners.
export function textOf(node) {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node !== 'object') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  return textOf(node.props?.children);
}
