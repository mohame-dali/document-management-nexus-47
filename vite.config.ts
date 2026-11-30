import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
import { componentTagger } from "lovable-tagger";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);
const nodeZlib = require("node:zlib") as typeof import("node:zlib") & {
  createZstdDecompress?: (options?: unknown) => unknown;
};

const zstdFallbackPreload =
  typeof nodeZlib.createZstdDecompress !== "function"
    ? (() => {
        Object.defineProperty(nodeZlib, "createZstdDecompress", {
          value: () => nodeZlib.createBrotliDecompress(),
          configurable: true,
          writable: true,
          enumerable: true,
        });
        const script =
          "import { createRequire } from 'node:module';" +
          "const req = createRequire(import.meta.url);" +
          "const z = req('node:zlib');" +
          "if (typeof z.createZstdDecompress !== 'function') {" +
          "  Object.defineProperty(z, 'createZstdDecompress', {" +
          "    value: () => z.createBrotliDecompress()," +
          "    configurable: true, writable: true, enumerable: true" +
          "  });" +
          "}";
        return `--import=data:text/javascript,${encodeURIComponent(script)}`;
      })()
    : null;

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "0.0.0.0",
    port: 3000,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        secure: false,
        configure: (proxy, _options) => {
          proxy.on('error', (err, _req, _res) => {
            console.log('[proxy error]', err.message);
          });
          proxy.on('proxyReq', (_proxyReq, req, _res) => {
            console.log('[proxy req]', req.method, req.url);
          });
          proxy.on('proxyRes', (proxyRes, req, _res) => {
            console.log('[proxy res]', proxyRes.statusCode, req.url);
          });
        },
      },
      '/api-docs': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        secure: false,
      },
      '/uploads': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/socket.io': {
        target: 'http://localhost:3000',
        ws: true,
      },
    },
  },
  plugins: [
    react(),
    mode === 'development' &&
    componentTagger(),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    globals: true,
    testTimeout: 15000,
    pool: 'forks',
    ...(zstdFallbackPreload
      ? {
          poolOptions: {
            forks: {
              execArgv: [zstdFallbackPreload],
            },
          },
        }
      : {}),
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    exclude: ['node_modules', 'dist', 'backend'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      exclude: ['**/*.test.*', '**/*.config.*', '**/types/**'],
    },
  },
}));
