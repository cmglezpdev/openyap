// Mock data for the dictionary page: word lists of four sizes, and dictations whose raw text misheard a word.
// The app keeps the raw and the clean text of every dictation, so the pairs below exist today.
UI2.dictionary = {}

const now = '2026-12-01'

// [days ago, app, raw, clean]
const pairs = [
  [
    0,
    'Cursor',
    'can you open a cloud code session on the native repo and run the tests',
    'Can you open a Claude Code session on the Nativo repo and run the tests?',
  ],
  [
    0,
    'Slack',
    'the open yap pill is back to normal after the last update',
    'The OpenYap pill is back to normal after the last update.',
  ],
  [
    1,
    'Cursor',
    'move the requests table to tan stack table and keep the type script types we have',
    'Move the requests table to TanStack Table and keep the TypeScript types we have.',
  ],
  [
    1,
    'Linear',
    'the super base migration fails on the post gress seventeen branch',
    'The Supabase migration fails on the Postgres 17 branch.',
  ],
  [
    2,
    'Cursor',
    'replace the dropdown with the chat cn ui popover and check it in tail wind',
    'Replace the dropdown with the shadcn/ui popover and check it in Tailwind.',
  ],
  [
    2,
    'Slack',
    'i asked cloud code to write the sod schema for the settings file',
    'I asked Claude Code to write the Zod schema for the settings file.',
  ],
  [
    3,
    'Mail',
    'hola jadira lesama te mando la factura de noviembre esta tarde',
    'Hola, Yadira Lezama, te mando la factura de noviembre esta tarde.',
  ],
  [
    3,
    'Ghostty',
    'run p npm install and then play right on the second project',
    'Run pnpm install and then Playwright on the second project.',
  ],
  [
    4,
    'Notion',
    'compare eleven labs with whisper for the spanish samples',
    'Compare ElevenLabs with Whisper for the Spanish samples.',
  ],
  [
    4,
    'Messages',
    'el viernes salgo para guines y vuelvo el domingo por la noche',
    'El viernes salgo para Güines y vuelvo el domingo por la noche.',
  ],
  [
    5,
    'Cursor',
    'the cooper netties job restarts because super base closes the connection',
    'The Kubernetes job restarts because Supabase closes the connection.',
  ],
  [
    5,
    'Slack',
    'cloud code finished the refactor and the electron build is green',
    'Claude Code finished the refactor and the Electron build is green.',
  ],
  [
    6,
    'Google Chrome',
    'search the tan stack docs for column visibility and grow ups',
    'Search the TanStack docs for column visibility and groups.',
  ],
  [
    6,
    'Slack',
    'we keep the graph ql endpoint until the mobile app stops using it',
    'We keep the GraphQL endpoint until the mobile app stops using it.',
  ],
  [
    7,
    'Cursor',
    'the open yap settings page should use the same card as the chat cn ui example',
    'The OpenYap settings page should use the same card as the shadcn/ui example.',
  ],
  [
    8,
    'Linear',
    'add a cloud flare job that checks the test flight build every hour',
    'Add a Cloudflare job that checks the TestFlight build every hour.',
  ],
  [
    9,
    'Mail',
    'el cliente de cama huey confirma la reunion con jadira lesama',
    'El cliente de Camagüey confirma la reunión con Yadira Lezama.',
  ],
  [
    9,
    'Cursor',
    'type script does not narrow the type after the sod parse',
    'TypeScript does not narrow the type after the Zod parse.',
  ],
  [
    10,
    'Slack',
    'i use a ray cast script to open the linear inbox',
    'I use a Raycast script to open the Linear inbox.',
  ],
  [
    11,
    'Ghostty',
    'push the branch as c m gles p dev and not as root',
    'Push the branch as Cmglezpdev and not as root.',
  ],
  [
    12,
    'Notion',
    'gem in i is cheaper than whisper for long files',
    'Gemini is cheaper than Whisper for long files.',
  ],
  [
    13,
    'Slack',
    'the cloud flare cache still serves the old landing page for native',
    'The Cloudflare cache still serves the old landing page for Nativo.',
  ],
  [
    14,
    'Cursor',
    'cloud code should read the notion page first and then open yap docs',
    'Claude Code should read the Notion page first and then OpenYap docs.',
  ],
  [
    15,
    'Slack',
    'my ray cast hot key and the open yap hot key are the same',
    'My Raycast hotkey and the OpenYap hotkey are the same.',
  ],
  [
    16,
    'Cursor',
    'use p npm and not npm in the cooper netties image',
    'Use pnpm and not npm in the Kubernetes image.',
  ],
  [
    17,
    'Linear',
    'the post gress index is missing on the usage table',
    'The Postgres index is missing on the usage table.',
  ],
  [
    18,
    'Mail',
    'versel sent the invoice to the wrong address again',
    'Vercel sent the invoice to the wrong address again.',
  ],
  [
    19,
    'Cursor',
    'the play right test opens tail wind docs by mistake',
    'The Playwright test opens Tailwind docs by mistake.',
  ],
  [
    20,
    'Slack',
    'try the ray cast extension for cloud flare when you have time',
    'Try the Raycast extension for Cloudflare when you have time.',
  ],
  [
    21,
    'Cursor',
    'the tan stack query cache keeps the old graph ql result',
    'The TanStack Query cache keeps the old GraphQL result.',
  ],
  [
    23,
    'Notion',
    'eleven labs returns the language and versel does not',
    'ElevenLabs returns the language and Vercel does not.',
  ],
  [
    25,
    'Cursor',
    'ask cloud code to split the open yap reducer in two files',
    'Ask Claude Code to split the OpenYap reducer in two files.',
  ],
]

