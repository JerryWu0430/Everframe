# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

### Development
```bash
# Run both frontend and backend in development mode
npm run dev

# Run only frontend
npm run dev:frontend

# Run only backend
npm run dev:backend

# Build the Next.js application
npm run build

# Start production server
npm start

# Run linting
npm run lint
```

### Initial Setup
The `predev` script automatically runs before `npm run dev` to:
1. Start Convex backend until successful
2. Run setup script for Convex Auth configuration
3. Open Convex dashboard

## Architecture Overview

### Tech Stack
- **Frontend**: Next.js 15 with React 19, TypeScript, Tailwind CSS v4
- **Backend**: Convex (serverless database and functions)
- **Authentication**: Convex Auth
- **AI Integration**: Multiple AI SDKs (Anthropic, OpenAI, Google AI, xAI)
- **Video Processing**: Remotion for video generation and editing
- **File Storage**: Convex R2 integration for media assets
- **UI Components**: Radix UI primitives with custom styling

### Project Structure

#### Backend (Convex)
The Convex backend (`/convex`) handles all server-side logic:
- **Schema** (`schema.ts`): Defines database tables for projects, assets, nodes, edges, and thread metadata
- **Validators** (`validators.ts`): Contains complex validation schemas for assets, timelines, and projects
- **AI Generation** (`aiGeneration.ts`): Handles AI-powered content generation
- **Asset Management** (`assets.ts`, `staticAssets.ts`): Manages media files and static resources
- **Timeline Editing** (`timelineEditing.ts`): Video timeline manipulation functions
- **Chat System** (`chat.ts`): Real-time chat functionality with AI agents
- **Graph System** (`nodes.ts`, `edges.ts`): Video editor graph structure

#### Frontend Components
- **Editor Graph** (`editor-graph.tsx`): Main visual editor using React Flow
- **Timeline Panel** (`timeline/`): Video timeline editing interface
- **Asset Library** (`asset-library.tsx`): Media asset management UI
- **Chat System** (`chat/`): AI-powered chat interface with markdown support
- **Node Types** (`nodes/`): Different node components for the visual editor

#### Video Processing (Remotion)
The `/remotion` directory contains video generation logic:
- **Timeline Composition**: Converts editor timeline data to Remotion compositions
- **Subtitle Support**: SRT subtitle rendering
- **Media Handling**: Offthread video processing for performance

### Key Patterns

1. **Convex Function Syntax**: All Convex functions use the new syntax with explicit args and returns validators
2. **File-based Routing**: Convex functions are organized by file, accessed via `api.filename.functionName`
3. **Internal vs Public Functions**: Use `internalQuery/Mutation/Action` for private functions
4. **AI Agent System**: Uses `@convex-dev/agent` for complex AI workflows
5. **Real-time Updates**: Leverages Convex's reactive queries for live updates

### Database Schema

- **projects**: Video editing projects with timeline data and context
- **assets**: Media files (video, audio, images) with AI analysis metadata
- **staticAssets**: Template and stock media resources
- **nodes/edges**: Graph structure for visual editor
- **threadMetadata**: Chat thread information linked to projects

### Important Convex Guidelines

1. Always use proper validators (never use deprecated `v.bigint()`, use `v.int64()` instead)
2. Use indexes instead of filters for queries when possible
3. Include `returns: v.null()` for functions that don't return values
4. Use `ctx.runQuery/Mutation/Action` with proper type annotations for circular dependencies
5. Never use `.delete()` on queries - collect results and delete individually

### Environment Variables

Required environment variables (set in `.env.local`):
- Convex Auth configuration (handled by setup script)
- AI API keys for various providers
- R2 storage credentials