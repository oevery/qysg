import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: [
    'src/index.ts',
    'src/testing.ts',
    'src/ui/index.ts',
    'src/ui/mount.tsx',
    'src/vite/index.ts',
    'src/node/main.ts',
    'src/app/{install,page,document}.ts',
  ],
  root: 'src',
  tsconfig: '../tsconfig.node.json',
  format: 'esm',
  fixedExtension: false,
  unbundle: true,
  dts: true,
  clean: true,
  deps: {
    neverBundle: [/\.css$/],
  },
  copy: [
    { from: 'src/ui/*.module.css', to: 'dist/ui', flatten: true },
    { from: 'src/ui/styles/*', to: 'dist/ui/styles', flatten: true },
    { from: 'src/ui/library/*.css', to: 'dist/ui/library', flatten: true },
  ],
})