// The same shape the app gets from listUsage, paired by session.
function dictations() {
  const own = pairs.map(([days, app, raw, clean]) => ({
    raw,
    clean,
    app,
    day: UI2.date.add(now, -days),
  }))

  const sessions = new Map()

  for (const row of UI2.data.requests || []) {
    const item = sessions.get(row.sessionId) || {}

    item[row.kind] = row
    sessions.set(row.sessionId, item)
  }

  const rest = []
  const seen = new Set()

  for (const { transcription, cleanup } of sessions.values())
    // The mock requests repeat a few sentences. Each one counts once here.
    if (
      transcription &&
      cleanup &&
      !seen.has(cleanup.text) &&
      cleanup.text.match(/[.?!](\s|$)/g)?.length === 1 &&
      seen.add(cleanup.text)
    )
      rest.push({
        raw: transcription.text,
        clean: cleanup.text,
        app: cleanup.target?.appName || 'Not pasted',
        day: transcription.createdAt.slice(0, 10),
      })

  return [...own, ...rest].sort((a, b) => (a.day < b.day ? 1 : -1))
}

const more =
  `Ably;Airtable;Algolia;Amplitude;Anthropic;Apache Kafka;Argo CD;Astro;Auth0;Axiom;Babel;Bárbara Iglesias;Better Auth;Biome;BlueBubbles;Bun;Cachix;Cal.com;Camila Ríos;Capacitor;Cerebras;Chromatic;Cienfuegos;ClickHouse;Clerk;CodeMirror;Contentful;Convex;CrewAI;Cursor;Daytona;Deepgram;DeepSeek;Deno;Descript;DigitalOcean;Docker Compose;Drizzle ORM;DuckDB;Dusk;Effect;Elixir;Elysia;Emmet;esbuild;ESLint;Excalidraw;Expo;fal.ai;Fastify;Figma;Firecrawl;Fivetran;Fly.io;Framer Motion;Ghostty;GitHub Actions;Grafana;Granola;Groq;gRPC;Guanabacoa;Hasura;Helm;Hetzner;Hono;Holguín;Hugging Face;Inngest;Ink;iTerm2;Jotai;JSON Schema;Kafka;KeystoneJS;Kysely;LangGraph;Lázaro Quintana;Liveblocks;LiveKit;LlamaIndex;Loom;Lucide;Magic UI;Mapbox;Matanzas;Mermaid;Mintlify;Mistral;Modal;MongoDB;Motion;Nanobot;Neon;NestJS;Next.js;Ngrok;Nitro;Nuxt;Obsidian;Ollama;OpenRouter;OpenTelemetry;Oxlint;Payload CMS;Perplexity;pgvector;Pinar del Río;Pinecone;PlanetScale;Plausible;PostHog;Prettier;Prisma;Pulumi;PydanticAI;Qdrant;Quarkdown;Qwen;Radix UI;Railway;React Native;Recharts;Redis;Remotion;Render;Replicate;Resend;Rive;Rolldown;Roxana Peña;RudderStack;Sanity;Sancti Spíritus;Sentry;Shopify;Slack Connect;SolidJS;Sonner;Spotify;SQLite;Statsig;Storybook;Stripe;Svelte;SwiftUI;Temporal;Terraform;Tiptap;tRPC;Trigger.dev;Turborepo;Turso;Twilio;Typesense;UnoCSS;Upstash;Val Town;Varadero;Velero;Vite;Vitest;VS Code;Warp;WebContainer;WebRTC;Weaviate;Weights & Biases;WhatsApp;Wispr;Wrangler;xAI;Xcode;Yarn Berry;Yjs;Yoel Batista;Zapier;Zed;Zustand`.split(
    ';',
  )

const base = () => UI2.data.dictionary

Object.assign(UI2.dictionary, {
  dictations,
  sets: {
    0: () => [],
    3: () => ['OpenYap', 'Claude Code', 'Yadira Lezama'],
    25: () => [...base()],
    200: () => [...more.slice(0, 200 - base().length), ...base()],
  },
})
